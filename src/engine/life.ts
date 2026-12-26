import type {
  Outing,
  Limits,
  CostInput,
  Result,
  Status,
  Path,
} from "../contracts";
import type { createSearch } from "./search";
import { estimate, simulate } from "./core";

type Search = ReturnType<typeof createSearch>;
// A stop group can have distinct arrival and departure platforms.
// A single string denotes an OSM facility.
export type Plan = Omit<Outing, "from" | "to"> & {
  from: string | string[];
  to: string | string[];
  extraMin?: number;
  // Optional: restrict one leg to a single candidate path (Path.id).
  // An id that is not among the candidates is ignored.
  pickOut?: string;
  pickIn?: string;
};

export type SimData = Parameters<typeof simulate>[0];

export type VehicleCosts = {
  annualTax: number;
  annualInsurance: number;
  annualMaintenance: number;
  inspectionCost: number;
  inspectionIntervalMonths: number;
  monthlyParking: number;
  monthlyFuel: number;
  monthlyReplacementReserve: number;
};

export function monthlyVehicleCost(v: VehicleCosts) {
  const values = [
    v.annualTax,
    v.annualInsurance,
    v.annualMaintenance,
    v.inspectionCost,
    v.monthlyParking,
    v.monthlyFuel,
    v.monthlyReplacementReserve,
  ];
  if (
    values.some((x) => !Number.isFinite(x) || x < 0) ||
    !Number.isSafeInteger(v.inspectionIntervalMonths) ||
    v.inspectionIntervalMonths <= 0
  )
    throw new RangeError("車の費用・車検間隔を確認してください");
  const cash = Math.round(
    (v.annualTax + v.annualInsurance + v.annualMaintenance) / 12 +
      v.inspectionCost / v.inspectionIntervalMonths +
      v.monthlyFuel +
      v.monthlyParking,
  );
  return {
    cash,
    reserve: v.monthlyReplacementReserve,
    total: cash + v.monthlyReplacementReserve,
  };
}

function label(p: Plan["from"]) {
  return typeof p === "string" ? p : JSON.stringify([...new Set(p)].sort());
}

function roundTrip(api: Search, plan: Plan, outing: Outing, limits: Limits) {
  const { from, to, date } = plan;
  const query = { date, ...limits };
  const out = api.between({ ...query, from, to, arriveBy: plan.arriveBy });
  const back = api.between({ ...query, from: to, to: from });
  const missing = out.missingAccess || back.missingAccess;
  const unavailable = [...new Set([...out.unavailable, ...back.unavailable])];
  const legs = [out, back].map((leg, i) => {
    const start = i === 0 ? outing.from : outing.to;
    const end = i === 0 ? outing.to : outing.from;
    const state =
      leg.status === "partial"
        ? "partial"
        : leg.status === "invalid" || leg.status === "out_of_range"
          ? "missing"
          : "covered";
    return {
      coverage: {
        date,
        from: start,
        to: end,
        state,
        note: limits.maxTransfers ? "乗換1回まで" : "指定の直通便のみ",
      } as const,
      paths: leg.paths.map((p) => ({ ...p, from: start, to: end })),
    };
  });
  const choose = (paths: Path[], id?: string) =>
    id && paths.some((p) => p.id === id)
      ? paths.filter((p) => p.id === id)
      : paths;
  const base = {
    coverage: legs.map((l) => l.coverage),
    sources: api.feeds.map((f) => ({ id: f.id, validUntil: f.end })),
  };
  const data: SimData = { ...base, paths: legs.flatMap((l) => l.paths) };
  const result = simulate(
    {
      ...base,
      paths: [
        ...choose(legs[0].paths, plan.pickOut),
        ...choose(legs[1].paths, plan.pickIn),
      ],
    },
    outing,
    limits,
    plan.extraMin,
  );
  if (result.status === "unknown") {
    if (missing) result.reason = "徒歩上限内の乗り場・道路接続を確認できません";
    else if (unavailable.length) result.reason = "運行データの対象期間外です";
    else result.reason = "地点または日付を確認してください";
  }
  // Include walking and transfer time. Waiting for the appointment is separate.
  const duration = (p: Path | null) =>
    p
      ? p.rides.at(-1)!.arr -
        p.rides[0].dep +
        Math.ceil(p.walkM[0] / (limits.speedMps * 60)) +
        Math.ceil(p.walkM.at(-1)! / (limits.speedMps * 60))
      : null;
  return {
    plan,
    result,
    // All candidate paths within the limits, and the simulate() input built
    // from them. A caller can re-run simulate() on `data` cheaply.
    candidates: { out: legs[0].paths, back: legs[1].paths },
    data,
    outing,
    unavailable,
    outboundMin: duration(result.outbound),
    inboundMin: duration(result.inbound),
    awayMin:
      result.home != null && result.leave != null
        ? result.home - result.leave
        : null,
  };
}

export function lifeReport(
  api: Search,
  plans: Plan[],
  limits: Limits,
  cost?: CostInput,
) {
  if (!plans.length) throw new RangeError("外出を1件以上登録してください");
  if (
    ![0, 1].includes(limits.maxTransfers) ||
    !Number.isFinite(limits.speedMps) ||
    limits.speedMps <= 0 ||
    !Number.isFinite(limits.maxWalkM) ||
    limits.maxWalkM < 0 ||
    limits.maxWalkM > 2000 ||
    !Number.isFinite(limits.maxWaitMin) ||
    limits.maxWaitMin < 0
  )
    throw new RangeError("移動条件を確認してください");
  const ids = new Set<string>();
  const outings: Outing[] = plans.map((p) => {
    if (
      !p.id ||
      ids.has(p.id) ||
      !Number.isFinite(p.monthlyCount) ||
      p.monthlyCount <= 0
    )
      throw new RangeError("外出IDの重複・月間回数を確認してください");
    ids.add(p.id);
    return { ...p, from: label(p.from), to: label(p.to) };
  });
  const entries = plans.map((p, i) => roundTrip(api, p, outings[i], limits));
  const counts: Record<Status, number> = {
    ok: 0,
    conditional: 0,
    outbound_hard: 0,
    return_hard: 0,
    unknown: 0,
    error: 0,
  };
  const importantIds: string[] = [];
  const results: Result[] = entries.map(({ plan, result }) => {
    counts[result.status] += plan.monthlyCount;
    if (plan.important && result.status !== "ok") importantIds.push(plan.id);
    return result;
  });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const costs = cost ? estimate(outings, results, cost) : null;
  const extraTaxiRides =
    costs?.saving != null && cost?.taxiOneWay != null && cost.taxiOneWay > 0
      ? Math.floor(Math.max(0, costs.saving) / cost.taxiOneWay)
      : null;
  const unresolved = counts.unknown + counts.error;
  return {
    entries,
    total,
    counts,
    importantIds,
    costs,
    extraTaxiRides,
    summary:
      "月" +
      Number(total.toFixed(1)) +
      "回のうち" +
      Number(counts.ok.toFixed(1)) +
      "回は指定条件で往復できます" +
      (unresolved ? "（未判定 " + Number(unresolved.toFixed(1)) + "回）" : ""),
  };
}
