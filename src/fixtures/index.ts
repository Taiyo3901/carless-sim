import type { Outing, Limits, Bundle } from "../contracts";
import demo from "./demo.json";
export const fixture = demo as Bundle;
export const limits: Limits = {
  speedMps: 0.8,
  maxWalkM: 500,
  maxWaitMin: 30,
  maxTransfers: 1,
};
export const outings: Outing[] = ["通院", "買い物", "趣味"].map(
  (purpose, i) => ({
    id: ["hospital", "shop", "class"][i],
    from: "0",
    to: String(i + 3),
    purpose,
    date: "2026-12-22",
    arriveBy: [600, 540, 780][i],
    stayMin: [90, 45, 90][i],
    monthlyCount: [2, 8, 4][i],
    important: i !== 1,
    fixedStart: i !== 1,
  }),
);
export const expected = {
  normal: { finish: 690, waitMin: 15, status: "ok" },
  delayed: { finish: 720, waitMin: 115, status: "return_hard" },
  monthly: 6400,
  taxi: 9800,
  saving: 22200,
  retainedSaving: -1800,
  walkBoundary: [500, 501],
  waitBoundary: [30, 31],
  delayedVisitIds: ["v0"],
  district: { people: 3, affected: 1, monthlyCount: 4, unknownCount: 1 },
} as const;
