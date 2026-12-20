import { useState, useEffect } from "react";
import type { Bundle } from "./contracts";
import { loadData } from "./loadData";
import { Home } from "./ui";
export default function App() {
  const [data, setData] = useState<Bundle | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    loadData()
      .then(setData)
      .catch(() => setFailed(true));
  }, []);
  if (failed)
    return (
      <p role="alert">
        データを読み込めませんでした。
        <button onClick={() => location.reload()}>再試行</button>
      </p>
    );
  return data ? (
    <Home data={data} />
  ) : (
    <p role="status">交通データを読み込んでいます…</p>
  );
}
