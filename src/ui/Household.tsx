import { useState, useMemo, useEffect, useRef } from "react";
import {
  loadSearch,
  lifeReport,
  monthlyVehicleCost,
  estimate,
} from "../engine";
import {
  locations,
  examples,
  resolvePlans,
  standard,
  demoRows,
  type Draft,
  type Api,
} from "../engine/household";
import type { Path } from "../contracts";
import "./household.css";

const clock = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") +
  ":" +
  String(m % 60).padStart(2, "0");
const yen = (n: number | null) =>
  n == null ? "未算定" : n.toLocaleString() + "円";
const status = {
  ok: "往復可能",
  conditional: "予約条件を確認",
  return_hard: "帰りが困難",
  outbound_hard: "行きが困難",
  unknown: "データ不足",
  error: "条件を確認",
};
function Place({
  title,
  places,
  value,
  onChange,
}: {
  title: string;
  places: ReturnType<typeof locations>;
  value: string;
  onChange: (v: string) => void;
}) {
  const [q, set] = useState("");
  const match = [...places].filter(([, x]) =>
    x.label.normalize("NFKC").includes(q.trim().normalize("NFKC")),
  );
  return (
    <div>
      <label>
        {title}
        {value ? (
          <button
            className="choice"
            onClick={() => {
              set("");
              onChange("");
            }}
          >
            {places.get(value)?.name} 変更
          </button>
        ) : (
          <input
            autoComplete="off"
            type="search"
            placeholder="停留所名・施設名で絞る"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
        )}
      </label>
      {value ? (
        <small>{places.get(value)?.label.split(" · ")[1]}</small>
      ) : (
        <div className="matches">
          {match.slice(0, 60).map(([id, x]) => (
            <button key={id} onClick={() => onChange(id)}>
              {x.label}
            </button>
          ))}
          {match.length > 60 && <p>先頭60件です。名前を絞ってください。</p>}
          {!match.length && "候補がありません"}
        </div>
      )}
    </div>
  );
}
function Leg({
  p,
  api,
  min,
  title,
  speed,
}: {
  p: Path | null;
  api: Api;
  min: number | null;
  title: string;
  speed: number;
}) {
  if (!p) return <p>{title}の候補なし</p>;
  function stop(id: string) {
    const s = api.stops.find((x) => x.id === id)!;
    return s.name + (s.platform ? "（" + s.platform + "）" : "");
  }
  return (
    <article>
      <div className="leg">
        <b>{title}</b>
        {min}分<span>{yen(p.fare)}</span>
      </div>
      {p.rides.map((r, i) => (
        <div key={i}>
          {i > 0 && (
            <p>
              乗換徒歩 {p.walkM[i]}m・乗車までの待ち{" "}
              {r.dep -
                p.rides[i - 1].arr -
                Math.ceil(p.walkM[i] / (60 * speed))}
              分
            </p>
          )}
          {i === 0 && p.walkM[0] > 0 && <p>乗り場まで徒歩 {p.walkM[0]}m</p>}
          <div className="stop">
            <strong>{clock(r.dep)}</strong>
            <i />
            {stop(r.from)}
          </div>
          <div className="line">
            {api.feeds.find((f) => f.id === r.sourceId)?.label} {r.line}
          </div>
          <div className="stop">
            <strong>{clock(r.arr)}</strong>
            <i />
            {stop(r.to)}
          </div>
        </div>
      ))}
      {!!p.walkM.at(-1) && <p>降車後 徒歩 {p.walkM.at(-1)}m</p>}
    </article>
  );
}
const car = {
  annualTax: 36000,
  annualInsurance: 60000,
  annualMaintenance: 24000,
  inspectionCost: 96000,
  inspectionIntervalMonths: 24,
  monthlyParking: 5000,
  monthlyFuel: 6000,
  monthlyReplacementReserve: 7000,
  retained: 0,
  taxiOneWay: 2000,
  discount: 0,
};
const labels = {
  annualTax: "自動車税（年）",
  annualInsurance: "保険料（年）",
  annualMaintenance: "整備費（年）",
  inspectionCost: "車検費（1回）",
  inspectionIntervalMonths: "車検間隔（月数）",
  monthlyParking: "駐車場（月）",
  monthlyFuel: "燃料費（月）",
  monthlyReplacementReserve: "買替積立（月）",
  retained: "家族が使い続ける車の費用（月）",
  taxiOneWay: "タクシー（片道）",
  discount: "適用できる割引（月）",
};
function Report({
  api,
  plans,
  limits,
  rows,
  places,
  money,
  set,
}: {
  money: typeof car;
  set: (v: typeof car) => void;
  api: Api;
  plans: ReturnType<typeof resolvePlans>;
  limits: typeof standard;
  rows: Draft[];
  places: ReturnType<typeof locations>;
}) {
  const r = useMemo(() => lifeReport(api, plans, limits), [api, plans, limits]);

  const valid =
    Object.values(money).every(
      (n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000000,
    ) && money.inspectionIntervalMonths > 0;
  const vehicle = valid ? monthlyVehicleCost(money) : null;
  const costs =
    vehicle &&
    estimate(
      plans.map((p) => ({ ...p, from: String(p.from), to: String(p.to) })),
      r.entries.map((x) => x.result),
      {
        ...money,
        current: vehicle.total,
        taxiReturnIds: rows.filter((x) => x.taxi).map((x) => x.id),
      },
    );
  const name = (i: number) =>
    rows[i].purpose + " · " + places.get(rows[i].to)?.name;
  return (
    <div className="results">
      <section className="status" aria-live="polite">
        <h2>{r.summary}</h2>
        <p>
          行きが困難 {r.counts.outbound_hard}回 帰りが困難{" "}
          {r.counts.return_hard}回 条件付き {r.counts.conditional}回
        </p>
        {r.importantIds.length > 0 && (
          <strong>
            大切な外出の要確認項目
            {rows
              .map((x, i) => (r.importantIds.includes(x.id) ? name(i) : ""))
              .filter(Boolean)
              .join("、")}
          </strong>
        )}
      </section>
      <section className="budget">
        <h2>月の費用比較</h2>
        {vehicle && costs ? (
          <>
            <div className="duo">
              <p>
                現在の車<strong>{yen(vehicle.total)}</strong>
              </p>
              <p>
                返納後の移動<strong>{yen(costs.total)}</strong>
              </p>
            </div>
            <p className="amount">
              {costs.saving === null
                ? "判明分 " +
                  yen(costs.subtotal) +
                  "。未算定の外出があるため差額は保留"
                : costs.saving === 0
                  ? "同額です"
                  : "返納後は月 " +
                    yen(Math.abs(costs.saving)) +
                    (costs.saving > 0 ? " 減少" : " 増加")}
            </p>
            <small>
              現在の支出 {yen(vehicle.cash)} ＋ 積立 {yen(vehicle.reserve)}
              。登録した外出のみの概算です。予約条件やタクシーの手配は別途ご確認ください。
            </small>
          </>
        ) : (
          <p role="alert">
            金額は0以上の整数、車検間隔は1か月以上で入力してください。
          </p>
        )}
        <details>
          <summary>車の維持費・返納後の条件を変更</summary>
          初期値は架空の例です。金額は円単位で入力してください。
          <div className="duo">
            {(Object.keys(labels) as (keyof typeof money)[]).map((k) => (
              <label key={k}>
                {labels[k]}
                <input
                  autoComplete="off"
                  type="number"
                  min={k === "inspectionIntervalMonths" ? 1 : 0}
                  value={Number.isNaN(money[k]) ? "" : money[k]}
                  onChange={(e) =>
                    set({ ...money, [k]: e.target.valueAsNumber })
                  }
                />
              </label>
            ))}
          </div>
        </details>
      </section>
      {r.entries.map(
        (
          { plan, result: x, outboundMin, inboundMin, awayMin, unavailable },
          i,
        ) => (
          <section className="journey" key={plan.id}>
            <div className={x.status === "ok" ? "status" : "status warn"}>
              <h2>
                {i + 1}. {name(i)} 月{plan.monthlyCount}回
              </h2>
              <strong>{status[x.status]}</strong> {x.reason}
              <p>
                {plan.date} {places.get(rows[i].from)?.name}発
              </p>
              {x.leave != null && (
                <p>
                  バス利用時の出発 {clock(x.leave)}
                  {x.home != null &&
                    " ・帰着 " + clock(x.home) + "（外出 " + awayMin + "分）"}
                </p>
              )}
              {unavailable.length > 0 && <p>期間外 {unavailable.join("、")}</p>}
              <p>
                {rows[i].taxi ? "帰りタクシーで試算" : "往復バス"} 月額{" "}
                {yen(
                  !costs || costs.missingIds.includes(plan.id)
                    ? null
                    : plan.monthlyCount *
                        (rows[i].taxi
                          ? x.outbound!.fare! + money.taxiOneWay
                          : x.fare!),
                )}
                （割引前）
              </p>
            </div>
            <Leg
              title="行き"
              api={api}
              p={x.outbound}
              min={outboundMin}
              speed={limits.speedMps}
            />
            {x.finish !== null && (
              <div className="pause">
                用事終了 {clock(x.finish)}
                {x.waitMin !== null && " ・帰りの待ち " + x.waitMin + "分"}
              </div>
            )}
            <Leg
              title={
                rows[i].taxi || x.status === "return_hard"
                  ? "帰り（参考）"
                  : "帰り"
              }
              api={api}
              p={x.inbound}
              min={inboundMin}
              speed={limits.speedMps}
            />
          </section>
        ),
      )}
    </div>
  );
}

function Household({ api }: { api: Api }) {
  const places = useMemo(() => locations(api), [api]);
  const [rows, set] = useState<Draft[]>(examples);
  const [limits, change] = useState(standard);
  const next = useRef(3);
  const valid =
    rows.length > 0 &&
    rows.every(
      (x) =>
        x.from &&
        x.to &&
        x.from !== x.to &&
        x.date &&
        Number.isInteger(x.arriveBy) &&
        Number.isInteger(x.monthlyCount) &&
        x.monthlyCount >= 1 &&
        x.monthlyCount <= 100 &&
        Number.isInteger(x.stayMin) &&
        x.stayMin >= 0 &&
        x.stayMin <= 1440,
    );
  const plans = useMemo(
    () => (valid ? resolvePlans(places, rows) : []),
    [valid, places, rows],
  );
  const blank = () => ({
    ...examples[0],
    id: String(next.current++),
    from: "",
    to: "",
    monthlyCount: 1,
  });
  const [money, setMoney] = useState(car);
  return (
    <div className="living">
      <section className="intro">
        <h2>山形市・体験版 いつもの外出をまとめて確認</h2>
        <p>
          初期値は架空の例です。返納を考える材料としてお使いください。入力は端末内で計算し、保存・送信しません。
        </p>
        <div className="actions">
          <button
            onClick={() => {
              set(examples);
              setMoney(car);
              change(standard);
            }}
          >
            サンプルで試す
          </button>
          <button
            onClick={() => {
              set([blank()]);
              setMoney(car);
              change(standard);
            }}
          >
            自分で条件を選ぶ
          </button>
        </div>
        <details>
          <summary>
            移動条件 秒速{limits.speedMps}m・徒歩{limits.maxWalkM}m・待ち
            {limits.maxWaitMin}分・
            {limits.maxTransfers ? "乗換1回まで" : "直通のみ"}
          </summary>
          <div className="duo">
            {(
              [
                ["speedMps", "歩く速さ（秒速m）", [0.4, 0.6, 0.8, 1, 1.2]],
                [
                  "maxWalkM",
                  "片道の徒歩上限（m）",
                  [0, 100, 300, 500, 800, 1000],
                ],
                [
                  "maxWaitMin",
                  "待ち時間の上限（分）",
                  [10, 15, 30, 45, 60, 90, 120],
                ],
                ["maxTransfers", "乗換回数の上限", [0, 1]],
              ] as const
            ).map(([k, title, options]) => (
              <label key={k}>
                {title}
                <select
                  value={limits[k]}
                  onChange={(e) => change({ ...limits, [k]: +e.target.value })}
                >
                  {options.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <small>
            待ち時間の上限は帰りと乗換ごとに適用。乗換は徒歩後に3分以上の余裕を確保します。停留所を選ぶと自宅までの徒歩は含みません。同名で同じ事業者の近接乗り場をまとめています。施設の徒歩は道路データからの推計です。
          </small>
        </details>
        <button
          className="jump"
          onClick={() => document.getElementById("report")?.focus()}
        >
          往復と費用の結果を見る ↓
        </button>
      </section>
      <div className="layout">
        <div>
          {rows.map((x, i) => {
            const update = (patch: Partial<Draft>) =>
              set(rows.map((v) => (v === x ? { ...v, ...patch } : v)));
            return (
              <section key={x.id} className="edit">
                <div className="actions">
                  <h2>外出 {i + 1}</h2>
                  <button onClick={() => set(rows.filter((v) => v !== x))}>
                    削除
                  </button>
                </div>
                <Place
                  title="出発地"
                  places={places}
                  value={x.from}
                  onChange={(from) => update({ from })}
                />
                <Place
                  title="目的地"
                  places={places}
                  value={x.to}
                  onChange={(to) => update({ to })}
                />
                <div className="duo">
                  <label>
                    目的
                    <select
                      value={x.purpose}
                      onChange={(e) =>
                        update({
                          purpose: e.target.value,
                          stayMin: e.target.value === "通院" ? 90 : 45,
                        })
                      }
                    >
                      {["通院", "買い物", "交流", "通勤", "その他"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    月の回数
                    <input
                      autoComplete="off"
                      type="number"
                      min="1"
                      max="100"
                      value={x.monthlyCount || ""}
                      onChange={(e) =>
                        update({ monthlyCount: +e.target.value })
                      }
                    />
                  </label>
                </div>
                <label>
                  利用日（代表日）
                  <input
                    autoComplete="off"
                    type="date"
                    value={x.date}
                    onChange={(e) => update({ date: e.target.value })}
                  />
                </label>
                <div className="duo">
                  <label>
                    到着期限
                    <input
                      autoComplete="off"
                      type="time"
                      value={
                        Number.isFinite(x.arriveBy) ? clock(x.arriveBy) : ""
                      }
                      onChange={(e) =>
                        update({ arriveBy: e.target.valueAsNumber / 60000 })
                      }
                    />
                  </label>
                  <label>
                    滞在（分）
                    <input
                      autoComplete="off"
                      type="number"
                      min="0"
                      max="1440"
                      value={Number.isNaN(x.stayMin) ? "" : x.stayMin}
                      onChange={(e) =>
                        update({ stayMin: e.target.valueAsNumber })
                      }
                    />
                  </label>
                </div>
                {(["important", "fixedStart", "extraMin", "taxi"] as const).map(
                  (k, j) => (
                    <label key={k} className="check">
                      <input
                        autoComplete="off"
                        type="checkbox"
                        checked={!!x[k]}
                        onChange={(e) =>
                          update({
                            [k]:
                              k === "extraMin"
                                ? e.target.checked
                                  ? 30
                                  : 0
                                : e.target.checked,
                          })
                        }
                      />
                      {
                        [
                          "大切な外出",
                          "到着期限から用事を開始",
                          "用事が30分延長",
                          "帰りだけタクシーで試算",
                        ][j]
                      }
                    </label>
                  ),
                )}
                <button
                  className="jump"
                  onClick={() => document.getElementById("report")?.focus()}
                >
                  まとめて結果を見る ↓
                </button>
              </section>
            );
          })}
          <button
            className="add"
            onClick={() =>
              set([...rows, { ...blank(), from: rows[0]?.from ?? "" }])
            }
          >
            ＋ 外出を追加
          </button>
        </div>
        <div id="report" tabIndex={-1}>
          {valid ? (
            <Report
              api={api}
              places={places}
              plans={plans}
              rows={rows}
              limits={limits}
              money={money}
              set={setMoney}
            />
          ) : (
            <section role="status">
              外出を1件以上登録し、異なる出発地と目的地、日付、時刻、滞在時間（0〜1440分）、月の回数（1〜100回）を確認してください。
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
function District({ api }: { api: Api }) {
  const all = useMemo(() => demoRows(api), [api]);
  const [filter, set] = useState("");
  const rows = all.filter((x) => !filter || x.purpose === filter);
  const csv = [
    "町丁目,目的,希望到着,困難な区間,人数,月間回数",
    ...rows.map((x) =>
      [
        x.district,
        x.purpose,
        x.timeBand,
        x.reason === "return_hard" ? "帰り" : "行き",
        x.affected,
        x.monthlyCount,
      ].join(","),
    ),
  ].join("\r\n");
  return (
    <section className="district">
      <h2>町丁目別の移動課題（架空データ）</h2>
      <p>
        架空の世帯と町丁目を使った自治体向けデモです。個人の入力は含みません。2027年1月12日のバスで条件を満たせない外出を集計します。他の交通手段の有無は未確認です。
      </p>
      <label>
        目的で絞る
        <select value={filter} onChange={(e) => set(e.target.value)}>
          <option value="">すべて</option>
          <option>通院</option>
          <option>買い物</option>
        </select>
      </label>
      {rows.map((x) => (
        <article key={[x.district, x.purpose, x.timeBand, x.reason].join("-")}>
          <strong>
            {x.district} 月{x.monthlyCount}回
          </strong>
          <p>
            {x.purpose}・{x.timeBand}着{status[x.reason as keyof typeof status]}{" "}
            {x.affected}人
          </p>
          <progress
            max={Math.max(...all.map((r) => r.monthlyCount))}
            value={x.monthlyCount}
          />
        </article>
      ))}
      {!rows.length && <p>表示できる集計はありません。</p>}
      <small>
        徒歩500m、秒速0.8m、待ち30分、乗換1回まで。町丁目・目的・到着時間帯・困難な区間ごとに5人未満の組を非表示にし、判定不能と予約条件付きは除外。棒の長さは全体の最大月間回数に対する割合です。
      </small>
      <a
        download="架空データ_町丁目別.csv"
        href={
          "data:text/csv;charset=utf-8," + encodeURIComponent("\uFEFF" + csv)
        }
      >
        表示中の集計をCSVで保存（架空）
      </a>
    </section>
  );
}
export function Living({ district }: { district: boolean }) {
  const [api, set] = useState<Api | null>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    loadSearch()
      .then(set)
      .catch(() => fail(true));
  }, []);
  if (failed)
    return (
      <p role="alert">
        公開データを取得できません。
        <button onClick={() => location.reload()}>再読込</button>
      </p>
    );
  if (!api) return <p role="status">交通データを読み込んでいます…</p>;
  const now = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Tokyo",
  });
  return (
    <>
      <div hidden={district}>
        <Household api={api} />
      </div>
      {district && <District api={api} />}
      <footer>
        時刻表の有効期間（本日 {now}）
        {api.feeds.map((f) => (
          <p key={f.id}>
            <a
              href={f.url.startsWith("https://") ? f.url : undefined}
              target="_blank"
              rel="noreferrer"
            >
              {f.label}
            </a>{" "}
            {f.start} 〜 {f.end}{" "}
            {now > f.end
              ? "期限切れ"
              : now < f.start
                ? "適用前"
                : Date.parse(f.end) - Date.parse(now) <= 30 * 86400000
                  ? "更新時期です"
                  : ""}{" "}
            {f.license}
          </p>
        ))}
        © OpenStreetMap contributors（ODbL
        1.0）。運休速報は含みません。サイトの表示時は配信元への通常のアクセス通信があります。
      </footer>
    </>
  );
}
