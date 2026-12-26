import { useEffect, useState } from "react";
import type { Bundle } from "../contracts";
import { loadSearch } from "../engine";
import type { Api } from "../engine/household";
import { Sim } from "./Sim";
import "./base.css";

export function Home({ data }: { data: Bundle }) {
  const [mode, setMode] = useState<"sample" | "blank" | null>(null);
  // 相談を終了すると、入力・結果・選択をすべて捨てて最初の画面に戻る
  const [session, setSession] = useState(0);
  // 時刻表と施設の公開データ（端末へ読み込むだけで、入力は送信しない）
  const [api, setApi] = useState<Api | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    loadSearch()
      .then(setApi)
      .catch(() => setFailed(true));
  }, []);
  const end = () => {
    setSession((n) => n + 1);
    setMode(null);
  };
  const begin = (m: "sample" | "blank") => {
    setSession((n) => n + 1);
    setMode(m);
  };

  if (mode && api)
    return <Sim key={session} api={api} data={data} mode={mode} onEnd={end} />;

  return (
    <main className="start">
      <header className="brand">carless-sim</header>
      <h1>車なしで、日常の外出は成立するか。</h1>
      <p className="lead">継続したい外出が、バスで往復可能かを検証します。</p>
      {failed ? (
        <p role="alert">
          公開データを取得できません。
          <button type="button" onClick={() => location.reload()}>
            再読込
          </button>
        </p>
      ) : (
        <>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={!!mode || !api}
              onClick={() => begin("sample")}
            >
              サンプルを体験
            </button>
            <button
              type="button"
              disabled={!!mode || !api}
              onClick={() => begin("blank")}
            >
              条件を自分で設定
            </button>
          </div>
          <p role="status" className="note">
            {api ? "" : "時刻表データを読み込んでいます…"}
          </p>
        </>
      )}
      <ul className="notice">
        <li>返納を推奨するものではありません。判断は本人に委ねます。</li>
        <li>収録済みの時刻表と日付による試算です。</li>
        <li>入力は端末内で処理し、送信も保存もしません。</li>
      </ul>
    </main>
  );
}
