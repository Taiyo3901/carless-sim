import { simulate, estimate, recommend, aggregate } from "../engine";
import { limits, outings } from "../fixtures";
import { useState } from "react";
import type { Bundle } from "../contracts";
import { DistrictDashboard } from "../map";
import "./base.css";
export function Home({ data }: { data: Bundle }) {
  const [selected, select] = useState(data.paths[0].id);
  const [delay, setDelay] = useState(false);
  const results = outings.map((o) =>
    simulate(data, o, limits, delay && o.id === "hospital" ? 30 : 0),
  );
  const hospital = results[0];
  const price = estimate(outings, results, {
    current: 32000,
    retained: 0,
    discount: 0,
    taxiOneWay: 2000,
    taxiReturnIds: delay ? ["hospital"] : [],
  });
  const visits = recommend(data, outings[0], hospital, limits, ["園芸"], 500);
  const district = aggregate(data.samples, {})[0];
  const path = data.paths.find((p) => p.id === selected)!;
  const name = (id: string) => data.points.find((p) => p.id === id)?.name;
  const time = (m: number) =>
    Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
  return (
    <main>
      <header>carless-sim / 山形市 開発プレビュー</header>
      <h1>
        いつもの外出を、
        <br />
        バスで試してみる。
      </h1>
      <p>
        {data.mode === "demo"
          ? "架空の地点・時刻を使った動作確認用です。"
          : "登録された交通データの確認画面です。"}{" "}
      </p>
      <section>
        <label>
          確認する便
          <select value={selected} onChange={(e) => select(e.target.value)}>
            {data.paths.map((p) => (
              <option key={p.id} value={p.id}>
                {time(p.rides[0].dep)} {name(p.from)} → {name(p.to)}
              </option>
            ))}
          </select>
        </label>
        <div aria-live="polite">
          {path.rides.map((r) => (
            <p key={r.tripId}>
              {r.line} {time(r.dep)} {name(r.from)} → {time(r.arr)} {name(r.to)}
            </p>
          ))}
          <strong>
            徒歩合計 {path.walkM.reduce((a, b) => a + b, 0)} m /{" "}
            {path.fare === null ? "運賃不明" : path.fare + " 円"}
          </strong>
        </div>
      </section>
      <>
        {data.mode === "demo" && (
          <section>
            <label>
              <input
                type="checkbox"
                checked={delay}
                onChange={(e) => setDelay(e.target.checked)}
              />{" "}
              診察が30分延びた場合を試す
            </label>
            <div aria-live="polite">
              <p>
                通院：{hospital.reason}（帰りの待ち時間 {hospital.waitMin} 分）
              </p>
              <p>
                月14回の交通費：{price.total?.toLocaleString("ja-JP")}円（
                {delay ? "通院2回の帰りのみタクシー各2,000円" : "すべてバス"}）
              </p>
              {visits.map((v) => (
                <p key={v.visit.id}>
                  バスを待つ場合：{v.visit.name}（{time(v.leaveBy)}までに出発）
                </p>
              ))}
              {district && (
                <p>
                  架空の{district.district}地区：{district.people}人中
                  {district.affected}人が移動困難
                </p>
              )}
            </div>
          </section>
        )}
      </>
      <DistrictDashboard data={data} />
    </main>
  );
}
