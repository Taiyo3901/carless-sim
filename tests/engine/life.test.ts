import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  createSearch,
  lifeReport,
  monthlyVehicleCost,
  type Plan,
} from "../../src/engine";
import { limits as defaults } from "../../src/fixtures";
import {
  examples,
  locations,
  resolvePlans,
  standard,
} from "../../src/engine/household";
const limits = { ...defaults, maxTransfers: 0 };
it("延長後に乗換を許可すれば帰れるケース", () => {
  const r = lifeReport(
    api,
    [{ ...trip, extraMin: 30 }],
    { ...limits, maxTransfers: 1 },
    cost,
  );
  expect(r.entries[0].result).toMatchObject({
    status: "ok",
    home: 1084,
    inbound: { walkM: [0, 265, 0], fare: 800 },
  });
});
const read = (file: string) =>
  JSON.parse(readFileSync("public/data/search/" + file + ".json", "utf8"));
const api = createSearch(read("transit"), read("facilities"));
it("市役所前へ直通なしでも徒歩で乗り継げる", () => {
  const q = {
    ...limits,
    date: "2027-01-12",
    from: ["bus:S060100037100100"],
    to: api
      .searchStops("山形市役所前")
      .filter((s) => s.name === "山形市役所前")
      .map((s) => s.id),
  };
  expect(api.between(q).status).toBe("no_direct");
  expect(api.between({ ...q, maxTransfers: 1 }).paths[0]).toMatchObject({
    fare: 790,
    walkM: [0, 356, 0],
    rides: [
      { dep: 555, arr: 572 },
      { dep: 594, arr: 608 },
    ],
  });
});
const trip: Plan = {
  id: "station",
  date: "2027-01-12",
  from: ["bus:S060100037100100"],
  to: ["bus:S060100034000100", "bus:S060100034000200"],
  purpose: "駅",
  monthlyCount: 2,
  important: true,
  arriveBy: 940,
  stayMin: 45,
  fixedStart: true,
};
const cost = {
  current: 32000,
  retained: 0,
  taxiReturnIds: [],
  taxiOneWay: 2000,
  discount: 0,
};
it("異なる乗り場の往復、月額、所要時間", () => {
  const r = lifeReport(api, [trip], limits, cost);
  expect(r.counts.ok).toBe(2);
  expect(r.entries[0]).toMatchObject({
    outboundMin: 25,
    inboundMin: 23,
    awayMin: 108,
    result: { leave: 915, home: 1023, waitMin: 15 },
  });
  expect(r.costs).toMatchObject({ total: 2160, saving: 29840 });
  expect(r.extraTaxiRides).toBe(14);
});
it("延長と期間外を分け、未算定なら節約額を出さない", () => {
  const r = lifeReport(
    api,
    [
      trip,
      { ...trip, id: "late", extraMin: 30, monthlyCount: 3 },
      { ...trip, id: "expired", date: "2028-01-01", monthlyCount: 1 },
    ],
    limits,
    cost,
  );
  expect(r.total).toBe(6);
  expect(r.counts).toMatchObject({ ok: 2, return_hard: 3, unknown: 1 });
  expect(r.importantIds).toEqual(["late", "expired"]);
  expect(r.costs).toMatchObject({
    subtotal: 2160,
    total: null,
    saving: null,
    missingIds: ["late", "expired"],
  });
  expect(r.extraTaxiRides).toBeNull();
});
it("帰りのみタクシーに置換してもバスの課題は残す", () => {
  const r = lifeReport(api, [{ ...trip, extraMin: 30 }], limits, {
    ...cost,
    taxiReturnIds: ["station"],
    retained: 30000,
  });
  expect(r.importantIds).toEqual(["station"]);
  expect(r.costs?.saving).toBe(-3080);
  expect(r.extraTaxiRides).toBe(0);
});
it("施設経路の徒歩距離不明を直通なしと混同しない", () => {
  const to = api.searchFacilities("山形県立中央病院")[0].id;
  const r = lifeReport(api, [{ ...trip, to, from: ["bus:S060100009000300"] }], {
    ...limits,
    maxWalkM: 1,
  });
  expect(r.counts.unknown).toBe(2);
});
it("空の入力や重複と負の回数を拒否", () => {
  expect(() => lifeReport(api, [], limits)).toThrow();
  expect(() => lifeReport(api, [trip, trip], limits)).toThrow();
  expect(() =>
    lifeReport(api, [{ ...trip, monthlyCount: -1 }], limits),
  ).toThrow();
});
it("車検周期と積立を分けて月額化", () => {
  const v = {
    annualTax: 36000,
    annualInsurance: 60000,
    annualMaintenance: 24000,
    inspectionCost: 96000,
    inspectionIntervalMonths: 24,
    monthlyParking: 5000,
    monthlyFuel: 6000,
    monthlyReplacementReserve: 7000,
  };
  expect(monthlyVehicleCost(v)).toEqual({
    cash: 25000,
    reserve: 7000,
    total: 32000,
  });
  expect(() =>
    monthlyVehicleCost({ ...v, inspectionIntervalMonths: 0 }),
  ).toThrow();
});
it("候補の便を指定でき、候補外のIDは無視する", () => {
  const [plan] = resolvePlans(locations(api), examples.slice(0, 1));
  const base = lifeReport(api, [plan], standard).entries[0];
  expect(base.candidates.out.length).toBeGreaterThan(1);
  expect(base.candidates.back.length).toBeGreaterThan(1);
  const last = base.candidates.back.at(-1)!;
  const picked = lifeReport(api, [{ ...plan, pickIn: last.id }], standard)
    .entries[0];
  expect(picked.result.inbound?.id).toBe(last.id);
  // 指定しても、候補の一覧は変わらない
  expect(picked.candidates.back).toHaveLength(base.candidates.back.length);
  const stale = lifeReport(api, [{ ...plan, pickOut: "none" }], standard)
    .entries[0];
  expect(stale.result).toEqual(base.result);
});
