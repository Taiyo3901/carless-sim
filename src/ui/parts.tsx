import {
  cloneElement,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import type { Limits } from "../contracts";
import { Glyph, glyphOf } from "./Glyph";
import { MapPick } from "./MapPick";
import {
  PLACE_GROUPS,
  busOpts,
  clock,
  filterPlaces,
  resim,
  applyLeg,
  legOf,
  type Leg,
  statusView,
  type Alt,
  type Entry,
  type Env,
  type PlaceGroup,
  type Row,
  type Stop,
  type Trouble,
} from "./model";

export type Tab = "money" | "trips" | "settings";

export function Icon({ tab }: { tab: Tab }) {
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

// 「？」ボタン。フォーカス（タップ）で説明が開き、フォーカスが外れるか Esc で閉じる。
function useHelp(name: string, text: ReactNode) {
  const tipId = useId();
  const [open, setOpen] = useState(false);
  const justFocused = useRef(false);
  const button = (
    <button
      type="button"
      className="help-btn"
      aria-label={`${name}の説明`}
      aria-expanded={open}
      aria-controls={tipId}
      onFocus={() => {
        justFocused.current = true;
        setTimeout(() => (justFocused.current = false), 300);
        setOpen(true);
      }}
      onBlur={() => setOpen(false)}
      onClick={() => {
        if (!justFocused.current) setOpen((o) => !o);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <Glyph kind="question" />
    </button>
  );
  const tip = open ? (
    <p className="help-tip" id={tipId} role="note">
      {text}
    </p>
  ) : null;
  return { button, tip, tipId, open };
}

// 見出しに「？」を付けた入力欄。children は id を受け取れる 1 つの入力部品。
export function Field(props: {
  label: string;
  help?: ReactNode;
  className?: string;
  children: ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const id = useId();
  const h = useHelp(props.label, props.help);
  return (
    <div className={"field " + (props.className ?? "")}>
      <div className="field-head">
        <label htmlFor={id}>{props.label}</label>
        {props.help ? h.button : null}
      </div>
      {props.help ? h.tip : null}
      {cloneElement(props.children, {
        id,
        "aria-describedby": h.open ? h.tipId : undefined,
      })}
    </div>
  );
}

// チェック欄。どの行も、左端に同じ大きさの四角が縦一列に並ぶ。
export function Check(props: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
  help?: ReactNode;
  name?: string;
}) {
  const h = useHelp(props.name ?? "この項目", props.help);
  const box = (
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
  if (!props.help) return box;
  return (
    <div>
      <div className="chk-row">
        {box}
        {h.button}
      </div>
      {h.tip}
    </div>
  );
}

// 場所の選択。名前で絞り込み、種別のボタンで範囲を狭める。
export function PlacePicker(props: {
  label: string;
  help?: ReactNode;
  env: Env;
  value: string;
  onChange: (id: string) => void;
  onPoint?: (lat: number, lng: number, name: string) => string;
}) {
  const { env, value } = props;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [map, setMap] = useState(false);
  const [group, setGroup] = useState<PlaceGroup | "すべて">("すべて");
  const hits = open ? filterPlaces(env.items, q, group) : [];
  const SHOW = 30;
  const current = env.items.find((p) => p.id === value);
  const h = useHelp(props.label, props.help);
  return (
    <div className="place">
      <div className="field-head">
        <span className="place-label">{props.label}</span>
        {props.help ? h.button : null}
      </div>
      {h.tip}
      <button
        type="button"
        className="place-btn"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="place-name">
          {current ? current.name : "選択してください"}
        </span>
        {current && <span className="place-note">{current.note}</span>}
        <span className="place-act" aria-hidden="true">
          {open ? (
            <>
              閉じる <Glyph kind="caret-up" />
            </>
          ) : (
            <>
              変更 <Glyph kind="caret-down" />
            </>
          )}
        </span>
      </button>
      {open && (
        <div
          className="place-panel"
          role="group"
          aria-label={`${props.label}を選ぶ`}
        >
          <button
            type="button"
            className="mapopen"
            aria-expanded={map}
            onClick={() => setMap(!map)}
          >
            {map ? (
              <>
                地図を閉じる <Glyph kind="caret-up" />
              </>
            ) : (
              <>
                地図でピンを打って選ぶ <Glyph kind="caret-down" />
              </>
            )}
          </button>
          {map && (
            <MapPick
              env={env}
              value={value}
              onPoint={
                props.onPoint &&
                ((lat, lng, name) => {
                  props.onChange(props.onPoint!(lat, lng, name));
                  setOpen(false);
                  setQ("");
                })
              }
              onPick={(id) => {
                props.onChange(id);
                setOpen(false);
                setQ("");
              }}
              onClose={() => setMap(false)}
            />
          )}
          <input
            type="search"
            autoComplete="off"
            aria-label={`${props.label}を名前で絞り込む`}
            placeholder="名前の一部を入力（例：病院、駅）"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="chips" role="group" aria-label="種別で絞り込む">
            {(["すべて", ...PLACE_GROUPS] as const).map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={group === g}
                onClick={() => setGroup(g)}
              >
                {g}
              </button>
            ))}
          </div>
          <ul>
            {hits.slice(0, SHOW).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={p.id === value}
                  onClick={() => {
                    props.onChange(p.id);
                    setOpen(false);
                    setQ("");
                  }}
                >
                  <span className="place-name">{p.name}</span>
                  <span className="place-note">{p.note}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="note">
            住所での検索は、外部の住所検索を使わない方針のため対応していません。名前か地図で選べます。
          </p>
          <p className="note" role="status">
            {hits.length
              ? hits.length > SHOW
                ? `該当${hits.length}件のうち、先頭${SHOW}件を表示しています。名前を絞り込んでください。`
                : `該当${hits.length}件`
              : "該当する場所がありません。"}
          </p>
        </div>
      )}
    </div>
  );
}

export type PickCtx = {
  entry: Entry;
  row: Row;
  limits: Limits;
  extra: number;
  onChange: (p: Partial<Row>) => void;
};

// 時刻を押したときに開く、前後の便の一覧。乗換案内アプリの「前の便・次の便」にならう。
function BusPicker({ ctx, which }: { ctx: PickCtx; which: "out" | "in" }) {
  const { entry, row: r, limits, extra, onChange } = ctx;
  const [before, setBefore] = useState(0);
  const [after, setAfter] = useState(0);
  const key = which === "out" ? "pickOut" : "pickIn";
  const cur =
    r[key] ??
    (which === "out" ? entry.result.outbound?.id : entry.result.inbound?.id);
  const list = busOpts(
    which === "out" ? entry.candidates.out : entry.candidates.back,
    cur,
  );
  const at = Math.max(
    0,
    list.findIndex((b) => b.id === cur),
  );
  const lo = Math.max(0, at - 2 - before);
  const hi = Math.min(list.length, at + 3 + after);
  const rows = list.slice(lo, hi).map((b) => ({
    b,
    x: applyLeg(
      r,
      resim(entry, {}, limits, extra, {
        out: which === "out" ? b.id : r.pickOut,
        in: which === "in" ? b.id : r.pickIn,
      }),
    ),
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
          <Glyph kind="caret-up" /> さらに前の便
        </button>
      )}
      <ul>
        {rows.map(({ b, x }) => {
          const v = statusView(x.status, legOf(r));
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
                  {b.line}
                  {b.transfers > 0 && `／乗換${b.transfers}回`}／
                  {b.fare === null
                    ? "運賃不明"
                    : `運賃${b.fare.toLocaleString()}円`}
                </span>
                <span className={"chip " + v.tone}>
                  <Glyph kind={glyphOf(v.mark)} /> {v.label}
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
          <Glyph kind="caret-down" /> さらに後の便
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

// 「1本前／1本後」：乗換案内アプリと同じく、隣の便へ 1 つずつ動かす。
function Step({ ctx, which }: { ctx: PickCtx; which: "out" | "in" }) {
  const { entry, row: r, onChange } = ctx;
  const key = which === "out" ? "pickOut" : "pickIn";
  const cur =
    r[key] ??
    (which === "out" ? entry.result.outbound?.id : entry.result.inbound?.id);
  const list = busOpts(
    which === "out" ? entry.candidates.out : entry.candidates.back,
    cur,
  );
  const at = list.findIndex((b) => b.id === cur);
  if (at < 0) return null;
  const name = which === "out" ? "行き" : "帰り";
  return (
    <span className="step">
      <button
        type="button"
        disabled={at === 0}
        aria-label={`${name}を1本前の便にする`}
        onClick={() => onChange({ [key]: list[at - 1].id })}
      >
        ◀ 1本前
      </button>
      <button
        type="button"
        disabled={at === list.length - 1}
        aria-label={`${name}を1本後の便にする`}
        onClick={() => onChange({ [key]: list[at + 1].id })}
      >
        1本後 ▶
      </button>
    </span>
  );
}

// 往路・用件・復路を、路線図のように縦の線でつなぐ。
export function Route({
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
                  <Glyph kind={open === pick ? "caret-up" : "caret-down"} />
                </button>
              ) : (
                <time>{clock(s.t)}</time>
              )}
              <span className="dot" aria-hidden="true" />
              <div>
                <strong>{s.title}</strong>
                {s.sub && <span>{s.sub}</span>}
                {flag && s.problem && s.link === "wait" && (
                  <span className="flag">
                    <Glyph kind="triangle-fill" /> {flag}
                  </span>
                )}
                {pick && picker && <Step ctx={picker} which={pick} />}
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
    </>
  );
}

// 困難の内容を、見出し・数値・棒グラフで示す。
export function TroubleBox({ t }: { t: Trouble }) {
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
              <Glyph kind="triangle-fill" />{" "}
              <strong>{g.value - g.limit}分</strong>超過
            </span>
          </p>
        </div>
      )}
    </div>
  );
}

// 代替案。再判定で成立した案だけを出し、押すと設定に反映する。
export function Alternatives(props: {
  alts: Alt[];
  leg?: Leg;
  onApply: (a: Alt) => void;
}) {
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
          const v = a.status ? statusView(a.status, props.leg) : null;
          return (
            <li key={a.id} className={i === 0 ? "best" : undefined}>
              {i === 0 && <span className="rec">おすすめ</span>}
              <strong className="alt-title">{a.label}</strong>
              <p className="alt-change">{a.change}</p>
              {v && (
                <p className="alt-after">
                  適用後：
                  <span className={"chip " + v.tone}>
                    <Glyph kind={glyphOf(v.mark)} /> {v.label}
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
