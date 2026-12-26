import { useMemo, useState, type ReactNode } from "react";
import type { Bundle, Limits } from "../contracts";
import type { Api } from "../engine/household";
import { TaxiSubsidy } from "./TaxiSubsidy";
import {
  Alternatives,
  Check,
  Icon,
  PlacePicker,
  Route,
  TroubleBox,
  type Tab,
} from "./parts";
import {
  DEFAULT_LIMITS,
  EMPTY_MONEY,
  KINDS,
  SAMPLE_MONEY,
  STAYS,
  alternatives,
  blankRow,
  costOf,
  defaultStay,
  feedNotes,
  fromHHMM,
  itinerary,
  kindLabel,
  makeEnv,
  nextId,
  reasonText,
  report,
  resultOf,
  sampleRows,
  statusView,
  summarize,
  taxiRides,
  toHHMM,
  troubleView,
  type Alt,
  type Entry,
  type Env,
  type Money,
  type Row,
} from "./model";

const MAX_ROWS = 6;
const yen = (n: number) => n.toLocaleString() + "円";
const amount = (v: string) => Math.max(0, Math.min(10_000_000, Number(v) || 0));
const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });

const MONEY_FIELDS: [keyof Money, string, string][] = [
  ["annualTax", "自動車税（年額）", "円"],
  ["annualInsurance", "保険料（年額）", "円"],
  ["annualMaintenance", "整備費（年額）", "円"],
  ["inspectionCost", "車検費用（1回）", "円"],
  ["inspectionIntervalMonths", "車検の間隔", "か月"],
  ["monthlyParking", "駐車場代（月額）", "円"],
  ["monthlyFuel", "燃料費（月額）", "円"],
  ["monthlyReplacementReserve", "車両更新の積立（月額）", "円"],
];

function Card(props: {
  env: Env;
  row: Row;
  limits: Limits;
  entry: Entry | null;
  base: Entry | null;
  taxiFare: number;
  onChange: (p: Partial<Row>) => void;
  onKind: (k: string) => void;
  onApply: (a: Alt) => void;
  applied?: { label: string; onUndo: () => void };
  onRemove: () => void;
}) {
  const { env, row: r, limits, entry, base } = props;
  const result = resultOf(r, entry);
  const hard = ["return_hard", "outbound_hard", "unknown"].includes(
    result.status,
  );
  const trouble = troubleView(result, limits);
  const alts = useMemo(
    () => (hard ? alternatives(env, r, limits, entry, props.taxiFare) : []),
    [hard, env, r, limits, entry, props.taxiFare],
  );
  const v = statusView(result.status);
  const from = env.placeName(r.from);
  const to = env.placeName(r.to);
  const early = result.outbound
    ? r.arriveBy -
      (result.outbound.rides.at(-1)!.arr +
        Math.ceil(result.outbound.walkM.at(-1)! / (60 * limits.speedMps)))
    : 0;
  const stops = itinerary(result, limits.speedMps, env.stopName);
  const stays = STAYS.includes(r.stayMin)
    ? STAYS
    : [...STAYS, r.stayMin].sort((a, b) => a - b);
  const timeLabel = r.purpose === "通院" ? "予約時刻" : "希望到着時刻";
  const title = from && to ? `${from} → ${to}` : "出発地点と到着地点を選択";
  return (
    <article
      className="plate"
      aria-label={`${kindLabel(r.purpose)} ${from && to ? `${from}から${to}` : "未設定"}`}
    >
      <header className="plate-head">
        <h3>
          <span className="kind">{kindLabel(r.purpose)}</span>
          <span className="path">{title}</span>
        </h3>
      </header>

      <div className="plate-body">
        <div className="grid">
          <label className="wide">
            種別
            <select
              value={r.purpose}
              onChange={(e) => props.onKind(e.target.value)}
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {kindLabel(k)}
                </option>
              ))}
            </select>
          </label>
          <div className="wide">
            <PlacePicker
              label="出発地点"
              env={env}
              value={r.from}
              onChange={(from) => props.onChange({ from })}
            />
          </div>
          <div className="wide">
            <PlacePicker
              label="到着地点"
              env={env}
              value={r.to}
              onChange={(to) => props.onChange({ to })}
            />
          </div>
          <label>
            日付
            <input
              type="date"
              value={r.date}
              min={env.feedRange.min}
              max={env.feedRange.max}
              onChange={(e) => props.onChange({ date: e.target.value })}
            />
          </label>
          <label>
            {timeLabel}
            <input
              type="time"
              value={toHHMM(r.arriveBy)}
              onChange={(e) =>
                props.onChange({ arriveBy: fromHHMM(e.target.value) })
              }
            />
          </label>
          <label>
            滞在時間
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
          </label>
          <label>
            月間回数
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
            checked={r.extraMin > 0}
            onChange={(on) => props.onChange({ extraMin: on ? 30 : 0 })}
          >
            {r.purpose === "通院" ? "診察が30分延長" : "用件が30分延長"}
          </Check>
          <Check checked={r.taxi} onChange={(taxi) => props.onChange({ taxi })}>
            復路のみタクシー
          </Check>
        </div>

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
          {hard && result.status !== "error" && (
            <Alternatives alts={alts} onApply={props.onApply} />
          )}
          {props.applied && (
            <p className="applied">
              <span>✓ 「{props.applied.label}」を適用しました</span>
              <button type="button" onClick={props.applied.onUndo}>
                元に戻す
              </button>
            </p>
          )}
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
          {r.purpose === "通院" &&
            r.fixedStart &&
            result.outbound &&
            early > 0 && <p className="note">予約より{early}分早く到着</p>}
          {r.extraMin > 0 && base && (
            <p className="note">
              延長なしの場合：{statusView(base.result.status).label}
              {base.result.waitMin !== null && (
                <>（復路の待機 {base.result.waitMin}分）</>
              )}
            </p>
          )}
        </section>

        <button type="button" className="quiet" onClick={props.onRemove}>
          この外出を削除
        </button>
      </div>
    </article>
  );
}

export function Sim({
  api,
  data,
  mode,
  onEnd,
}: {
  api: Api;
  data: Bundle;
  mode: "sample" | "blank";
  onEnd: () => void;
}) {
  const env = useMemo(() => makeEnv(api), [api]);
  const [tab, setTab] = useState<Tab>("trips");
  const [rows, setRows] = useState<Row[]>(() =>
    mode === "sample" ? sampleRows() : [blankRow("1")],
  );
  const [limits, setLimits] = useState<Limits>(DEFAULT_LIMITS);
  const [money, setMoney] = useState<Money>(
    mode === "sample" ? SAMPLE_MONEY : EMPTY_MONEY,
  );
  const [keep, setKeep] = useState(false);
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
  const bases = useMemo(
    () =>
      rows.map((r) =>
        r.extraMin > 0 ? report(env, { ...r, extraMin: 0 }, limits) : null,
      ),
    [env, rows, limits],
  );
  const results = rows.map((r, i) => resultOf(r, entries[i]));
  const label = (r: Row) =>
    `${kindLabel(r.purpose)}（${env.placeName(r.from) || "未設定"} → ${env.placeName(r.to) || "未設定"}）`;
  const sum = summarize(
    rows.map((r) => ({
      label: label(r),
      monthlyCount: r.monthlyCount,
      important: r.important,
    })),
    results,
    (i) => reasonText(results[i], limits),
  );
  const cost = costOf(rows, entries, money, keep);
  const current = cost?.vehicle.total ?? 0;
  const rides = cost ? taxiRides(cost.summary.saving, money.taxiOneWay) : null;
  const names = (ids: string[]) =>
    ids
      .map((id) => rows.find((r) => r.id === id))
      .filter((r): r is Row => !!r)
      .map(label);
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
                <h3>返納後の月額</h3>
                {!cost ? (
                  <p role="alert">金額を確認してください。</p>
                ) : (
                  <>
                    <p className="figure">
                      {cost.summary.total === null
                        ? "確定不能"
                        : yen(cost.summary.total)}
                    </p>
                    {cost.summary.missingIds.length > 0 && (
                      <p>
                        未算定：{names(cost.summary.missingIds).join("、")}
                        （小計{yen(cost.summary.subtotal)}）
                      </p>
                    )}
                    {cost.summary.saving !== null &&
                      (current === 0 ? (
                        <p>車の維持費を入力すると、差額を比較できます。</p>
                      ) : (
                        <p>
                          現在の維持費（{yen(current)}）との差額：
                          <strong>
                            月{yen(Math.abs(cost.summary.saving))}
                            {cost.summary.saving > 0
                              ? " 減少"
                              : cost.summary.saving < 0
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
                  {MONEY_FIELDS.map(([k, name, unit]) => (
                    <label key={k}>
                      {name}（{unit}）
                      <input
                        type="number"
                        inputMode="numeric"
                        min={k === "inspectionIntervalMonths" ? 1 : 0}
                        value={money[k]}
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
                    </label>
                  ))}
                </div>
                <p>
                  月額合計：<strong>{yen(current)}</strong>
                  {cost && cost.vehicle.reserve > 0 && (
                    <>
                      （支出 {yen(cost.vehicle.cash)}＋積立{" "}
                      {yen(cost.vehicle.reserve)}）
                    </>
                  )}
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
                        value={money.retained}
                        onChange={(e) =>
                          setMoney({
                            ...money,
                            retained: amount(e.target.value),
                          })
                        }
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
                    value={money.taxiOneWay}
                    onChange={(e) =>
                      setMoney({
                        ...money,
                        taxiOneWay: amount(e.target.value),
                      })
                    }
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
                  env={env}
                  row={r}
                  limits={limits}
                  entry={entries[i]}
                  base={bases[i]}
                  taxiFare={money.taxiOneWay}
                  onChange={(p) => patch(r.id, p)}
                  onKind={(kind) =>
                    patch(r.id, {
                      purpose: kind,
                      stayMin: defaultStay(kind),
                      important: kind !== "買い物",
                    })
                  }
                  onApply={(a) => {
                    const prevRow: Record<string, unknown> = {};
                    for (const k of Object.keys(a.row ?? {}))
                      prevRow[k] = r[k as keyof Row];
                    const prevLimits: Record<string, unknown> = {};
                    for (const k of Object.keys(a.limits ?? {}))
                      prevLimits[k] = limits[k as keyof Limits];
                    setUndo({
                      id: r.id,
                      label: a.label,
                      row: prevRow as Partial<Row>,
                      limits: prevLimits as Partial<Limits>,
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
                            setLimits((l) => ({ ...l, ...undo.limits }));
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
                    blankRow(nextId(rows), rows.at(-1)?.from ?? "", "買い物"),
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
              <p className="note">
                施設の位置データ：© OpenStreetMap contributors（ODbL 1.0）
              </p>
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
                      {[0.4, 0.6, 0.8, 1, 1.2].map((s) => (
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
                      {[100, 300, 500, 800, 1000, 1200].map((m) => (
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
                      {[10, 15, 30, 45, 60, 90, 120].map((m) => (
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
                <p className="note">
                  待機時間の上限は、復路と乗継ごとに適用します。施設までの徒歩は、道路データからの推計です。
                </p>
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
