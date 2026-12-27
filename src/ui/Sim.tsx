import { useMemo, useState, type ReactNode } from "react";
import type { Bundle, Limits, Result } from "../contracts";
import type { Api } from "../engine/household";
import { Glyph, glyphOf } from "./Glyph";
import { TaxiSubsidy } from "./TaxiSubsidy";
import {
  Alternatives,
  Check,
  Field,
  Icon,
  PlacePicker,
  Route,
  TroubleBox,
  type Tab,
} from "./parts";
import {
  DEFAULT_LIMITS,
  EMPTY_MONEY,
  STAYS,
  alternatives,
  blankRow,
  clock,
  costLines,
  legOf,
  LEG_LABEL,
  type Leg,
  fareGuide,
  feedNotes,
  fromHHMM,
  itinerary,
  makeEnv,
  nearestStopName,
  withPoints,
  type CustomPoint,
  nextId,
  reasonText,
  report,
  resultOf,
  sampleRows,
  statusView,
  summarize,
  taxiOneWayFor,
  TAXI_TARIFF,
  moneyPlan,
  vehicleMonthly,
  toHHMM,
  troubleView,
  type Alt,
  type Entry,
  type Env,
  type Money,
  type Row,
  withTaxi,
} from "./model";

const MAX_ROWS = 6;
const yen = (n: number) => n.toLocaleString() + "円";
const amount = (v: string) => Math.max(0, Math.min(10_000_000, Number(v) || 0));
const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });

const HOW = {
  bus: "バス往復",
  busTaxi: "帰りタクシー",
  taxi: "タクシー往復",
} as const;

const MONEY_FIELDS: [keyof Money, string, string, string][] = [
  [
    "annualTax",
    "自動車税（年額）",
    "円",
    "毎年かかる自動車税の年額です。納税通知書で確認できます。",
  ],
  [
    "annualInsurance",
    "保険料（年額）",
    "円",
    "自賠責と任意保険を合わせた、1年分の保険料です。自賠責（24か月）の保険料は、2026年11月以降、乗用車18,560円、軽自動車18,660円です（JAF Mate）。年額にするには2で割ります。",
  ],
  [
    "annualMaintenance",
    "整備費（年額）",
    "円",
    "点検、オイル交換、タイヤなど、1年にかかる整備費の合計です。",
  ],
  [
    "inspectionCost",
    "車検費用（1回）",
    "円",
    "車検1回にかかる費用です。月額に直して計算します。",
  ],
  [
    "inspectionIntervalMonths",
    "車検の間隔",
    "か月",
    "車検から次の車検までの月数です。通常の乗用車は24か月です。",
  ],
  [
    "monthlyParking",
    "駐車場代（月額）",
    "円",
    "月極駐車場などの、1か月の料金です。自宅の駐車場なら0円です。",
  ],
  [
    "monthlyFuel",
    "燃料費（月額）",
    "円",
    "ガソリン代など、1か月の燃料費です。",
  ],
  [
    "monthlyReplacementReserve",
    "車両更新の積立（月額）",
    "円",
    "次の車の購入に備えて、毎月ためておく金額です。",
  ],
];

type RowProps = {
  env: Env;
  row: Row;
  limits: Limits;
  entry: Entry | null;
};

const span = (m: number) =>
  m >= 60
    ? `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + "分" : ""}`
    : `${m}分`;

const timeLabelOf = (r: Row) => (r.fixedStart ? "予約時刻" : "到着したい時刻");

/** 外出の切り替え：乗換案内アプリの検索タブのように、横に並べる */
function TripTabs(props: {
  env: Env;
  rows: Row[];
  results: Result[];
  curId: string | undefined;
  max: number;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="trip-tabs" role="tablist" aria-label="登録した外出">
      {props.rows.map((r, i) => {
        const v = statusView(props.results[i].status);
        const on = r.id === props.curId;
        return (
          <div
            key={r.id}
            role="presentation"
            className={"tab-wrap" + (on ? " on" : "")}
          >
            <button
              type="button"
              role="tab"
              className="tab"
              aria-selected={on}
              onClick={() => props.onSelect(r.id)}
            >
              <span className="tab-kind">
                {props.env.placeName(r.to) || "未設定"}
                <span
                  className={"tab-mark " + v.tone}
                  role="img"
                  aria-label={v.label}
                >
                  <Glyph kind={glyphOf(v.mark)} />
                </span>
              </span>
            </button>
            <button
              type="button"
              className="tab-x"
              aria-label={`${props.env.placeName(r.to) || "未設定"}の外出を削除`}
              onClick={() => props.onRemove(r.id)}
            >
              <Glyph kind="cross" />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="tab add"
        disabled={props.rows.length >= props.max}
        onClick={props.onAdd}
      >
        <Glyph kind="plus" /> 追加
      </button>
    </div>
  );
}

/** 検索欄：場所・日時・帰りの手段を上に、細かい条件は折りたたむ */
function Search(props: {
  env: Env;
  row: Row;
  onChange: (p: Partial<Row>) => void;
  onPoint: (lat: number, lng: number, name: string) => string;
}) {
  const { env, row: r } = props;
  const stays = STAYS.includes(r.stayMin)
    ? STAYS
    : [...STAYS, r.stayMin].sort((a, b) => a - b);
  return (
    <section className="search" aria-label="外出の条件">
      <div className="route-pick">
        <span className="rp-label from">出発</span>
        <PlacePicker
          label="出発地点"
          env={env}
          value={r.from}
          onChange={(from) => props.onChange({ from })}
          onPoint={props.onPoint}
        />
        <span className="rp-label to">到着</span>
        <PlacePicker
          label="到着地点"
          env={env}
          value={r.to}
          onChange={(to) => props.onChange({ to })}
          onPoint={props.onPoint}
        />
      </div>
      <div className="legs" role="group" aria-label="移動の種類">
        {(["round", "one"] as Leg[]).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={legOf(r) === l}
            className={legOf(r) === l ? "on" : ""}
            onClick={() => props.onChange({ leg: l, taxi: false })}
          >
            {LEG_LABEL[l]}
          </button>
        ))}
      </div>
      <div className="grid">
        <Field label="日付">
          <input
            type="date"
            value={r.date}
            min={env.feedRange.min}
            max={env.feedRange.max}
            onChange={(e) => props.onChange({ date: e.target.value })}
          />
        </Field>
        <Field label={timeLabelOf(r)}>
          <input
            type="time"
            value={toHHMM(r.arriveBy)}
            onChange={(e) =>
              props.onChange({ arriveBy: fromHHMM(e.target.value) })
            }
          />
        </Field>
        {legOf(r) === "round" && (
          <Field
            label="滞在時間"
            help="目的地で過ごす時間です。この時間が終わってから、帰りの手段を探します。診察が延びる場合は、長めにして試せます。"
          >
            <select
              value={r.stayMin}
              onChange={(e) =>
                props.onChange({ stayMin: Number(e.target.value) })
              }
            >
              {stays.map((m) => (
                <option key={m} value={m}>
                  {m}分
                </option>
              ))}
            </select>
          </Field>
        )}
        {
          <Field
            label={legOf(r) === "round" ? "帰りの手段" : "移動手段"}
            help={
              legOf(r) === "round"
                ? "帰りに使う交通手段です。行きはバスの時刻表で調べます。タクシーを選ぶと、帰りの料金は2地点の距離から出した運賃の目安で計算します。"
                : "片道で使う交通手段です。タクシーを選ぶと、料金は2地点の距離から出した運賃の目安で計算します。"
            }
          >
            <select
              value={r.taxi ? "taxi" : "bus"}
              onChange={(e) =>
                props.onChange({ taxi: e.target.value === "taxi" })
              }
            >
              <option value="bus">バス</option>
              <option value="taxi">タクシー</option>
            </select>
          </Field>
        }
      </div>
      <details className="cond">
        <summary>
          <span>条件</span>
          <span className="cond-now">
            月{r.monthlyCount}回{r.fixedStart ? "・予約あり" : ""}
            {r.important ? "・継続希望" : ""}
          </span>
        </summary>
        <div className="grid">
          <Field
            label="月間回数"
            help="1か月に何回この外出をするかです。月の運賃と、往復できる回数の計算に使います。"
          >
            <select
              value={r.monthlyCount}
              onChange={(e) =>
                props.onChange({ monthlyCount: Number(e.target.value) })
              }
            >
              {Array.from(
                { length: Math.max(31, r.monthlyCount) },
                (_, i) => i + 1,
              ).map((n) => (
                <option key={n} value={n}>
                  {n}回
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="checks">
          <Check
            checked={r.fixedStart}
            onChange={(fixedStart) => props.onChange({ fixedStart })}
            name="予約"
            help="予約や約束があり、決まった時刻に着く必要がある場合に付けます。付けない場合は、着いた時刻から滞在時間を数えます。"
          >
            時刻が決まっている（予約など）
          </Check>
          <Check
            checked={r.important}
            onChange={(important) => props.onChange({ important })}
            name="継続希望"
            help="続けたい外出に印を付けます。往復できない場合は、全体の結果で課題として表示します。"
          >
            継続を希望（重要）
          </Check>
        </div>
      </details>
    </section>
  );
}

/** 選択中の外出の判定・経路・代替案 */
function Verdict(
  props: RowProps & {
    taxiFare: number;
    onChange: (p: Partial<Row>) => void;
    onApply: (a: Alt) => void;
    applied?: { label: string; onUndo: () => void };
  },
) {
  const { env, row: r, limits, entry } = props;
  const result = withTaxi(r, resultOf(r, entry));
  const hard = ["return_hard", "outbound_hard", "unknown"].includes(
    result.status,
  );
  const trouble = troubleView(result, limits);
  const alts = useMemo(
    () => (hard ? alternatives(env, r, limits, entry, props.taxiFare) : []),
    [hard, env, r, limits, entry, props.taxiFare],
  );
  const v = statusView(result.status, legOf(r));
  const from = env.placeName(r.from);
  const to = env.placeName(r.to);
  const early = result.outbound
    ? r.arriveBy -
      (result.outbound.rides.at(-1)!.arr +
        Math.ceil(result.outbound.walkM.at(-1)! / (60 * limits.speedMps)))
    : 0;
  const stops = itinerary(result, limits.speedMps, env.stopName);
  const guide = fareGuide(result, r, props.taxiFare);
  const oneWay = legOf(r) !== "round";
  const transfers =
    result.outbound && result.inbound
      ? result.outbound.rides.length - 1 + (result.inbound.rides.length - 1)
      : null;
  return (
    <section className="verdict" aria-live="polite" aria-label="判定と経路">
      <p className="verdict-for">
        <span className="path">
          {from && to ? `${from} → ${to}` : "出発地点と到着地点を選択"}
        </span>
      </p>
      <div className="verdict-head">
        <span className={"mark " + v.tone} aria-hidden="true">
          <Glyph kind={glyphOf(v.mark)} />
        </span>
        <div>
          <h3>
            {oneWay && r.taxi && result.status === "ok"
              ? "タクシーで移動"
              : v.label}
          </h3>
          {!trouble && (
            <p className="reason">{reasonText(result, limits, legOf(r))}</p>
          )}
        </div>
      </div>
      {result.leave !== null && (
        <p className="trip-sum">
          <strong>
            {clock(result.leave)}発
            {result.home !== null && <> → {clock(result.home)}着</>}
          </strong>
          {result.home !== null && (
            <span>外出 {span(result.home - result.leave)}</span>
          )}
          {transfers !== null && <span>乗換 {transfers}回</span>}
          {oneWay && <span>{LEG_LABEL[legOf(r)]}</span>}
          {r.taxi && <span>帰りはタクシー</span>}
        </p>
      )}
      {trouble && <TroubleBox t={trouble} />}
      {stops.length > 0 && entry && (
        <Route
          stops={stops}
          flag={
            trouble?.gauge
              ? `上限${trouble.gauge.limit}分を${trouble.gauge.value - trouble.gauge.limit}分超過`
              : undefined
          }
          picker={{
            entry,
            row: r,
            limits,
            extra: r.extraMin,
            onChange: props.onChange,
          }}
        />
      )}
      {r.fixedStart && result.outbound && early > 0 && (
        <p className="note">予約より{early}分早く到着</p>
      )}
      {(result.outbound || result.inbound || (oneWay && r.taxi)) && (
        <section className="fare" aria-label="料金">
          <dl>
            {(r.taxi || oneWay) &&
              guide.lines.map((l) => (
                <div key={l.label}>
                  <dt>{l.label}</dt>
                  <dd>
                    {l.amount === null ? "運賃不明" : yen(l.amount)}
                    {l.note && <small>{l.note}</small>}
                  </dd>
                </div>
              ))}
            <div className="total">
              <dt>{oneWay ? "片道" : "往復"}</dt>
              <dd>
                {guide.roundTrip === null ? "算定不能" : yen(guide.roundTrip)}
              </dd>
            </div>
            <div>
              <dt>月{r.monthlyCount}回</dt>
              <dd>
                {guide.monthly === null ? "算定不能" : yen(guide.monthly)}
              </dd>
            </div>
          </dl>
        </section>
      )}
      {hard && result.status !== "error" && (
        <Alternatives alts={alts} leg={legOf(r)} onApply={props.onApply} />
      )}
      {props.applied && (
        <p className="applied">
          <span>✓ 「{props.applied.label}」を適用しました</span>
          <button type="button" onClick={props.applied.onUndo}>
            元に戻す
          </button>
        </p>
      )}
    </section>
  );
}

export function Sim({
  api,
  data,
  onEnd,
}: {
  api: Api;
  data: Bundle;
  onEnd: () => void;
}) {
  const [custom, setCustom] = useState<CustomPoint[]>([]);
  const searchApi = useMemo(() => withPoints(api, custom), [api, custom]);
  const env = useMemo(() => makeEnv(searchApi, custom), [searchApi, custom]);
  // 地図で打った地点を登録して、その ID を返す
  const addPoint = (lat: number, lng: number, label: string) => {
    const id = "pin:" + (custom.length + 1);
    const near = nearestStopName(api, { lat, lng });
    setCustom([
      ...custom,
      { id, name: label || `地図の地点（${near}付近）`, lat, lng },
    ]);
    return id;
  };
  const [tab, setTab] = useState<Tab>("trips");
  const [rows, setRows] = useState<Row[]>(() => sampleRows().slice(0, 1));
  const [limits, setLimits] = useState<Limits>(DEFAULT_LIMITS);
  const [money, setMoney] = useState<Money>(EMPTY_MONEY);
  const [keep, setKeep] = useState(false);
  const [sel, setSel] = useState("");
  const [undo, setUndo] = useState<{
    id: string;
    label: string;
    row: Partial<Row>;
    limits: Partial<Limits>;
  } | null>(null);

  const patch = (id: string, p: Partial<Row>) =>
    setRows((rs) =>
      rs.map((r) =>
        r.id === id
          ? {
              ...r,
              ...p,
              fresh: false,
              // 区間や日付が変わると、選んだ便は使えない
              ...("from" in p || "to" in p || "date" in p
                ? { pickOut: undefined, pickIn: undefined, ...p }
                : {}),
            }
          : r,
      ),
    );

  const entries = useMemo(
    () => rows.map((r) => report(env, r, limits)),
    [env, rows, limits],
  );
  const results = rows.map((r, i) => withTaxi(r, resultOf(r, entries[i])));
  const curIdx = Math.max(
    0,
    rows.findIndex((r) => r.id === sel),
  );
  const cur: Row | undefined = rows[curIdx];
  const label = (r: Row) =>
    `${env.placeName(r.from) || "未設定"} → ${env.placeName(r.to) || "未設定"}`;
  const sum = summarize(
    rows.map((r) => ({
      label: label(r),
      monthlyCount: r.monthlyCount,
      important: r.important,
    })),
    results,
    (i) => reasonText(results[i], limits, legOf(rows[i])),
  );
  const lines = costLines(
    env,
    rows,
    rows.map((r, i) => resultOf(r, entries[i])),
    money.taxiOneWay,
  );
  const plan = moneyPlan(lines, keep ? money.retained : 0);
  const vehicle = vehicleMonthly(money);
  const current = vehicle?.total ?? 0;
  const saving =
    plan.total !== null && current > 0 ? current - plan.total : null;
  const taxiFareOf = (r: Row) => taxiOneWayFor(env, r, money.taxiOneWay) ?? 0;
  const notes = feedNotes(api, today());
  const set = <K extends keyof Limits>(k: K, v: Limits[K]) =>
    setLimits({ ...limits, [k]: v });
  const panel = (id: Tab, name: string, children: ReactNode) => (
    <div
      className={"panel" + (tab === id ? " on" : "")}
      id={"panel-" + id}
      role="region"
      aria-label={name}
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
                <h3>車を手放した場合の月額</h3>
                {lines.length === 0 ? (
                  <p>外出タブで出発と到着を決めると、月額を計算します。</p>
                ) : (
                  <>
                    <p className="figure">
                      {plan.total === null
                        ? `${yen(plan.trips + plan.retained)} ＋ 未算定${plan.missing}件`
                        : yen(plan.total)}
                    </p>
                    {saving !== null ? (
                      <p>
                        現在の維持費（{yen(current)}）との差額：
                        <strong>
                          月{yen(Math.abs(saving))}
                          {saving > 0
                            ? " 減少"
                            : saving < 0
                              ? " 増加"
                              : "（同額）"}
                        </strong>
                      </p>
                    ) : (
                      current === 0 && (
                        <p>車の維持費を入力すると、差額を比べられます。</p>
                      )
                    )}
                    {plan.taxiOnly > 0 && (
                      <p className="note">
                        バスで往復できない外出が{plan.taxiOnly}
                        件あります。その分はタクシー往復で見積もっています。
                      </p>
                    )}
                  </>
                )}
              </section>

              {lines.length > 0 && (
                <section className="block">
                  <h3>外出ごとの月額</h3>
                  <ul className="cost-lines">
                    {lines.map((l) => (
                      <li key={l.id}>
                        <span className="cl-name">{l.label}</span>
                        <span className={"cl-how " + l.how}>
                          {l.how === "taxi" && l.legs === 1
                            ? "タクシー片道"
                            : l.how === "bus" && l.legs === 1
                              ? "バス片道"
                              : HOW[l.how]}
                        </span>
                        <span className="cl-num">月{l.count}回</span>
                        <strong className="cl-sum">
                          {l.monthly === null ? "未算定" : yen(l.monthly)}
                        </strong>
                      </li>
                    ))}
                    {keep && money.retained > 0 && (
                      <li>
                        <span className="cl-name">保有する車の費用</span>
                        <span className="cl-how keep">継続</span>
                        <span className="cl-num" />
                        <strong className="cl-sum">
                          {yen(money.retained)}
                        </strong>
                      </li>
                    )}
                  </ul>
                </section>
              )}

              <details className="block sub" open>
                <summary>
                  今の車の維持費
                  <span className="cond-now">
                    月{current === 0 ? "未入力" : yen(current)}
                  </span>
                </summary>
                <div className="grid one">
                  {MONEY_FIELDS.map(([k, name, unit, help]) => (
                    <Field key={k} label={`${name}（${unit}）`} help={help}>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={k === "inspectionIntervalMonths" ? 1 : 0}
                        placeholder="0"
                        value={money[k] || ""}
                        onChange={(e) =>
                          setMoney({
                            ...money,
                            [k]:
                              k === "inspectionIntervalMonths"
                                ? Math.max(1, amount(e.target.value))
                                : amount(e.target.value),
                          })
                        }
                      />
                    </Field>
                  ))}
                </div>
                {vehicle && vehicle.reserve > 0 && (
                  <p className="note">
                    支出 {yen(vehicle.cash)}＋積立 {yen(vehicle.reserve)}
                  </p>
                )}
              </details>

              <section className="block">
                <h3>返納後の前提</h3>
                <div className="checks">
                  <Check
                    checked={keep}
                    onChange={setKeep}
                    name="車両の保有"
                    help="返納後も車を手放さず、家族が使い続ける場合の費用を含めて比べます。"
                  >
                    車両を保有し、家族が継続使用
                  </Check>
                </div>
                {keep && (
                  <>
                    <Field
                      label="保有車両の費用（月額・円）"
                      help="返納後も保有する車の、1か月あたりの費用です。税、保険、駐車場、燃料などを合計します。"
                    >
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={money.retained || ""}
                        onChange={(e) =>
                          setMoney({
                            ...money,
                            retained: amount(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <p className="note">家族の送迎は対象外（要相談）</p>
                  </>
                )}
                <Field
                  label="タクシー片道運賃を固定する（任意・円）"
                  help="空欄なら、2地点の距離から運賃を計算します。いつも使う会社の運賃が分かるときだけ入力してください。"
                >
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    placeholder="空欄で距離から自動"
                    value={money.taxiOneWay || ""}
                    onChange={(e) =>
                      setMoney({
                        ...money,
                        taxiOneWay: amount(e.target.value),
                      })
                    }
                  />
                </Field>
                <p className="note">
                  タクシー運賃は、山形地区の上限運賃（普通車、
                  {TAXI_TARIFF.effective.replace(
                    /^(\d+)-0?(\d+)-0?(\d+)$/,
                    "$1年$2月$3日",
                  )}
                  実施）を距離から計算した目安です。迎車・深夜・待ち時間は含みません。
                  <a
                    href={TAXI_TARIFF.url}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    東北運輸局の公表資料
                  </a>
                </p>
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
              <h2 className="panel-title">
                外出
                <span className="count">
                  {rows.length} / {MAX_ROWS}件
                </span>
              </h2>
              <TripTabs
                env={env}
                rows={rows}
                results={results}
                curId={cur.id}
                max={MAX_ROWS}
                onSelect={setSel}
                onAdd={() => {
                  const id = nextId(rows);
                  setRows([
                    ...rows,
                    blankRow(id, rows.at(-1)?.from ?? "", "外出"),
                  ]);
                  setSel(id);
                }}
                onRemove={(id) => {
                  const rest = rows.filter((x) => x.id !== id);
                  if (rest.length) {
                    setRows(rest);
                    return;
                  }
                  // 全部消したら、空の外出を1つ作る
                  const fresh = nextId(rows);
                  setRows([blankRow(fresh, "", "外出")]);
                  setSel(fresh);
                }}
              />
              {cur && (
                <>
                  <Search
                    key={cur.id}
                    env={env}
                    row={cur}
                    onChange={(p) => patch(cur.id, p)}
                    onPoint={addPoint}
                  />
                  <Verdict
                    env={env}
                    row={cur}
                    limits={limits}
                    entry={entries[curIdx]}
                    taxiFare={taxiFareOf(cur)}
                    onChange={(p) => patch(cur.id, p)}
                    onApply={(a) => {
                      const prevRow: Record<string, unknown> = {};
                      for (const k of Object.keys(a.row ?? {}))
                        prevRow[k] = cur[k as keyof Row];
                      const prevLimits: Record<string, unknown> = {};
                      for (const k of Object.keys(a.limits ?? {}))
                        prevLimits[k] = limits[k as keyof Limits];
                      setUndo({
                        id: cur.id,
                        label: a.label,
                        row: prevRow as Partial<Row>,
                        limits: prevLimits as Partial<Limits>,
                      });
                      patch(cur.id, a.row ?? {});
                      if (a.limits) setLimits((l) => ({ ...l, ...a.limits }));
                    }}
                    applied={
                      undo?.id === cur.id
                        ? {
                            label: undo.label,
                            onUndo: () => {
                              patch(cur.id, undo.row);
                              setLimits((l) => ({ ...l, ...undo.limits }));
                              setUndo(null);
                            },
                          }
                        : undefined
                    }
                  />
                </>
              )}

              <section className="block overall" aria-live="polite">
                <h3>全体の結果</h3>
                <p className="lead-line">{sum.headline}</p>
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
                  <Field
                    label="歩行速度"
                    help="歩く速さです。標準は秒速0.8mで、ゆっくり歩く場合は小さくします。徒歩の時間の計算に使います。"
                  >
                    <select
                      value={limits.speedMps}
                      onChange={(e) => set("speedMps", Number(e.target.value))}
                    >
                      {[0.4, 0.6, 0.8, 1, 1.2].map((s) => (
                        <option key={s} value={s}>
                          {s} m/秒{s === 0.8 && "（標準）"}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label="歩行距離の上限（片道）"
                    help="バス停や施設まで、片道で歩ける距離の上限です。これを超える経路は成立しません。"
                  >
                    <select
                      value={limits.maxWalkM}
                      onChange={(e) => set("maxWalkM", Number(e.target.value))}
                    >
                      {[100, 300, 500, 800, 1000, 1200].map((m) => (
                        <option key={m} value={m}>
                          {m}m{m === 500 && "（標準）"}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label="復路の待機時間の上限"
                    help="帰りのバスを待てる時間の上限です。用事が終わってから次のバスまでがこれを超えると、復路が困難になります。"
                  >
                    <select
                      value={limits.maxWaitMin}
                      onChange={(e) =>
                        set("maxWaitMin", Number(e.target.value))
                      }
                    >
                      {[10, 15, 30, 45, 60, 90, 120].map((m) => (
                        <option key={m} value={m}>
                          {m}分{m === 30 && "（標準）"}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label="乗継回数"
                    help="バスの乗り換えを何回まで許すかです。乗り換えなしにすると、直通の便だけを探します。"
                  >
                    <select
                      value={limits.maxTransfers}
                      onChange={(e) =>
                        set("maxTransfers", Number(e.target.value))
                      }
                    >
                      <option value={0}>なし</option>
                      <option value={1}>1回まで（標準）</option>
                    </select>
                  </Field>
                </div>
                <p className="note">
                  待機時間の上限は、復路と乗継ごとに適用します。施設までの徒歩は、道路データからの推計です。
                </p>
                <button type="button" onClick={() => setLimits(DEFAULT_LIMITS)}>
                  標準設定に戻す
                </button>
              </section>

              <section className="block">
                <h3>データの消去</h3>
                <p>返納を推奨するものではありません。判断は本人に委ねます。</p>
                <p>入力は端末内で処理し、送信も保存もしません。</p>
                <button type="button" className="danger" onClick={onEnd}>
                  セッションを終了して消去
                </button>
              </section>

              <section className="block">
                <h3>データの出典</h3>
                <ul>
                  {notes.map((f) => (
                    <li key={f.id}>
                      {f.url.startsWith("https://") ? (
                        <a
                          href={f.url}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          {f.label}
                        </a>
                      ) : (
                        f.label
                      )}
                      （{f.start}〜{f.end}・{f.license}）
                      {f.state && <strong> {f.state}</strong>}
                    </li>
                  ))}
                  <li>
                    施設の位置：© OpenStreetMap contributors（
                    {api.osm.license}）
                  </li>
                </ul>
                <p className="note">
                  運休の速報は含みません。サイトの表示時は、配信元への通常のアクセス通信が発生します。
                </p>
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
