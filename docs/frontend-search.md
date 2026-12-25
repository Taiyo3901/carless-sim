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
- direct の from/to は乗り場IDの配列。between は配列に加えて施設IDの文字列を受けます。経路は result.paths、乗り場は path.rides[0].from/to を api.stops から検索。path.fare は片道円、null は不明。api.feeds に publisher、label、url、license、start、end があります。
- status は ok、no_direct（指定条件で直通なし）、partial（対象外の事業者あり。結果併記）、out_of_range、invalid。between は missingAccess が true なら徒歩候補なしを優先表示。乗換や別の交通手段は未検索です。
- 時刻は日本の運行日の0時からの分数。24時以降も維持。departAfter と arriveBy は**バスの乗降時刻**。徒歩時間は別途 path.walkM の各要素を Math.ceil(m / (60 * speedMps)) で分に直し、乗車に間に合うか、目的地到着が希望時刻以内かを確認します。between の maxWalkM は片道の両端合計で0〜2000m。既存の simulate は停留所IDと施設IDを自動変換しないため検索結果を旧bundleに直接混ぜないでください。
- role は出発施設なら board、目的施設なら alight。nearestStops は既定で5件、2000m以内。道路距離推計のある順に表示し、推計なしは直線距離順で後に並びます。任意座標は直線距離のみ。walkM が null の場合に徒歩可能と確定しないでください。現在地や地図クリックからの歩行ルート描画、バリアフリー判定には未対応です。
- 施設hoursはOSMの生文字列。営業時間や予約状況を確定できません。地図の座標順は [lng,lat] です。参照実装は tests/data/search.test.ts にあります。
