import type { createSearch } from "./search";
import { categories } from "./search";
import { lifeReport, type Plan } from "./life";
import type { Sample } from "../contracts";
import { aggregate } from "./core";
export type Api = ReturnType<typeof createSearch>;
export const standard = {
  speedMps: 0.8,
  maxWalkM: 500,
  maxWaitMin: 30,
  maxTransfers: 1,
};
export function locations(api: Api) {
  const places = new Map<
    string,
    { name: string; label: string; ids: Plan["from"] }
  >();
  const groups = new Map<string, typeof api.stops>();
  for (const s of api.stops) {
    const key = s.id.split(":")[0] + "/" + s.name;
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);
  }
  for (const list of groups.values()) {
    while (list.length) {
      const s = list.shift()!,
        ids = [s.id];
      for (let i = list.length - 1; i >= 0; i--) {
        const b = list[i];
        if (
          Math.hypot((s.lat - b.lat) * 111000, (s.lng - b.lng) * 88000) <= 180
        )
          ids.push(list.splice(i, 1)[0].id);
      }
      const feed = api.feeds.find((f) => s.id.startsWith(f.id + ":"))!;
      const label = s.name + " · " + feed.label;
      places.set(s.id, {
        name: s.name,
        label: label + " " + s.lat.toFixed(4) + "," + s.lng.toFixed(4),
        ids,
      });
    }
  }
  for (const x of api.osm.items) {
    const name = x.name || categories[x.category];
    places.set(x.id, {
      name,
      label:
        name +
        " · " +
        categories[x.category] +
        " " +
        x.lat.toFixed(4) +
        "," +
        x.lng.toFixed(4),
      ids: x.id,
    });
  }
  // Show coordinates only when names and operators cannot distinguish locations.
  const counts = new Map<string, number>();
  const short = (label: string) => label.replace(/ -?[0-9.]+,-?[0-9.]+$/, "");
  for (const place of places.values()) {
    const key = short(place.label);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const place of places.values()) {
    if (counts.get(short(place.label)) === 1) place.label = short(place.label);
  }
  return places;
}
export const station = "bus:S060100009000100",
  hospital = "bus:S060100032100100",
  school = "bus:S060100037100100",
  shop = "bus:S060100036400100";
export const examples = [
  {
    id: "1",
    purpose: "通院",
    from: station,
    to: hospital,
    date: "2027-01-12",
    arriveBy: 550,
    stayMin: 90,
    monthlyCount: 2,
    important: true,
    fixedStart: true,
    extraMin: 0,
    taxi: false,
  },
  {
    id: "2",
    purpose: "買い物",
    from: school,
    to: shop,
    date: "2027-01-12",
    arriveBy: 720,
    stayMin: 45,
    monthlyCount: 4,
    important: false,
    fixedStart: true,
    extraMin: 0,
    taxi: false,
  },
];
export type Draft = (typeof examples)[number];
export function resolvePlans(
  places: ReturnType<typeof locations>,
  rows: Draft[],
): Plan[] {
  return rows.map((row) => ({
    ...row,
    from: places.get(row.from)!.ids,
    to: places.get(row.to)!.ids,
  }));
}
export function districtRows(samples: Sample[]) {
  const groups = new Map<string, Sample[]>();
  for (const s of samples) {
    if (!["return_hard", "outbound_hard"].includes(s.reason)) continue;
    const key = JSON.stringify([s.district, s.purpose, s.timeBand, s.reason]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(s);
  }
  return [...groups.values()]
    .flatMap((group) => {
      const { purpose, timeBand, reason, district } = group[0];
      const { affected, monthlyCount } = aggregate(group, {})[0];
      return affected < 5
        ? []
        : [{ district, purpose, timeBand, reason, affected, monthlyCount }];
    })
    .sort((a, b) => b.monthlyCount - a.monthlyCount);
}
export function demoRows(api: Api) {
  const places = locations(api);
  const samples: Sample[] = [];
  const cases = [
    [0, 660, 9],
    [1, 480, 7],
    [1, 840, 12],
    [0, 330, 6],
    [1, 720, 8],
    [0, 720, 3],
  ];
  cases.forEach(([index, arriveBy, n], i) => {
    const plan = { ...examples[index], arriveBy };
    const entry = lifeReport(api, resolvePlans(places, [plan]), standard)
      .entries[0];
    for (let j = 0; j < n; j++)
      samples.push({
        personId: i + "-" + j,
        district: ["青葉町一丁目", "若草町二丁目", "桜町三丁目"][i % 3],
        purpose: plan.purpose,
        timeBand: arriveBy < 720 ? "午前" : "午後",
        reason: entry.result.status,
        monthlyCount: plan.monthlyCount,
      });
  });
  return districtRows(samples);
}
