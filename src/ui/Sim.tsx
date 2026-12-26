import { useState, type ReactNode } from "react";
import type { Bundle, Limits, Result } from "../contracts";
import { estimate } from "../engine";
import { kajo } from "../engine/regional";
import { TaxiSubsidy } from "./TaxiSubsidy";
import {
  alternatives,
  arrivals,
  blankRow,
  buses,
  carMonthly,
  clock,
  dataNotes,
  dates,
  DEFAULT_LIMITS,
  DEFAULT_STAY,
  EMPTY_CAR,
  evaluate,
  itinerary,
  KINDS,
  kindLabel,
  makeRow,
  pickArrival,
  placeGroup,
  PLACE_GROUPS,
  places,
  reachable,
  reasonText,
  sampleRows,
  SAMPLE_CAR,
  STAYS,
  secKey,
  secLabel,
  sections,
  splitSec,
  statusView,
  summarize,
  taxiRides,
  troubleView,
  toOuting,
  type Alt,
  type CarCost,
  type Trouble,
  type Kind,
  type Row,
  type Stop,
} from "./model";

const WALKS = [0, 100, 200, 240, 300, 400, 500, 600];
const MAX_ROWS = 6;

const yen = (n: number) => n.toLocaleString() + "円";
const amount = (v: string) => Math.max(0, Math.min(10_000_000, Number(v) || 0));

type Tab = "money" | "trips" | "settings";

function Icon({ tab }: { tab: Tab }) {
  const common = {
    width: 26,
    height: 26,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (tab === "money")
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 7.5 12 12l3.5-4.5M12 12v5M9 13h6M9 15.5h6" />
      </svg>
    );
  if (tab === "trips")
    return (
      <svg {...common}>
        <circle cx="6" cy="18" r="2" />
        <circle cx="18" cy="6" r="2" />
        <path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </svg>
  );
}

// チェック欄。どの行も、左端に同じ大きさの四角が縦一列に並ぶ。
function Check(props: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="chk">
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span className="box" aria-hidden="true">
        <svg viewBox="0 0 20 20" width="20" height="20">
          <path
            d="M4 10.5 8.2 14.5 16 5.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="square"
          />
        </svg>
      </span>
      <span className="txt">{props.children}</span>
    </label>
  );
}

// 往路・用件・復路を、路線図のように縦の線でつなぐ。
type PickCtx = {
  data: Bundle;
  row: Row;
  result: Result;
  limits: Limits;
  extra: number;
  onChange: (p: Partial<Row>) => void;
};

// 時刻を押したときに開く、前後の便の一覧。乗換案内アプリの「前の便・次の便」にならう。
function BusPicker({ ctx, which }: { ctx: PickCtx; which: "out" | "in" }) {
  const { data, row: r, result, limits, extra, onChange } = ctx;
  const [before, setBefore] = useState(0);
  const [after, setAfter] = useState(0);
  const [from, to] = splitSec(r.sec);
  const list =
    which === "out"
      ? buses(data, r.date, from, to)
      : buses(data, r.date, to, from);
  const key = which === "out" ? "pickOut" : "pickIn";
  const cur =
    r[key] ?? (which === "out" ? result.outbound?.id : result.inbound?.id);
  const at = Math.max(
    0,
    list.findIndex((b) => b.id === cur),
  );
  const lo = Math.max(0, at - 2 - before);
  const hi = Math.min(list.length, at + 3 + after);
  const rows = list.slice(lo, hi).map((b) => ({
    b,
    x: evaluate(data, { ...r, [key]: b.id }, limits, extra),
  }));
  const name = which === "out" ? "行き" : "帰り";
  return (
    <div className="picker" role="group" aria-label={`${name}の便を選ぶ`}>
      <p className="picker-title">{name}の便を選ぶ</p>
      {lo > 0 && (
        <button
          type="button"
          className="more"
          onClick={() => setBefore(before + 3)}
        >
          ▲ さらに前の便
        </button>
      )}
      <ul>
        {rows.map(({ b, x }) => {
          const v = statusView(x.status);
          const on = b.id === cur;
          return (
            <li key={b.id}>
              <button
                type="button"
                className="opt"
                aria-pressed={on}
                onClick={() => onChange({ [key]: b.id })}
              >
                <span className="opt-time">
                  {clock(b.dep)}発 → {clock(b.arr)}着
                </span>
                <span className="opt-line">
                  {b.line}／
                  {b.fare === null
                    ? "運賃不明"
                    : `運賃${b.fare.toLocaleString()}円`}
                </span>
                <span className={"chip " + v.tone}>
                  <span aria-hidden="true">{v.mark}</span> {v.label}
                  {which === "in" && x.waitMin !== null
                    ? `（待機${x.waitMin}分）`
                    : ""}
                </span>
                {on && <span className="now">選択中</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {hi < list.length && (
        <button
          type="button"
          className="more"
          onClick={() => setAfter(after + 3)}
        >
          ▼ さらに後の便
        </button>
      )}
      {r[key] && (
        <button
          type="button"
          className="more auto"
          onClick={() => onChange({ [key]: undefined })}
        >
          自動選択に戻す
        </button>
      )}
    </div>
  );
}

function Route({
  stops,
  picker,
  flag,
}: {
  stops: Stop[];
  picker?: PickCtx;
  flag?: string;
}) {
  const [open, setOpen] = useState<"out" | "in" | null>(null);
  const can = (s: Stop) => (picker && s.pick ? s.pick : null);
  return (
    <>
      <ol className="route">
        {stops.map((s, i) => {
          const pick = can(s);
          const link = i < stops.length - 1 ? s.link : "none";
          return (
            <li
              key={i}
              data-link={link}
              data-problem={s.problem && s.link === "wait" ? "y" : undefined}
              data-end={i === 0 || i === stops.length - 1 ? "y" : undefined}
            >
              {pick ? (
                <button
                  type="button"
                  className="timebtn"
                  aria-expanded={open === pick}
                  aria-label={`${clock(s.t)}発。押すと前後の便に変更`}
                  onClick={() => setOpen(open === pick ? null : pick)}
                >
                  <time>{clock(s.t)}</time>
                  <span aria-hidden="true">{open === pick ? "▲" : "▼"}</span>
                </button>
              ) : (
                <time>{clock(s.t)}</time>
              )}
              <span className="dot" aria-hidden="true" />
              <div>
                <strong>{s.title}</strong>
                {s.sub && <span>{s.sub}</span>}
                {flag && s.problem && s.link === "wait" && (
                  <span className="flag">▲ {flag}</span>
                )}
              </div>
              {pick && picker && open === pick && (
                <div className="picker-row">
                  <BusPicker ctx={picker} which={pick} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {picker && stops.some((s) => s.pick) && (
        <p className="note">枠で囲んだ時刻を押すと、前後の便に変更できます。</p>
      )}
    </>
  );
}

function Tips({ result }: { result: Result }) {
  const [open, setOpen] = useState(false);
  const [interest, setInterest] = useState("");
  const [walk, setWalk] = useState(10);
  if (result.inbound?.from !== "山形駅西口") return null;
  const tips = kajo(result, walk, interest);
  return (
    <div className="tips">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "閉じる" : "近隣スポットを表示（任意）"}
      </button>
      {open && (
        <div>
          <div className="grid">
            <label>
              関心
              <select
                value={interest}
                onChange={(e) => setInterest(e.target.value)}
              >
                <option value="">すべて</option>
                <option>季節</option>
                <option>景色</option>
              </select>
            </label>
            <label>
              停留所から館内まで（片道・仮定）
              <select
                value={walk}
                onChange={(e) => setWalk(Number(e.target.value))}
              >
                {[5, 10, 15, 20, 30].map((m) => (
                  <option key={m} value={m}>
                    {m}分
                  </option>
                ))}
              </select>
            </label>
          </div>
          {tips.map((x) => (
            <p key={x.id}>
              <strong>{x.title}</strong>
              <br />
              {clock(x.start)}から見学可、{clock(x.end)}までに停留所へ移動
            </p>
          ))}
          {!tips.length && <p>提案可能な時間帯なし</p>}
          <small>
            冬季点灯は2026/11/22〜2027/2/14の16〜23時。臨時休館は公式案内で確認してください。
          </small>
        </div>
      )}
    </div>
  );
}

// 困難の内容を、見出し・数値・棒グラフで示す。
function TroubleBox({ t }: { t: Trouble }) {
  const g = t.gauge;
  const scale = g ? Math.max(g.value, g.limit) * 1.15 : 1;
  return (
    <div className="trouble">
      <h4>{t.title}</h4>
      <p>{t.lead}</p>
      {g && (
        <div className="gauge">
          <div className="gauge-bar" aria-hidden="true">
            <i
              className="fill"
              style={{ width: `${(g.value / scale) * 100}%` }}
            />
            <i
              className="limit"
              style={{ left: `${(g.limit / scale) * 100}%` }}
            />
          </div>
          <p className="gauge-cap">
            <span>
              待機 <strong>{g.value}分</strong>
            </span>
            <span>
              上限 <strong>{g.limit}分</strong>
            </span>
            <span className="over">
              ▲ <strong>{g.value - g.limit}分</strong>超過
            </span>
          </p>
        </div>
      )}
    </div>
  );
}

// 代替案。再判定で成立した案だけを出し、押すと設定に反映する。
function Alternatives(props: { alts: Alt[]; onApply: (a: Alt) => void }) {
  const { alts } = props;
  if (!alts.length)
    return (
      <div className="rescue none">
        <h4>代替案</h4>
        <p>条件内で成立する代替案は見つかりませんでした。</p>
      </div>
    );
  return (
    <section className="rescue" aria-label="代替案">
      <h4>
        こうすれば成立します<b>{alts.length}案</b>
      </h4>
      <ol>
        {alts.map((a, i) => {
          const v = a.status ? statusView(a.status) : null;
          return (
            <li key={a.id} className={i === 0 ? "best" : undefined}>
              {i === 0 && <span className="rec">おすすめ</span>}
              <strong className="alt-title">{a.label}</strong>
              <p className="alt-change">{a.change}</p>
              {v && (
                <p className="alt-after">
                  適用後：
                  <span className={"chip " + v.tone}>
                    <span aria-hidden="true">{v.mark}</span> {v.label}
                  </span>
                  {a.wait != null && <> 復路の待機 {a.wait}分</>}
                </p>
              )}
              {a.detail && <p className="alt-note">{a.detail}</p>}
              <button
                type="button"
                className="apply"
                aria-label={`${a.label}（この案にする）`}
                onClick={() => props.onApply(a)}
              >
                この案にする
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Card(props: {
  data: Bundle;
  row: Row;
  limits: Limits;
  result: Result;
  base: Result | null;
  onChange: (p: Partial<Row>) => void;
  onDate: (d: string) => void;
  onFrom: (s: string) => void;
  onTo: (s: string) => void;
  onKind: (k: Kind) => void;
  taxiFare: number;
  onApply: (a: Alt) => void;
  applied?: { label: string; onUndo: () => void };
  onRemove: () => void;
}) {
  const { data, row: r, limits, result, base } = props;
  const hard = ["return_hard", "outbound_hard", "unknown"].includes(
    result.status,
  );
  const trouble = troubleView(result, limits);
  const alts = hard
    ? alternatives(data, r, limits, r.delay ? 30 : 0, result, props.taxiFare)
    : [];
  const v = statusView(result.status);
  const times = arrivals(data, r.date, r.sec);
  const [from, to] = splitSec(r.sec);
  const all = places(data);
  const ok = reachable(data, r.date, from);
  const early = result.outbound
    ? r.arrive -
      (result.outbound.rides.at(-1)!.arr +
        Math.ceil(result.outbound.walkM.at(-1)! / (60 * limits.speedMps)))
    : 0;
  const stops = itinerary(result, limits.speedMps);
  return (
    <article
      className="plate"
      aria-label={`${kindLabel(r.kind)} ${from}から${to}`}
    >
      <header className="plate-head">
        <h3>
          <span className="kind">{kindLabel(r.kind)}</span>
          <span className="path">
            {from} → {to}
          </span>
        </h3>
      </header>

      <div className="plate-body">
        <div className="grid">
          <label className="wide">
            種別
            <select
              value={r.kind}
              onChange={(e) => props.onKind(e.target.value as Kind)}
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {kindLabel(k)}
                </option>
              ))}
            </select>
          </label>
          <label>
            出発地点
            <select value={from} onChange={(e) => props.onFrom(e.target.value)}>
              {PLACE_GROUPS.map((g) => {
                const list = all.filter((n) => placeGroup(n) === g);
                return list.length ? (
                  <optgroup key={g} label={g}>
                    {list.map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
          </label>
          <label>
            到着地点
            <select value={to} onChange={(e) => props.onTo(e.target.value)}>
              <optgroup label="時刻表あり">
                {all
                  .filter((n) => ok.includes(n))
                  .map((n) => (
                    <option key={n} value={n}>
                      {n}（{placeGroup(n)}）
                    </option>
                  ))}
              </optgroup>
              <optgroup label="時刻表なし（判定不能）">
                {all
                  .filter((n) => n !== from && !ok.includes(n))
                  .map((n) => (
                    <option key={n} value={n}>
                      {n}（{placeGroup(n)}）
                    </option>
                  ))}
              </optgroup>
            </select>
          </label>
          <label>
            代表日
            <select
              value={r.date}
              onChange={(e) => props.onDate(e.target.value)}
            >
              {dates(data).map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label>
            {r.kind === "通院" ? "予約時刻" : "希望到着時刻"}
            <select
              value={r.arrive}
              disabled={!times.length}
              onChange={(e) =>
                props.onChange({ arrive: Number(e.target.value) })
              }
            >
              {times.length ? (
                times.map((t) => (
                  <option key={t} value={t}>
                    {clock(t)}
                  </option>
                ))
              ) : (
                <option value={r.arrive}>―</option>
              )}
            </select>
          </label>
          <label>
            滞在時間
            <select
              value={r.stay}
              onChange={(e) => props.onChange({ stay: Number(e.target.value) })}
            >
              {STAYS.map((m) => (
                <option key={m} value={m}>
                  {m}分
                </option>
              ))}
            </select>
          </label>
          <label>
            月間回数
            <select
              value={r.count}
              onChange={(e) =>
                props.onChange({ count: Number(e.target.value) })
              }
            >
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}回
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="checks">
          <Check
            checked={r.important}
            onChange={(important) => props.onChange({ important })}
          >
            継続を希望（重要）
          </Check>
          <Check
            checked={r.delay}
            onChange={(delay) => props.onChange({ delay })}
          >
            {r.kind === "通院" ? "診察が30分延長" : "用件が30分延長"}
          </Check>
          <Check checked={r.taxi} onChange={(taxi) => props.onChange({ taxi })}>
            復路のみタクシー
          </Check>
        </div>

        <details className="walk">
          <summary>徒歩距離（仮定）</summary>
          <div className="grid">
            <label>
              自宅から停留所まで
              <select
                value={r.walkFrom}
                onChange={(e) =>
                  props.onChange({ walkFrom: Number(e.target.value) })
                }
              >
                {WALKS.map((m) => (
                  <option key={m} value={m}>
                    {m}m
                  </option>
                ))}
              </select>
            </label>
            <label>
              停留所から施設まで
              <select
                value={r.walkTo}
                onChange={(e) =>
                  props.onChange({ walkTo: Number(e.target.value) })
                }
              >
                {WALKS.map((m) => (
                  <option key={m} value={m}>
                    {m}m
                  </option>
                ))}
              </select>
            </label>
          </div>
        </details>

        <section className="verdict" aria-live="polite">
          <p className="verdict-line">
            <span className={"sign " + v.tone}>
              <span aria-hidden="true">{v.mark}</span> {v.label}
            </span>
            {!trouble && (
              <span className="reason">{reasonText(result, limits)}</span>
            )}
          </p>
          {trouble && <TroubleBox t={trouble} />}
          {hard && <Alternatives alts={alts} onApply={props.onApply} />}
          {props.applied && (
            <p className="applied">
              <span>✓ 「{props.applied.label}」を適用しました</span>
              <button type="button" onClick={props.applied.onUndo}>
                元に戻す
              </button>
            </p>
          )}
          {stops.length > 0 && (
            <Route
              stops={stops}
              flag={
                trouble?.gauge
                  ? `上限${trouble.gauge.limit}分を${trouble.gauge.value - trouble.gauge.limit}分超過`
                  : undefined
              }
              picker={{
                data,
                row: r,
                result,
                limits,
                extra: r.delay ? 30 : 0,
                onChange: props.onChange,
              }}
            />
          )}
          {r.kind === "通院" && result.outbound && early > 0 && (
            <p className="note">予約より{early}分早く到着</p>
          )}
          {base && (
            <p className="note">
              延長なしの場合：{statusView(base.status).label}
              {base.waitMin !== null && <>（復路の待機 {base.waitMin}分）</>}
            </p>
          )}
          <Tips result={result} />
        </section>

        <button type="button" className="quiet" onClick={props.onRemove}>
          この外出を削除
        </button>
      </div>
    </article>
  );
}

export function Sim({
  data,
  mode,
  onEnd,
}: {
  data: Bundle;
  mode: "sample" | "blank";
  onEnd: () => void;
}) {
  const [tab, setTab] = useState<Tab>("trips");
  const [rows, setRows] = useState<Row[]>(() =>
    mode === "sample" ? sampleRows(data) : [blankRow(data)],
  );
  const [limits, setLimits] = useState<Limits>(DEFAULT_LIMITS);
  const [car, setCar] = useState<CarCost>(
    mode === "sample" ? SAMPLE_CAR : EMPTY_CAR,
  );
  const [keep, setKeep] = useState(false);
  const [retained, setRetained] = useState(0);
  const [taxiFare, setTaxiFare] = useState(2000);
  const [undo, setUndo] = useState<{
    id: number;
    label: string;
    row: Partial<Row>;
    wait?: number;
  } | null>(null);

  const patch = (id: number, p: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const run = (r: Row, extra: number) => evaluate(data, r, limits, extra);
  const results = rows.map((r) => run(r, r.delay ? 30 : 0));
  const bases = rows.map((r) => (r.delay ? run(r, 0) : null));
  const sum = summarize(
    rows,
    results.map((x) => ({ status: x.status, reason: reasonText(x, limits) })),
  );

  let current = 0;
  let cost = null as ReturnType<typeof estimate> | null;
  let bad = false;
  try {
    current = carMonthly(car);
    cost = estimate(rows.map(toOuting), results, {
      current,
      retained: keep ? retained : 0,
      taxiOneWay: taxiFare,
      taxiReturnIds: rows.filter((r) => r.taxi).map((r) => String(r.id)),
      discount: 0,
    });
  } catch {
    bad = true;
  }
  const names = (ids: string[]) =>
    ids
      .map((id) => rows.find((r) => String(r.id) === id))
      .filter((r): r is Row => !!r)
      .map((r) => `${kindLabel(r.kind)}（${secLabel(r.sec)}）`);
  const rides = cost ? taxiRides(cost.saving, taxiFare) : null;
  const notes = dataNotes(data);

  const set = <K extends keyof Limits>(k: K, v: Limits[K]) =>
    setLimits({ ...limits, [k]: v });
  const carField = (k: keyof CarCost, label: string) => (
    <label key={k}>
      {label}（円）
      <input
        type="number"
        inputMode="numeric"
        min={0}
        value={car[k]}
        onChange={(e) => setCar({ ...car, [k]: amount(e.target.value) })}
      />
    </label>
  );
  const panel = (id: Tab, label: string, children: ReactNode) => (
    <div
      className={"panel" + (tab === id ? " on" : "")}
      id={"panel-" + id}
      role="region"
      aria-label={label}
    >
      {children}
    </div>
  );
  const tabs: { id: Tab; label: string }[] = [
    { id: "money", label: "金額" },
    { id: "trips", label: "外出" },
    { id: "settings", label: "設定" },
  ];

  return (
    <>
      <header className="top">
        <span className="brand">carless-sim</span>
        <button type="button" className="end" onClick={onEnd}>
          相談を終了
        </button>
      </header>

      <main className="app">
        <div className="shell">
          {panel(
            "money",
            "金額",
            <>
              <h2 className="panel-title">金額</h2>
              <section className="block compare" aria-live="polite">
                <h3>返納後の月額</h3>
                {bad || !cost ? (
                  <p role="alert">金額を確認してください。</p>
                ) : (
                  <>
                    <p className="figure">
                      {cost.total === null ? "確定不能" : yen(cost.total)}
                    </p>
                    {cost.missingIds.length > 0 && (
                      <p>
                        未算定：{names(cost.missingIds).join("、")}（小計
                        {yen(cost.subtotal)}）
                      </p>
                    )}
                    {cost.saving !== null &&
                      (current === 0 ? (
                        <p>車の維持費を入力すると、差額を比較できます。</p>
                      ) : (
                        <p>
                          現在の維持費（{yen(current)}）との差額：
                          <strong>
                            月{yen(Math.abs(cost.saving))}
                            {cost.saving > 0
                              ? " 減少"
                              : cost.saving < 0
                                ? " 増加"
                                : "（同額）"}
                          </strong>
                        </p>
                      ))}
                    {rides !== null && (
                      <p>
                        差額で片道タクシーを月約{rides}回利用可能（運賃は仮定）
                      </p>
                    )}
                  </>
                )}
              </section>

              <section className="block">
                <h3>現在の車両維持費{mode === "sample" && "（仮の例）"}</h3>
                <div className="grid one">
                  {carField("taxYear", "自動車税（年額）")}
                  {carField("insuranceYear", "保険料（年額）")}
                  {carField("repairYear", "車検・整備費（年額）")}
                  {carField("fuelMonth", "燃料費（月額）")}
                  {carField("parkingMonth", "駐車場代（月額）")}
                  {carField("reserveMonth", "車両更新の積立（月額）")}
                </div>
                <p>
                  月額合計：<strong>{yen(current)}</strong>
                </p>
              </section>

              <section className="block">
                <h3>返納後の前提</h3>
                <div className="checks">
                  <Check checked={keep} onChange={setKeep}>
                    車両を保有し、家族が継続使用
                  </Check>
                </div>
                {keep && (
                  <>
                    <label>
                      保有車両の費用（月額・円）
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={retained}
                        onChange={(e) => setRetained(amount(e.target.value))}
                      />
                    </label>
                    <p className="note">家族の送迎は対象外（要相談）</p>
                  </>
                )}
                <label>
                  タクシー片道運賃（仮定・円）
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={taxiFare}
                    onChange={(e) => setTaxiFare(amount(e.target.value))}
                  />
                </label>
                <p className="note">割引は0円で計算（制度の確認後に反映）</p>
              </section>

              <details className="block sub">
                <summary>タクシー補助の試算（例）</summary>
                <TaxiSubsidy
                  source={data.sources.find((s) => s.id === "taxi")}
                />
              </details>
            </>,
          )}

          {panel(
            "trips",
            "外出",
            <>
              <h2 className="panel-title">外出</h2>
              {!rows.length && <p>外出が未登録です。</p>}
              {rows.map((r, i) => (
                <Card
                  key={r.id}
                  data={data}
                  row={r}
                  limits={limits}
                  result={results[i]}
                  base={bases[i]}
                  onChange={(p) => patch(r.id, p)}
                  onKind={(kind) =>
                    patch(r.id, {
                      kind,
                      stay: DEFAULT_STAY[kind],
                      important: kind !== "買い物",
                    })
                  }
                  onDate={(date) =>
                    patch(r.id, {
                      date,
                      pickOut: undefined,
                      pickIn: undefined,
                      arrive: pickArrival(
                        arrivals(data, date, r.sec),
                        r.arrive,
                      ),
                    })
                  }
                  onFrom={(from) => {
                    const [, old] = splitSec(r.sec);
                    const next =
                      old !== from
                        ? old
                        : (reachable(data, r.date, from)[0] ??
                          places(data).find((n) => n !== from)!);
                    const sec = secKey(from, next);
                    patch(r.id, {
                      sec,
                      pickOut: undefined,
                      pickIn: undefined,
                      arrive: pickArrival(
                        arrivals(data, r.date, sec),
                        r.arrive,
                      ),
                    });
                  }}
                  onTo={(to) => {
                    const sec = secKey(splitSec(r.sec)[0], to);
                    patch(r.id, {
                      sec,
                      pickOut: undefined,
                      pickIn: undefined,
                      arrive: pickArrival(
                        arrivals(data, r.date, sec),
                        r.arrive,
                      ),
                    });
                  }}
                  taxiFare={taxiFare}
                  onApply={(a) => {
                    const prev: Record<string, unknown> = {};
                    for (const k of Object.keys(a.row ?? {}))
                      prev[k] = r[k as keyof Row];
                    setUndo({
                      id: r.id,
                      label: a.label,
                      row: prev as Partial<Row>,
                      wait: a.limits ? limits.maxWaitMin : undefined,
                    });
                    patch(r.id, a.row ?? {});
                    if (a.limits) setLimits((l) => ({ ...l, ...a.limits }));
                  }}
                  applied={
                    undo?.id === r.id
                      ? {
                          label: undo.label,
                          onUndo: () => {
                            patch(r.id, undo.row);
                            const w = undo.wait;
                            if (w !== undefined)
                              setLimits((l) => ({ ...l, maxWaitMin: w }));
                            setUndo(null);
                          },
                        }
                      : undefined
                  }
                  onRemove={() => setRows(rows.filter((x) => x.id !== r.id))}
                />
              ))}
              <button
                type="button"
                className="wide-btn"
                disabled={rows.length >= MAX_ROWS}
                onClick={() =>
                  setRows([
                    ...rows,
                    makeRow(
                      data,
                      "買い物",
                      sections(data, dates(data)[0])[0],
                      600,
                    ),
                  ])
                }
              >
                ＋ 外出を追加{rows.length >= MAX_ROWS && "（上限6件）"}
              </button>

              <section className="block overall" aria-live="polite">
                <h3>全体の結果</h3>
                <p className="lead-line">{sum.headline}</p>
                {sum.monthly && <p>{sum.monthly}</p>}
                {sum.total > 0 &&
                  (sum.issues.length ? (
                    <>
                      <h4>継続希望の外出：課題</h4>
                      <ul>
                        {sum.issues.map((t) => (
                          <li key={t}>{t}</li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p>継続希望の外出に課題なし</p>
                  ))}
              </section>
            </>,
          )}

          {panel(
            "settings",
            "設定",
            <>
              <h2 className="panel-title">設定</h2>
              <section className="block">
                <h3>判定条件</h3>
                <div className="grid one">
                  <label>
                    歩行速度
                    <select
                      value={limits.speedMps}
                      onChange={(e) => set("speedMps", Number(e.target.value))}
                    >
                      {[0.5, 0.65, 0.8, 1.0, 1.2].map((s) => (
                        <option key={s} value={s}>
                          {s} m/秒{s === 0.8 && "（標準）"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    歩行距離の上限（片道）
                    <select
                      value={limits.maxWalkM}
                      onChange={(e) => set("maxWalkM", Number(e.target.value))}
                    >
                      {[200, 300, 500, 700, 1000].map((m) => (
                        <option key={m} value={m}>
                          {m}m{m === 500 && "（標準）"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    復路の待機時間の上限
                    <select
                      value={limits.maxWaitMin}
                      onChange={(e) =>
                        set("maxWaitMin", Number(e.target.value))
                      }
                    >
                      {[15, 30, 45, 60, 90].map((m) => (
                        <option key={m} value={m}>
                          {m}分{m === 30 && "（標準）"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    乗継回数
                    <select
                      value={limits.maxTransfers}
                      onChange={(e) =>
                        set("maxTransfers", Number(e.target.value))
                      }
                    >
                      <option value={0}>なし</option>
                      <option value={1}>1回まで（標準）</option>
                    </select>
                  </label>
                </div>
                <button type="button" onClick={() => setLimits(DEFAULT_LIMITS)}>
                  標準設定に戻す
                </button>
              </section>

              <section className="block">
                <h3>データの消去</h3>
                <p>入力は端末内で処理し、送信も保存もしません。</p>
                <button type="button" className="danger" onClick={onEnd}>
                  セッションを終了して消去
                </button>
              </section>

              <section className="block">
                <h3>データの出典</h3>
                <ul>
                  {notes.sources.map((s) => (
                    <li key={s.id}>
                      {s.url.startsWith("https://") ? (
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          {s.title}
                        </a>
                      ) : (
                        s.title
                      )}
                      （{s.checkedOn}確認・{s.license}
                      {s.validUntil && "・" + s.validUntil + "まで"}）
                    </li>
                  ))}
                </ul>
              </section>
            </>,
          )}
        </div>
      </main>

      <nav className="bottom" aria-label="メニュー">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={t.id === "trips" ? "center" : undefined}
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => {
              setTab(t.id);
              window.scrollTo({ top: 0 });
            }}
          >
            <Icon tab={t.id} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
