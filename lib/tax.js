// 源泉徴収の計算（令和8年分）。
// 根拠: 国税庁「令和8年分 源泉徴収税額表」
// - 月額表・甲欄の電算機計算の特例（18ページ、財務省告示第116号・令和7年告示第123号改正）
// - 賞与に対する源泉徴収税額の算出率の表（15〜16ページ、告示第115号別表第三・令和7年告示第122号改正）
// 出典URLは data-sources.md に記録。

// ---- 月給（電算機計算の特例・甲欄） ----

// 別表第一 給与所得控除（A = 社会保険料等控除後の給与等の金額）
function salaryDeduction(A) {
  let v;
  if (A <= 158333) v = 54167;
  else if (A <= 299999) v = A * 0.3 + 6667;
  else if (A <= 549999) v = A * 0.2 + 36667;
  else if (A <= 708330) v = A * 0.1 + 91667;
  else v = 162500;
  return Math.ceil(v - 1e-9); // 1円未満は切り上げ（浮動小数点の誤差を除く）
}

// 別表第三 基礎控除（A による）
function basicDeduction(A) {
  if (A <= 2120833) return 48334;
  if (A <= 2162499) return 40000;
  if (A <= 2204166) return 26667;
  if (A <= 2245833) return 13334;
  return 0;
}

// 別表第四 税額の算式（B = 課税給与所得金額）。10円未満は四捨五入。
function taxFromB(B) {
  if (B <= 0) return 0;
  let v;
  if (B <= 162500) v = B * 0.05105;
  else if (B <= 275000) v = B * 0.1021 - 8296;
  else if (B <= 579166) v = B * 0.2042 - 36374;
  else if (B <= 750000) v = B * 0.23483 - 54113;
  else if (B <= 1500000) v = B * 0.33693 - 130688;
  else if (B <= 3333333) v = B * 0.4084 - 237893;
  else v = B * 0.45945 - 408061;
  return Math.round(v / 10) * 10;
}

// 月給の源泉徴収税額（甲欄・電算機計算の特例）。
// salary: その月の給与等の金額 / socialInsurance: その月の社会保険料等
// hasSpouse: 源泉控除対象配偶者あり / relatives: 源泉控除対象親族の数（加算分を含む）
export function monthlyWithholding({ salary, socialInsurance = 0, hasSpouse = false, relatives = 0 }) {
  const A = salary - socialInsurance;
  const sd = salaryDeduction(A);
  const spouseD = hasSpouse ? 31667 : 0;
  const familyD = 31667 * Math.max(0, Math.floor(relatives));
  const basic = basicDeduction(A);
  const B = A - sd - spouseD - familyD - basic;
  const tax = taxFromB(B);
  return {
    tax,
    detail: {
      A_after_insurance: A,
      salary_deduction: sd,
      spouse_deduction: spouseD,
      family_deduction: familyD,
      basic_deduction: basic,
      B_taxable: Math.max(0, B),
    },
    basis: "国税庁 令和8年分 源泉徴収税額表・月額表甲欄の電算機計算の特例",
  };
}

// ---- 賞与（算出率の表） ----

const BONUS_RATES = [0, 2.042, 4.084, 6.126, 8.168, 10.21, 12.252, 14.294, 16.336, 18.378, 20.42, 22.462, 24.504, 26.546, 28.588, 30.63, 32.672, 35.735, 38.798, 41.861, 45.945];
// 各列（扶養親族等の数 0〜7人以上）の下限値リスト（単位: 千円）
const BONUS_LOWER_KOU = [
  [0, 82, 94, 260, 309, 342, 372, 402, 433, 520, 605, 684, 715, 752, 795, 854, 922, 1318, 1521, 2621, 3495],
  [0, 107, 250, 289, 346, 373, 401, 430, 463, 520, 621, 705, 739, 778, 821, 882, 952, 1342, 1526, 2645, 3527],
  [0, 143, 276, 321, 377, 400, 426, 457, 492, 525, 636, 728, 764, 804, 848, 910, 983, 1367, 1526, 2669, 3559],
  [0, 181, 300, 354, 405, 424, 452, 484, 517, 550, 651, 751, 788, 830, 876, 938, 1013, 1391, 1538, 2693, 3590],
  [0, 218, 300, 387, 431, 452, 477, 509, 540, 577, 666, 774, 813, 856, 903, 966, 1044, 1416, 1555, 2716, 3622],
  [0, 251, 304, 412, 457, 479, 503, 531, 564, 604, 681, 798, 838, 881, 930, 994, 1074, 1440, 1555, 2740, 3654],
  [0, 284, 343, 438, 483, 505, 527, 553, 589, 630, 697, 821, 862, 907, 957, 1022, 1104, 1464, 1555, 2764, 3685],
  [0, 317, 383, 463, 508, 529, 552, 578, 614, 657, 708, 845, 887, 933, 985, 1051, 1135, 1489, 1583, 2788, 3717],
];
// 乙欄（単位: 千円）[下限, 率%]
const BONUS_OTSU = [
  [0, 10.21],
  [224, 20.42],
  [295, 30.63],
  [527, 38.798],
  [1118, 45.945],
];

export function bonusRate({ prevMonthAfterInsurance, dependents = 0, column = "kou" }) {
  const sen = prevMonthAfterInsurance / 1000; // 千円単位
  if (column === "otsu") {
    let rate = BONUS_OTSU[0][1];
    for (const [lower, r] of BONUS_OTSU) if (sen >= lower) rate = r;
    return rate;
  }
  const col = BONUS_LOWER_KOU[Math.min(7, Math.max(0, Math.floor(dependents)))];
  let idx = 0;
  for (let i = 0; i < col.length; i++) if (sen >= col[i]) idx = i;
  return BONUS_RATES[idx];
}

// 賞与の源泉徴収税額。
// bonus: 賞与の金額 / bonusInsurance: 賞与から控除される社会保険料等
// prevMonthSalary / prevMonthInsurance: 前月の給与等と社会保険料等
export function bonusWithholding({ bonus, bonusInsurance = 0, prevMonthSalary, prevMonthInsurance = 0, dependents = 0, column = "kou" }) {
  const prevAfter = (prevMonthSalary ?? 0) - (prevMonthInsurance ?? 0);
  const bonusAfter = bonus - bonusInsurance;
  // 算出率の表を使わない場合（告示第115号第3項）
  if (prevMonthSalary === undefined || prevMonthSalary === null || prevAfter <= 0 || bonusAfter > prevAfter * 10) {
    return {
      applicable: false,
      reason:
        "前月の給与等がない、前月の給与等が社会保険料等以下、または賞与（社会保険料等控除後）が前月の社会保険料等控除後の給与等の10倍を超えるため、算出率の表は使えません。月額表で計算してください。",
    };
  }
  const rate = bonusRate({ prevMonthAfterInsurance: prevAfter, dependents, column });
  // 率は小数第3位まで。浮動小数点の誤差を避け、整数演算で切り捨てる。
  const tax = Math.floor((bonusAfter * Math.round(rate * 1000)) / 100000); // 1円未満は切り捨て
  return {
    applicable: true,
    tax,
    rate_percent: rate,
    detail: { prev_month_after_insurance: prevAfter, bonus_after_insurance: bonusAfter },
    basis: "国税庁 令和8年分 賞与に対する源泉徴収税額の算出率の表",
  };
}
