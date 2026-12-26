// 給与・社会保険 確定計算 MCP サーバー
// MCP Streamable HTTP（ステートレスJSON-RPC）。
// 計算の根拠は国税庁の税額表（電算機計算の特例・賞与の算出率の表）と
// 協会けんぽ東京ほかの公表料率のみ。出典は data-sources.md に記録。

import { monthlyWithholding, bonusWithholding } from "../lib/tax.js";
import { wrapToolCall, requestContext } from "../lib/gateway.js";
import { socialInsurance } from "../lib/insurance.js";

const SERVER_INFO = { name: "payroll-mcp", version: "0.1.0" };
const PROTOCOL_VERSION = "2025-03-26";
const SOURCE_NOTE =
  "出典: 国税庁（源泉徴収税額表・電算機計算の特例）、全国健康保険協会・日本年金機構（社会保険料額表）。提供: Studio Nova";

const TOOLS = [
  {
    name: "calc_monthly_withholding",
    description:
      "月給の源泉徴収税額を確定計算します（令和8年分・甲欄・国税庁の電算機計算の特例）。使うとき: 月給の源泉税額を知りたいとき、AIや手計算の給与計算を検算するとき。使わないとき: 年末調整の最終確定、個別の税務判断（税理士に確認してください）。入力例: {\"salary\": 350000, \"social_insurance\": 52000, \"has_spouse\": false, \"relatives\": 1}。返す項目: 税額と計算の内訳。出典: 国税庁 源泉徴収税額表。",
    inputSchema: {
      type: "object",
      properties: {
        salary: { type: "number", description: "その月の給与等の金額（円）" },
        social_insurance: { type: "number", description: "その月の社会保険料等（円）。なければ0" },
        has_spouse: { type: "boolean", description: "源泉控除対象配偶者あり（既定: なし）" },
        relatives: { type: "number", description: "源泉控除対象親族の数（障害者等の加算分を含む。既定: 0）" },
      },
      required: ["salary"],
    },
  },
  {
    name: "calc_bonus_withholding",
    description:
      "賞与の源泉徴収税額を確定計算します（令和8年分・国税庁の算出率の表）。使うとき: 賞与の源泉税額を知りたいとき、給与計算の検算をするとき。使わないとき: 前月の給与等がない場合（算出率の表が使えず、その理由を返します）、年末調整の最終確定。入力例: {\"bonus\": 500000, \"prev_month_salary\": 350000, \"prev_month_insurance\": 52000, \"dependents\": 0}。返す項目: 算出率と税額。出典: 国税庁 賞与に対する源泉徴収税額の算出率の表。",
    inputSchema: {
      type: "object",
      properties: {
        bonus: { type: "number", description: "賞与の金額（円）" },
        bonus_insurance: { type: "number", description: "賞与から控除される社会保険料等（円）。なければ0" },
        prev_month_salary: { type: "number", description: "前月の給与等（賞与を除く）の金額（円）" },
        prev_month_insurance: { type: "number", description: "前月の社会保険料等（円）。なければ0" },
        dependents: { type: "number", description: "扶養親族等の数（甲欄。0〜7人以上。既定: 0）" },
        column: { type: "string", enum: ["kou", "otsu"], description: "甲欄（kou、既定）か乙欄（otsu）か" },
      },
      required: ["bonus", "prev_month_salary"],
    },
  },
  {
    name: "calc_social_insurance",
    description:
      "社会保険料の本人負担と会社負担を計算します（協会けんぽ・東京都）。使うとき: 給与からの控除額や会社負担の見積もり、給与計算の検算をするとき。使わないとき: 東京都以外の健康保険料（協会けんぽの他支部・健保組合は料率が異なります）、対象年月2025年3月分〜2027年3月分の範囲外。入力例: {\"standard_remuneration\": 360000, \"wages\": 355000, \"period\": \"2026-04\", \"age_band\": \"40-64\"}。返す項目: 健康・介護・厚生年金・雇用保険・子ども子育て拠出金の内訳（本人負担と会社負担）。出典: 全国健康保険協会・日本年金機構の保険料額表。",
    inputSchema: {
      type: "object",
      properties: {
        standard_remuneration: { type: "number", description: "標準報酬月額（円）" },
        wages: { type: "number", description: "その月の賃金総額（円。雇用保険の計算に使う）" },
        period: { type: "string", description: "対象年月（YYYY-MM）" },
        age_band: { type: "string", enum: ["under40", "40-64", "65over"], description: "年齢区分。40-64のとき介護保険料がかかる（既定: under40）" },
      },
      required: ["standard_remuneration", "wages", "period"],
    },
  },
];

function toolResult(obj, isError = false) {
  return {
    content: [{ type: "text", text: JSON.stringify(obj, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

function num(v, name) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} は0以上の数値で指定してください`);
  return n;
}

async function callTool(name, args = {}) {
  try {
    switch (name) {
      case "calc_monthly_withholding":
        return toolResult(monthlyWithholding({
          salary: num(args.salary, "salary"),
          socialInsurance: args.social_insurance ? num(args.social_insurance, "social_insurance") : 0,
          hasSpouse: Boolean(args.has_spouse),
          relatives: args.relatives ? num(args.relatives, "relatives") : 0,
        }));
      case "calc_bonus_withholding":
        return toolResult(bonusWithholding({
          bonus: num(args.bonus, "bonus"),
          bonusInsurance: args.bonus_insurance ? num(args.bonus_insurance, "bonus_insurance") : 0,
          prevMonthSalary: num(args.prev_month_salary, "prev_month_salary"),
          prevMonthInsurance: args.prev_month_insurance ? num(args.prev_month_insurance, "prev_month_insurance") : 0,
          dependents: args.dependents ? num(args.dependents, "dependents") : 0,
          column: args.column === "otsu" ? "otsu" : "kou",
        }));
      case "calc_social_insurance":
        return toolResult(socialInsurance({
          standardRemuneration: num(args.standard_remuneration, "standard_remuneration"),
          wages: num(args.wages, "wages"),
          period: String(args.period || ""),
          ageBand: ["40-64", "65over"].includes(args.age_band) ? args.age_band : "under40",
        }));
      default:
        return toolResult({ error: "unknown_tool", detail: `ツール ${name} はありません` }, true);
    }
  } catch (e) {
    return toolResult({ error: "invalid_argument", detail: String(e.message || e) }, true);
  }
}

async function handleRpc(msg, ctx) {
  const { id, method, params } = msg || {};
  switch (method) {
    case "initialize":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      };
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
    case "tools/call": {
      const result = await wrapToolCall(ctx, SERVER_INFO.name, SOURCE_NOTE, params?.name, () => callTool(params?.name, params?.arguments || {}), toolResult);
      return { jsonrpc: "2.0", id, result };
    }
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    default:
      if (id === undefined || id === null) return null;
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
  }
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    res.statusCode = 200;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ ...SERVER_INFO, transport: "streamable-http", status: "ok" }));
    return;
  }
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end("Method Not Allowed");
    return;
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  let msg;
  try {
    msg = JSON.parse(body);
  } catch {
    res.statusCode = 400;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
    return;
  }
  const out = await handleRpc(msg, requestContext(req));
  if (out === null) {
    res.statusCode = 202;
    res.end();
    return;
  }
  res.statusCode = 200;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(out));
}

export { handleRpc, TOOLS };
