// 無料APIキーの発行ページ（3サーバー共通の入口）
// GitHubログインだけでキーを発行し、画面に1回だけ表示する。
// キー本体は保存せず、SHA-256ハッシュだけを Upstash Redis に保存する。
// 提供: Studio Nova

import { randomBytes } from "node:crypto";
import { issueKey, gatewayEnabled } from "../lib/gateway.js";

const CLIENT_ID = process.env.GITHUB_OAUTH_CLIENT_ID || "";
const CLIENT_SECRET = process.env.GITHUB_OAUTH_CLIENT_SECRET || "";
const CALLBACK = "https://payroll-mcp.vercel.app/keys/callback";
const oauthReady = Boolean(CLIENT_ID && CLIENT_SECRET && gatewayEnabled);

function page(title, body) {
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | Studio Nova MCP</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; background: #faf9f7; color: #222; }
  main { max-width: 640px; margin: 0 auto; padding: 48px 20px 64px; }
  h1 { font-size: 22px; margin: 0 0 12px; }
  p { line-height: 1.8; }
  .btn { display: inline-block; background: #222; color: #fff; padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: 600; }
  code.key { display: block; background: #fff; border: 1px solid #ddd; border-radius: 8px; padding: 14px; font-size: 15px; word-break: break-all; margin: 16px 0; }
  .note { background: #fff; border: 1px solid #e5e0d8; border-radius: 8px; padding: 14px 16px; }
  small { color: #666; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

function sendHtml(res, html, status = 200) {
  res.statusCode = status;
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.end(html);
}

export default async function handler(req, res) {
  const url = new URL(req.url, "https://payroll-mcp.vercel.app");
  const step = url.searchParams.get("step") || "page";

  if (step === "page") {
    if (!oauthReady) {
      return sendHtml(res, page("無料キー発行", `
        <h1>無料APIキーの発行</h1>
        <p>準備中です。キーなしでも、3つのMCPサーバーは1日10回まで使えます。</p>
        <p><small>提供: Studio Nova</small></p>`));
    }
    return sendHtml(res, page("無料キー発行", `
      <h1>無料APIキーの発行</h1>
      <p>GitHubログインだけで、無料キーをその場で発行します。キーは3つのMCPサーバー（給与・社会保険の確定計算、法人ファクト照合、補助金の締切監視）で共通に使え、月100回まで利用できます。クレジットカードは不要です。</p>
      <p><a class="btn" href="/keys/start">GitHubでログインしてキーを発行する</a></p>
      <div class="note">
        <p>キーは発行画面に1回だけ表示されます。保存はハッシュだけを記録し、キー本体は保存しません。利用ログには、呼び出しの時刻・ツール名・回数だけを記録し、計算の入力値（給与額など）は残しません。</p>
      </div>
      <p><small>提供: Studio Nova</small></p>`));
  }

  if (step === "start") {
    if (!oauthReady) return sendHtml(res, page("準備中", "<h1>準備中です</h1>"), 503);
    const state = randomBytes(16).toString("hex");
    res.setHeader("set-cookie", `lmcp_state=${state}; Path=/keys; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
    const gh = new URL("https://github.com/login/oauth/authorize");
    gh.searchParams.set("client_id", CLIENT_ID);
    gh.searchParams.set("redirect_uri", CALLBACK);
    gh.searchParams.set("scope", "read:user");
    gh.searchParams.set("state", state);
    res.statusCode = 302;
    res.setHeader("location", gh.toString());
    return res.end();
  }

  if (step === "callback") {
    if (!oauthReady) return sendHtml(res, page("準備中", "<h1>準備中です</h1>"), 503);
    const code = url.searchParams.get("code") || "";
    const state = url.searchParams.get("state") || "";
    const cookie = String(req.headers.cookie || "");
    const saved = (cookie.match(/lmcp_state=([a-f0-9]+)/) || [])[1] || "";
    if (!code || !state || state !== saved) {
      return sendHtml(res, page("確認できませんでした", "<h1>確認できませんでした</h1><p>もう一度、発行ページからやり直してください。</p>"), 400);
    }
    let step2 = "token";
    try {
      const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, code, redirect_uri: CALLBACK }),
      });
      const tokenJson = await tokenRes.json();
      if (!tokenJson.access_token) throw new Error(`no access token: ${tokenJson.error || ""} ${tokenJson.error_description || ""}`.trim());
      step2 = "user";
      const userRes = await fetch("https://api.github.com/user", {
        headers: { authorization: `Bearer ${tokenJson.access_token}`, "user-agent": "studio-nova-mcp-keys" },
      });
      const user = await userRes.json();
      if (!user.id) throw new Error(`no user id: status ${userRes.status}`);
      step2 = "issue";
      const rawKey = await issueKey(user.id, user.login || "");
      return sendHtml(res, page("キーを発行しました", `
        <h1>キーを発行しました</h1>
        <p>このキーはこの画面にだけ表示されます。コピーして安全な場所に保存してください。</p>
        <code class="key">${rawKey}</code>
        <div class="note">
          <p>使い方: MCPサーバーへのリクエストに、ヘッダー <code>Authorization: Bearer ${rawKey.slice(0, 12)}…</code> の形でこのキーを付けます。月100回（3サーバー合計）まで使えます。同じGitHubアカウントで再発行すると、前のキーは使えなくなります。</p>
        </div>
        <p><small>提供: Studio Nova</small></p>`));
    } catch (e) {
      console.error(`keys callback failed at ${step2}: ${e && e.message ? e.message : e}`);
      return sendHtml(res, page("発行できませんでした", `<h1>発行できませんでした</h1><p>時間をおいて、もう一度お試しください。</p>`), 500);
    }
  }

  return sendHtml(res, page("Not Found", "<h1>Not Found</h1>"), 404);
}
