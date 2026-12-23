# carless-sim ｜ 免許返納シミュレーター

公開GTFSの山形市内3区間、霞城セントラルの立ち寄り例、前橋市マイタクの費用比較を収録。実証用の代表日であり、現在地からの経路検索やリアルタイム運行案内ではありません。[データ出典と再生成](DATA.md)

## 開発開始

Node.js 24.15.0、npm 11で確認。Pythonは後続のデータ加工担当のみ3.12を想定。通常の起動とビルドには不要です。

~~~sh
npm ci
npm run dev
~~~

表示されたlocalhostを開きます。検証は以下の順で実行します。buildはデータ検査と型検査を含みます。

~~~sh
npm run validate:data
npm run lint
npm run typecheck
npm test
npm run build
npm run preview
~~~

## 分担

[チーム仕様](AGENTS.md)と[担当別プロンプト](START_HERE.md)を使用。baseは実装済みです。共通コミットを取り込んでから各自のブランチを作成してください。

| 担当 | 次に実装すること |
|---|---|
| data | scripts/に交通データ加工処理を追加。public/data/を検証済みデータに差し替え、元データの取得・再生成手順と照合結果を記録 |
| engine | src/engine/index.tsの4関数を実装済み。src/fixturesのfixture、outings、limits、expectedで試験 |
| ui | src/ui/Home相当の名前付きexportを維持し、仮画面を置換。simulateのerrorとunknownを区別する |
| map | src/mapのRouteMapとDistrictDashboardを実装。MapLibreは導入済み。現在のGeoJSONは実停留所のstopIdのみ。地区は未収録 |
| qa | 統合、端末でのテスト、Cloudflare Pagesのプレビュー検証。公開は別途承認後 |

## データと境界

- src/contracts/index.tsが型の正本。変更は担当間で合意し、npm run schema でbundle.schema.jsonを再生成して同時に共有。
- src/fixtures/demo.jsonはテスト専用の固定例。public/data/bundle.jsonは配信用で、実データを収録。日付2026-12-22、時刻は運行日の0時からの分、座標は経度・緯度順。デモ座標と線は架空で、実際の道路ではありません。
- 検証済みデータへ移行するときはpublic/dataの3ファイルを一緒に更新。公開ファイルが壊れてもfixtureにはフォールバックしません。開発例の復元はGitから対象ファイルの内容を確認し、作業中の変更に注意してください。
- validate:dataは構造・参照・時刻順・容量の基本検査です。実在性、現行ダイヤ、利用許諾の確認はdata担当が別途実施してください。
- 実住所、秘密鍵、位置履歴を保存・送信しません。公開JSONとGitには公開可能なデータだけを入れてください。

## 公開設定

GitHub ActionsのcheckはpushとPRで検査。Cloudflare Pagesはリポジトリ直下から npm run build、出力 dist、本番 main。public/_headersはPages用で、Vite previewでは適用されません。公開前にHTTPSでCSP、外部通信、表示、再読込を確認。基盤だけの状態では審査用に公開しないでください。


## 画面担当の接続例

開発データは src/fixtures の fixture, limits, outings を使用。画面で読み込んだBundleはfixtureの代わりにそのまま渡せます。バックエンドの別起動は不要です。

~~~ts
import { simulate, estimate, recommend, aggregate } from "./engine";
import { fixture, limits, outings } from "./fixtures";
const results = outings.map(o => simulate(fixture, o, limits, o.id === "hospital" ? 30 : 0));
const options = recommend(fixture, outings[0], results[0], limits, ["園芸"], 500);
const cost = estimate(outings, results, {current:32000, retained:0, taxiOneWay:2000, taxiReturnIds:["hospital"], discount:0});
const districts = aggregate(fixture.samples, {purpose:"通院"});
~~~

return_hardでも乗車可能な次便があればinboundを保持します。運賃不明や未解決の移動があればtotalとsavingはnull。公開版ではscripts/yamako.pyで生成した直通候補を使います。立ち寄り・補助計算はsrc/engine/regional.tsを参照。

GitHub Pagesは管理者がSettings → Pages → SourceでGitHub Actionsを選択し、既定ブランチへの統合後にPublish GitHub Pagesを手動実行。Cloudflare Pagesは通常のルート配信ビルドを使用します。

