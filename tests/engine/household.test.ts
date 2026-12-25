import { expect, it } from "vitest";
import {
  districtRows,
  demoRows,
  examples,
  locations,
  resolvePlans,
  standard,
} from "../../src/engine/household";
import { readFileSync } from "node:fs";
import { createSearch, lifeReport } from "../../src/engine";
const read = (name: string) =>
  JSON.parse(readFileSync("public/data/search/" + name + ".json", "utf8"));
const api = createSearch(read("transit"), read("facilities"));
it("代表2件の回数・月額を合算し、期間外は節約を保留", () => {
  const plans = resolvePlans(locations(api), examples);
  const money = {
    current: 32000,
    retained: 0,
    discount: 0,
    taxiOneWay: 2000,
    taxiReturnIds: [],
  };
  const r = lifeReport(api, plans, standard, money);
  expect(r.counts.ok).toBe(6);
  expect(r.costs?.total).toBe(4800);
  expect(
    lifeReport(api, [{ ...plans[0], date: "2029-01-01" }], standard, money)
      .costs?.saving,
  ).toBeNull();
});
it("5人未満は同一人物の複数回でも非表示、未判定や条件付きは含めない", () => {
  const people = Array.from({ length: 5 }, (_, i) => ({
    personId: String(i),
    district: "桜町一丁目",
    purpose: "通院",
    timeBand: "午前",
    reason: "return_hard",
    monthlyCount: 2,
  }));
  expect(districtRows([...people.slice(1), people[1]])).toEqual([]);
  expect(
    districtRows([
      ...people,
      ...["unknown", "conditional", "error", "ok", "outbound_hard"].flatMap(
        (reason) => people.slice(1).map((p) => ({ ...p, reason })),
      ),
    ]),
  ).toEqual([
    {
      district: "桜町一丁目",
      purpose: "通院",
      timeBand: "午前",
      reason: "return_hard",
      affected: 5,
      monthlyCount: 10,
    },
  ]);
  expect(demoRows(api).map((r) => r.monthlyCount)).toEqual([48, 28, 18, 12]);
});
