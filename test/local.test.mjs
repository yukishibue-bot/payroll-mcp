// ローカルテスト: 計算の検証は国税庁資料の設例と手計算で行う。
import assert from "node:assert/strict";
import handler from "../api/mcp.js";
import { monthlyWithholding, bonusWithholding, bonusRate } from "../lib/tax.js";
import { socialInsurance, roundHalfDeduction } from "../lib/insurance.js";

// 国税庁の設例: A=175,000円・源泉控除対象配偶者あり・源泉控除対象親族1人 → 税額210円
const ex = monthlyWithholding({ salary: 175000, socialInsurance: 0, hasSpouse: true, relatives: 1 });
assert.equal(ex.detail.B_taxable, 4165);
assert.equal(ex.tax, 210);
console.log("monthly withholding (NTA example): OK");

// 高所得の区分: A=1,000,000（控除なし）
// 給与所得控除162,500 / 基礎控除48,334 → B=789,166 → 789,166×33.693%−130,688=135,214.07… → 135,210
const hi = monthlyWithholding({ salary: 1000000, socialInsurance: 0 });
assert.equal(hi.detail.B_taxable, 789166);
assert.equal(hi.tax, 135210);
console.log("monthly withholding (high income): OK");

// 税額表の使い方の設例: 扶養2人・前月の社会保険料等控除後の給与196,616円 → 率2.042%
assert.equal(bonusRate({ prevMonthAfterInsurance: 196616, dependents: 2, column: "kou" }), 2.042);
const bn = bonusWithholding({ bonus: 500000, bonusInsurance: 0, prevMonthSalary: 196616, prevMonthInsurance: 0, dependents: 2 });
assert.equal(bn.tax, 10210); // 500,000 × 2.042% = 10,210
console.log("bonus withholding (NTA example): OK");

// 算出率の表が使えない場合（賞与が前月の10倍超）
const bnNg = bonusWithholding({ bonus: 3000000, bonusInsurance: 0, prevMonthSalary: 196616, prevMonthInsurance: 0, dependents: 2 });
assert.equal(bnNg.applicable, false);
console.log("bonus withholding (not applicable): OK");

// 乙欄: 前月250,000円 → 224千円以上295千円未満 → 20.420%
assert.equal(bonusRate({ prevMonthAfterInsurance: 250000, column: "otsu" }), 20.42);
console.log("bonus rate (otsu): OK");

// 端数処理: 50銭以下は切り捨て、50銭超は切り上げ
assert.equal(roundHalfDeduction(12345.5), 12345);
assert.equal(roundHalfDeduction(12345.51), 12346);
console.log("rounding rule: OK");

// 社保: 標準報酬月額300,000・賃金300,000・2025年6月分・40-64歳
const si = socialInsurance({ standardRemuneration: 300000, wages: 300000, period: "2025-06", ageBand: "40-64" });
assert.equal(si.health.total, 29730); // 300,000 × 9.91%
assert.equal(si.health.employee, 14865);
assert.equal(si.care.total, 4770); // 300,000 × 1.59%
assert.equal(si.pension.total, 54900); // 300,000 × 18.3%
assert.equal(si.pension.employee, 27450);
assert.equal(si.employment_insurance.employee, 1650); // 300,000 × 0.55%
assert.equal(si.child_rearing_levy.employer, 1080); // 300,000 × 0.36%
console.log("social insurance (2025-06, Tokyo): OK");

// 社保: 令和8年度の率（2026年6月分）健康9.85%・雇用保険の本人0.5%
const si2 = socialInsurance({ standardRemuneration: 300000, wages: 300000, period: "2026-06", ageBand: "under40" });
assert.equal(si2.health.total, 29550);
assert.equal(si2.employment_insurance.employee, 1500);
assert.equal(si2.care.total, 0);
console.log("social insurance (2026-06, Tokyo): OK");

// 対応外の対象年月
const siNg = socialInsurance({ standardRemuneration: 300000, wages: 300000, period: "2024-06", ageBand: "under40" });
assert.equal(siNg.applicable, false);
console.log("social insurance (unsupported period): OK");

// プロトコル往復
function fakeRes() {
  return { statusCode: 0, headers: {}, body: "", setHeader(k, v) { this.headers[k] = v; }, end(s) { this.body = s || ""; } };
}
async function rpc(payload) {
  const chunks = [Buffer.from(JSON.stringify(payload))];
  const req = { method: "POST", async *[Symbol.asyncIterator]() { yield* chunks; } };
  const res = fakeRes();
  await handler(req, res);
  return res.body ? JSON.parse(res.body) : null;
}
const init = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
assert.equal(init.result.serverInfo.name, "payroll-mcp");
const list = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
assert.deepEqual(list.result.tools.map((t) => t.name), [
  "calc_monthly_withholding",
  "calc_bonus_withholding",
  "calc_social_insurance",
]);
const call = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "calc_monthly_withholding", arguments: { salary: 175000, social_insurance: 0, has_spouse: true, relatives: 1 } } });
assert.equal(JSON.parse(call.result.content[0].text).tax, 210);
console.log("protocol roundtrip: OK");

console.log("ALL TESTS PASSED");
