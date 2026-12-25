import type {
  Bundle,
  Outing,
  Limits,
  Path,
  Result,
  CostInput,
  Summary,
  Suggestion,
  Sample,
  Filter,
  Row,
} from "../contracts";

const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
const valid = (...xs: number[]) =>
  xs.every((x) => Number.isFinite(x) && x >= 0);
const minutes = (m: number, l: Limits) => Math.ceil(m / (60 * l.speedMps));
const first = (p: Path) => p.rides[0].dep;
const arrival = (p: Path, l: Limits) =>
  p.rides.at(-1)!.arr + minutes(p.walkM.at(-1)!, l);

function fits(p: Path, l: Limits) {
  if (sum(p.walkM) > l.maxWalkM || p.rides.length - 1 > l.maxTransfers)
    return false;
  return p.rides.every((r, i) => {
    if (!i) return true;
    const gap = r.dep - p.rides[i - 1].arr - minutes(p.walkM[i], l);
    return gap >= 0 && gap <= l.maxWaitMin;
  });
}

export function simulate(
  data: Pick<Bundle, "paths" | "coverage"> & {
    sources: Pick<Bundle["sources"][number], "id" | "validUntil">[];
  },
  o: Outing,
  l: Limits,
  extraMin = 0,
): Result {
  const empty: Result = {
    outingId: o.id,
    status: "error",
    reason: "入力条件を確認してください",
    outbound: null,
    inbound: null,
    leave: null,
    finish: null,
    home: null,
    waitMin: null,
    fare: null,
  };
  if (
    !valid(
      o.arriveBy,
      o.stayMin,
      o.monthlyCount,
      extraMin,
      l.speedMps,
      l.maxTransfers,
      l.maxWalkM,
      l.maxWaitMin,
    ) ||
    !l.speedMps ||
    o.from === o.to
  )
    return empty;
  const leg = (from: string, to: string) => {
    const same = (p: { from: string; to: string; date: string }) =>
      p.from === from && p.to === to && p.date === o.date;
    const coverage = data.coverage.find(same);
    const all = data.paths.filter(same);
    const paths = all.filter((p) =>
      p.rides.every((r) =>
        data.sources.some(
          (s) =>
            s.id === r.sourceId && (!s.validUntil || s.validUntil >= o.date),
        ),
      ),
    );
    return {
      paths:
        coverage && coverage.state !== "missing"
          ? paths.filter((p) => fits(p, l))
          : [],
      complete: coverage?.state === "covered" && paths.length === all.length,
    };
  };
  const go = leg(o.from, o.to),
    back = leg(o.to, o.from);
  // Keep only the best pair. Do not allocate and sort a list of every round trip.
  const rank = {
    ok: 0,
    conditional: 1,
    return_hard: 2,
    unknown: 3,
    error: 4,
    outbound_hard: 5,
  };
  const distance = (x: Result) =>
    sum(x.outbound!.walkM) + sum(x.inbound?.walkM ?? []);
  function compare(a: Result, b: Result) {
    return (
      rank[a.status] - rank[b.status] ||
      (a.home ?? Infinity) - (b.home ?? Infinity) ||
      distance(a) - distance(b) ||
      a.outbound!.rides.length +
        (a.inbound?.rides.length ?? 0) -
        b.outbound!.rides.length -
        (b.inbound?.rides.length ?? 0) ||
      (b.leave ?? 0) - (a.leave ?? 0)
    );
  }
  let best: Result | undefined;
  function consider(result: Result) {
    if (!best || compare(result, best) < 0) best = result;
  }
  const groups = new Set<string>();
  // Equal finish times and reservation states share all return options.
  go.paths.sort(
    (a, b) =>
      sum(a.walkM) - sum(b.walkM) ||
      a.rides.length - b.rides.length ||
      first(b) - minutes(b.walkM[0], l) - first(a) + minutes(a.walkM[0], l),
  );
  for (const a of go.paths) {
    const at = arrival(a, l);
    if (at > o.arriveBy || first(a) < minutes(a.walkM[0], l)) continue;
    const finish = (o.fixedStart ? o.arriveBy : at) + o.stayMin + extraMin;
    const key = finish + "/" + a.reservation;
    if (groups.has(key)) continue;
    groups.add(key);
    const outward = {
      ...empty,
      outbound: a,
      finish,
      leave: first(a) - minutes(a.walkM[0], l),
    };
    let found = false;
    for (const b of back.paths) {
      const waitMin = first(b) - finish - minutes(b.walkM[0], l);
      if (waitMin < 0) continue;
      found = true;
      const pair = { ...outward, inbound: b, waitMin, home: arrival(b, l) };
      if (waitMin > l.maxWaitMin) {
        consider({
          ...pair,
          status: back.complete ? "return_hard" : "unknown",
          reason: back.complete
            ? "帰りの待ち時間が上限を" + (waitMin - l.maxWaitMin) + "分超えます"
            : "帰りの路線情報が不足しています",
        });
        continue;
      }
      const booking = [a.reservation, b.reservation];
      const conditional = booking.some((x) => x !== "none");
      consider({
        ...pair,
        status: conditional ? "conditional" : "ok",
        reason: booking.includes("unknown")
          ? "予約条件を確認してください"
          : conditional
            ? "予約が必要です"
            : "設定条件内で往復できます",
        fare: a.fare === null || b.fare === null ? null : a.fare + b.fare,
      });
    }
    if (!found)
      consider({
        ...outward,
        status: back.complete ? "return_hard" : "unknown",
        reason: back.complete
          ? "条件内で乗れる帰りの便がありません"
          : "帰りの交通情報が不足しています",
      });
  }
  return (
    best ?? {
      ...empty,
      status: go.complete ? "outbound_hard" : "unknown",
      reason: go.complete
        ? "希望時刻と移動条件に合う行きの便がありません"
        : "行きの交通情報が不足しています",
    }
  );
}

export function estimate(
  outings: Outing[],
  results: Result[],
  input: CostInput,
): Summary {
  if (
    !valid(input.current, input.retained, input.discount, input.taxiOneWay ?? 0)
  )
    throw new RangeError("費用が不正です");
  let trips = 0;
  const missingIds: string[] = [];
  for (const o of outings) {
    const r = results.find((x) => x.outingId === o.id);
    const taxi = input.taxiReturnIds.includes(o.id);
    const one = r?.outbound?.fare;
    const cost =
      taxi && one != null && input.taxiOneWay !== null
        ? one + input.taxiOneWay
        : !taxi && r && (r.status === "ok" || r.status === "conditional")
          ? r.fare
          : null;
    if (cost == null || !valid(cost, o.monthlyCount)) missingIds.push(o.id);
    else trips += cost * o.monthlyCount;
  }
  const subtotal = Math.round(
    input.retained + Math.max(0, trips - input.discount),
  );
  return {
    subtotal,
    missingIds,
    total: missingIds.length ? null : subtotal,
    saving: missingIds.length ? null : input.current - subtotal,
  };
}

export function recommend(
  data: Bundle,
  o: Outing,
  r: Result,
  l: Limits,
  tags: string[],
  budget: number,
): Suggestion[] {
  const b = r.inbound;
  if (
    !b ||
    r.finish === null ||
    r.outingId !== o.id ||
    !valid(budget) ||
    l.speedMps <= 0 ||
    !["ok", "conditional", "return_hard"].includes(r.status)
  )
    return [];
  const list: Suggestion[] = [];
  for (const v of data.visits) {
    if (
      v.date !== o.date ||
      v.fromPoint !== o.to ||
      v.toStop !== b.rides[0].from ||
      v.fee === null ||
      v.fee > budget
    )
      continue;
    if (
      !data.sources.some(
        (s) => s.id === v.sourceId && (!s.validUntil || s.validUntil >= o.date),
      )
    )
      continue;
    if (v.walkInM + v.walkOutM + sum(b.walkM.slice(1)) > l.maxWalkM) continue;
    const start = r.finish + minutes(v.walkInM, l);
    const leaveBy = first(b) - 15 - minutes(v.walkOutM, l);
    const availableMin = Math.min(v.end, leaveBy) - Math.max(start, v.start);
    if (
      availableMin < v.minStay ||
      (v.fixed && (start > v.start || leaveBy < v.end))
    )
      continue;
    list.push({
      visit: v,
      leaveBy,
      availableMin,
      why:
        "帰りの便まで15分の余裕あり" +
        (v.booking === "none" ? "" : "・予約条件の確認が必要"),
    });
  }
  const matches = (x: Suggestion) =>
    x.visit.tags.filter((t) => tags.includes(t)).length;
  const walk = (x: Suggestion) => x.visit.walkInM + x.visit.walkOutM;
  return list
    .sort(
      (a, b) =>
        matches(b) - matches(a) ||
        walk(a) - walk(b) ||
        a.visit.fee! - b.visit.fee!,
    )
    .slice(0, 3);
}

export function aggregate(samples: Sample[], f: Filter): Row[] {
  const selected = samples.filter(
    (s) =>
      (!f.district || s.district === f.district) &&
      (!f.purpose || s.purpose === f.purpose) &&
      (!f.timeBand || s.timeBand === f.timeBand),
  );
  const people = (s: Sample[]) => new Set(s.map((x) => x.personId)).size;
  return [...new Set(selected.map((s) => s.district))].map((district) => {
    const rows = selected.filter((s) => s.district === district);
    const issues = rows.filter(
      (s) =>
        !["unknown", "ok", "error", "conditional"].includes(s.reason) &&
        (!f.reason || s.reason === f.reason),
    );
    return {
      district,
      people: people(rows),
      affected: people(issues),
      monthlyCount: sum(issues.map((x) => x.monthlyCount)),
      unknownCount: rows.filter((s) => s.reason === "unknown").length,
    };
  });
}
