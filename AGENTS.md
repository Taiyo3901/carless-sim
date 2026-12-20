# carless-sim ｜ UDC2026 チーム共通開発指示書

## 0. このファイルを受け取った開発AIへ

あなたは免許返納シミュレーター carless-sim の実装担当です。この文書をリポジトリ直下の AGENTS.md として読み、指定された担当のコードとテストを実装してください。計画の提示だけで終了しないでください。既存の安全規則とチームの最新の明示指示を優先してください。この文書は以前のローカル限定・FastAPI常駐・Workers API前提の案を更新した応募版の仕様です。

**最初に実行すること**

1. 作業ディレクトリ、既存の指示、git status、ブランチ、README、依存関係、既存コード、テスト、実データを確認する。ユーザーの未コミット変更を保持する。空なら下記の初期構成を使い、既存アプリがあれば作り直さず同等の場所に合わせる。
2. メッセージの「担当=」を優先し、指定がなければ feature/base、feature/data、feature/engine、feature/ui、feature/map、feature/qa のブランチ名から担当を判断する。どちらもなく空のプロジェクトなら base を実装する。既に基盤があれば担当だけを一度確認する。担当=all は単独で全工程を実装する場合だけ使う。
3. 担当範囲、触るファイル、完了条件を短く宣言してから着手。共通契約を勝手に変更しない。別担当の実装が未完成なら共通fixtureで進め、依存先に必要な変更を報告する。実データ入手不能時は架空例を明示して開発を続け、実データ検証を未完了として残す。
4. lint、型検査、担当テスト、本番ビルドを実行し、自分の変更による失敗を直す。未実行の項目を合格と書かない。完了時は「変更点／変更ファイル／再現コマンドと結果／未解決事項／次の担当への依頼」を返す。
5. 許可なく本番公開、外部への投稿、課金契約、秘密情報の取得、mainへの直接pushやマージをしない。デプロイ担当は明示の公開指示を受けたら第9節を実施する。

リポジトリやファイル編集機能のないチャットでは、担当分のファイル名と省略のないコード、適用手順、確認コマンドを出力する。ツールが使える場合は実際に編集する。

## 1. 何を作るか

**「車がなくても、いつもの場所へ行って、用事を済ませて帰ってこられるか」**を本人と家族が確認する日本語Webアプリ。アーバンデータチャレンジ2026の審査員が、URLからログインやインストールなしで一連の操作を体験できることが応募版のゴール。

本人が続けたい通院、買い物、趣味を登録すると、実際のダイヤと徒歩経路から、何時に出て何時に戻れるか、診察が延びるとどうなるかを示す。車を残す場合も含めて月額を比較する。待ち時間に立ち寄れる場所や参加できそうな地域活動も、本人が希望したときだけ紹介する。自治体画面では、架空世帯の困りごとからダイヤ見直しの候補を考えられるようにする。

免許返納は本人が決める。運転能力を評価しない。高い達成率だけで「返納できます」と表示しない。立ち寄り先を推薦しても長い待ち時間という課題は残す。出会いとは場所・活動・交流機会の発見を指し、個人同士をマッチングしない。

## 2. 今回の技術方針と優先順

- 山形市の検証済み路線と選択式地点に限定。市内全域対応をうたわない。出発点は公共施設などを使ったモデル地点。病院、スーパー、趣味の施設の3目的を用意する。
- GitHubの単一リポジトリ＋Cloudflare Pages。React、TypeScript、Vite。地図はMapLibre GL JSと同梱GeoJSON。データ加工はPython、判定はブラウザの純粋なTypeScript関数。既存の互換構成があれば尊重する。
- 追加クラウド費0円を目標とする。常時稼働サーバー、利用者DB、外部APIキー、生成AI、有料経路APIを前提にしない。OTPは必要なら開発PCでの前計算のみに使う。PagesのビルドではPython、Java、OTP、大容量の元データを要求しない。
- **P0 最初に通す**　モデル地点→1件の通院→実ダイヤの往復→30分延長→結果理由→費用→リセット→公開プレビュー。次に複数外出、重要度、支出比較、データ不足を完成させる。
- **P1 応募版に含める**　趣味と空き時間に合う推薦、経路地図、架空の自治体集計。P0と並行してfixtureで開発し、最低1件の推薦と1つの集計操作を本番ビルドで実演する。期限に間に合わない機能は未実装と報告し、黙って省かない。
- **後続**　自由住所、GPS、結果URL、個人アカウント、実住民の集計、全国自動構築、前橋市固有のマイタク、予約制交通のリアルタイム照会、路線沿いの探索、AI推薦。応募版に先回りして追加しない。

## 3. 分担と進め方

最初に1人だけが base を完了し、共通の型・fixture・コマンドを共有する。全員その同じコミットから作業する。バックエンド担当1人が data と engine を順に担当し、UI担当と地図担当は並行作業。少人数なら ui と map を兼務する。qa が統合と公開確認を担当する。

| 担当 | 主な所有範囲 | 実装して引き渡すもの |
|---|---|---|
| base | ルート設定、src/contracts/、src/fixtures/、src/App.tsx、src/loadData.ts | Vite基盤、下記の型・関数入口、架空の決定的テストデータ、仮画面、README、CI。後続の所有ファイルの雛形はこの段階だけ作成可 |
| data | scripts/、data/、public/data/、tests/data/ | 入手元一覧、変換・検証スクリプト、前計算結果、実データ照合表、地図用GeoJSON |
| engine | src/engine/、tests/engine/ | 往復判定、月額、推薦、集計の純粋関数と境界テスト。Pythonの出力と共通型の一致を確認 |
| ui | src/ui/、src/styles/、tests/ui/ | 入力、結果、家計、推薦、データ出典、終了操作。地図は渡された部品を使用 |
| map | src/map/、tests/map/ | 経路地図、自治体地図、絞り込み、代替表。結果の再計算はengineに任せる |
| qa | tests/e2e/、docs/、統合後のAppと設定 | 結合テスト、安全確認、公開手順、審査シナリオ、プレビューと本番の確認 |

共通ファイル、package.json、lockfileは基盤作成後は統合担当が管理する。型の変更が必要なら具体的な差分と理由を提示し、関係担当と合意して共通コミットを先に更新する。担当ごとに同じ判定ロジックを複製しない。

### 最短スケジュール

- 12/21　base共有、最初のプレビュー、GTFS取得、1往復を手で検算。
- 12/22〜23　dataとengineを結合。uiとmapは共通fixtureで並行開発。実データでP0を通す。
- 12/24〜25　推薦・集計を結合。スマホ、PC、判定境界、個人情報の残留を検査。
- 12/26　機能追加を止め、本番URLと録画を確認。12/27の提出前に別端末から再確認する。着手日が遅ければ工程順を保ち、最初の公開確認を先送りしない。

## 4. 共通データ契約

baseは以下を src/contracts/index.ts に定義し、各担当はそこからimportする。JSONに秘密情報や個人の行動記録を含めない。日時は日本時間、日付はYYYY-MM-DD、時刻は運行日の0時からの分数（24時以降も保持）、距離はm、費用は円。nullは不明、0は実際に無料。経度・緯度の順に注意する。

~~~ts
type Point = { id:string; name:string; kind:string; lng:number; lat:number; district:string }
type Source = { id:string; title:string; url:string; license:string; checkedOn:string; validUntil:string|null }
type Ride = { tripId:string; line:string; from:string; to:string; dep:number; arr:number; sourceId:string }
type Path = {
  id:string; date:string; from:string; to:string; rides:Ride[];
  walkM:number[]; fare:number|null; reservation:'none'|'required'|'unknown';
  geometryId:string|null
}
type Coverage = { date:string; from:string; to:string; state:'covered'|'partial'|'missing'; note:string }
type Outing = {
  id:string; from:string; to:string; purpose:string; date:string; arriveBy:number;
  stayMin:number; monthlyCount:number; important:boolean; fixedStart:boolean
}
type Limits = { speedMps:number; maxWalkM:number; maxWaitMin:number; maxTransfers:number }
type Visit = {
  id:string; name:string; tags:string[]; date:string; start:number; end:number;
  fixed:boolean; minStay:number; pointId:string; fromPoint:string; toStop:string; walkInM:number;
  walkOutM:number; fee:number|null; sourceId:string; booking:'none'|'required'|'unknown'
}
type Sample = { personId:string; district:string; purpose:string; timeBand:string; reason:string; monthlyCount:number }
type Bundle = {
  mode:'demo'|'verified'; points:Point[]; paths:Path[]; coverage:Coverage[];
  visits:Visit[]; sources:Source[]; samples:Sample[]
}
type Status = 'ok'|'conditional'|'return_hard'|'outbound_hard'|'unknown'|'error'
type Result = {
  outingId:string; status:Status; reason:string; outbound:Path|null; inbound:Path|null;
  leave:number|null; finish:number|null; home:number|null; waitMin:number|null; fare:number|null
}
type CostInput = { current:number; retained:number; taxiOneWay:number|null; taxiReturnIds:string[]; discount:number }
type Summary = { subtotal:number; missingIds:string[]; total:number|null; saving:number|null }
type Suggestion = { visit:Visit; leaveBy:number; availableMin:number; why:string }
type Filter = { district?:string; purpose?:string; timeBand?:string; reason?:string }
type Row = { district:string; people:number; affected:number; monthlyCount:number; unknownCount:number }
~~~

以下の関数名と引数を統一し、型と関数をすべてexportする。
~~~ts
// src/engine/index.ts
simulate(data:Bundle, outing:Outing, limits:Limits, extraMin?:number): Result
estimate(outings:Outing[], results:Result[], input:CostInput): Summary
recommend(data:Bundle, outing:Outing, result:Result, limits:Limits, tags:string[], budget:number): Suggestion[]
aggregate(samples:Sample[], filter:Filter): Row[]
~~~

- 標準の配置は public/data/bundle.json、routes.geojson、districts.geojson。経路はgeometryId、地区はdistrictで対応付ける。元データはdata/raw/に置きGit対象外。共通fixtureはsrc/fixtures/に置き、実データの読み込み失敗時に黙って切り替えない。
- Appはデータを1回読み込んで Home に渡す。uiは Home({data}:{data:Bundle})、mapは RouteMap({data,result}:{data:Bundle;result:Result}) と DistrictDashboard({data}:{data:Bundle}) を各ディレクトリから名前付きexport。engineの未接続時は未接続と表示。fixtureの期待値を本番判定にハードコードしない。
- Pathは片道の乗車候補。ridesは1〜2本、walkMは乗車前・乗換時・下車後の順で要素数はrides.length+1。停留所もpointsに含める。各Rideのfrom/toは停留所ID。VisitのpointIdは立ち寄り施設、fromPointは用事の場所、toStopは復路の乗車停留所。到着・出発地点の間の徒歩を含める。純徒歩経路は今回の検索対象外。
- 1件のOutingは一つの代表日と月間回数。複数曜日は行を分け、各行の回数を入力。週換算は週回数×52÷12、表示のみ丸める。時刻欄と曜日表示を同期し、未収録日は選択肢から外すか判定不能にする。

## 5. データ加工と判定の要件

### data担当

1. 山形市と対象バス事業者の公開GTFSを調べ、利用条件・対象期間・入手元・取得日を記録する。事業者間のID衝突を防ぐ。stops、trips、routes、stop_times、calendar、calendar_datesを使用し、例外日の追加と運休を反映する。日付限定のフィードも扱う。
2. 徒歩はOpenStreetMapの歩行可能な道を用いた経路で計測。必要ならOTPで前計算。施設入口と乗降方向を確認する。直線距離しか取れないときは実測扱いしない。経路形状がないときは停留所のみを描き、推測線を道路に見せない。
3. まず片道直通の1往復と、その後の帰り便を実データで通す。次に乗換1回までを追加。行きだけでなく遅い復路も保存し、待ち時間・歩行速度の変更で再判定できるようにする。取り込めなかった路線や候補の打ち切りはcoverageに記録する。
4. 運賃は区間・乗継を確認できる場合だけ収録。予約条件や開催日、料金も出典で確認。既に終了したイベントを今後の催しとして紹介しない。利用条件が不明なら再配布しない。
5. npm run validate:data で参照ID、時刻順、日付、座標、欠損、重複、ファイル容量を確認。代表例の運行日・停留所・便・時刻・運賃・出典とアプリ結果の照合表を残す。公開時に架空世帯は常に別ラベルを表示する。

### engine担当

- 初期値は秒速0.8m、片道徒歩合計500m、待ち30分、乗換1回まで。本人が変更可能。徒歩分は区間ごとに ceil(距離÷歩行速度÷60)。負数・非有限値・速度0・不整合な入力を拒否する。
- 同日・同方向の全候補で徒歩上限、接続時間、乗換回数を確認。往路は施設到着が希望時刻以前。予約なら予約時刻、自由な買い物なら実到着から滞在時間とextraMinを足す。復路は用事終了から停留所までの徒歩を加え、乗車できる便だけを考える。待ち上限は復路初乗りと各乗換の待ちに適用。予約までの早着時間は別表示する。
- 往復の組を評価し、条件内で予約不要の候補を優先。次に帰宅が早い、徒歩が短い順。帰りが上限超過なら次の便も保持し、理由と超過量を表示する。帰りがない場合も往路結果を保持。予約必要はconditional、予約条件不明は確定させない。
- データ範囲内で往路が成立しなければoutbound_hard、復路だけ不成立ならreturn_hard。結論に必要なデータ不足時はunknown。対象外交通を明記し、検索障害はerrorとして再試行を出す。運賃欠損は経路判定に影響させない。
- 費用は残存車費＋各往復運賃×月間回数−確認済み割引。割引は対象支出を超えない。対象制度を検証できるまで初期値0、任意の入力は本人の仮定と明示。通院帰りのタクシーは復路バスを置換し、片道の手入力額を用いる。未解決の移動や価格不明はmissingIdsに入れ、総額・差額はnull。診察延長は別シナリオとして計算し二重計上しない。
- 推薦は用事終了から同じ帰り便までの間。停留所への戻り徒歩と余裕15分を引き、往復の追加徒歩を含む復路合計、営業時間、固定イベント全時間、最低滞在、予算を確認。元の施設→停留所の徒歩を二重加算しない。参加条件不明は要確認。希望タグ一致数、徒歩負担、料金の順に最大3件。趣味未入力なら場所のみ提案可。残り時間が足りなければ無理に出さない。
- 地区別の分母は地区・目的・時間帯で絞ったユニーク人数。原因フィルターは分子だけに適用。月間回数と人数を別に計算。reasonにはok、unknown、no_return、walk_limit、wait_limit、no_outboundなどを用い、unknownは別集計。分母0では割合を表示しない。

## 6. 画面設計

- 最初の画面に「山形市・体験版」「サンプルで試す」「自分で条件を選ぶ」。実住所入力やアカウントは不要。対象交通と代表日の試算であることを示す。
- 入力は1件から。地点、日付、希望時刻、滞在、回数、重要度、歩行条件を編集・追加・削除。通院90分、買い物45分を変更可能な初期値とする。
- 結果は月何回往復できるかと、続けたい外出の課題を最上部に並べる。詳細に出発・到着・帰宅、停留所、行き帰りの徒歩、待ち、費用、判定理由、対象外路線を表示。数字・文字・記号を併用し、色だけで伝えない。
- 「診察が30分延びたら」「帰りだけタクシー」「車を家族が使い続ける」を切り替え、元の結果へ戻せる。車の維持費は税、保険、整備、燃料、駐車場、積立を月額化。家族の送迎は要相談とする。
- 「近くで過ごせる場所を見る」は任意。何時までに出ればよいか、歩く距離、予算、予約条件、情報元を表示する。提案を閉じても判定を変えない。
- 「自治体向けデモ」は別画面。架空データと常時明記し、個別の自宅や通院先を載せない。地図が使えなくても表と経路の時系列で情報を読めるようにする。
- 画面幅375pxとPCで確認。本文18px程度、操作領域44px以上を目安に、ラベル、フォーカス、キーボード操作、読込み中・空・エラー状態を用意。「相談を終了」でメモリ上の入力、結果、選択を消去する。

## 7. セキュリティとコストの必須条件

- フォームの値、座標、通院先、趣味、家計をサーバー、URL、ログ、分析SDK、localStorage、共有リンクに送出・保存しない。個人の入力はブラウザのメモリ内だけで処理。公開ファイル・Git履歴・スクリーンショットに実利用者情報を入れない。
- 地図は同一オリジンで配信する地域の公開データを使う。外部ジオコーダ、タイルの一括取得、外部フォント、外部解析を使わない。OSMの出典とライセンスを地図上に常時表示し、各データの再配布条件を確認する。Web配信事業者に通常のアクセス通信が発生することは明示する。
- 公開JSONやVITE_変数に秘密鍵を置かない。CSVや施設名を信頼せず文字列として描画し、生HTMLの挿入を避ける。出典URLはhttpsのみ許容。外部リンクでは参照元送信を抑える。
- public/_headers でCSP、Referrer-Policy、X-Content-Type-Options、Permissions-Policyを設定。connect-srcは原則self、地図に必要なworker等だけ例外を検証する。HTTPS本番で地図・読込み・リセットを再確認する。
- 審査員の実入力を集計しない。実集計は同意、最小化、少人数と差分からの再識別対策、削除・保管方針を整備するまで停止する。架空データと実測の混在に注意する。
- 1ファイル25MiB未満に収め、元のGTFS、PBF、経路グラフを配信しない。必要な地域・日付・列に絞る。無料枠を超える場合は範囲と容量を報告し、課金を自動で有効化しない。

## 8. 全担当が使うテスト例と合格条件

次は架空のfixture。実データモードにこの時刻を上書きしない。

| テスト | 期待結果 |
|---|---|
| 病院に9:45着、10:00予約、90分滞在、停留所まで240m、秒速0.8m | 11:30終了、11:35停留所着。11:50発なら待ち15分、往復可 |
| 上記で診察が30分延長、次便14:00 | 12:05停留所着、待ち115分、上限30分を85分超過。return_hard |
| 徒歩上限500m、待ち上限30分 | 500mと30分は可、501mと31分は条件超過。代替便があれば再評価 |
| 例外運休、最終便後、期限切れ、壊れたJSON | 運休便を選ばない。最終便後とデータ不足と読込障害を区別 |
| 買い物400円×8、通院600円×2、趣味500円×4 | 月14回、全てバスなら6,400円 |
| 通院復路300円を2回とも2,000円のタクシーに変更 | 月9,800円。現在32,000円なら22,200円減。残存車費24,000円なら1,800円増 |
| 運賃不明または移動案未定 | 小計だけを出し、節約額を確定しない |
| 待ち時間内の訪問と帰り便に間に合わない訪問 | 前者だけ推薦。元の待ち時間・判定は変わらない |
| 同一人物の複数外出、判定不能、回答者0人 | 人数を重複させない。判定不能を困難件数に加えず、0除算しない |

**公開合格条件**　実データによる往復と条件変更の結果を事業者資料と照合し、出典・検索日を表示する。fixtureの試験合格だけで実交通の正確性を主張しない。自治体デモとサンプル世帯は架空と表示する。新しい端末でログイン不要、スマホで操作可能、ブラウザの通信・保存領域・ログに入力が残らず、再読み込みと深い画面のURLでも壊れないことを確認する。

## 9. 起動・デプロイ・引き渡し

baseはリポジトリ直下から次のコマンドが動くようにし、Nodeの版、Pythonの版、依存関係、実データ再生成手順をREADMEに残す。既存のパッケージマネージャーがあれば同等のコマンドを記載する。

~~~sh
npm ci
npm run dev
npm run validate:data
npm run lint
npm run typecheck
npm test
npm run build
npm run preview
~~~

- 初回だけbase担当が依存関係を導入しlockfileを共有する。validate:dataはビルド対象のJSONを検査。Pythonの大規模な再生成は別コマンドにする。
- Cloudflare PagesでGitHubリポジトリを連携。標準構成はルートがリポジトリ直下、ビルドは npm run build、出力は dist、本番ブランチはmain。既存設定と異なる場合は実際の値を記録する。PRごとのプレビューを確認し、マージ後は固定の本番URLを審査用にする。
- 外部公開の権限がない場合もビルド・ローカルプレビュー・手順作成までは完了する。権限の不足と残りの操作を具体的に報告し、架空URLを作らない。
- 3分デモは「サンプル読込 → 通院の往復 → 30分延長 → 帰りだけタクシー → 立ち寄り先 → 架空の地区別地図 → 相談終了」。各操作が何の判断に役立つかを一言添える。

## 10. 公式資料

[UDC2026](https://urbandata-challenge.jp/udc2026_entry) ／ [GTFSデータリポジトリ](https://gtfs-data.jp/) ／ [GTFS仕様](https://gtfs.org/getting-started/features/base/) ／ [山形市オープンデータ](https://www.city.yamagata-yamagata.lg.jp/opendata/1012887/index.html) ／ [OSM利用条件](https://www.openstreetmap.org/copyright) ／ [Pages制限](https://developers.cloudflare.com/pages/platform/limits/) ／ [PagesとGitHub連携](https://developers.cloudflare.com/pages/get-started/git-integration/)


