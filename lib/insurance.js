// 社会保険料の計算（協会けんぽ・東京都）。
// 根拠（出典は data-sources.md）:
// - 健康保険料率（東京）・介護保険料率: 協会けんぽ（各年度とも3月分から改定）
// - 厚生年金保険料率: 18.300%で固定（日本年金機構）
// - 子ども・子育て拠出金: 0.36%、事業主が全額負担（日本年金機構）
// - 雇用保険料率（一般の事業）: 厚生労働省・労働局（各年度とも4月から改定）
// - 折半の端数: 給与から控除する場合は50銭以下は切り捨て、50銭超は切り上げ
//   （日本年金機構「保険料の計算方法について」）
// 健康・介護・厚生年金は標準報酬月額に、雇用保険は賃金総額に料率を掛ける。

// 給与控除時の端数処理（50銭以下は切り捨て、50銭を超えたら切り上げ）
export function roundHalfDeduction(x) {
  const fl = Math.floor(x);
  const frac = x - fl;
  return frac > 0.5 ? fl + 1 : fl;
}

function halfSplit(total) {
  const employee = roundHalfDeduction(total / 2);
  return { total, employee, employer: total - employee };
}

// 対象年月（YYYY-MM）に対する料率を返す。
// 健康・介護は「3月分〜翌年2月分」がその年度の率、雇用保険は「4月分〜翌年3月分」。
function ratesFor(period) {
  const m = /^(\d{4})-(\d{2})$/.exec(period || "");
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  // 健康・介護の年度キー（3月が年度の始まり）
  const kenkoFY = mo >= 3 ? y : y - 1; // 2025 => 令和7年度の率
  // 雇用保険の年度キー（4月が年度の始まり）
  const koyoFY = mo >= 4 ? y : y - 1;
  const kenko = {
    2025: { health: 9.91, care: 1.59 },
    2026: { health: 9.85, care: 1.62 },
  }[kenkoFY];
  const koyo = {
    2025: { employee: 0.55, employer: 0.9 },
    2026: { employee: 0.5, employer: 0.85 },
  }[koyoFY];
  if (!kenko || !koyo) return null;
  return { health: kenko.health, care: kenko.care, koyo };
}

// 社会保険料の本人負担・会社負担。
// standardRemuneration: 標準報酬月額 / wages: その月の賃金総額（雇用保険の対象）
// ageBand: "40-64" のときだけ介護保険料がかかる。
export function socialInsurance({ standardRemuneration, wages, period, ageBand = "under40" }) {
  const r = ratesFor(period);
  if (!r) {
    return {
      applicable: false,
      reason: "対応している対象年月は 2025年3月分〜2027年3月分です（協会けんぽ令和7・8年度の料率と、雇用保険の令和7・8年度の料率を収録）。",
    };
  }
  const sr = standardRemuneration;
  const health = halfSplit((sr * r.health) / 100);
  const care = ageBand === "40-64" ? halfSplit((sr * r.care) / 100) : { total: 0, employee: 0, employer: 0 };
  const pension = halfSplit((sr * 18.3) / 100);
  const childLevy = { total: (sr * 0.36) / 100, employee: 0, employer: (sr * 0.36) / 100 };
  const employment = {
    total: Math.round((wages * (r.koyo.employee + r.koyo.employer)) / 100),
    employee: roundHalfDeduction((wages * r.koyo.employee) / 100),
    employer: 0,
  };
  employment.employer = employment.total - employment.employee;

  const sum = (k) => health[k] + care[k] + pension[k] + childLevy[k] + employment[k];
  const notes = [
    "健康保険・介護保険・厚生年金は標準報酬月額に料率を掛けています。雇用保険は賃金総額に料率を掛けています。",
    "本人負担分の端数は、給与控除の扱い（50銭以下は切り捨て、50銭超は切り上げ）で処理しています。",
  ];
  // 子ども・子育て支援金（令和8年4月分から0.23%）は労使の負担割合が公式ページで
  // 確認できていないため、この計算には含めていない。
  const [py, pm] = period.split("-").map(Number);
  if (py > 2026 || (py === 2026 && pm >= 4)) {
    notes.push("令和8年4月分からは子ども・子育て支援金（0.23%）が加わりますが、労使の負担割合を確認中のため、この計算には含めていません。");
  }
  return {
    applicable: true,
    period,
    rates_percent: {
      health_tokyo: r.health,
      care: ageBand === "40-64" ? r.care : 0,
      pension: 18.3,
      employment_employee: r.koyo.employee,
      employment_employer: r.koyo.employer,
      child_rearing_levy_employer: 0.36,
    },
    health,
    care,
    pension,
    child_rearing_levy: childLevy,
    employment_insurance: employment,
    total_employee: sum("employee"),
    total_employer: sum("employer"),
    notes,
    basis: "協会けんぽ（東京）・日本年金機構・厚生労働省の公表料率",
  };
}
