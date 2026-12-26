// 本番の自動検算: 本番エンドポイントへ国税庁の設例・既知の正解ケースを送り、返ってきた金額が一致するか確かめる。
// 使い方: node scripts/verify-production.mjs （GitHub Actionsから日次で実行する。3-1）
const ENDPOINT = process.env.PAYROLL_MCP_URL || "https://payroll-mcp.vercel.app/mcp";

let seq = 0;
async function callTool(name, args) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++seq, method: "tools/call", params: { name, arguments: args } }),
  });
  const text = await res.text();
  let payload = text;
  if (text.startsWith("data:")) {
    payload = text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("");
  }
  const json = JSON.parse(payload);
  if (json.error) throw new Error(`${name}: JSON-RPC error ${JSON.stringify(json.error)}`);
  const content = json.result?.content?.[0]?.text;
  if (!content) throw new Error(`${name}: empty result`);
  return JSON.parse(content);
}

const cases = [
  {
    label: "月給の源泉徴収（国税庁の設例: 給与175,000円・配偶者あり・親族1人 → 210円）",
    tool: "calc_monthly_withholding",
    args: { salary: 175000, social_insurance: 0, has_spouse: true, relatives: 1 },
    checks: [["tax", 210]],
  },
  {
    label: "月給の源泉徴収（高所得: 給与1,000,000円・控除なし → 135,210円）",
    tool: "calc_monthly_withholding",
    args: { salary: 1000000, social_insurance: 0 },
    checks: [["tax", 135210]],
  },
  {
    label: "賞与の源泉徴収（国税庁の設例: 賞与500,000円・扶養2人 → 10,210円）",
    tool: "calc_bonus_withholding",
    args: { bonus: 500000, bonus_insurance: 0, prev_month_salary: 196616, prev_month_insurance: 0, dependents: 2 },
    checks: [["tax", 10210]],
  },
  {
    label: "社会保険料（標準報酬月額300,000円・2025年6月分・40-64歳 → 健康保険の合計29,730円／厚生年金の本人負担27,450円／雇用保険の本人負担1,650円）",
    tool: "calc_social_insurance",
    args: { standard_remuneration: 300000, wages: 300000, period: "2025-06", age_band: "40-64" },
    checks: [["health.total", 29730], ["pension.employee", 27450], ["employment_insurance.employee", 1650]],
  },
];

function dig(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
}

let failed = 0;
for (const c of cases) {
  try {
    const out = await callTool(c.tool, c.args);
    for (const [path, expected] of c.checks) {
      const actual = dig(out, path);
      if (actual !== expected) {
        console.error(`FAIL ${c.label}: ${path} expected ${expected}, got ${actual}`);
        failed++;
      }
    }
    if (!failed) console.log(`PASS ${c.label}`);
  } catch (e) {
    console.error(`FAIL ${c.label}: ${e.message}`);
    failed++;
  }
}
if (failed > 0) {
  console.error(`verify-production: ${failed} check(s) failed`);
  process.exit(1);
}
console.log("verify-production: ALL CHECKS PASSED");
