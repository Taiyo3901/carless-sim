import { useState } from "react";
import type { Bundle } from "../contracts";
import { DistrictDashboard } from "../map";
import "./base.css";
export function Home({ data }: { data: Bundle }) {
  const [selected, select] = useState(data.paths[0].id);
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
        判定エンジンは未接続です。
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
      <DistrictDashboard data={data} />
    </main>
  );
}
