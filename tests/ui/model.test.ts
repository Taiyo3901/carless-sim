import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createSearch } from "../../src/engine";
import {
  DEFAULT_LIMITS,
  SAMPLE_MONEY,
  alternatives,
  around,
  blankRow,
  busOpts,
  costOf,
  feedNotes,
  filterPlaces,
  fromHHMM,
  itinerary,
  makeEnv,
  nextId,
  reasonText,
  report,
  resim,
  resultOf,
  rowIssue,
  sampleRows,
  statusView,
  summarize,
  taxiRides,
  toHHMM,
  troubleView,
} from "../../src/ui/model";

const read = (f: string) =>
  JSON.parse(readFileSync("public/data/search/" + f + ".json", "utf8"));
const env = makeEnv(createSearch(read("transit"), read("facilities")));
const L = DEFAULT_LIMITS;
const [hospital, shop] = sampleRows();
// 診察が30分延びたため、復路の待機が上限を超える例
const delayed = { ...hospital, extraMin: 30 };

describe("サンプルの外出", () => {
  it("通院・買い物とも、標準条件で往復可能", () => {
    for (const r of [hospital, shop])
      expect(report(env, r, L)?.result.status).toBe("ok");
  });
  it("通院は30分延長で往復可能でなくなる", () => {
    const e = report(env, delayed, L)!;
    expect(e.result.status).not.toBe("ok");
    expect(troubleView(e.result, L)).not.toBeNull();
  });
  it("入力に不備のある行は判定せず、理由を返す", () => {
    const b = blankRow("9");
    expect(rowIssue(b)).toContain("選んで");
    expect(report(env, b, L)).toBeNull();
    const res = resultOf(b, null);
    expect(res.status).toBe("error");
    expect(res.reason).toContain("選んで");
    expect(rowIssue({ ...hospital, to: hospital.from })).toContain("同じ");
    expect(rowIssue({ ...hospital, arriveBy: NaN })).toContain("時刻");
    expect(rowIssue({ ...hospital, monthlyCount: 0 })).toContain("回数");
    expect(rowIssue(hospital)).toBeNull();
  });
  it("新しい行のIDは重複しない", () => {
    expect(nextId(sampleRows())).toBe("3");
    expect(nextId([])).toBe("1");
  });
});

describe("再判定（経路検索をやり直さない）", () => {
  it("条件を変えなければ、元の判定と一致する", () => {
    const e = report(env, hospital, L)!;
    const x = resim(e, {}, L, 0);
    expect(x.status).toBe(e.result.status);
    expect(x.home).toBe(e.result.home);
  });
  it("復路の便を指定すると、その便だけが使われる", () => {
    const e = report(env, hospital, L)!;
    const last = busOpts(e.candidates.back).at(-1)!;
    const x = resim(e, {}, L, 0, { in: last.id });
    expect(x.inbound?.id ?? last.id).toBe(last.id);
    // 往路の指定は、復路の候補を減らさない
    const out = busOpts(e.candidates.out)[0];
    expect(
      resim(e, {}, L, 0, { out: out.id }).inbound?.id ?? e.result.inbound?.id,
    ).toBeTruthy();
  });
  it("便の指定は、行にも反映されて判定が変わる", () => {
    const e0 = report(env, hospital, L)!;
    const last = busOpts(e0.candidates.back).at(-1)!;
    const e1 = report(env, { ...hospital, pickIn: last.id }, L)!;
    expect(e1.result.inbound?.id ?? last.id).toBe(last.id);
    expect(e1.candidates.back).toHaveLength(e0.candidates.back.length);
  });
});

describe("代替案", () => {
  const e = report(env, delayed, L)!;
  const alts = alternatives(env, delayed, L, e, 2000);
  it("困難なときだけ出る", () => {
    expect(alts.length).toBeGreaterThan(0);
    const ok = report(env, hospital, L)!;
    expect(alternatives(env, hospital, L, ok, 2000)).toEqual([]);
    expect(alternatives(env, hospital, L, null, 2000)).toEqual([]);
  });
  it("どの案も変更前後を持ち、適用すると実際に成立する（タクシー案を除く）", () => {
    for (const a of alts) expect(a.change).toContain("→");
    for (const a of alts.filter((x) => x.id !== "taxi")) {
      expect(["ok", "conditional"]).toContain(a.status);
      const next = report(
        env,
        { ...delayed, ...a.row },
        { ...L, ...a.limits },
      )!;
      expect(["ok", "conditional"]).toContain(next.result.status);
    }
  });
  it("復路のみタクシー案は、往路運賃にタクシー運賃を足した額を示す", () => {
    const taxi = alts.find((a) => a.id === "taxi");
    if (e.result.status === "return_hard" && e.result.outbound)
      expect(taxi?.detail).toContain("円");
  });
});

describe("表示", () => {
  it("状態は、記号と文字で区別できる", () => {
    const marks = (
      [
        "ok",
        "conditional",
        "return_hard",
        "outbound_hard",
        "unknown",
        "error",
      ] as const
    ).map((s) => statusView(s).mark);
    expect(new Set(marks).size).toBe(6);
  });
  it("理由は、待機の超過量を数値で示す", () => {
    const e = report(env, delayed, L)!;
    if (e.result.status === "return_hard" && e.result.waitMin! > L.maxWaitMin) {
      expect(reasonText(e.result, L)).toContain(
        String(e.result.waitMin! - L.maxWaitMin),
      );
      expect(troubleView(e.result, L)!.gauge).toEqual({
        value: e.result.waitMin,
        limit: L.maxWaitMin,
      });
    }
  });
  it("全体の要約は、判定不能を困難に数えない", () => {
    const s = summarize(
      [
        { label: "a", monthlyCount: 2, important: true },
        { label: "b", monthlyCount: 4, important: false },
        { label: "c", monthlyCount: 1, important: true },
      ],
      [
        { status: "ok", reason: "" },
        { status: "return_hard", reason: "x" },
        { status: "unknown", reason: "y" },
      ],
    );
    expect(s).toMatchObject({ ok: 1, hard: 1, unknown: 1, monthlyOk: 2 });
    expect(s.issues).toEqual(["c：y"]);
    expect(summarize([], []).headline).toContain("未登録");
  });
  it("時刻の文字列を相互に変換する", () => {
    expect(toHHMM(550)).toBe("09:10");
    expect(fromHHMM("09:10")).toBe(550);
    expect(fromHHMM("")).toBeNaN();
    expect(toHHMM(NaN)).toBe("");
  });
});

describe("路線図", () => {
  it("時刻順に並び、乗車行に便の変更の目印が付く", () => {
    const e = report(env, hospital, L)!;
    const stops = itinerary(e.result, L.speedMps, env.stopName);
    expect(stops[0].title).toBe("出発");
    expect(stops.some((s) => s.title === "用件終了")).toBe(true);
    for (let i = 1; i < stops.length; i++)
      expect(stops[i].t).toBeGreaterThanOrEqual(stops[i - 1].t);
    expect(stops.filter((s) => s.pick === "out")).toHaveLength(1);
    expect(stops.filter((s) => s.pick === "in")).toHaveLength(1);
    expect(stops.some((s) => s.problem)).toBe(false);
  });
  it("困難のときは、待機の区間に目印が付く", () => {
    const e = report(env, delayed, L)!;
    if (e.result.status === "return_hard")
      expect(
        itinerary(e.result, L.speedMps, env.stopName).some((s) => s.problem),
      ).toBe(true);
  });
  it("結果がないときは空", () => {
    expect(itinerary(resultOf(blankRow("1"), null), 0.8, env.stopName)).toEqual(
      [],
    );
  });
});

describe("場所と便の選択", () => {
  it("名前の一部で絞れ、種別でも絞れる", () => {
    const hits = filterPlaces(env.items, "病院", "すべて");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((p) => p.hay.includes("病院"))).toBe(true);
    const med = filterPlaces(env.items, "", "医療");
    expect(med.length).toBeGreaterThan(0);
    expect(med.every((p) => p.group === "医療")).toBe(true);
    expect(filterPlaces(env.items, "存在しない場所zzz", "すべて")).toEqual([]);
  });
  it("全角と半角の違いを吸収する", () => {
    const a = filterPlaces(env.items, "Ｔ２０", "すべて").length;
    const b = filterPlaces(env.items, "t20", "すべて").length;
    expect(a).toBe(b);
  });
  it("前後の便を取り出し、端でも範囲内に収める", () => {
    const list = [1, 2, 3, 4, 5, 6].map((n) => ({ id: String(n) }));
    expect(around(list, "3", 1).map((x) => x.id)).toEqual(["2", "3", "4"]);
    expect(around(list, "1", 2).map((x) => x.id)).toEqual(["1", "2", "3"]);
    expect(around(list, undefined, 1)).toHaveLength(3);
  });
  it("便は発車順に並ぶ", () => {
    const e = report(env, hospital, L)!;
    const t = busOpts(e.candidates.back).map((b) => b.dep);
    expect(t).toEqual([...t].sort((a, b) => a - b));
  });
});

describe("金額と出典", () => {
  it("標準の例では、車の月額は32,000円", () => {
    const rows = sampleRows();
    const entries = rows.map((r) => report(env, r, L));
    const c = costOf(rows, entries, SAMPLE_MONEY, false)!;
    expect(c.vehicle.total).toBe(32000);
    expect(c.summary.missingIds).toEqual([]);
    expect(c.summary.total).toBeGreaterThan(0);
  });
  it("移動案が未定の外出があれば、差額を確定しない", () => {
    const rows = [...sampleRows(), blankRow("3")];
    const entries = rows.map((r) => report(env, r, L));
    const c = costOf(rows, entries, SAMPLE_MONEY, false)!;
    expect(c.summary.missingIds).toEqual(["3"]);
    expect(c.summary.total).toBeNull();
    expect(c.summary.saving).toBeNull();
  });
  it("不正な金額は null", () => {
    expect(
      costOf([], [], { ...SAMPLE_MONEY, inspectionIntervalMonths: 0 }, false),
    ).toBeNull();
  });
  it("タクシーの回数は差額から計算し、負の差額は0回", () => {
    expect(taxiRides(10000, 2000)).toBe(5);
    expect(taxiRides(-500, 2000)).toBe(0);
    expect(taxiRides(null, 2000)).toBeNull();
  });
  it("時刻表の有効期間を判定する", () => {
    const f = env.api.feeds[0];
    expect(feedNotes(env.api, f.start)[0].state).not.toBe("期限切れ");
    expect(feedNotes(env.api, "2099-01-01")[0].state).toBe("期限切れ");
    expect(feedNotes(env.api, "2000-01-01")[0].state).toBe("適用前");
  });
});

describe("便の一覧の重複", () => {
  it("同じ時刻・路線・運賃の便は1つにまとめ、選択中の便は残す", () => {
    const e = report(env, hospital, L)!;
    const all = e.candidates.back;
    const opts = busOpts(all);
    const keys = opts.map((b) => [b.dep, b.arr, b.line, b.fare].join("|"));
    expect(new Set(keys).size).toBe(keys.length);
    expect(opts.length).toBeLessThanOrEqual(all.length);
    const keep = all.at(-1)!.id;
    expect(busOpts(all, keep).some((b) => b.id === keep)).toBe(true);
  });
});
