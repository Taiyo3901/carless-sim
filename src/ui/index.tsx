import { useEffect, useState } from "react";
import type { Bundle } from "../contracts";
import { loadSearch } from "../engine";
import type { Api } from "../engine/household";
import { Sim } from "./Sim";
import "./base.css";

export function Home({ data }: { data: Bundle }) {
  // 相談を終了すると、入力・結果・選択をすべて捨てて入力前の状態に戻る
  const [session, setSession] = useState(0);
  // 時刻表と施設の公開データ（端末へ読み込むだけで、入力は送信しない）
  const [api, setApi] = useState<Api | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    loadSearch()
      .then(setApi)
      .catch(() => setFailed(true));
  }, []);

  if (api)
    return (
      <Sim
        key={session}
        api={api}
        data={data}
        onEnd={() => setSession((n) => n + 1)}
      />
    );

  return (
    <main className="start">
      <header className="brand">carless-sim</header>
      {failed ? (
        <p role="alert">
          公開データを取得できません。
          <button type="button" onClick={() => location.reload()}>
            再読込
          </button>
        </p>
      ) : (
        <p role="status" className="note">
          時刻表データを読み込んでいます…
        </p>
      )}
    </main>
  );
}
