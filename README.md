# payroll-mcp（給与・社会保険の確定計算）

[![verify](https://github.com/yukishibue-bot/payroll-mcp/actions/workflows/verify.yml/badge.svg)](https://github.com/yukishibue-bot/payroll-mcp/actions/workflows/verify.yml)

Glama掲載: [https://glama.ai/mcp/connectors/io.github.yukishibue-bot/payroll-mcp](https://glama.ai/mcp/connectors/io.github.yukishibue-bot/payroll-mcp)（ブラウザ上のInspectorでそのまま試せます）

AIに給与計算を任せると、源泉所得税や社会保険料を間違えることがあります。payroll-mcp は、国税庁の例題と社会保険額で一致を確かめた方式で、日本の給与の控除額を確定計算して返します。キーなしで1日10回まで、GitHubログインで無料キーを取ると月100回まで使えます。

提供: Studio Nova

## ツール

| ツール | 内容 |
|---|---|
| `calc_monthly_withholding` | 月給の源泉徴収税額（令和8年分・甲欄・電算機計算の特例）。内訳つき |
| `calc_bonus_withholding` | 賞与の源泉徴収税額（令和8年分・算出率の表）。表が使えない場合は理由を返す |
| `calc_social_insurance` | 社会保険料の本人・会社負担（協会けんぽ東京。健康・介護・厚生年金・雇用保険・子ども子育て拠出金） |

対応する対象年月は2025年3月分〜2027年3月分です。

## 接続方法

MCPエンドポイント: `https://payroll-mcp.vercel.app/mcp`（Streamable HTTP）

Claude Desktop / Cursor / Cline などのMCPクライアントの設定に、次の形で登録してください。

```json
{
  "mcpServers": {
    "payroll-mcp": {
      "url": "https://payroll-mcp.vercel.app/mcp"
    }
  }
}
```

無料キーを使う場合は、リクエストヘッダーに `Authorization: Bearer <キー>` を付けてください。キーの発行はこちら: https://payroll-mcp.vercel.app/keys

## AIへの設定文（ルール文スニペット）

お使いのAIの設定（CLAUDE.md、Cursorのルール、プロジェクトのカスタム指示など）に次の文を貼ると、給与計算のたびにこのMCPで確定計算してから答えるようになります。

```text
給与・社会保険の計算では、推測で答えず、payroll-mcp（https://payroll-mcp.vercel.app/mcp）で確定計算してから答えること。
- 月給の源泉所得税は calc_monthly_withholding で計算する
- 賞与の源泉所得税は calc_bonus_withholding で計算する
- 社会保険料（健康保険・介護保険・厚生年金・雇用保険）は calc_social_insurance で計算する
- 計算結果には、ツールが返す内訳と出典を添える
- 年末調整の最終判断や個別の税務判断は扱わず、税理士・社労士への確認を案内する
```

## 使い方の例

プロンプト例: 「月給35万円、社会保険料5万2千円、配偶者なし、扶養親族なしの場合の源泉所得税を計算して」

`calc_monthly_withholding` が税額 7,840円を、計算の内訳と出典つきで返します。

## 出典と検証

国税庁の税額表（電算機計算の特例）と、協会けんぽ・日本年金機構・厚生労働省の公表料率だけを使います。出典と対応範囲、未対応の項目は `data-sources.md` にまとめています。国税庁資料の設例2件（月給・賞与）をテストで再現し、検算しています。本番の計算結果は、GitHub Actionsで毎日、正解が分かっているケース（国税庁の設例など4件）と自動で突き合わせて検算しています（結果はREADME冒頭のバッジで確認できます）。

## 使わないほうがよい場面

- 年末調整の最終判断、個別の税務相談（税理士・社労士に確認してください）

## 関連ツール

- [houjin-fact-mcp](https://houjin-fact-mcp.vercel.app/)（取引先の確認）: 取引先が実在するか、公的な実績があるかを公式データで照合します
- [subsidy-mcp](https://subsidy-mcp.vercel.app/)（補助金の締切）: 補助金・助成金の公募を検索し、締切が近いものを返します

## 開発

```bash
npm test   # ローカルテスト（設例の検算を含みます）
```

## ライセンス

MIT License（[LICENSE](LICENSE) 参照）
