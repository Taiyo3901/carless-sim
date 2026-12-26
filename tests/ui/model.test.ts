import { describe, expect, it } from "vitest";
import bundle from "../../public/data/bundle.json";
import type { Bundle } from "../../src/contracts";
import { simulate, estimate } from "../../src/engine";
import {
  applyWalk,
  arrivals,
  carMonthly,
  dataNotes,
  dates,
  EMPTY_CAR,
  pickArrival,
  placeGroup,
  alternatives,
  troubleView,
  around,
  buses,
  evaluate,
  restrictPaths,
  itinerary,
  reasonText,
  places,
  reachable,
  sampleRows,
  SAMPLE_CAR,
  statusView,
  toOuting,
  summarize,
  taxiRides,
} from "../../src/ui/model";
import { DEFAULT_LIMITS } from "../../src/ui/model";

const data = bundle as Bundle;

describe("summarize", () => {
  const rows = [
    { kind: "通院" as const, sec: "A|B", count: 2, important: true },
    { kind: "買い物" as const, sec: "C|D", count: 4, important: false },
    { kind: "趣味" as const, sec: "E|F", count: 2, important: true },
  ];
  it("件数と月の回数を別々に数え、判定不能を困難に入れない", () => {
    const s = summarize(rows, [
      { status: "return_hard", reason: "帰りの待ち時間が上限を85分超えます" },
      { status: "ok", reason: "" },
      { status: "unknown", reason: "帰りの交通情報が不足しています" },
    ]);
    expect([s.total, s.ok, s.hard, s.unknown]).toEqual([3, 1, 1, 1]);
    expect([s.monthlyTotal, s.monthlyOk]).toEqual([8, 4]);
    expect(s.issues).toHaveLength(2);
    expect(s.issues[0]).toContain("85分");
    expect(s.headline).toContain("外出3件のうち、1件が");
  });
  it("外出が0件でも0除算せず、課題もない", () => {
    const s = summarize([], []);
    expect(s.headline).toBe("外出が未登録です。");
    expect(s.monthly).toBe("");
    expect(s.issues).toEqual([]);
  });
  it("返納を勧める表現を使わない", () => {
    const s = summarize(
      rows,
      rows.map(() => ({ status: "ok" as const, reason: "" })),
    );
    expect(s.headline + s.monthly).not.toMatch(/返納できます|返納をおすすめ/);
  });
});

describe("statusView", () => {
  it("色だけに頼らず記号と文字を持つ", () => {
    for (const s of [
      "ok",
      "conditional",
      "return_hard",
      "outbound_hard",
      "unknown",
      "error",
    ] as const) {
      const v = statusView(s);
      expect(v.mark.length).toBeGreaterThan(0);
      expect(v.label.length).toBeGreaterThan(0);
    }
    expect(statusView("unknown").label).toContain("判定不能");
  });
});

describe("費用", () => {
  it("年額を12で割って月額にそろえる", () => {
    expect(carMonthly(EMPTY_CAR)).toBe(0);
    expect(carMonthly(SAMPLE_CAR)).toBe(31000);
    expect(() => carMonthly({ ...EMPTY_CAR, fuelMonth: -1 })).toThrow();
    expect(() => carMonthly({ ...EMPTY_CAR, fuelMonth: NaN })).toThrow();
  });
  it("差額が正のときだけ、片道タクシーの回数を出す", () => {
    expect(taxiRides(22200, 2000)).toBe(11);
    expect(taxiRides(0, 2000)).toBeNull();
    expect(taxiRides(-1800, 2000)).toBeNull();
    expect(taxiRides(null, 2000)).toBeNull();
    expect(taxiRides(5000, 0)).toBeNull();
  });
});

describe("徒歩の仮定", () => {
  it("行き先の乗り場から施設までの徒歩を、行きの最後と帰りの最初に入れる", () => {
    const sec = "山形駅前|県立中央病院";
    const d = applyWalk(data, sec, 100, 240);
    const go = d.paths.find(
      (p) => p.from === "山形駅前" && p.to === "県立中央病院",
    )!;
    const back = d.paths.find(
      (p) => p.from === "県立中央病院" && p.to === "山形駅前",
    )!;
    expect(go.walkM).toEqual([100, 240]);
    expect(back.walkM).toEqual([240, 100]);
    const other = d.paths.find((p) => p.to === "イオン山形南店")!;
    expect(other.walkM).toEqual([0, 0]);
    // 元のデータは変えない
    expect(data.paths.find((p) => p.id === go.id)!.walkM).toEqual([0, 0]);
  });
  it("徒歩の上限を超える仮定を入れると、往復の候補がなくなる", () => {
    const sec = "山形駅前|県立中央病院";
    const [from, to] = sec.split("|");
    const day = dates(data)[0];
    const outing = {
      id: "x",
      from,
      to,
      purpose: "通院",
      date: day,
      arriveBy: arrivals(data, day, sec).at(-1)!,
      stayMin: 90,
      monthlyCount: 2,
      important: true,
      fixedStart: true,
    };
    const ok = simulate(applyWalk(data, sec, 0, 500), outing, DEFAULT_LIMITS);
    const over = simulate(applyWalk(data, sec, 0, 501), outing, DEFAULT_LIMITS);
    expect(over.status).toBe("outbound_hard");
    expect(ok.status).not.toBe("outbound_hard");
  });
});

describe("体験用の例と収録データ", () => {
  it("3件の外出を作り、すべて収録済みの区間と日付に収まる", () => {
    const rows = sampleRows(data);
    expect(rows.map((r) => r.kind)).toEqual(["通院", "買い物", "趣味"]);
    expect(rows[0].stay).toBe(90);
    expect(rows[1].stay).toBe(45);
    for (const r of rows) {
      expect(arrivals(data, r.date, r.sec)).toContain(r.arrive);
    }
  });
  it("例の3件を判定して月額に集計できる", () => {
    const rows = sampleRows(data);
    const outings = rows.map((r) => {
      const [from, to] = r.sec.split("|");
      return {
        id: String(r.id),
        from,
        to,
        purpose: r.kind,
        date: r.date,
        arriveBy: r.arrive,
        stayMin: r.stay,
        monthlyCount: r.count,
        important: r.important,
        fixedStart: r.kind === "通院",
      };
    });
    const results = outings.map((o, i) =>
      simulate(
        applyWalk(data, rows[i].sec, rows[i].walkFrom, rows[i].walkTo),
        o,
        DEFAULT_LIMITS,
      ),
    );
    const cost = estimate(outings, results, {
      current: carMonthly(SAMPLE_CAR),
      retained: 0,
      taxiOneWay: 2000,
      taxiReturnIds: [],
      discount: 0,
    });
    // 未解決の外出があれば合計と差額は確定させない
    if (cost.missingIds.length) {
      expect(cost.total).toBeNull();
      expect(cost.saving).toBeNull();
    } else {
      expect(cost.total).not.toBeNull();
    }
  });
  it("例は通院と買い物が往復でき、趣味は待ちが長い課題の例。通院は30分延びると変わる", () => {
    const rows = sampleRows(data);
    const run = (i: number, extra: number) =>
      simulate(
        applyWalk(data, rows[i].sec, rows[i].walkFrom, rows[i].walkTo),
        toOuting(rows[i]),
        DEFAULT_LIMITS,
        extra,
      );
    expect(run(0, 0).status).toBe("ok");
    expect(run(1, 0).status).toBe("ok");
    expect(run(2, 0).status).toBe("return_hard");
    expect(run(0, 30).status).not.toBe("ok");
  });
  it("便を指定すると、その便だけが候補になる", () => {
    const [r] = sampleRows(data);
    const [from, to] = r.sec.split("|");
    const back = buses(data, r.date, to, from);
    const pick = back[back.length - 1];
    const res = evaluate(data, { ...r, pickIn: pick.id }, DEFAULT_LIMITS);
    expect(res.inbound?.id ?? pick.id).toBe(pick.id);
    expect(
      restrictPaths(data, r.sec, undefined, pick.id).paths.filter(
        (p) => p.from === to && p.to === from,
      ),
    ).toHaveLength(1);
    // 往路の指定は復路の候補を減らさない
    const out = buses(data, r.date, from, to)[0];
    const kept = restrictPaths(data, r.sec, out.id).paths;
    expect(
      kept.filter((p) => p.date === r.date && p.from === to && p.to === from),
    ).toHaveLength(back.length);
  });
  it("前後の便を取り出し、端でも範囲内に収める", () => {
    const list = [1, 2, 3, 4, 5, 6].map((n) => ({ id: String(n) }));
    expect(around(list, "3", 1).map((x) => x.id)).toEqual(["2", "3", "4"]);
    expect(around(list, "1", 2).map((x) => x.id)).toEqual(["1", "2", "3"]);
    expect(around(list, undefined, 1)).toHaveLength(3);
  });
  it("困難なときは、再判定して成立する代替案だけを出す", () => {
    const [r] = sampleRows(data);
    const delayed = { ...r };
    const res = evaluate(data, delayed, DEFAULT_LIMITS, 30);
    expect(res.status).not.toBe("ok");
    const alts = alternatives(data, delayed, DEFAULT_LIMITS, 30, res, 2000);
    expect(alts.length).toBeGreaterThan(0);
    for (const a of alts.filter((x) => x.id !== "taxi")) {
      const next = evaluate(
        data,
        { ...delayed, ...a.row },
        { ...DEFAULT_LIMITS, ...a.limits },
        30,
      );
      expect(["ok", "conditional"]).toContain(next.status);
    }
  });
  it("困難の内容を、数値つきの平易な文で示す", () => {
    const [r] = sampleRows(data);
    const hard = evaluate(data, r, DEFAULT_LIMITS, 30);
    const t = troubleView(hard, DEFAULT_LIMITS)!;
    expect(t.title).toContain("待ち時間");
    expect(t.gauge).toEqual({
      value: hard.waitMin,
      limit: DEFAULT_LIMITS.maxWaitMin,
    });
    expect(troubleView(evaluate(data, r, DEFAULT_LIMITS), DEFAULT_LIMITS)).toBe(
      null,
    );
  });
  it("代替案は変更前後と適用後の判定を持つ", () => {
    const [r] = sampleRows(data);
    const res = evaluate(data, r, DEFAULT_LIMITS, 30);
    const alts = alternatives(data, r, DEFAULT_LIMITS, 30, res, 2000);
    for (const a of alts) expect(a.change).toContain("→");
    for (const a of alts.filter((x) => x.id !== "taxi"))
      expect(["ok", "conditional"]).toContain(a.status);
  });
  it("路線図は乗車行に変更の目印を付け、困難の箇所を示す", () => {
    const [r] = sampleRows(data);
    const hard = evaluate(data, r, DEFAULT_LIMITS, 30);
    const stops = itinerary(hard, DEFAULT_LIMITS.speedMps);
    expect(stops.filter((s) => s.pick === "out")).toHaveLength(1);
    expect(stops.filter((s) => s.pick === "in")).toHaveLength(1);
    expect(stops.some((s) => s.problem)).toBe(true);
    const ok = itinerary(
      evaluate(data, r, DEFAULT_LIMITS),
      DEFAULT_LIMITS.speedMps,
    );
    expect(ok.some((s) => s.problem)).toBe(false);
  });
  it("往復できるときは代替案を出さない", () => {
    const [r] = sampleRows(data);
    const res = evaluate(data, r, DEFAULT_LIMITS);
    expect(res.status).toBe("ok");
    expect(alternatives(data, r, DEFAULT_LIMITS, 0, res, 2000)).toEqual([]);
  });
  it("時刻表のない区間では、時刻表のある行き先を案内する", () => {
    const [r] = sampleRows(data);
    const bad = { ...r, sec: "山形駅前|イオン山形南店" };
    const res = evaluate(data, bad, DEFAULT_LIMITS);
    expect(res.status).toBe("unknown");
    const alts = alternatives(data, bad, DEFAULT_LIMITS, 0, res, 2000);
    expect(alts.some((a) => a.label.includes("県立中央病院"))).toBe(true);
  });
  it("最も近い到着時刻を選ぶ", () => {
    expect(pickArrival([580, 700, 820], 700)).toBe(700);
    expect(pickArrival([580, 700, 820], 699)).toBe(580);
    expect(pickArrival([580, 700], 100)).toBe(580);
    expect(pickArrival([], 100)).toBe(100);
  });
  it("理由は状態と数値から組み立て、超過分を示す", () => {
    const base = {
      outbound: null,
      inbound: null,
      leave: null,
      finish: null,
      home: null,
      fare: null,
      outingId: "x",
      reason: "",
    };
    expect(
      reasonText(
        { ...base, status: "return_hard", waitMin: 52 },
        DEFAULT_LIMITS,
      ),
    ).toBe("復路の待機が上限を22分超過");
    expect(
      reasonText(
        { ...base, status: "return_hard", waitMin: null },
        DEFAULT_LIMITS,
      ),
    ).toContain("復路便なし");
    expect(
      reasonText({ ...base, status: "unknown", waitMin: null }, DEFAULT_LIMITS),
    ).toContain("判定不能");
  });
  it("行程を時刻順に並べ、徒歩を含める", () => {
    const rows = sampleRows(data);
    const r = rows[0];
    const res = simulate(
      applyWalk(data, r.sec, r.walkFrom, r.walkTo),
      toOuting(r),
      DEFAULT_LIMITS,
    );
    const list = itinerary(res, DEFAULT_LIMITS.speedMps);
    expect(list).toHaveLength(6);
    expect(list.map((x) => x.t)).toEqual(
      [...list.map((x) => x.t)].sort((a, b) => a - b),
    );
    expect(list.some((x) => x.sub?.includes("徒歩5分（240m）"))).toBe(true);
    expect(list.at(-1)!.title).toContain("帰宅");
    expect(itinerary({ ...res, outbound: null }, 0.8)).toEqual([]);
  });
  it("収録地点を種類に分け、行き先は時刻表がある地点だけ数える", () => {
    const list = places(data);
    expect(list.length).toBe(5);
    expect(placeGroup("山形駅前")).toBe("駅");
    expect(placeGroup("県立中央病院")).toBe("医療・公共施設");
    expect(placeGroup("イオン山形南店")).toBe("商業施設");
    expect(placeGroup("みはらしの丘小学校前")).toBe("医療・公共施設");
    const day = dates(data)[0];
    expect(reachable(data, day, "山形駅前")).toEqual(["県立中央病院"]);
    expect(reachable(data, day, "県立中央病院")).toEqual(["山形駅前"]);
    expect(reachable(data, day, "存在しない地点")).toEqual([]);
  });
  it("データ範囲と未収録を数える", () => {
    const n = dataNotes(data);
    expect(n.total).toBe(data.coverage.length);
    expect(n.covered + n.gaps.length).toBe(n.total);
    expect(n.sources.some((s) => s.id === "taxi")).toBe(false);
  });
});
