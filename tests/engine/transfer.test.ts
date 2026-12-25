import { expect, it } from "vitest";
import { createSearch, type Feed } from "../../src/engine/search";
const query = {
  from: ["bus:a"],
  to: ["bus:d"],
  date: "2027-01-12",
  maxWalkM: 48,
  maxTransfers: 1,
};
function search(stop = "bus:c", pick = 0, unknown = false) {
  const common = { route: "r", service: "s", headsign: "" };
  const f: Feed = {
    id: "bus",
    label: "",
    publisher: "",
    license: "",
    url: "",
    sha256: "",
    start: "2027-01-01",
    end: "2027-12-31",
    stops: ["a", "b", "c", "d"].map((zone) => ({
      zone,
      id: "bus:" + zone,
      name: zone,
      platform: "",
      lat: 0,
      lng: 0,
    })),
    calendar: { s: ["2027-01-01", "2027-12-31", "1111111"] },
    changes: {},
    routes: { r: "R" },
    fares: { "|a|b": 100, "|c|d": unknown ? null : 150 },
    trips: [
      {
        ...common,
        id: "bus:1",
        calls: [
          ["bus:a", 500, 500, 0, 0],
          ["bus:b", 510, 510, 0, 0],
        ],
      },
      {
        ...common,
        id: "bus:2",
        calls: [
          [stop, 514, 514, pick, 0],
          ["bus:d", 525, 525, 0, 0],
        ],
      },
    ],
  };
  return createSearch([f], {
    items: [],
    timestamp: "",
    roadsTimestamp: "",
    attribution: "",
    license: "",
    transfers: { "bus:b": { "bus:c": 48 } },
  }).between;
}
it("徒歩1分と接続余裕3分、2区間の運賃", () => {
  const between = search();
  expect(between(query).paths).toMatchObject([
    { walkM: [0, 48, 0], fare: 250 },
  ]);
  expect(between({ ...query, maxTransfers: 0 }).status).toBe("no_direct");
  for (const options of [
    { maxWalkM: 47 },
    { maxWaitMin: 2 },
    { minTransferMin: 4 },
    { speedMps: 0.7 },
    { arriveBy: 524 },
    { departAfter: 501 },
  ])
    expect(between({ ...query, ...options }).status).toBe("no_route");
  expect(between({ ...query, date: "2028-01-01" }).status).toBe("out_of_range");
  expect(between({ ...query, maxTransfers: 2 }).status).toBe("invalid");
});
it("同一乗り場、乗車不可、片方の運賃不明", () => {
  expect(search("bus:b")({ ...query, maxWalkM: 0 }).paths[0].walkM).toEqual([
    0, 0, 0,
  ]);
  expect(search("bus:c", 1)(query).paths).toHaveLength(0);
  expect(search("bus:c", 0, true)(query).paths[0].fare).toBeNull();
});
