# フロントエンド担当への依頼文（この節をそのまま共有）

山形のバス検索を、現在の3区間固定の画面から、停留所名・施設名・地図上の地点を選べる画面に変更してください。feature/transit-search を取り込んでからUI用の別ブランチを作成し、src/ui、src/map を中心に作業してください。現在の前橋市マイタクと山形市の体験例は残し、検索画面を追加してください。

- 下の接続例どおり src/engine の loadSearch を一度だけ呼び、データ読み込み中・失敗・再試行を用意してください。別APIやGTFS解析、距離計算の再実装は不要です。
- 各地点で停留所・施設・地図の選択肢を用意してください。停留所は事業者、名前、乗り場で識別。近くの別乗り場を複数選択できるようにし、地理的に離れた同名停留所はまとめないでください。施設の名前が空ならカテゴリと位置で区別します。
- 日付、出発下限、到着上限、徒歩上限を選び、発着時刻・乗り場・運賃・徒歩の目安・要予約を表示してください。直通なし、対象期間外、徒歩情報不足、運賃不明を区別します。帰りは出発と到着を入れ替え、用事終了後に乗れる便を改めて検索してください。
- 地図と施設情報には「© OpenStreetMap contributors」と https://www.openstreetmap.org/copyright へのリンクを表示し、山交バス・山形市のデータ提供元とCC BY 4.0、加工した旨も掲載してください。検索内容はブラウザのメモリだけで扱い、URL・ログ・外部地図サービスに送りません。
- 下記の検証例とスマホ幅375pxで確認して、npm run lint、npm test、npm run buildを通してください。既存の判定処理や型を無断で変更せず、接続上の不足があれば具体的な入出力例を共有してください。

## 接続例（src/uiから）

~~~ts
import {loadSearch, categories} from '../engine'

// アプリ初期化時か検索画面の初回表示時に1回だけ。失敗時は再取得する。
const api = await loadSearch()
const stops = api.searchStops('山形駅')
const hospitals = api.searchFacilities('県立', 'hospital')
const choices = Object.entries(categories)
const hospital = hospitals.find(x => x.name === '山形県立中央病院')!
const near = api.nearestStops(hospital.id, {
  role: 'alight', limit: 5, maxMeters: 800, walkOnly: true
})
const mapCandidates = api.nearestStops({lat:38.249, lng:140.329})
const q = {
  date:'2027-01-12',
  from:['bus:S060100037100100'],
  to:['bus:S060100034000100','bus:S060100034000200']
}
const outward = api.direct({...q,departAfter:915,arriveBy:940})
const back = api.direct({...q,from:q.to,to:q.from,departAfter:955})
const toHospital = api.between({
  date:q.date, from:['bus:S060100009000300'], to:hospital.id, maxWalkM:800
})
~~~

## 結果の扱い

- 代表例は「みはらしの丘小学校前」15:15 → 「山形駅西口」15:40。用事終了15:55なら帰りは16:40 → 17:03。到着は3番、帰りは1番乗り場。朝の確認例は「山形駅前」市営バス city:1_01 → city:40_01（さわやか広場公園前）7:05 → 7:09、160円。2027-01-01はこの便が運休。
- direct の from/to は乗り場IDの配列。between は配列に加えて施設IDの文字列を受けます。経路は result.paths、乗り場は 各 ride の from/to を api.stops から検索。path.fare は片道円、null は不明。api.feeds に publisher、label、url、license、start、end があります。
- status は ok、no_direct（指定条件で直通なし）、partial（対象外の事業者あり。結果併記）、out_of_range、invalid。between は missingAccess が true なら徒歩候補なしを優先表示。maxTransfers:1 で直通と乗換1回を検索します。該当なしは no_route。省略時は直通限定です。
- 時刻は日本の運行日の0時からの分数。24時以降も維持。departAfter と arriveBy は**バスの乗降時刻**。徒歩時間は別途 path.walkM の各要素を Math.ceil(m / (60 * speedMps)) で分に直し、乗車に間に合うか、目的地到着が希望時刻以内かを確認します。between の maxWalkM は片道の両端合計で0〜2000m。既存の simulate は停留所IDと施設IDを自動変換しないため検索結果を旧bundleに直接混ぜないでください。
- role は出発施設なら board、目的施設なら alight。nearestStops は既定で5件、2000m以内。道路距離推計のある順に表示し、推計なしは直線距離順で後に並びます。任意座標は直線距離のみ。walkM が null の場合に徒歩可能と確定しないでください。現在地や地図クリックからの歩行ルート描画、バリアフリー判定には未対応です。
- 施設hoursはOSMの生文字列。営業時間や予約状況を確定できません。地図の座標順は [lng,lat] です。参照実装は tests/data/search.test.ts にあります。

## 複数外出と月額比較の接続（画面担当向け）

1件ずつ選択結果を Plan[] に追加し、以下の呼び出しでまとめて再計算してください。氏名や住所は不要です。通院延長時は同じ行の extraMin を変更し、元の回数に重ねて加算しないでください。

~~~ts
import {loadSearch, lifeReport, monthlyVehicleCost, type Plan} from '../engine'

const api = await loadSearch()
const plans: Plan[] = [{
  id:'station', purpose:'駅での用事', important:true, monthlyCount:2,
  from:['bus:S060100037100100'],
  to:['bus:S060100034000100','bus:S060100034000200'],
  date:'2027-01-12', arriveBy:940, fixedStart:true, stayMin:45, extraMin:0
}]
const car = monthlyVehicleCost({
  annualTax:36000, annualInsurance:60000, annualMaintenance:24000,
  inspectionCost:96000, inspectionIntervalMonths:24,
  monthlyParking:5000, monthlyFuel:6000, monthlyReplacementReserve:7000
})
const report = lifeReport(api,plans,
  {speedMps:0.8,maxWalkM:500,maxWaitMin:30,maxTransfers:0},
  {current:car.total, retained:0, taxiOneWay:2000, taxiReturnIds:[], discount:0})
~~~

- 数値は操作例。費用はユーザーが入力した仮定として扱い、積立を除く場合は car.cash、含める場合は car.total を使用。車を家族が使う場合は残存費用を retained に設定。比較対象は登録分だけと明示します。
- from / to は施設IDなら文字列、停留所なら乗り場IDの配列。時刻は0時からの分数。固定予約は fixedStart:true、到着後すぐ用事を始める場合は false。曜日ごとに一意のIDを付け、各予定の月間回数を使います。無効な回数や重複ID等の RangeError は入力欄で案内してください。
- summary と counts を一緒に出し、importantIds にある行を優先表示。条件付き・データ不足・検索失敗は「行けない」に合算しません。entries 内の result.rides ではなく result.outbound?.rides と result.inbound?.rides で乗り場を引いてください。unavailable は対象期間外の事業者IDです。
- outboundMin / inboundMin は徒歩込みの片道分数、awayMin は用事と待ちを含む外出全体。帰りが難しい場合の便は参考候補です。乗換時は rides を順に表示し、walkM[1] が乗換徒歩距離です。
- costs が null なら家計未入力、costs.total が null なら subtotal と missingIds のみを表示し、節約額は出しません。帰りをタクシーにした予定のIDは taxiReturnIds に指定します。extraTaxiRides は黒字から追加で払える片道回数の目安で、家族の送迎や配車の確約ではありません。
