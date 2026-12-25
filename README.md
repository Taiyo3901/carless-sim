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

[実装状況と検証例](docs/implementation.md)

## 開発方針

1. 本人と家族が、普段の外出の往復と所要時間を確認できるようにする。通院の延長、徒歩、帰りの待ち時間、重要な外出は個別に示す。
2. 頻度を反映して月額を比較する。車を残す場合の維持費、帰りだけのタクシー、登録者向けの前橋市マイタクは対象条件を分ける。立ち寄り推薦は任意とし、移動困難の判定を変えない。
3. 自治体向けには移動困難の理由と回数を区別する。現段階は実住民の情報を収集・送信しない。実収集は同意・再識別対策を検証してから扱う。

## データと接続先

- 公開画面の固定例は public/data/bundle.json。汎用検索は public/data/search/ の実データを使う。両者の地点IDは別体系。src/fixtures はテスト専用。
- [画面担当向けの検索と生活診断の接続例](docs/frontend-search.md) ｜ [役割別の依頼文](START_HERE.md) ｜ [開発ルール](AGENTS.md)
- src/engine に検索、往復、月額、推薦、地区集計を集約。新規画面は loadSearch と lifeReport を利用する。山形では片道1回まで乗換可能。予約可否、運休速報、戸口からの移動は未対応。
- 実住所・検索履歴・家計情報をログ、URL、外部サービスやGitに残さない。型変更時は共通契約とスキーマの整合性を確認する。

## 公開

GitHub Actionsのcheckで検証。mainへの反映後、検証済みのdistを[Cloudflare Pages](https://carless-sim.pages.dev/)へ自動公開する。作業ブランチやPRでは検証のみ。public/_headersは本番で確認する。
