# 代表日と根拠

## 山形市の実在する直通バス

[山交バス GTFS](https://api.gtfs-data.jp/v2/organizations/yamakobus/feeds/YAMAKOBUS/files/feed.zip)（山形交通、配信元ジョルダン、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）。2026-12-23取得、feed_infoの対象期間は2026-10-31〜2027-04-29。元ZIPのSHA256は 78d65e6da91ebcdcb81d658535c8181b09d803181504e31b09f1c3f90b0e7d7c。

calendarとcalendar_datesで2026-12-24、2027-01-12、2027-02-16の対象便を抽出。stop_timesの乗降可否・発着、stopsのzone_id、fare_rulesの区間とfare_attributesの普通運賃を照合。各日で次の件数が得られる。価格は大人片道。

| 区間 | 往路 / 復路 | 円 |
|---|---|---:|
| みはらしの丘小学校前 → 山形駅西口 | 4 / 5 | 540 |
| 山形駅前 → 県立中央病院 | 18 / 18 | 420 |
| 山形駅西口 → イオン山形南店 | 5 / 4 | 350 |

例は12月24日C3の15:15発15:40着とS86の16:40発17:03着。停留所間のみを算出。walkMの0は自宅や館内で歩かないという意味ではない。停留所名で乗り場をまとめ、個別の乗り場IDはridesに保持。形状未収録のためGeoJSONは乗降地点のみ。架空世帯と架空ダイヤはテスト専用。

## 再生成

Python 3.12の標準ライブラリのみ。元ZIPはGit対象外。配信元が更新された場合はライセンス・期間・時刻とテストの期待値を照合し直す。

~~~powershell
New-Item -ItemType Directory -Force data/raw
Invoke-WebRequest -Uri https://api.gtfs-data.jp/v2/organizations/yamakobus/feeds/YAMAKOBUS/files/feed.zip -OutFile data/raw/bus.zip
python scripts/yamako.py data/raw/bus.zip
npm run validate:data
npm test
~~~

## 地域別機能

- [霞城セントラル](https://www.kajocentral.com/others/)の展望ロビーは7〜23時。[冬季点灯](https://www.kajocentral.com/霞城セントラル　ウィンターイルミネーション2026/)は2026/11/22〜2027/2/14の16〜23時。既知の施設でも、当日の点灯に間に合うかを示す。移動時間は利用者の設定値。見学10分・乗車余裕15分は本アプリの仮定。混雑や臨時休館の確認が必要。
- [前橋市のマイタク](https://www.city.maebashi.gunma.jp/soshiki/toshikeikakubu/kotsuseisaku/gyomu/5/2/sisaku/2941.html)は登録者向けの別試算。入力例の3,000円は市公式の計算例であり実際の経路運賃ではない。各利用日1乗車、全員同一残枠、月内かつ同一年度。割引は山形市に適用しない。

## 任意区間検索用の追加データ（2026年12月26日）

既存の体験版bundleとは別に public/data/search/ を追加。画面からは [接続例](docs/frontend-search.md) の loadSearch で取得する。Webサーバー上でのPython実行、APIキー、個人の検索履歴保存は不要。

- transit.json は[山交バス](https://api.gtfs-data.jp/v2/organizations/yamakobus/feeds/YAMAKOBUS/files/feed.zip)（山形交通・ジョルダン、2026/10/31〜2027/4/29）と[山形市営バス](https://api.gtfs-data.jp/v2/organizations/yamagata-yamagatacity/feeds/YamagataCity/files/feed.zip)（山形市、2026/9/2〜2027/3/31）を[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)で取得し、IDの名前空間化、時刻の分換算と運賃・運行カレンダーの索引化を実施。各元ZIPのSHA256はJSON内に記録。市外を含む両フィードの全141路線ID・1,659停留所ID・1,168便IDが対象。同名乗り場、曜日違いを含む。山形市の全事業者やリアルタイム運休の網羅を意味しない。運賃は区間普通運賃のみ。予約条件や利用資格は各事業者に要確認。
- facilities.json の地物・道路は [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)、[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)。同ファイルは同ライセンスで配布し、GTFS停留所の参照元は上記。Overpass APIで山形市行政境界（relation 4137051）内の11分類を取得。名称のない地物も含み、施設数はOSM要素単位。日時はJSONのtimestamp、roadsTimestampにUTCで記録。
- 道路上の移動距離は山形付近の平面近似。建物の代表点・停留所と最寄り道路ノード（120m以内）を直線でつなぎ、徒歩禁止等を除いた道路上をダイクストラ法で方向別に2kmまで探索。推計距離には両端の接続分も含む。施設の実入口、障害物、段差、歩道、積雪、通行可否は未検証。地図上の任意座標は直線距離のみ。無理なく歩けることを保証しない。

### 更新手順

Python 3.12標準ライブラリ。リポジトリ直下で python scripts/build_search.py --fetch を実行。手元に data/raw/bus.zip、city.zip、osm.json、roads.json があれば --fetch を省略する。配布元の利用条件、取得日、本文書の件数、期間とダイヤに依存するテスト例を確認し、npm test と npm run build で検証。生データはコミットしない。固定例の再生成スクリプト scripts/yamako.py とは別工程。
