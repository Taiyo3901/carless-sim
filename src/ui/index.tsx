import { useState } from "react";
import type { Bundle } from "../contracts";
import { Sim } from "./Sim";
import "./base.css";

export function Home({ data }: { data: Bundle }) {
  const [mode, setMode] = useState<"sample" | "blank" | null>(null);
  // 相談を終了すると、入力・結果・選択をすべて捨てて最初の画面に戻る
  const [session, setSession] = useState(0);
  const end = () => {
    setSession((n) => n + 1);
    setMode(null);
  };
  const begin = (m: "sample" | "blank") => {
    setSession((n) => n + 1);
    setMode(m);
  };

  if (mode) return <Sim key={session} data={data} mode={mode} onEnd={end} />;

  return (
    <main className="start">
      <header className="brand">carless-sim</header>
      <h1>車なしで、日常の外出は成立するか。</h1>
      <p className="lead">継続したい外出が、バスで往復可能かを検証します。</p>
      <div className="actions">
        <button
          type="button"
          className="primary"
          onClick={() => begin("sample")}
        >
          サンプルを体験
        </button>
        <button type="button" onClick={() => begin("blank")}>
          条件を自分で設定
        </button>
      </div>
      <ul className="notice">
        <li>返納を推奨するものではありません。判断は本人に委ねます。</li>
        <li>収録済みの路線と代表日による試算です。</li>
        <li>入力は端末内で処理し、送信も保存もしません。</li>
      </ul>
    </main>
  );
}
