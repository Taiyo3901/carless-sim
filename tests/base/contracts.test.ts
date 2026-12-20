import { test, expect, vi, afterEach } from "vitest";
import { check } from "../../scripts/check";
import { fixture, expected, outings, limits } from "../../src/fixtures";
import { loadData } from "../../src/loadData";
afterEach(() => {
  vi.unstubAllGlobals();
});
test("通院の待ち時間と月額の検算", () => {
  check(fixture);
  const walk = Math.ceil(240 / limits.speedMps / 60);
  expect([710 - 690 - walk, 840 - 720 - walk]).toEqual([
    expected.normal.waitMin,
    expected.delayed.waitMin,
  ]);
  const total = outings.reduce(
    (s, o) =>
      s + o.monthlyCount * fixture.paths.find((p) => p.to === o.to)!.fare! * 2,
    0,
  );
  expect(total).toBe(expected.monthly);
  expect(total + 2 * (2000 - 300)).toBe(expected.taxi);
});
test("参照切れと時刻逆転を拒否", () => {
  const b = structuredClone(fixture);
  b.paths[0].from = "bad";
  expect(() => check(b)).toThrow();
  b.paths[0].from = "0";
  b.paths[0].rides[0].arr = 1;
  expect(() => check(b)).toThrow();
});
test("取得失敗時に架空データへ切り替えない", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
  await expect(loadData()).rejects.toThrow();
});
test("ローカルのデータだけを取得", async () => {
  const mock = vi.fn(async () => Response.json(fixture));
  vi.stubGlobal("fetch", mock);
  expect(await loadData()).toEqual(fixture);
  expect(mock).toHaveBeenCalledWith(
    import.meta.env.BASE_URL + "data/bundle.json",
  );
});
