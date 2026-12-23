import { test, expect } from "vitest";
import { maitaku, kajo } from "../../src/engine/regional";
import { simulate } from "../../src/engine";
import type { Bundle } from "../../src/contracts";
import raw from "../../public/data/bundle.json";
const data = raw as Bundle;
const q = {
  fare: 3000,
  people: 1,
  paper: false,
  usedYear: 0,
  usedToday: 0,
  tickets: 1,
  boarding: 720,
  rides: 1,
};
test("前橋市公開例、複数人、2回利用", () => {
  expect(maitaku(q)?.total).toBe(2000);
  expect(maitaku({ ...q, tickets: 2 })?.total).toBe(1500);
  expect(maitaku({ ...q, people: 2, tickets: 2 })?.total).toBe(1000);
  expect(maitaku({ ...q, people: 2, fare: 600 })?.total).toBe(0);
});
test("時間・日上限・年度残数", () => {
  expect(maitaku({ ...q, boarding: 419 })?.used).toBe(0);
  expect(maitaku({ ...q, boarding: 1141 })?.used).toBe(0);
  expect(maitaku({ ...q, boarding: 420 })?.used).toBe(1);
  expect(maitaku({ ...q, usedYear: 69, rides: 2 })?.used).toBe(1);
  expect(maitaku({ ...q, usedYear: 40, paper: true })?.used).toBe(0);
  expect(maitaku({ ...q, usedYear: 4, usedToday: 4, rides: 2 })?.used).toBe(1);
  expect(maitaku({ ...q, usedYear: 3, usedToday: 3, tickets: 2 })?.used).toBe(
    1,
  );
  expect(maitaku({ ...q, usedYear: 41, paper: true })).toBeNull();
});
function evening(date: string) {
  return simulate(
    data,
    {
      id: "case",
      from: "みはらしの丘小学校前",
      to: "山形駅西口",
      date,
      arriveBy: 940,
      fixedStart: true,
      purpose: "駅",
      monthlyCount: 1,
      important: false,
      stayMin: 15,
    },
    { speedMps: 0.8, maxWalkM: 500, maxTransfers: 0, maxWaitMin: 30 },
  );
}
test("GTFSからの実便と点灯時刻、乗車余裕を照合", () => {
  const r = evening("2026-12-24");
  expect(r.outbound?.fare).toBe(540);
  expect(r.inbound?.rides[0].dep).toBe(1000);
  expect(r.waitMin).toBe(45);
  expect(kajo(r, 10, "季節")[0]).toMatchObject({ start: 965, end: 975 });
  expect(kajo(r, 15, "季節")).toEqual([]);
  expect(kajo(evening("2027-02-16"), 10, "季節")).toEqual([]);
  expect(kajo(evening("2027-02-16"), 10, "景色")).toHaveLength(1);
  expect(evening("2026-12-25").status).toBe("unknown");
});
test("公開版に架空の世帯データを含めず、出典付きの各区間を照合", () => {
  expect(data.samples).toEqual([]);
  for (const c of data.coverage) {
    const fares = data.paths
      .filter((p) => p.date === c.date && p.from === c.from && p.to === c.to)
      .map((p) => p.fare);
    expect([...new Set(fares)]).toEqual([
      [c.from, c.to].includes("県立中央病院")
        ? 420
        : [c.from, c.to].includes("イオン山形南店")
          ? 350
          : 540,
    ]);
  }
});
