import type {
  Bundle,
  Limits,
  Outing,
  Path,
  Result,
  Status,
} from "../contracts";
import { simulate } from "../engine";

// 画面の状態と表示用の純粋関数。判定そのものは engine に任せる。

export type Kind = "通院" | "買い物" | "趣味";
export const KINDS: Kind[] = ["通院", "買い物", "趣味"];
export const kindLabel = (k: Kind) => (k === "買い物" ? "ショッピング" : k);
export const DEFAULT_STAY: Record<Kind, number> = {
  通院: 90,
  買い物: 45,
  趣味: 60,
};

export type Row = {
  id: number;
  kind: Kind;
  date: string;
  sec: string; // "出発停留所|到着停留所"
  arrive: number; // 着きたい時刻（予約・開店など）。運行日0時からの分
  stay: number;
  count: number;
  important: boolean;
  delay: boolean;
  taxi: boolean;
  walkFrom: number; // 出発側の自宅から乗り場まで（仮定・m）
  walkTo: number; // 行き先側の乗り場から施設まで（仮定・m）
  fresh?: boolean; // 追加直後。条件の欄を開いて表示する
  pickOut?: string; // 本人が選んだ往路の便（経路ID）。未指定なら自動
  pickIn?: string; // 本人が選んだ復路の便（経路ID）。未指定なら自動
};

export const STAYS = [15, 30, 45, 60, 90, 120, 150, 180];

export const DEFAULT_LIMITS: Limits = {
  speedMps: 0.8,
  maxWalkM: 500,
  maxWaitMin: 30,
  maxTransfers: 1,
};

export function clock(m: number) {
  return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
}

export const splitSec = (sec: string) => sec.split("|") as [string, string];

// 収録している地点（バス停）を、種類ごとに分けて選べるようにする。
// 住所データは持たない。自宅は最寄りのバス停と徒歩距離で指定する。
export const PLACE_GROUPS = [
  "駅",
  "医療・公共施設",
  "商業施設",
  "停留所",
] as const;
export type PlaceGroup = (typeof PLACE_GROUPS)[number];
export function placeGroup(name: string): PlaceGroup {
  if (/駅/.test(name)) return "駅";
  if (/病院|医院|診療|学校|役所|公民館|センター|図書館/.test(name))
    return "医療・公共施設";
  if (/イオン|スーパー|店|モール|市場/.test(name)) return "商業施設";
  return "停留所";
}
export function places(data: Bundle) {
  return [...new Set(data.coverage.flatMap((c) => [c.from, c.to]))];
}
// その日、fromから行ける地点（時刻表を収録している区間）
export function reachable(data: Bundle, date: string, from: string) {
  return [
    ...new Set(
      data.coverage
        .filter((c) => c.date === date && c.from === from)
        .map((c) => c.to),
    ),
  ];
}

export const secKey = (from: string, to: string) => from + "|" + to;
export const secLabel = (sec: string) => sec.split("|").join(" → ");

export function dates(data: Bundle) {
  return [...new Set(data.coverage.map((c) => c.date))].sort();
}
export function sections(data: Bundle, date: string) {
  return data.coverage
    .filter((c) => c.date === date)
    .map((c) => secKey(c.from, c.to));
}
export function arrivals(data: Bundle, date: string, sec: string) {
  const [from, to] = sec.split("|");
  return [
    ...new Set(
      data.paths
        .filter((p) => p.date === date && p.from === from && p.to === to)
        .map((p) => p.rides.at(-1)!.arr),
    ),
  ].sort((a, b) => a - b);
}
// 目標時刻以前で一番遅い到着。なければ最初の到着。
export function pickArrival(list: number[], target: number) {
  const before = list.filter((a) => a <= target);
  return before.length ? before[before.length - 1] : (list[0] ?? target);
}

let seq = 0;
export function makeRow(
  data: Bundle,
  kind: Kind,
  sec: string,
  target: number,
  patch: Partial<Row> = {},
): Row {
  const date = patch.date ?? dates(data)[0];
  return {
    id: ++seq,
    kind,
    date,
    sec,
    arrive: pickArrival(arrivals(data, date, sec), target),
    stay: DEFAULT_STAY[kind],
    count: 2,
    important: kind !== "買い物",
    delay: false,
    taxi: false,
    walkFrom: 0,
    walkTo: 0,
    ...patch,
  };
}

export function toOuting(r: Row): Outing {
  const [from, to] = r.sec.split("|");
  return {
    id: String(r.id),
    from,
    to,
    purpose: r.kind,
    date: r.date,
    arriveBy: r.arrive,
    stayMin: r.stay,
    monthlyCount: r.count,
    important: r.important,
    fixedStart: r.kind === "通院",
  };
}

// 体験用の例は、希望時刻以降で「往復できる」便を選ぶ。
// 通院は、30分延びたときに変わる便を選ぶ（延長の効果が見えるため）。
// 往復できる便がなければ、そのまま（難しい例として）使う。
function settle(data: Bundle, r: Row): Row {
  const status = (arrive: number, extra: number) =>
    simulate(
      applyWalk(data, r.sec, r.walkFrom, r.walkTo),
      toOuting({ ...r, arrive }),
      DEFAULT_LIMITS,
      extra,
    ).status;
  const okList = arrivals(data, r.date, r.sec).filter(
    (a) => status(a, 0) === "ok",
  );
  const later = okList.filter((a) => a >= r.arrive);
  const pick =
    (r.kind === "通院"
      ? later.find((a) => status(a, 30) !== "ok")
      : undefined) ??
    later[0] ??
    okList[0];
  return pick === undefined ? r : { ...r, arrive: pick };
}

// 山形市の収録区間を使った体験用の例。本人の実際の外出ではない。
export function sampleRows(data: Bundle): Row[] {
  const date = dates(data)[0];
  const secs = sections(data, date);
  const find = (to: string) => secs.find((s) => s.endsWith("|" + to));
  const rows: Row[] = [];
  const hospital = find("県立中央病院");
  if (hospital)
    rows.push(
      settle(
        data,
        makeRow(data, "通院", hospital, 600, { count: 2, walkTo: 240 }),
      ),
    );
  const shop = find("イオン山形南店");
  if (shop)
    rows.push(settle(data, makeRow(data, "買い物", shop, 660, { count: 4 })));
  const hobby = find("山形駅西口");
  if (hobby)
    rows.push(
      settle(data, makeRow(data, "趣味", hobby, 900, { count: 2, stay: 15 })),
    );
  return rows;
}
export function blankRow(data: Bundle): Row {
  const date = dates(data)[0];
  return makeRow(data, "通院", sections(data, date)[0], 600, { fresh: true });
}

// 利用者が入れた徒歩の仮定を、その外出の経路にだけ反映する。
export function applyWalk(
  data: Bundle,
  sec: string,
  walkFrom: number,
  walkTo: number,
): Bundle {
  const [from, to] = sec.split("|");
  const set = (p: Path, first: number, last: number): Path => {
    const walkM = [...p.walkM];
    walkM[0] = first;
    walkM[walkM.length - 1] = last;
    return { ...p, walkM };
  };
  return {
    ...data,
    paths: data.paths.map((p) =>
      p.from === from && p.to === to
        ? set(p, walkFrom, walkTo)
        : p.from === to && p.to === from
          ? set(p, walkTo, walkFrom)
          : p,
    ),
  };
}

type View = { label: string; mark: string; tone: string };
export function statusView(s: Status): View {
  switch (s) {
    case "ok":
      return { label: "往復可能", mark: "○", tone: "ok" };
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

// エンジンの文言に頼らず、状態と数値から表示用の理由を組み立てる。
export function reasonText(r: Result, l: Limits): string {
  switch (r.status) {
    case "ok":
      return "設定条件内で往復可能";
    case "conditional":
      return "往復可能（予約が前提）";
    case "return_hard":
      return r.waitMin !== null && r.waitMin > l.maxWaitMin
        ? `復路の待機が上限を${r.waitMin - l.maxWaitMin}分超過`
        : "条件内で乗車できる復路便なし";
    case "outbound_hard":
      return "希望時刻に間に合う往路便なし";
    case "unknown":
      return "時刻表の未収録により判定不能";
    default:
      return "入力条件を要確認";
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
        title: "この区間は時刻表がありません",
        lead: "時刻表が未収録のため、往復できるか判定できません。",
      };
    case "error":
      return {
        title: "入力を確認してください",
        lead: "入力の値が正しくないため、判定できません。",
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
  rows: Pick<Row, "kind" | "sec" | "count" | "important">[],
  results: Pick<Result, "status" | "reason">[],
): Summary {
  const total = rows.length;
  const st = results.map((r) => r.status);
  const ok = st.filter((s) => s === "ok").length;
  const conditional = st.filter((s) => s === "conditional").length;
  const hard = st.filter(isHard).length;
  const unknown = st.filter(isUnknown).length;
  const monthlyTotal = rows.reduce((a, r) => a + r.count, 0);
  const monthlyOk = rows.reduce(
    (a, r, i) => a + (st[i] === "ok" ? r.count : 0),
    0,
  );
  const issues = rows.flatMap((r, i) =>
    r.important && st[i] !== "ok"
      ? [`${kindLabel(r.kind)}（${secLabel(r.sec)}）：${results[i].reason}`]
      : [],
  );
  const parts = [`外出${total}件のうち、${ok}件が設定条件内で往復可能です。`];
  if (conditional) parts.push(`要予約が${conditional}件あります。`);
  if (hard) parts.push(`${hard}件は条件を満たす便がありません。`);
  if (unknown) parts.push(`${unknown}件は時刻表の未収録により判定不能です。`);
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

// 車の維持費を月額にそろえる。年額の項目は12で割る。
export type CarCost = {
  taxYear: number;
  insuranceYear: number;
  repairYear: number;
  fuelMonth: number;
  parkingMonth: number;
  reserveMonth: number;
};
export const EMPTY_CAR: CarCost = {
  taxYear: 0,
  insuranceYear: 0,
  repairYear: 0,
  fuelMonth: 0,
  parkingMonth: 0,
  reserveMonth: 0,
};
// 体験用の仮の例。本人が実際の金額に書き換える。
export const SAMPLE_CAR: CarCost = {
  taxYear: 36000,
  insuranceYear: 60000,
  repairYear: 60000,
  fuelMonth: 8000,
  parkingMonth: 5000,
  reserveMonth: 5000,
};
export function carMonthly(c: CarCost) {
  const v = Object.values(c);
  if (!v.every((n) => Number.isFinite(n) && n >= 0))
    throw new RangeError("費用が不正です");
  return Math.round(
    (c.taxYear + c.insuranceYear + c.repairYear) / 12 +
      c.fuelMonth +
      c.parkingMonth +
      c.reserveMonth,
  );
}

// 差額で片道タクシーに何回乗れるか。差額が増えない・金額が不明なら null。
export function taxiRides(saving: number | null, oneWay: number) {
  if (saving === null || saving <= 0 || !(oneWay > 0)) return null;
  return Math.floor(saving / oneWay);
}

export function dataNotes(data: Bundle, date?: string) {
  const cov = data.coverage.filter((c) => !date || c.date === date);
  const covered = cov.filter((c) => c.state === "covered").length;
  return {
    covered,
    total: cov.length,
    gaps: cov.filter((c) => c.state !== "covered"),
    sources: data.sources.filter((s) => s.id !== "taxi"),
  };
}

// 判定結果を、路線図のように時刻順の停留所列に並べる。
export type Stop = {
  t: number;
  title: string;
  sub?: string;
  link: "bus" | "wait" | "walk" | "stay" | "none";
  pick?: "out" | "in"; // 時刻を押すと前後の便に変更できる乗車行
  problem?: boolean; // 判定が困難になっている箇所
};
export function itinerary(r: Result, speed: number): Stop[] {
  const o = r.outbound;
  if (!o || r.leave === null || r.finish === null || !(speed > 0)) return [];
  const mins = (m: number) => Math.ceil(m / (60 * speed));
  const fare = (p: Path) =>
    p.fare === null ? "運賃不明" : `運賃${p.fare.toLocaleString()}円`;
  const wb = o.walkM[0];
  const wa = o.walkM.at(-1)!;
  const out: Stop[] = [
    {
      t: r.leave,
      title: "出発",
      sub: wb > 0 ? `停留所まで徒歩${mins(wb)}分（${wb}m）` : undefined,
      link: wb > 0 ? "walk" : "none",
    },
    {
      t: o.rides[0].dep,
      title: `${o.from} 乗車`,
      sub: `${o.rides[0].line}／${fare(o)}`,
      link: "bus",
      pick: "out",
    },
    {
      t: o.rides.at(-1)!.arr,
      title: `${o.to} 下車`,
      sub: wa > 0 ? `施設まで徒歩${mins(wa)}分（${wa}m）` : undefined,
      link: "stay",
    },
    {
      t: r.finish,
      title: "用件終了",
      sub: r.waitMin !== null ? `復路の待機 ${r.waitMin}分` : undefined,
      link: r.inbound ? "wait" : "none",
      problem: r.status === "return_hard",
    },
  ];
  const b = r.inbound;
  if (b) {
    const wab = b.walkM.at(-1)!;
    const arr = b.rides.at(-1)!.arr;
    const home = r.home ?? arr;
    out.push({
      t: b.rides[0].dep,
      title: `${b.from} 乗車`,
      sub: `${b.rides[0].line}／${fare(b)}`,
      link: "bus",
      pick: "in",
      problem: r.status === "return_hard",
    });
    out.push({
      t: arr,
      title: wab > 0 ? `${b.to} 下車` : `${b.to} 下車・帰宅`,
      sub: wab > 0 ? `自宅まで徒歩${mins(wab)}分（${wab}m）` : undefined,
      link: wab > 0 ? "walk" : "none",
    });
    if (wab > 0) out.push({ t: home, title: "帰宅", link: "none" });
  }
  return out;
}

// ---- 便の指定と代替案 ----

// 本人が往路・復路の便を指定した場合は、その便だけを候補にする。
export function restrictPaths(
  data: Bundle,
  sec: string,
  outId?: string,
  inId?: string,
): Bundle {
  const [from, to] = splitSec(sec);
  return {
    ...data,
    paths: data.paths.filter((p) => {
      if (outId && p.from === from && p.to === to) return p.id === outId;
      if (inId && p.from === to && p.to === from) return p.id === inId;
      return true;
    }),
  };
}

export function evaluate(data: Bundle, r: Row, l: Limits, extra = 0): Result {
  return simulate(
    restrictPaths(
      applyWalk(data, r.sec, r.walkFrom, r.walkTo),
      r.sec,
      r.pickOut,
      r.pickIn,
    ),
    toOuting(r),
    l,
    extra,
  );
}

export type BusOpt = {
  id: string;
  dep: number;
  arr: number;
  line: string;
  fare: number | null;
};
// その区間の便を、発車順に並べる（徒歩を含まない素のダイヤ）。
export function buses(
  data: Bundle,
  date: string,
  from: string,
  to: string,
): BusOpt[] {
  return data.paths
    .filter((p) => p.date === date && p.from === from && p.to === to)
    .map((p) => ({
      id: p.id,
      dep: p.rides[0].dep,
      arr: p.rides.at(-1)!.arr,
      line: p.rides[0].line,
      fare: p.fare,
    }))
    .sort((a, b) => a.dep - b.dep);
}
// 選択中（または自動で選ばれた）便の前後を取り出す。
export function around<T extends { id: string }>(
  list: T[],
  currentId: string | undefined,
  span: number,
): T[] {
  const i = list.findIndex((x) => x.id === currentId);
  if (i < 0) return list.slice(0, span * 2 + 1);
  return list.slice(Math.max(0, i - span), i + span + 1);
}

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

// 困難・判定不能のとき、実際に再判定して「成立する」案だけを返す。
export function alternatives(
  data: Bundle,
  r: Row,
  l: Limits,
  extra: number,
  current: Result,
  taxiFare: number,
): Alt[] {
  if (!["return_hard", "outbound_hard", "unknown"].includes(current.status))
    return [];
  const good = (x: Result) => x.status === "ok" || x.status === "conditional";
  const auto = { pickOut: undefined, pickIn: undefined };
  const base: Row = { ...r, ...auto };
  const alts: Alt[] = [];

  const autoEval = evaluate(data, base, l, extra);
  if ((r.pickOut || r.pickIn) && good(autoEval))
    alts.push({
      id: "auto",
      label: "便の指定を解除して自動選択",
      detail: "条件内で成立する便の組み合わせがあります",
      change: "指定した便 → 自動選択",
      status: autoEval.status,
      wait: autoEval.waitMin,
      row: auto,
    });

  const [from] = splitSec(r.sec);
  if (current.status === "unknown") {
    for (const n of reachable(data, r.date, from).slice(0, 2)) {
      const sec = secKey(from, n);
      const arrive = pickArrival(arrivals(data, r.date, sec), r.arrive);
      const x = evaluate(data, { ...base, sec, arrive }, l, extra);
      alts.push({
        id: "dest-" + n,
        label: `到着地点を${n}に変更`,
        detail: `時刻表あり（${placeGroup(n)}）`,
        change: `${splitSec(r.sec)[1]} → ${n}`,
        status: x.status,
        wait: x.waitMin,
        row: { ...auto, sec, arrive },
      });
    }
    return alts;
  }

  const times = arrivals(data, r.date, r.sec)
    .filter((a) => a !== r.arrive)
    .map((a) => ({ a, x: evaluate(data, { ...base, arrive: a }, l, extra) }))
    .filter(({ x }) => good(x))
    .sort((p, q) => Math.abs(p.a - r.arrive) - Math.abs(q.a - r.arrive))
    .slice(0, 2);
  const timeName = r.kind === "通院" ? "予約時刻" : "希望到着時刻";
  for (const { a, x } of times)
    alts.push({
      id: "time-" + a,
      label: `${timeName}を${clock(a)}に変更`,
      detail: "",
      change: `${clock(r.arrive)} → ${clock(a)}`,
      status: x.status,
      wait: x.waitMin,
      row: { ...auto, arrive: a },
    });

  const stay = STAYS.filter((m) => m !== r.stay)
    .map((m) => ({ m, x: evaluate(data, { ...base, stay: m }, l, extra) }))
    .filter(({ x }) => good(x))
    .sort((p, q) => Math.abs(p.m - r.stay) - Math.abs(q.m - r.stay))[0];
  if (stay)
    alts.push({
      id: "stay-" + stay.m,
      label: `滞在時間を${stay.m}分に変更`,
      detail: "",
      change: `${r.stay}分 → ${stay.m}分`,
      status: stay.x.status,
      wait: stay.x.waitMin,
      row: { ...auto, stay: stay.m },
    });

  const relax = [45, 60, 90]
    .filter((w) => w > l.maxWaitMin)
    .map((w) => ({
      w,
      x: evaluate(data, base, { ...l, maxWaitMin: w }, extra),
    }))
    .find(({ x }) => good(x));
  if (relax)
    alts.push({
      id: "wait-" + relax.w,
      label: `復路の待機上限を${relax.w}分に緩和`,
      detail: "判定条件は全ての外出に適用されます",
      change: `${l.maxWaitMin}分 → ${relax.w}分`,
      status: relax.x.status,
      wait: relax.x.waitMin,
      row: auto,
      limits: { maxWaitMin: relax.w },
    });

  if (current.status === "return_hard" && current.outbound && !r.taxi) {
    const fare = current.outbound.fare;
    alts.push({
      id: "taxi",
      label: "復路のみタクシーに変更",
      detail:
        fare !== null
          ? `1回あたり${(fare + taxiFare).toLocaleString()}円（往路バス＋タクシー片道${taxiFare.toLocaleString()}円の仮定）`
          : "費用は未算定",
      change: "復路 バス → タクシー",
      row: { taxi: true },
    });
  }
  return alts.slice(0, 5);
}
