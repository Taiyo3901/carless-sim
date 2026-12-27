// 画面用の純粋関数。判定そのものは engine（lifeReport / simulate / estimate）に任せ、
// ここでは「画面に出す形への変換」と「判定結果を使った代替案の探索」だけを行う。
import type { Limits, Outing, Path, Result, Status } from "../contracts";
import {
  estimate,
  lifeReport,
  monthlyVehicleCost,
  simulate,
  type SimData,
  type VehicleCosts,
} from "../engine";
import {
  examples,
  locations,
  resolvePlans,
  standard,
  type Api,
  type Draft,
} from "../engine/household";
import { createSearch, type Category } from "../engine/search";

// ---- 外出の行 ----

export const KINDS = ["通院", "買い物", "交流", "通勤", "その他"] as const;
export const kindLabel = (k: string) => (k === "買い物" ? "ショッピング" : k);
export const defaultStay = (kind: string) => (kind === "通院" ? 90 : 45);
export const STAYS = [15, 30, 45, 60, 90, 120, 150, 180];

export type Leg = "round" | "one";
export const LEG_LABEL: Record<Leg, string> = {
  round: "往復",
  one: "片道",
};
export const legOf = (r: { leg?: Leg }): Leg => r.leg ?? "round";
export type Row = Draft & {
  leg?: Leg; // 往復・片道。未指定は往復
  pickOut?: string; // 本人が選んだ往路の便（経路ID）。未指定なら自動
  pickIn?: string; // 本人が選んだ復路の便（経路ID）
  fresh?: boolean; // 追加直後
};
export const DEFAULT_LIMITS: Limits = { ...standard };

export function clock(m: number) {
  return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
}
// "HH:MM" と運行日0時からの分数を相互に変換する
export const toHHMM = (m: number) =>
  Number.isFinite(m)
    ? String(Math.floor(m / 60)).padStart(2, "0") +
      ":" +
      String(m % 60).padStart(2, "0")
    : "";
export function fromHHMM(v: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

export const sampleRows = (): Row[] => examples.map((x) => ({ ...x }));
export function blankRow(id: string, from = "", kind = "通院"): Row {
  return {
    ...examples[0],
    id,
    purpose: kind,
    from,
    to: "",
    arriveBy: kind === "通院" ? 600 : 660,
    stayMin: defaultStay(kind),
    important: kind !== "買い物",
    monthlyCount: 1,
    taxi: false,
    extraMin: 0,
    fresh: true,
  };
}
export const nextId = (rows: Row[]) =>
  String(Math.max(0, ...rows.map((r) => Number(r.id) || 0)) + 1);

// 入力の不備。null なら判定できる。
export function rowIssue(r: Row): string | null {
  if (!r.from || !r.to) return "出発地点と到着地点を選んでください";
  if (r.from === r.to) return "出発地点と到着地点が同じです";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return "日付を入力してください";
  if (!Number.isInteger(r.arriveBy) || r.arriveBy < 0)
    return "時刻を入力してください";
  if (!Number.isInteger(r.stayMin) || r.stayMin < 0 || r.stayMin > 1440)
    return "滞在時間を確認してください";
  if (
    !Number.isInteger(r.monthlyCount) ||
    r.monthlyCount < 1 ||
    r.monthlyCount > 100
  )
    return "月間回数を確認してください";
  return null;
}

export const toOuting = (r: Row): Outing => ({
  id: r.id,
  from: r.from,
  to: r.to,
  purpose: r.purpose,
  date: r.date,
  arriveBy: r.arriveBy,
  stayMin: r.stayMin,
  monthlyCount: r.monthlyCount,
  important: r.important,
  fixedStart: r.fixedStart,
});

// ---- 場所 ----

export const PLACE_GROUPS = [
  "バス停",
  "医療",
  "買い物・金融",
  "交流・公共",
  "その他",
] as const;
export type PlaceGroup = (typeof PLACE_GROUPS)[number];
const GROUP_OF: Record<string, PlaceGroup> = {
  hospital: "医療",
  clinic: "医療",
  pharmacy: "医療",
  supermarket: "買い物・金融",
  bank: "買い物・金融",
  community_centre: "交流・公共",
  library: "交流・公共",
  cafe: "交流・公共",
  park: "その他",
  bench: "その他",
  toilets: "その他",
};
export type MapPoint = {
  id: string;
  name: string;
  group: PlaceGroup;
  lat: number;
  lng: number;
};
export type PlaceItem = {
  id: string;
  name: string;
  group: PlaceGroup;
  note: string; // 種別や事業者
  hay: string; // 検索用
};
const norm = (s: string) =>
  s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

// ---- 地図で打った地点 ----
// 徒歩の経路は収録施設だけが事前計算されている。打った地点は直線距離×1.3の推計で、
// 実測ではない。座標は端末内のメモリだけで扱う。
export type CustomPoint = {
  id: string;
  name: string;
  lat: number;
  lng: number;
};
const DETOUR = 1.3;
const CUSTOM_REACH_M = 2000;
const rad = Math.PI / 180;
function straight(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
) {
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function nearestStopName(api: Api, p: { lat: number; lng: number }) {
  let best: { name: string; d: number } | null = null;
  for (const s of api.stops) {
    const d = straight(p, s);
    if (!best || d < best.d) best = { name: s.name, d };
  }
  return best?.name ?? "";
}
/** 打った地点を施設として加えた検索器。徒歩は直線距離×1.3の推計。 */
export function withPoints(api: Api, custom: CustomPoint[]): Api {
  if (!custom.length) return api;
  const items = custom.map((c) => {
    const walk: Record<string, number> = {};
    for (const s of api.stops) {
      const m = Math.round(straight(c, s) * DETOUR);
      if (m <= CUSTOM_REACH_M) walk[s.id] = m;
    }
    return {
      id: c.id,
      name: c.name,
      lat: c.lat,
      lng: c.lng,
      category: "other" as unknown as Category,
      hours: "",
      walk,
      fromStop: { ...walk },
    };
  });
  return createSearch(api.feeds, {
    ...api.osm,
    items: [...api.osm.items, ...items],
  });
}

export function makeEnv(api: Api, custom: CustomPoint[] = []) {
  const places = locations(api);
  for (const c of custom)
    places.set(c.id, { name: c.name, label: c.name, ids: c.id });
  const facility = new Map(api.osm.items.map((x) => [x.id, x]));
  const stop = new Map(
    api.stops.map((s) => [
      s.id,
      s.name + (s.platform ? "（" + s.platform + "）" : ""),
    ]),
  );
  const customIds = new Set(custom.map((c) => c.id));
  const items: PlaceItem[] = [...places].map(([id, p]) => {
    const f = facility.get(id);
    if (customIds.has(id))
      return {
        id,
        name: p.name,
        group: "その他" as PlaceGroup,
        note: "地図で指定",
        hay: norm(p.name),
      };
    const note = (
      p.label.startsWith(p.name)
        ? p.label.slice(p.name.length).replace(/^ · /, "")
        : p.label
    )
      .replace(/\s*-?\d+\.\d+\s*,\s*-?\d+\.\d+/, "")
      .trim();
    return {
      id,
      name: p.name,
      group: f ? (GROUP_OF[f.category] ?? "その他") : "バス停",
      note,
      hay: norm(p.name + note),
    };
  });
  const stopPos = new Map(api.stops.map((x) => [x.id, x]));
  const customPos = new Map(custom.map((c) => [c.id, c]));
  // 地点の座標（収録地点・バス停・地図で打った地点）。距離の目安にだけ使う
  const pos = (id: string) => {
    const ids = places.get(id)?.ids ?? id;
    for (const x of Array.isArray(ids) ? ids : [ids]) {
      const q = customPos.get(x) ?? facility.get(x) ?? stopPos.get(x);
      if (q) return { lat: q.lat, lng: q.lng };
    }
    return null;
  };
  // 地図に描く点（収録済みの地点だけ。住所は扱わない）
  const points: MapPoint[] = [];
  for (const it of items) {
    const q = facility.get(it.id) ?? stopPos.get(it.id);
    if (q)
      points.push({
        id: it.id,
        name: it.name,
        group: it.group,
        lat: q.lat,
        lng: q.lng,
      });
  }
  const feedRange = api.feeds.reduce(
    (a, f) => ({
      min: !a.min || f.start < a.min ? f.start : a.min,
      max: !a.max || f.end > a.max ? f.end : a.max,
    }),
    { min: "", max: "" },
  );
  return {
    api,
    places,
    items,
    points,
    feedRange,
    stopName: (id: string) => stop.get(id) ?? id,
    placeName: (id: string) => places.get(id)?.name ?? "",
    pos,
  };
}
export type Env = ReturnType<typeof makeEnv>;

// 検索語とグループで絞る。前方一致を先に、次に名前の短い順。
export function filterPlaces(
  items: PlaceItem[],
  query: string,
  group: PlaceGroup | "すべて",
): PlaceItem[] {
  const q = norm(query);
  return items
    .filter(
      (p) => (group === "すべて" || p.group === group) && p.hay.includes(q),
    )
    .sort(
      (a, b) =>
        Number(norm(b.name).startsWith(q)) -
          Number(norm(a.name).startsWith(q)) ||
        (a.group === "バス停" ? 1 : 0) - (b.group === "バス停" ? 1 : 0) ||
        a.name.length - b.name.length ||
        a.name.localeCompare(b.name, "ja"),
    );
}

// ---- 判定 ----

export type Entry = ReturnType<typeof lifeReport>["entries"][number];

const cache = new Map<string, Entry | null>();
function compute(env: Env, r: Row, limits: Limits): Entry | null {
  try {
    const [plan] = resolvePlans(env.places, [r]);
    return lifeReport(env.api, [plan], limits).entries[0];
  } catch {
    return null;
  }
}
/**
 * 往復の判定結果を、片道の外出向けに読み替える。
 * 片道：出発から到着まで、希望時刻までに着く便が見つかれば成立する。帰りは見ない。
 */
export function applyLeg(r: Pick<Row, "leg">, res: Result): Result {
  if (legOf(r) === "round") return res;
  const o = res.outbound;
  if (!o) return res;
  return {
    ...res,
    status: o.reservation === "none" ? "ok" : "conditional",
    reason:
      o.reservation === "none"
        ? "設定条件内で移動できます"
        : o.reservation === "required"
          ? "予約が必要です"
          : "予約条件を確認してください",
    inbound: null,
    home: null,
    waitMin: null,
    fare: o.fare,
  };
}

export function report(env: Env, r: Row, limits: Limits): Entry | null {
  if (rowIssue(r)) return null;
  const key = JSON.stringify([
    r.id,
    r.purpose,
    r.from,
    r.to,
    r.date,
    r.arriveBy,
    r.stayMin,
    r.monthlyCount,
    r.important,
    r.fixedStart,
    r.extraMin,
    legOf(r),
    r.pickOut,
    r.pickIn,
    limits,
  ]);
  if (cache.has(key)) return cache.get(key)!;
  const raw = compute(env, r, limits);
  const entry =
    raw && legOf(r) !== "round"
      ? { ...raw, result: applyLeg(r, raw.result) }
      : raw;
  if (cache.size > 300) cache.clear();
  cache.set(key, entry);
  return entry;
}

export function errorResult(id: string, reason: string): Result {
  return {
    outingId: id,
    status: "error",
    reason,
    outbound: null,
    inbound: null,
    leave: null,
    finish: null,
    home: null,
    waitMin: null,
    fare: null,
  };
}
export const resultOf = (r: Row, e: Entry | null): Result =>
  e?.result ?? errorResult(r.id, rowIssue(r) ?? "入力条件を確認してください");

type Picks = { out?: string; in?: string };
const choose = (paths: Path[], from: string, to: string, id?: string) =>
  id && paths.some((p) => p.id === id)
    ? paths.filter((p) => (p.from === from && p.to === to ? p.id === id : true))
    : paths;
// 候補の便（entry.data）に対して、条件だけを変えて再判定する。経路検索はやり直さない。
export function resim(
  e: Entry,
  patch: Partial<Outing>,
  limits: Limits,
  extra: number,
  picks: Picks = {},
): Result {
  const o = { ...e.outing, ...patch };
  const data: SimData = {
    ...e.data,
    paths: choose(
      choose(e.data.paths, o.from, o.to, picks.out),
      o.to,
      o.from,
      picks.in,
    ),
  };
  return simulate(data, o, limits, extra);
}

// ---- 表示 ----

type View = { label: string; mark: string; tone: string };
export function statusView(s: Status, leg: Leg = "round"): View {
  switch (s) {
    case "ok":
      return {
        label: leg === "one" ? "片道可能" : "往復可能",
        mark: "○",
        tone: "ok",
      };
    case "conditional":
      return { label: "要予約", mark: "△", tone: "warn" };
    case "return_hard":
      return { label: "復路が困難", mark: "▲", tone: "hard" };
    case "outbound_hard":
      return { label: "往路が困難", mark: "×", tone: "hard" };
    case "unknown":
      return { label: "判定不能", mark: "？", tone: "unknown" };
    default:
      return { label: "入力を要確認", mark: "！", tone: "unknown" };
  }
}

export function reasonText(r: Result, l: Limits, leg: Leg = "round"): string {
  const way = leg === "one" ? "片道で移動可能" : "往復可能";
  switch (r.status) {
    case "ok":
      return `設定条件内で${way}`;
    case "conditional":
      return `${way}（予約が前提）`;
    case "return_hard":
      return r.waitMin !== null && r.waitMin > l.maxWaitMin
        ? `復路の待機が上限を${r.waitMin - l.maxWaitMin}分超過`
        : "条件内で乗車できる復路便なし";
    case "outbound_hard":
      return "希望時刻に間に合う往路便なし";
    case "unknown":
      return r.reason || "時刻表の未収録により判定不能";
    default:
      return r.reason || "入力条件を要確認";
  }
}

// 困難・判定不能の内容を、平易な見出しと数値で示す。
export type Trouble = {
  title: string;
  lead: string;
  gauge?: { value: number; limit: number };
};
export function troubleView(r: Result, l: Limits): Trouble | null {
  switch (r.status) {
    case "return_hard":
      return r.waitMin !== null && r.waitMin > l.maxWaitMin
        ? {
            title: "帰りのバスまで、待ち時間が長すぎます",
            lead: `用件の終了後、帰りの便まで${r.waitMin}分待つ必要があります。上限は${l.maxWaitMin}分です。`,
            gauge: { value: r.waitMin, limit: l.maxWaitMin },
          }
        : {
            title: "帰りに乗れる便がありません",
            lead: "用件の終了後、条件内で乗れる帰りの便がありません。",
          };
    case "outbound_hard":
      return {
        title: "行きのバスが間に合いません",
        lead: "希望時刻までに着く便がありません（徒歩の上限を含む）。",
      };
    case "unknown":
      return {
        title: "この条件では判定できません",
        lead: r.reason || "時刻表が未収録のため、往復できるか判定できません。",
      };
    case "error":
      return {
        title: "入力を確認してください",
        lead: r.reason || "入力の値が正しくないため、判定できません。",
      };
    default:
      return null;
  }
}

const isHard = (s: Status) => s === "return_hard" || s === "outbound_hard";
const isUnknown = (s: Status) => s === "unknown" || s === "error";

export type Summary = {
  total: number;
  ok: number;
  conditional: number;
  hard: number;
  unknown: number;
  monthlyTotal: number;
  monthlyOk: number;
  headline: string;
  monthly: string;
  issues: string[];
};
export function summarize(
  rows: { label: string; monthlyCount: number; important: boolean }[],
  results: Pick<Result, "status" | "reason">[],
  reason: (i: number) => string = (i) => results[i].reason,
): Summary {
  const total = rows.length;
  const st = results.map((r) => r.status);
  const ok = st.filter((s) => s === "ok").length;
  const conditional = st.filter((s) => s === "conditional").length;
  const hard = st.filter(isHard).length;
  const unknown = st.filter(isUnknown).length;
  const monthlyTotal = rows.reduce((a, r) => a + r.monthlyCount, 0);
  const monthlyOk = rows.reduce(
    (a, r, i) => a + (st[i] === "ok" ? r.monthlyCount : 0),
    0,
  );
  const issues = rows.flatMap((r, i) =>
    r.important && st[i] !== "ok" ? [`${r.label}：${reason(i)}`] : [],
  );
  const parts = [`外出${total}件のうち、${ok}件が設定条件内で成立します。`];
  if (conditional) parts.push(`要予約が${conditional}件あります。`);
  if (hard) parts.push(`${hard}件は条件を満たす便がありません。`);
  if (unknown) parts.push(`${unknown}件は判定できません。`);
  return {
    total,
    ok,
    conditional,
    hard,
    unknown,
    monthlyTotal,
    monthlyOk,
    headline: total ? parts.join("") : "外出が未登録です。",
    monthly: total
      ? `月間${monthlyTotal}回のうち、${monthlyOk}回分が往復可能です。`
      : "",
    issues,
  };
}

// ---- 金額 ----

export type Money = VehicleCosts & {
  retained: number;
  taxiOneWay: number;
};
// 初期値は架空の例（月額の合計 32,000円）
export const SAMPLE_MONEY: Money = {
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
};
export const EMPTY_MONEY: Money = {
  annualTax: 0,
  annualInsurance: 0,
  annualMaintenance: 0,
  inspectionCost: 0,
  inspectionIntervalMonths: 24,
  monthlyParking: 0,
  monthlyFuel: 0,
  monthlyReplacementReserve: 0,
  retained: 0,
  taxiOneWay: 0, // 0は距離から自動
};
export function vehicleMonthly(m: Money) {
  try {
    return monthlyVehicleCost(m);
  } catch {
    return null;
  }
}
export function costOf(
  rows: Row[],
  entries: (Entry | null)[],
  m: Money,
  keep: boolean,
) {
  const v = vehicleMonthly(m);
  if (!v) return null;
  const outings = rows.map(toOuting);
  const results = rows.map((r, i) => resultOf(r, entries[i]));
  try {
    return {
      vehicle: v,
      summary: estimate(outings, results, {
        current: v.total,
        retained: keep ? m.retained : 0,
        taxiOneWay: m.taxiOneWay,
        taxiReturnIds: rows.filter((r) => r.taxi).map((r) => r.id),
        discount: 0,
      }),
    };
  } catch {
    return null;
  }
}
export function taxiRides(saving: number | null, oneWay: number) {
  return saving !== null && oneWay > 0
    ? Math.floor(Math.max(0, saving) / oneWay)
    : null;
}

// ---- タクシー運賃の目安 ----
// 山形地区の上限運賃（普通車・距離制）。東北運輸局が令和8年2月19日に公表、3月20日実施。
export const TAXI_TARIFF = {
  baseM: 1200,
  base: 700,
  stepM: 240,
  step: 100,
  url: "https://wwwtb.mlit.go.jp/tohoku/content/000368063.pdf",
  published: "2026-02-19",
  effective: "2026-03-20",
} as const;
/** 道なりの距離（m）から片道運賃を出す。迎車料金・深夜割増・待ち時間は含めない。 */
export function taxiFareFor(roadMeters: number) {
  const t = TAXI_TARIFF;
  if (!Number.isFinite(roadMeters) || roadMeters < 0) return null;
  return (
    t.base + Math.max(0, Math.ceil((roadMeters - t.baseM) / t.stepM)) * t.step
  );
}
/** 2地点の片道運賃。手入力の固定額があればそれを使う。座標がなければnull。 */
export function taxiOneWayFor(
  env: Pick<Env, "pos">,
  r: Pick<Row, "from" | "to">,
  fixed: number,
) {
  if (fixed > 0) return fixed;
  const a = r.from ? env.pos(r.from) : null;
  const b = r.to ? env.pos(r.to) : null;
  if (!a || !b) return null;
  return taxiFareFor(straight(a, b) * DETOUR);
}

export type CostLine = {
  id: string;
  label: string;
  count: number;
  how: "bus" | "busTaxi" | "taxi";
  legs: 1 | 2;
  perTrip: number | null;
  monthly: number | null;
};
/** 外出ごとの月額。バスで往復できない外出は、タクシー往復に置き換えて見積もる。 */
export function costLines(
  env: Pick<Env, "pos" | "placeName">,
  rows: Row[],
  results: Pick<Result, "status" | "outbound" | "fare">[],
  fixedTaxi: number,
): CostLine[] {
  return rows.flatMap((r, i) => {
    if (!r.from || !r.to) return [];
    const res = results[i];
    const one = taxiOneWayFor(env, r, fixedTaxi);
    const out = res?.outbound?.fare ?? null;
    const legs = legOf(r) === "round" ? 2 : 1;
    let how: CostLine["how"] = "taxi";
    let perTrip: number | null = one === null ? null : one * legs;
    if (r.taxi && legs === 1) {
      how = "taxi";
    } else if (r.taxi && res?.outbound) {
      how = "busTaxi";
      perTrip = out !== null && one !== null ? out + one : null;
    } else if (res && (res.status === "ok" || res.status === "conditional")) {
      how = "bus";
      perTrip = res.fare;
    }
    return [
      {
        id: r.id,
        label: `${env.placeName(r.from)} → ${env.placeName(r.to)}`,
        count: r.monthlyCount,
        how,
        legs,
        perTrip,
        monthly: perTrip === null ? null : perTrip * r.monthlyCount,
      },
    ];
  });
}
export function moneyPlan(lines: CostLine[], retained: number) {
  const missing = lines.filter((l) => l.monthly === null);
  const trips = lines.reduce((a, l) => a + (l.monthly ?? 0), 0);
  return {
    trips,
    retained,
    missing: missing.length,
    taxiOnly: lines.filter((l) => l.how === "taxi").length,
    total: missing.length ? null : trips + retained,
  };
}

// ---- 出典と有効期間 ----

export function feedNotes(api: Api, today: string) {
  return api.feeds.map((f) => ({
    id: f.id,
    label: f.label,
    url: f.url,
    license: f.license,
    start: f.start,
    end: f.end,
    state:
      today > f.end
        ? "期限切れ"
        : today < f.start
          ? "適用前"
          : Date.parse(f.end) - Date.parse(today) <= 30 * 86400000
            ? "更新時期"
            : "",
  }));
}

// ---- 路線図 ----

export type Stop = {
  t: number;
  title: string;
  sub?: string;
  link: "bus" | "wait" | "walk" | "stay" | "none";
  pick?: "out" | "in"; // 時刻を押すと前後の便に変更できる乗車行
  problem?: boolean; // 判定が困難になっている箇所
};
export function itinerary(
  r: Result,
  speed: number,
  name: (id: string) => string,
): Stop[] {
  const o = r.outbound;
  if (!o || r.leave === null || r.finish === null || !(speed > 0)) return [];
  if (!o) return [];
  const mins = (m: number) => Math.ceil(m / (60 * speed));
  const fare = (p: Path) =>
    p.fare === null ? "運賃不明" : `運賃${p.fare.toLocaleString()}円`;
  const hard = r.status === "return_hard";
  const out: Stop[] = [];
  // 1本または乗換を含む経路を、乗車・下車の行に展開する
  const leg = (p: Path, which: "out" | "in") => {
    p.rides.forEach((ride, i) => {
      const last = i === p.rides.length - 1;
      const wait =
        i > 0 ? ride.dep - p.rides[i - 1].arr - mins(p.walkM[i]) : null;
      out.push({
        t: ride.dep,
        title: `${name(ride.from)} 乗車`,
        sub: [
          ride.line,
          i === 0 ? fare(p) : null,
          wait !== null ? `乗換の待ち${wait}分` : null,
        ]
          .filter(Boolean)
          .join("／"),
        link: "bus",
        pick: i === 0 ? which : undefined,
        problem: which === "in" && hard,
      });
      const walkAfter = last ? p.walkM.at(-1)! : p.walkM[i + 1];
      out.push({
        t: ride.arr,
        title: `${name(ride.to)} ${last ? "下車" : "下車・乗換"}`,
        sub:
          walkAfter > 0
            ? `${last ? (which === "out" ? "施設まで" : "到着地点まで") : "乗り場まで"}徒歩${mins(walkAfter)}分（${walkAfter}m）`
            : undefined,
        link: last ? (which === "out" ? "stay" : "none") : "walk",
      });
    });
  };
  const wb = o.walkM[0];
  out.push({
    t: r.leave,
    title: "出発",
    sub: wb > 0 ? `乗り場まで徒歩${mins(wb)}分（${wb}m）` : undefined,
    link: wb > 0 ? "walk" : "none",
  });
  leg(o, "out");
  out.push({
    t: r.finish,
    title: r.inbound || r.status === "return_hard" ? "用件終了" : "到着",
    sub: r.waitMin !== null ? `復路の待機 ${r.waitMin}分` : undefined,
    link: r.inbound ? "wait" : "none",
    problem: hard,
  });
  if (r.inbound) {
    leg(r.inbound, "in");
    const last = out.at(-1)!;
    const wa = r.inbound.walkM.at(-1)!;
    if (wa > 0 && r.home !== null)
      out.push({ t: r.home, title: "帰着", link: "none" });
    else last.title = last.title.replace("下車", "下車・帰着");
  }
  return out;
}

// ---- 便の選択 ----

export type BusOpt = {
  id: string;
  dep: number;
  arr: number;
  line: string;
  fare: number | null;
  transfers: number;
};
// 時刻・路線・運賃が同じ便は、徒歩の短い経路ひとつにまとめる（選択中の便は必ず残す）。
export function busOpts(paths: Path[], keep?: string): BusOpt[] {
  const walk = (p: Path) => p.walkM.reduce((a, b) => a + b, 0);
  const best = new Map<string, Path>();
  for (const p of paths) {
    const key = [
      p.rides[0].dep,
      p.rides.at(-1)!.arr,
      p.rides.map((x) => x.line).join(">"),
      p.fare,
    ].join("|");
    const old = best.get(key);
    if (!old || (old.id !== keep && (p.id === keep || walk(p) < walk(old))))
      best.set(key, p);
  }
  return [...best.values()]
    .map((p) => ({
      id: p.id,
      dep: p.rides[0].dep,
      arr: p.rides.at(-1)!.arr,
      line: p.rides.map((x) => x.line).join(" → "),
      fare: p.fare,
      transfers: p.rides.length - 1,
    }))
    .sort((a, b) => a.dep - b.dep || a.arr - b.arr);
}
export function around<T extends { id: string }>(
  list: T[],
  currentId: string | undefined,
  span: number,
): T[] {
  const i = list.findIndex((x) => x.id === currentId);
  if (i < 0) return list.slice(0, span * 2 + 1);
  return list.slice(Math.max(0, i - span), i + span + 1);
}

// ---- 代替案 ----

export type Alt = {
  id: string;
  label: string;
  detail: string;
  change: string; // 変更前 → 変更後
  status?: Status; // 適用後の判定
  wait?: number | null; // 適用後の復路の待機
  row?: Partial<Row>;
  limits?: Partial<Limits>;
};

const WIDE = 1800; // 検索時の到着期限（候補の便を、その日の全体から集める）

// 困難・判定不能のとき、実際に再判定して「成立する」案だけを返す。
export function alternatives(
  env: Env,
  r: Row,
  limits: Limits,
  entry: Entry | null,
  taxiFare: number,
): Alt[] {
  const cur = entry?.result;
  if (!cur || !["return_hard", "outbound_hard", "unknown"].includes(cur.status))
    return [];
  const good = (x: Result) => x.status === "ok" || x.status === "conditional";
  const none = { pickOut: undefined, pickIn: undefined };
  const wide = report(env, { ...r, ...none, arriveBy: WIDE }, limits);
  const alts: Alt[] = [];
  const add = (a: Omit<Alt, "status" | "wait">, x?: Result) =>
    alts.push({ ...a, status: x?.status, wait: x?.waitMin });
  const speed = limits.speedMps;
  const oneWay = legOf(r) !== "round";
  // 片道の外出は、往復の再判定結果を片道向けに読み替えて評価する
  const sim = (...a: Parameters<typeof resim>) => applyLeg(r, resim(...a));

  if ((r.pickOut || r.pickIn) && entry) {
    const x = sim(entry, {}, limits, r.extraMin);
    if (good(x))
      add(
        {
          id: "auto",
          label: "便の指定を解除して自動選択",
          detail: "条件内で成立する便の組み合わせがあります",
          change: "指定した便 → 自動選択",
          row: none,
        },
        x,
      );
  }

  if (wide) {
    const ats = [
      ...new Set(
        wide.candidates.out.map(
          (p) =>
            p.rides.at(-1)!.arr + Math.ceil(p.walkM.at(-1)! / (60 * speed)),
        ),
      ),
    ]
      .filter((a) => a !== r.arriveBy)
      .sort((a, b) => Math.abs(a - r.arriveBy) - Math.abs(b - r.arriveBy));
    const timeName = r.purpose === "通院" ? "予約時刻" : "希望到着時刻";
    let found = 0;
    for (const a of ats) {
      const x = sim(wide, { arriveBy: a }, limits, r.extraMin);
      if (!good(x)) continue;
      add(
        {
          id: "time-" + a,
          label: `${timeName}を${clock(a)}に変更`,
          detail: "",
          change: `${clock(r.arriveBy)} → ${clock(a)}`,
          row: { ...none, arriveBy: a },
        },
        x,
      );
      if (++found >= 2) break;
    }

    for (const m of (oneWay ? [] : STAYS.filter((m) => m !== r.stayMin)).sort(
      (a, b) => Math.abs(a - r.stayMin) - Math.abs(b - r.stayMin),
    )) {
      const x = sim(
        wide,
        { arriveBy: r.arriveBy, stayMin: m },
        limits,
        r.extraMin,
      );
      if (!good(x)) continue;
      add(
        {
          id: "stay-" + m,
          label: `滞在時間を${m}分に変更`,
          detail: "",
          change: `${r.stayMin}分 → ${m}分`,
          row: { ...none, stayMin: m },
        },
        x,
      );
      break;
    }

    for (const w of (oneWay ? [] : [45, 60, 90]).filter(
      (w) => w > limits.maxWaitMin,
    )) {
      const l = { ...limits, maxWaitMin: w };
      const x = sim(wide, { arriveBy: r.arriveBy }, l, r.extraMin);
      if (!good(x)) continue;
      add(
        {
          id: "wait-" + w,
          label: `復路の待機上限を${w}分に緩和`,
          detail: "判定条件は全ての外出に適用されます",
          change: `${limits.maxWaitMin}分 → ${w}分`,
          row: none,
          limits: { maxWaitMin: w },
        },
        x,
      );
      break;
    }
  }

  // 検索条件そのものを広げる案（経路検索をやり直す）
  const search = (patch: Partial<Limits>) =>
    report(env, { ...r, ...none }, { ...limits, ...patch })?.result;
  if (limits.maxTransfers === 0) {
    const x = search({ maxTransfers: 1 });
    if (x && good(x))
      add(
        {
          id: "transfer",
          label: "乗換1回まで許可",
          detail: "判定条件は全ての外出に適用されます",
          change: "乗換なし → 1回まで",
          row: none,
          limits: { maxTransfers: 1 },
        },
        x,
      );
  }
  for (const w of [800, 1200].filter((w) => w > limits.maxWalkM)) {
    const x = search({ maxWalkM: w });
    if (!x || !good(x)) continue;
    add(
      {
        id: "walk-" + w,
        label: `徒歩の上限を${w}mに緩和`,
        detail: "判定条件は全ての外出に適用されます",
        change: `${limits.maxWalkM}m → ${w}m`,
        row: none,
        limits: { maxWalkM: w },
      },
      x,
    );
    break;
  }

  if (oneWay && !r.taxi) {
    add({
      id: "taxi",
      label: "タクシーで移動",
      detail:
        taxiFare > 0
          ? `1回あたり${taxiFare.toLocaleString()}円（運賃の目安）`
          : "費用は未算定",
      change: "バス → タクシー",
      row: { taxi: true },
    });
  } else if (cur.status === "return_hard" && cur.outbound && !r.taxi) {
    const fare = cur.outbound.fare;
    add({
      id: "taxi",
      label: "復路のみタクシーに変更",
      detail:
        fare !== null && taxiFare > 0
          ? `1回あたり${(fare + taxiFare).toLocaleString()}円（往路バス＋タクシー片道${taxiFare.toLocaleString()}円の目安）`
          : "費用は未算定",
      change: "復路 バス → タクシー",
      row: { taxi: true },
    });
  }
  return alts.slice(0, 6);
}

// ---- 料金の案内 ----

export type FareLine = { label: string; amount: number | null; note?: string };
export type FareGuide = {
  lines: FareLine[];
  roundTrip: number | null;
  monthly: number | null;
};
// 行き・帰りの料金。帰りをタクシーにした場合は、距離から出した運賃の目安を使う。
export function fareGuide(
  result: Pick<Result, "outbound" | "inbound">,
  r: Pick<Row, "taxi" | "monthlyCount" | "leg">,
  taxiFare: number,
): FareGuide {
  if (legOf(r) !== "round") {
    const fare = r.taxi
      ? taxiFare > 0
        ? taxiFare
        : null
      : (result.outbound?.fare ?? null);
    return {
      lines: [
        r.taxi
          ? { label: "タクシー", amount: fare, note: "運賃は目安" }
          : { label: "バス", amount: fare },
      ],
      roundTrip: fare,
      monthly: fare === null ? null : fare * r.monthlyCount,
    };
  }
  const out = result.outbound?.fare ?? null;
  const back = r.taxi
    ? taxiFare > 0
      ? taxiFare
      : null
    : (result.inbound?.fare ?? null);
  const lines: FareLine[] = [
    { label: "行き バス", amount: result.outbound ? out : null },
    r.taxi
      ? { label: "帰り タクシー", amount: back, note: "運賃は目安" }
      : { label: "帰り バス", amount: result.inbound ? back : null },
  ];
  const roundTrip =
    out !== null && back !== null && result.outbound ? out + back : null;
  return {
    lines,
    roundTrip,
    monthly: roundTrip === null ? null : roundTrip * r.monthlyCount,
  };
}

// 帰りをタクシーにした外出は、帰りのバスの判定を使わない。
export function withTaxi<T extends Result>(r: Row, result: T): T {
  if (r.taxi && legOf(r) !== "round")
    return {
      ...result,
      status: "ok",
      outbound: null,
      inbound: null,
      leave: null,
      finish: null,
      home: null,
      waitMin: null,
      fare: null,
      reason: "タクシーを利用します（運賃は目安）。",
    };
  if (!r.taxi || !result.outbound) return result;
  if (result.status !== "return_hard" && result.status !== "ok") return result;
  return {
    ...result,
    status: "ok",
    inbound: null,
    home: null,
    waitMin: null,
    fare: null,
    reason: "帰りはタクシーを利用します（運賃は目安）。",
  };
}
