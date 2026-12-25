import type { Path } from "../contracts";

export type Location = { lat: number; lng: number };
export type Stop = Location & {
  id: string;
  name: string;
  platform: string;
  zone: string;
};
export const categories = {
  hospital: "病院",
  clinic: "診療所",
  bank: "銀行",
  pharmacy: "薬局",
  community_centre: "公民館・交流施設",
  library: "図書館",
  cafe: "カフェ",
  bench: "ベンチ",
  toilets: "トイレ",
  supermarket: "スーパー",
  park: "公園",
};
export type Category = keyof typeof categories;
export type Facility = Location & {
  id: string;
  name: string;
  category: Category;
  hours: string;
  walk: Record<string, number>;
  fromStop: Record<string, number>;
};
type Call = [
  stop: string,
  arrival: number,
  departure: number,
  pickup: number,
  dropoff: number,
];
type Trip = {
  id: string;
  route: string;
  service: string;
  headsign: string;
  calls: Call[];
};
export type Feed = {
  id: string;
  label: string;
  start: string;
  end: string;
  url: string;
  publisher: string;
  license: string;
  sha256: string;
  stops: Stop[];
  trips: Trip[];
  routes: Record<string, string>;
  fares: Record<string, number | null>;
  calendar: Record<string, [string, string, string]>;
  changes: Record<string, Record<string, boolean>>;
};
export type FacilityData = {
  items: Facility[];
  timestamp: string;
  roadsTimestamp: string;
  attribution: string;
  license: string;
};
export type DirectQuery = {
  from: string[];
  to: string[];
  date: string;
  departAfter?: number;
  arriveBy?: number;
};
export type DirectResult = {
  status: "ok" | "no_direct" | "out_of_range" | "partial" | "invalid";
  paths: Path[];
  unavailable: string[];
};
type Options = {
  limit?: number;
  maxMeters?: number;
  walkOnly?: boolean;
  role?: "board" | "alight";
};
export type Nearby = { stop: Stop; straightM: number; walkM: number | null };
const normalize = (s: string) =>
  s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
const rad = Math.PI / 180;
function distance(a: Location, b: Location) {
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return Math.round(12742000 * Math.asin(Math.sqrt(Math.min(1, h))));
}
function service(f: Feed, id: string, date: string, day: number) {
  const exception = f.changes[date]?.[id];
  if (exception !== undefined) return exception;
  const c = f.calendar[id];
  return !!c && date >= c[0] && date <= c[1] && c[2][day] === "1";
}
export function createSearch(feeds: Feed[], osm: FacilityData) {
  const stops = feeds.flatMap((f) => f.stops);
  const byId = new Map(stops.map((s) => [s.id, s]));
  const facilities = new Map(osm.items.map((x) => [x.id, x]));
  const byOrigin = new Map<string, Array<{ f: Feed; t: Trip; i: number }>>();
  const drop = new Set<string>();
  for (const f of feeds)
    for (const t of f.trips)
      t.calls.forEach(([id, , , pick, off], i) => {
        if (off !== 1 && i > 0) drop.add(id);
        if (pick === 1 || i === t.calls.length - 1) return;
        if (!byOrigin.has(id)) byOrigin.set(id, []);
        byOrigin.get(id)!.push({ f, t, i });
      });
  function searchStops(text: string) {
    const q = normalize(text);
    return stops
      .filter((s) => normalize(s.name).includes(q))
      .sort((a, b) => a.name.length - b.name.length);
  }
  function searchFacilities(text: string, category?: Category) {
    const q = normalize(text);
    return osm.items.filter(
      (x) =>
        (!category || x.category === category) &&
        normalize(x.name + " " + categories[x.category]).includes(q),
    );
  }
  function nearestStops(
    point: string | Location,
    opts: Options = {},
  ): Nearby[] {
    const p = typeof point === "string" ? facilities.get(point) : point;
    const { limit = 5, maxMeters = 2000, walkOnly = false, role } = opts;
    if (
      !p ||
      !Number.isFinite(p.lat) ||
      !Number.isFinite(p.lng) ||
      Math.abs(p.lat) > 90 ||
      Math.abs(p.lng) > 180 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      !Number.isFinite(maxMeters) ||
      maxMeters < 0
    )
      return [];
    const nearby: Nearby[] = [];
    for (const stop of stops) {
      if (
        (role === "board" && !byOrigin.has(stop.id)) ||
        (role === "alight" && !drop.has(stop.id))
      )
        continue;
      const straightM = distance(p, stop);
      const walkM =
        typeof point === "string"
          ? ((role === "alight"
              ? facilities.get(point)!.fromStop
              : facilities.get(point)!.walk)[stop.id] ?? null)
          : null;
      if (walkOnly && walkM === null) continue;
      if ((walkM ?? straightM) <= maxMeters)
        nearby.push({ stop, straightM, walkM });
    }
    return nearby
      .sort(
        (a, b) =>
          (a.walkM ?? Infinity) - (b.walkM ?? Infinity) ||
          a.straightM - b.straightM,
      )
      .slice(0, limit);
  }
  function direct({
    from,
    to,
    date,
    departAfter = 0,
    arriveBy = Number.MAX_SAFE_INTEGER,
  }: DirectQuery): DirectResult {
    const paths: Path[] = [];
    const unavailable: string[] = [];
    const day = new Date(date + "T00:00:00Z");
    if (
      !from.length ||
      !to.length ||
      ![...from, ...to].every((x) => byId.has(x)) ||
      !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0, 10) !== date ||
      !Number.isSafeInteger(departAfter) ||
      !Number.isSafeInteger(arriveBy) ||
      departAfter < 0 ||
      arriveBy < departAfter
    )
      return { status: "invalid", paths, unavailable };
    const weekday = (day.getUTCDay() + 6) % 7;
    const ends = new Set(to);
    const relevant = feeds.filter(
      (f) =>
        from.some((x) => x.startsWith(f.id + ":")) &&
        to.some((x) => x.startsWith(f.id + ":")),
    );
    for (const f of relevant)
      if (date < f.start || date > f.end) unavailable.push(f.id);
    for (const origin of new Set(from)) {
      for (const { f, t, i } of byOrigin.get(origin) ?? []) {
        const [, , dep, pick] = t.calls[i];
        if (
          dep < departAfter ||
          date < f.start ||
          date > f.end ||
          !service(f, t.service, date, weekday)
        )
          continue;
        for (let j = i + 1; j < t.calls.length; j++) {
          const [dest, arr, , , off] = t.calls[j];
          if (arr > arriveBy) break;
          if (!ends.has(dest) || origin === dest || off === 1) continue;
          const zone =
            "|" + byId.get(origin)!.zone + "|" + byId.get(dest)!.zone;
          const specific = t.route + zone;
          const fare = Object.hasOwn(f.fares, specific)
            ? f.fares[specific]
            : (f.fares[zone] ?? null);
          const line =
            f.routes[t.route] + (t.headsign ? " / " + t.headsign : "");
          paths.push({
            id: [date, t.id, i, j].join("/"),
            date,
            from: origin,
            to: dest,
            rides: [
              {
                tripId: t.id,
                line,
                from: origin,
                to: dest,
                dep,
                arr,
                sourceId: f.id,
              },
            ],
            walkM: [0, 0],
            fare,
            geometryId: null,
            reservation:
              pick > 1 || off > 1
                ? "required"
                : f.id === "city" && !/^1[01]B?$/.test(t.route)
                  ? "unknown"
                  : "none",
          });
        }
      }
    }
    paths.sort(
      (a, b) =>
        a.rides[0].dep - b.rides[0].dep || a.rides[0].arr - b.rides[0].arr,
    );
    const status = unavailable.length
      ? unavailable.length === relevant.length
        ? "out_of_range"
        : "partial"
      : paths.length
        ? "ok"
        : "no_direct";
    return { status, paths, unavailable };
  }
  // Explicit stop selections use no access leg. Facilities require measured graph candidates.
  function between(
    query: Omit<DirectQuery, "from" | "to"> & {
      from: string[] | string;
      to: string[] | string;
      maxWalkM: number;
    },
  ): DirectResult & { missingAccess: boolean } {
    const access = (place: string[] | string, role: "board" | "alight") => {
      if (Array.isArray(place)) return new Map(place.map((id) => [id, 0]));
      return new Map(
        nearestStops(place, {
          walkOnly: true,
          maxMeters: query.maxWalkM,
          role,
          limit: stops.length,
        }).map((x) => [x.stop.id, x.walkM!]),
      );
    };
    if (
      !Number.isFinite(query.maxWalkM) ||
      query.maxWalkM < 0 ||
      query.maxWalkM > 2000
    )
      return {
        status: "invalid",
        paths: [],
        unavailable: [],
        missingAccess: false,
      };
    const from = access(query.from, "board"),
      to = access(query.to, "alight");
    if (!from.size || !to.size)
      return {
        status: "invalid",
        paths: [],
        unavailable: [],
        missingAccess: true,
      };
    const result = direct({
      ...query,
      from: [...from.keys()],
      to: [...to.keys()],
    });
    const paths = result.paths
      .map((p) => ({ ...p, walkM: [from.get(p.from)!, to.get(p.to)!] }))
      .filter((p) => p.walkM[0] + p.walkM[1] <= query.maxWalkM);
    return {
      ...result,
      paths,
      status:
        result.status === "ok" && !paths.length ? "no_direct" : result.status,
      missingAccess: false,
    };
  }
  return {
    between,
    feeds,
    osm,
    stops,
    searchStops,
    searchFacilities,
    nearestStops,
    direct,
  };
}

// Both datasets are public. No coordinates or search terms are transmitted.
export async function loadSearch() {
  async function read(name: string) {
    const r = await fetch(
      import.meta.env.BASE_URL + "data/search/" + name + ".json",
    );
    if (!r.ok) throw new Error("検索用データを読み込めませんでした");
    return r.json();
  }
  const [feeds, osm] = await Promise.all([read("transit"), read("facilities")]);
  if (!Array.isArray(feeds) || !feeds.length || !osm?.items?.length)
    throw new Error("検索用データの形式が不正です");
  return createSearch(feeds, osm);
}
