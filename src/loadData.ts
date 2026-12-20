import type { Bundle } from "./contracts";
export async function loadData(): Promise<Bundle> {
  const response = await fetch(import.meta.env.BASE_URL + "data/bundle.json");
  if (!response.ok) throw new Error("交通データ取得失敗");
  const b = await response.json();
  if (
    !["demo", "verified"].includes(b?.mode) ||
    !["points", "paths", "visits", "coverage", "sources", "samples"].every(
      (k) => Array.isArray(b[k]),
    ) ||
    !b.points.length ||
    !b.paths.length
  )
    throw new Error("データ形式不正");
  return b;
}
