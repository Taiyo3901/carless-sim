import { useState } from "react";
import type { Bundle, Path, Outing } from "../contracts";
import { simulate, estimate } from "../engine";

import { Maebashi } from "./Maebashi";
import "./base.css";
import { Living } from "./Household";

function clock(m: number) {
  return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
}
function Icon({ taxi = false }: { taxi?: boolean }) {
  return (
    <svg
      width="25"
      height="25"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {taxi ? (
        <path d="M3 17v-6l3-6h12l3 6v6H3Zm0-6h18M6 14h1m10 0h1M5 18v2m14-2v2M10 2h4" />
      ) : (
        <path d="M5 18V5Q5 2 12 2t7 3v13H5Zm0-12h14M5 12h14M8 15h1m6 0h1M7 18v3m10-3v3" />
      )}
    </svg>
  );
}
function Trip({ title, p }: { title: string; p: Path | null }) {
  if (!p) return <p>{title}の便が見つかりません</p>;
  const ride = p.rides[0];
  return (
    <article>
      <div className="leg">
        <b>{title}</b>
        <strong>{ride.arr - ride.dep}分</strong>
        <span>{p.fare === null ? "運賃不明" : p.fare + "円"}</span>
      </div>
      <div className="stop">
        <strong>{clock(ride.dep)}</strong>
        <i />
        {p.from}
      </div>
      <div className="line">
        <Icon />
        {ride.line}
      </div>
      <div className="stop">
        <strong>{clock(ride.arr)}</strong>
        <i />
        {p.to}
      </div>
    </article>
  );
}
function Yamagata({ data }: { data: Bundle }) {
  const [date, setDate] = useState(data.coverage[0].date);
  const pairs = data.coverage.filter((c) => c.date === date);
  const [section, setSection] = useState(0);
  const pair = pairs[section] ?? pairs[0];
  const buses = data.paths
    .filter((p) => p.date === date && p.from === pair.from && p.to === pair.to)
    .sort((a, b) => a.rides[0].dep - b.rides[0].dep);
  const [id, setId] = useState("");
  const chosen =
    buses.find((p) => p.id === id) ??
    (section === 0 ? buses.at(-1)! : buses[0]);
  const [delay, setDelay] = useState(false);
  const [stay, setStay] = useState(45);

  const [count, setCount] = useState(2);
  const [taxi, setTaxi] = useState(false);
  const [fare, setFare] = useState(2000);
  const o: Outing = {
    date,
    from: pair.from,
    to: pair.to,
    id: "selected",
    purpose: "外出",
    important: true,
    fixedStart: true,
    arriveBy: chosen.rides[0].arr,
    stayMin: stay,
    monthlyCount: count,
  };
  const r = simulate(
    {
      ...data,
      paths: data.paths.filter(
        (p) => p.from !== pair.from || p.id === chosen.id,
      ),
    },
    o,
    { speedMps: 0.8, maxWalkM: 500, maxWaitMin: 30, maxTransfers: 0 },
    delay ? 30 : 0,
  );
  const cost = estimate([o], [r], {
    current: 0,
    retained: 0,
    taxiReturnIds: taxi ? [o.id] : [],
    taxiOneWay: fare,
    discount: 0,
  });
  const reference =
    r.outbound?.fare != null && r.inbound?.fare != null
      ? count * (r.outbound.fare + r.inbound.fare)
      : null;
  function choose(i: number) {
    setSection(i);
    setId("");
    setDelay(false);
    setStay(pairs[i].to === "県立中央病院" ? 90 : 45);
  }
  const destinations = pairs.filter((x) => x.from === pair.from);
  const ok = r.status === "ok";
  return (
    <div className="layout">
      <section className="inputs">
        <h2>外出の条件</h2>
        <div className="places">
          <label>
            出発地
            <select
              value={pair.from}
              onChange={(e) =>
                choose(pairs.findIndex((x) => x.from === e.target.value))
              }
            >
              {[...new Set(pairs.map((x) => x.from))].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <button
            className="swap"
            aria-label="出発地と目的地を入れ替える"
            onClick={() =>
              choose(
                pairs.findIndex(
                  (x) => x.from === pair.to && x.to === pair.from,
                ),
              )
            }
          >
            ⇅
          </button>
          <label>
            目的地
            <select
              value={pair.to}
              onChange={(e) =>
                choose(
                  pairs.findIndex(
                    (x) => x.from === pair.from && x.to === e.target.value,
                  ),
                )
              }
            >
              {destinations.map((x) => (
                <option key={x.to}>{x.to}</option>
              ))}
            </select>
          </label>
        </div>
        <small>山交バスの代表3区間から選べます。</small>
        <label>
          利用日（代表日）
          <select
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setId("");
            }}
          >
            {[...new Set(data.coverage.map((c) => c.date))].map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label>
          出発便
          <select value={chosen.id} onChange={(e) => setId(e.target.value)}>
            {buses.map((p) => (
              <option key={p.id} value={p.id}>
                {clock(p.rides[0].dep)}発 → {clock(p.rides[0].arr)}着
              </option>
            ))}
          </select>
        </label>
        <div className="duo">
          <label>
            滞在時間
            <select
              value={stay}
              onChange={(e) => setStay(Number(e.target.value))}
            >
              {[15, 30, 45, 60, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m}分
                </option>
              ))}
            </select>
          </label>
          <label>
            月の回数
            <select value={count} onChange={(e) => setCount(+e.target.value)}>
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}回
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="check">
          {" "}
          <input
            type="checkbox"
            checked={delay}
            onChange={(e) => setDelay(e.target.checked)}
          />{" "}
          用事が30分延びたら
        </label>

        <button
          className="jump"
          onClick={() => document.getElementById("result")?.focus()}
        >
          往復の結果を見る ↓
        </button>
        <small>
          条件を変えると自動で再計算します。徒歩や遅延は含みません。移動の余裕は滞在時間に含めてください。
        </small>
      </section>
      <div className="results" aria-live="polite">
        <section id="result" tabIndex={-1}>
          <div className={ok ? "status" : "status warn"}>
            <h2>
              {ok
                ? "✓ バスで往復できます"
                : r.inbound
                  ? "帰りの待ち時間が長くなります"
                  : "帰りの便を確認してください"}
            </h2>
            {!ok && (
              <p>
                {r.reason}。{r.inbound && "帰りは参考の便です。"}
              </p>
            )}
            <div className="stats">
              <div>
                出発<strong>{r.leave === null ? "—" : clock(r.leave)}</strong>
              </div>
              <div>
                帰着<strong>{r.home === null ? "—" : clock(r.home)}</strong>
              </div>
              <div>
                往復運賃
                <strong>
                  {reference === null
                    ? "—"
                    : (reference / count).toLocaleString() + "円"}
                </strong>
              </div>
            </div>
          </div>
          <Trip title="行き" p={r.outbound} />
          <div className="pause">
            滞在 {stay + (delay ? 30 : 0)}分{" "}
            {r.finish !== null && clock(r.finish) + " 終了"}
            <strong>
              帰りの待ち時間 {r.waitMin === null ? "—" : r.waitMin + "分"}
              （上限30分）
            </strong>
          </div>
          <Trip title="帰り" p={r.inbound} />
        </section>
        <section className="cost">
          <h2>
            月の交通費 <small>月{count}回の概算</small>
          </h2>
          <label className="check">
            <input
              type="checkbox"
              checked={taxi}
              onChange={(e) => setTaxi(e.target.checked)}
            />{" "}
            帰りだけタクシーで比較
          </label>
          {reference !== null && (taxi || r.status === "return_hard") && (
            <p>
              表示中のバスを往復利用した場合の参考額{" "}
              {reference.toLocaleString()}円{" "}
              {r.status === "return_hard" && "（待ち時間の上限超過）"}
            </p>
          )}{" "}
          {taxi && (
            <label>
              片道の仮定額（円）
              <input
                type="number"
                min="0"
                value={fare}
                onChange={(e) =>
                  setFare(Math.max(0, Math.min(100000, +e.target.value)))
                }
              />
            </label>
          )}
          <p className="amount">
            {taxi ? "行きはバス・帰りはタクシー" : "往復バス"}{" "}
            {cost.total === null
              ? "条件内での往復費用は未算定です。"
              : cost.total.toLocaleString() + "円"}
          </p>
        </section>
      </div>
    </div>
  );
}
export function Home({ data }: { data: Bundle }) {
  const [region, setRegion] = useState("生活診断");
  const [key, reset] = useState(0);
  return (
    <>
      <header>
        <div className="wrap">
          <h1>
            <Icon />
            免許返納シミュレーター
          </h1>
          <button
            onClick={() => {
              reset(key + 1);
              setRegion("生活診断");
            }}
          >
            相談を終了
          </button>
        </div>
      </header>
      <nav aria-label="地域と試算内容">
        <div className="wrap">
          {["生活診断", "山形市", "前橋市", "自治体デモ"].map((x) => (
            <button
              key={x}
              aria-pressed={region === x}
              onClick={() => setRegion(x)}
            >
              {x === "山形市"
                ? "簡易往復"
                : x === "前橋市"
                  ? "前橋マイタク"
                  : x}
            </button>
          ))}
        </div>
      </nav>
      <main className="wrap">
        <div key={key}>
          <div hidden={region === "山形市" || region === "前橋市"}>
            <Living district={region === "自治体デモ"} />
          </div>
          {region === "山形市" && <Yamagata data={data} />}
          {region === "前橋市" && <Maebashi />}
        </div>
        <footer hidden={region === "生活診断" || region === "自治体デモ"}>
          <details>
            <summary>データの出典・利用条件</summary>
            {data.sources
              .filter((s) => (s.id === "taxi") === (region === "前橋市"))
              .map((s) => (
                <p key={s.id}>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.title}
                  </a>
                  （{s.checkedOn}確認）
                  {s.id === "yamako" && (
                    <a
                      href="https://creativecommons.org/licenses/by/4.0/"
                      rel="noreferrer"
                    >
                      CC BY 4.0
                    </a>
                  )}
                </p>
              ))}
          </details>
        </footer>
      </main>
    </>
  );
}
