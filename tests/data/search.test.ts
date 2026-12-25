import { readFileSync } from "node:fs";
import { it, expect, vi } from "vitest";
import {
  createSearch,
  loadSearch,
  type Feed,
  type FacilityData,
} from "../../src/engine";
const read = (file: string) =>
  JSON.parse(readFileSync("public/data/search/" + file + ".json", "utf8"));
const feeds: Feed[] = read("transit");
const osm: FacilityData = read("facilities");
const api = createSearch(feeds, osm);
const date = "2027-01-12";
const ids = (name: string) =>
  api
    .searchStops(name)
    .filter((x) => x.name === name)
    .map((x) => x.id);
const from = ids("みはらしの丘小学校前"),
  to = ids("山形駅西口");
it("公開ダイヤの時刻と運賃、乗り場の違い", () => {
  const a = api.direct({ from, to, date, departAfter: 915, arriveBy: 940 });
  expect(a.paths).toHaveLength(1);
  expect(a.paths[0]).toMatchObject({
    fare: 540,
    rides: [{ dep: 915, arr: 940, to: "bus:S060100034000100" }],
  });
  expect(
    api.direct({ from: to, to: from, date, departAfter: 940 }).paths[0]
      .rides[0],
  ).toMatchObject({ dep: 1000, arr: 1023, from: "bus:S060100034000200" });
  expect(api.direct({ from, to, date, departAfter: 916 }).status).toBe(
    "no_direct",
  );
});
it("既存3区間以外の市営バス、降車制限、例外運休", () => {
  const q = { from: ["city:1_01"], to: ["city:40_01"], date, arriveBy: 429 };
  expect(api.direct(q).paths[0]).toMatchObject({
    fare: 160,
    rides: [{ dep: 425, arr: 429 }],
  });
  expect(api.direct({ ...q, to: ["city:41_01"] }).paths).toHaveLength(0);
  expect(api.direct({ ...q, date: "2027-01-01" }).status).toBe("no_direct");
  expect(api.direct({ ...q, date: "2027-04-01" }).status).toBe("out_of_range");
  expect(api.direct({ ...q, date: "2027-02-30" }).status).toBe("invalid");
  expect(api.direct({ ...q, to: ["unknown"] }).status).toBe("invalid");
});
it("期間が片方だけ有効なときはデータ不足を伝える", () => {
  expect(
    api.direct({
      date: "2027-04-01",
      from: [...from, "city:1_01"],
      to: [...to, "city:40_01"],
    }),
  ).toMatchObject({ status: "partial", unavailable: ["city"] });
});
it("例外追加、深夜、乗車不可、運賃欠損", () => {
  const f = structuredClone(feeds[1]);
  const t = f.trips[0];
  const q = { date: "2027-01-01", from: ["city:1_01"], to: ["city:40_01"] };
  t.calls = t.calls.slice(0, 3);
  f.trips = [t];
  f.changes[q.date][t.service] = true;
  f.fares = {};
  for (const c of t.calls) {
    c[1] += 1440;
    c[2] += 1440;
  }
  expect(createSearch([f], osm).direct(q).paths[0]).toMatchObject({
    fare: null,
    rides: [{ dep: 1865 }],
  });
  t.calls[0][3] = 1;
  expect(createSearch([f], osm).direct(q).paths).toHaveLength(0);
});
it("施設検索と方向別の徒歩上限。直線距離は徒歩に代用しない", () => {
  const h = api.searchFacilities("山形県立中央病院", "hospital")[0];
  expect(h).toBeDefined();
  const n = api.nearestStops(h.id, { role: "alight", walkOnly: true });
  expect(n[0].stop.name).toBe("県立中央病院");
  expect(n[0].walkM).toBe(h.fromStop[n[0].stop.id]);
  expect(api.nearestStops(h.id, { walkOnly: true, maxMeters: 1 })).toEqual([]);
  expect(api.nearestStops(h, { walkOnly: true })).toEqual([]);
  expect(api.nearestStops(h)[0].walkM).toBeNull();
  expect(api.nearestStops({ lat: 91, lng: 140 })).toEqual([]);
  expect(api.nearestStops("invalid")).toEqual([]);
  expect(
    api.searchFacilities("スー パー", "supermarket").length,
  ).toBeGreaterThan(0);
});
it("全停留所・運行順・施設参照の整合", () => {
  const stopIds = new Set(api.stops.map((s) => s.id));
  expect(stopIds.size).toBe(api.stops.length);
  for (const f of feeds)
    for (const t of f.trips) {
      expect(
        t.calls.every(
          ([id, a, d], i) =>
            stopIds.has(id) && a <= d && (!i || a >= t.calls[i - 1][2]),
        ),
      ).toBe(true);
    }
  expect(
    osm.items.every((x) =>
      [x.walk, x.fromStop].every((w) =>
        Object.entries(w).every(
          ([id, m]) => stopIds.has(id) && m >= 0 && m <= 2000,
        ),
      ),
    ),
  ).toBe(true);
});
it("公開ファイル2つの取得後は検索しても通信しない", async () => {
  const mock = vi.fn(async (url: string) =>
    Response.json(url.endsWith("transit.json") ? feeds : osm),
  );
  vi.stubGlobal("fetch", mock);
  try {
    const search = await loadSearch();
    search.nearestStops({ lat: 38.25, lng: 140.33 });
    search.direct({ from, to, date });
    expect(mock.mock.calls.map((v) => v[0])).toEqual(
      ["transit", "facilities"].map(
        (x) => import.meta.env.BASE_URL + "data/search/" + x + ".json",
      ),
    );
  } finally {
    vi.unstubAllGlobals();
  }
});
it("施設の徒歩区間を付けて直通検索し、未接続時と区別する", () => {
  const hospital = api.searchFacilities("山形県立中央病院")[0];
  const q = { date, from: ids("山形駅前"), to: hospital.id, maxWalkM: 800 };
  const result = api.between(q);
  expect(result.status).toBe("ok");
  expect(result.paths.some((p) => p.walkM[1] > 0 && p.walkM[1] <= 800)).toBe(
    true,
  );
  expect(api.between({ ...q, maxWalkM: 1 }).missingAccess).toBe(true);
});
