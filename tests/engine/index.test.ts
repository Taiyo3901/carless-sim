import { test, expect } from "vitest";
import {
  fixture as d,
  limits as l,
  outings as os,
  expected as e,
} from "../../src/fixtures";
import { simulate, estimate, aggregate, recommend } from "../../src/engine";
const o = os[0],
  results = os.map((x) => simulate(d, x, l));
const input = {
  current: 32000,
  retained: 0,
  discount: 0,
  taxiOneWay: 2000,
  taxiReturnIds: ["hospital"],
};
test("予約時刻から滞在し、延長後は115分待ち", () => {
  expect(results[0]).toMatchObject(e.normal);
  const delayed = simulate(d, o, l, 30);
  expect(delayed).toMatchObject(e.delayed);
  expect(
    recommend(d, o, delayed, l, ["園芸"], 100).map((x) => x.visit.id),
  ).toEqual(e.delayedVisitIds);
  expect(recommend(d, o, delayed, l, [], 99)).toEqual([]);
  expect(recommend(d, o, results[0], l, [], 100)).toEqual([]);
});
test("歩行・待ちの上限を含む", () => {
  const b = structuredClone(d);
  b.paths[0].walkM[0] = 260;
  b.paths[1].rides[0].dep = 725;
  expect(simulate(b, o, l).status).toBe("ok");
  b.paths[1].rides[0].dep++;
  expect(simulate(b, o, l).status).toBe("return_hard");
  b.paths[0].walkM[0]++;
  expect(simulate(b, o, l).status).toBe("outbound_hard");
});
test("未収録、期限切れ、最終便後、不正入力を区別", () => {
  expect(simulate(d, { ...o, date: "2026-12-23" }, l).status).toBe("unknown");
  expect(
    simulate(
      { ...d, sources: [{ ...d.sources[0], validUntil: "2026-12-21" }] },
      o,
      l,
    ).status,
  ).toBe("unknown");
  expect(simulate(d, o, l, 300).status).toBe("return_hard");
  expect(simulate(d, o, { ...l, speedMps: 0 }).status).toBe("error");
});
test("交通費と復路置換、維持費の比較", () => {
  expect(estimate(os, results, { ...input, taxiReturnIds: [] }).total).toBe(
    e.monthly,
  );
  expect(estimate(os, results, input)).toMatchObject({
    total: e.taxi,
    saving: e.saving,
  });
  expect(estimate(os, results, { ...input, retained: 24000 }).saving).toBe(
    e.retainedSaving,
  );
  expect(estimate(os, results, { ...input, taxiOneWay: null })).toMatchObject({
    total: null,
    saving: null,
    missingIds: ["hospital"],
  });
});
test("人数と回数を分離", () => {
  expect(aggregate(d.samples, {})[0]).toMatchObject(e.district);
  expect(aggregate(d.samples, { reason: "no_return" })[0]).toMatchObject({
    people: 3,
    affected: 0,
  });
  expect(aggregate([], {})).toEqual([]);
});
