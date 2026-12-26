// API Explorer (2-6): トップページの試用フォームから、共有デモキーの範囲で
// ツールを実行する。デモキーはサーバー側だけに置き、ページには出さない。
// デモ枠は lib/gateway.js の demo 日次上限（共有）で止まる。
const ALLOWED = new Set([
  "calc_monthly_withholding",
  "calc_bonus_withholding",
  "calc_social_insurance",
]);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "POST only" });
    return;
  }
  const demoKey = process.env.EXPLORER_DEMO_KEY || "";
  if (!demoKey) {
    res.status(503).json({ error: "試用は準備中です" });
    return;
  }
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const tool = body && body.tool;
  const args = (body && body.arguments) || {};
  if (!ALLOWED.has(tool)) {
    res.status(400).json({ error: "対応していないツールです" });
    return;
  }
  const rpc = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: tool, arguments: args },
  };
  try {
    const r = await fetch("https://payroll-mcp.vercel.app/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${demoKey}`,
      },
      body: JSON.stringify(rpc),
    });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch {
      const m = text.match(/data: (\{.*\})/s);
      if (m) { try { data = JSON.parse(m[1]); } catch { /* noop */ } }
    }
    if (!data) {
      res.status(502).json({ error: "応答を読み取れませんでした" });
      return;
    }
    res.status(200).json(data);
  } catch {
    res.status(502).json({ error: "接続できませんでした" });
  }
}
