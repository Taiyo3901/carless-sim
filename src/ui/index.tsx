import { useState } from "react";
import type { Bundle, Path, Outing } from "../contracts";
import { simulate, estimate } from "../engine";
import { kajo } from "../engine/regional";
import { Maebashi } from "./Maebashi";
import "./base.css";

function clock(m: number) {
  return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
}
function Trip({ title, p }: { title: string; p: Path | null }) {
  if (!p) return <p>{title}の候補なし</p>;
  const ride = p.rides[0];
  return (
    <p>
      <strong>
        {title} {clock(ride.dep)} → {clock(ride.arr)}
      </strong>
      <br />
      {p.from} → {p.to}
      <br />
      {ride.line} · {p.fare === null ? "運賃不明" : p.fare + "円"}
    </p>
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
  const [stay, setStay] = useState(15);
  const [interest, setInterest] = useState("");
  const [walk, setWalk] = useState(10);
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
  const tips = kajo(r, walk, interest);
  return (
    <>
      <section>
        <h2>山形市｜バスで往復する</h2>
        <p>
          山交バスの指定区間の直通便です。自宅からの徒歩、乗り場間の移動、遅延は含みません。用事の時間に移動の余裕を含めてください。
        </p>
        <label>
          代表日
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
          行きの区間
          <select
            value={section}
            onChange={(e) => {
              setSection(Number(e.target.value));
              setId("");
              setDelay(false);
              setStay(
                pairs[Number(e.target.value)].to === "県立中央病院" ? 90 : 15,
              );
            }}
          >
            {pairs.map((p, i) => (
              <option key={i} value={i}>
                {p.from} → {p.to}
              </option>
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
          <input
            type="checkbox"
            checked={delay}
            onChange={(e) => setDelay(e.target.checked)}
          />{" "}
          用事が30分延びたら
        </label>
        <div aria-live="polite">
          <Trip title="行き" p={r.outbound} />
          <Trip title="帰り" p={r.inbound} />
          <p>
            {r.reason}。
            {r.waitMin !== null &&
              "帰りの待ち時間 " + r.waitMin + "分（上限30分）"}
          </p>
        </div>
        {pair.to === "山形駅西口" && (
          <details open>
            <summary>帰りのバスまでにできること</summary>
            <p>
              霞城セントラル24階の展望ロビーで、季節の景色を楽しみませんか。
            </p>
            <label>
              興味
              <select
                value={interest}
                onChange={(e) => setInterest(e.target.value)}
              >
                <option value="">すべて</option>
                <option>季節</option>
                <option>景色</option>
              </select>
            </label>
            <label>
              館内・徒歩の片道所要時間（仮定）
              <select
                value={walk}
                onChange={(e) => setWalk(Number(e.target.value))}
              >
                {[5, 10, 15, 20, 30].map((m) => (
                  <option key={m} value={m}>
                    {m}分
                  </option>
                ))}
              </select>
            </label>
            {tips.map((x) => (
              <p key={x.id}>
                <strong>{x.title}</strong>
                <br />
                {clock(x.start)}から見学、{clock(x.end)}までに出発
              </p>
            ))}
            {!tips.length && <p>選択した条件では立ち寄りを提案できません。</p>}
            <small>
              見学10分以上、乗車前15分を確保。冬季点灯は2026/11/22〜2027/2/14の16〜23時。臨時休館は公式案内でご確認ください。
            </small>
          </details>
        )}
        <h3>この外出の月額</h3>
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
        <label>
          <input
            type="checkbox"
            checked={taxi}
            onChange={(e) => setTaxi(e.target.checked)}
          />{" "}
          帰りだけタクシーで比較
        </label>
        {reference !== null && (taxi || r.status === "return_hard") && (
          <p>
            表示中のバスを往復利用した場合の参考額 {reference.toLocaleString()}
            円 {r.status === "return_hard" && "（待ち時間の上限超過）"}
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
        <p>
          {cost.total === null
            ? "条件内での往復費用は未算定です。"
            : cost.total.toLocaleString() + "円（代表日からの概算）"}
        </p>
      </section>
    </>
  );
}
export function Home({ data }: { data: Bundle }) {
  const [region, setRegion] = useState("山形市");
  const [key, reset] = useState(0);
  return (
    <main>
      <header>carless-sim / 公開データ体験版</header>
      <h1>
        いつもの外出を、
        <br />
        車なしで試してみる。
      </h1>
      <label>
        地域と試算内容
        <select value={region} onChange={(e) => setRegion(e.target.value)}>
          <option value="山形市">山形市・直通バスと立ち寄り</option>
          <option value="前橋市">前橋市・マイタクの費用比較</option>
        </select>
      </label>
      <div key={key}>
        {region === "山形市" ? <Yamagata data={data} /> : <Maebashi />}
      </div>
      <button
        onClick={() => {
          reset(key + 1);
          setRegion("山形市");
        }}
      >
        相談を終了して初期化
      </button>
      <h2>出典</h2>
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
    </main>
  );
}
