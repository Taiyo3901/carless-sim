import { useState } from "react";
import { maitaku } from "../engine/regional";
export function TaxiSubsidy({
  source,
}: {
  source?: { url: string; checkedOn: string };
}) {
  const [q, set] = useState({
    fare: 3000,
    people: 1,
    paper: false,
    usedYear: 0,
    usedToday: 0,
    tickets: 1,
    boarding: 720,
    rides: 4,
  });
  const result = maitaku(q);
  const field = (
    name: Exclude<keyof typeof q, "paper">,
    label: string,
    min: number,
    max: number,
  ) => (
    <p>
      <label>
        {label}{" "}
        <input
          type="number"
          min={min}
          max={max}
          value={Number.isNaN(q[name]) ? "" : q[name]}
          onChange={(e) => set({ ...q, [name]: e.target.valueAsNumber })}
        />
      </label>
    </p>
  );
  return (
    <div>
      <p>
        登録制のタクシー補助を使う場合の比較です。内容は自治体ごとに違い、ここでは一例です。
      </p>
      <label>
        登録方法
        <select
          value={q.paper ? "paper" : "card"}
          onChange={(e) => set({ ...q, paper: e.target.value === "paper" })}
        >
          <option value="card">マイナンバーカード（年度70回）</option>
          <option value="paper">紙利用券（年度40回）</option>
        </select>
      </label>
      {field("fare", "片道運賃（仮定・円）", 0, 100000)}
      {field("people", "同乗登録者数（本人を含む）", 1, 4)}
      {field("tickets", "片道の使用回数（1人あたり）", 1, 2)}
      {field(
        "usedYear",
        "年度内の使用済み回数（本日分を含む）",
        0,
        q.paper ? 40 : 70,
      )}
      {field("usedToday", "うち本日の使用済み回数", 0, 4)}
      {field("rides", "今月の乗車予定日数（1日片道1回）", 1, 31)}
      <label>
        乗車時刻{" "}
        <input
          type="time"
          defaultValue="12:00"
          onChange={(e) =>
            set({ ...q, boarding: e.target.valueAsNumber / 60000 })
          }
        />
      </label>
      <div aria-live="polite">
        {result ? (
          <>
            <p>
              通常 {result.original.toLocaleString()}円 →{" "}
              <strong>利用後 {result.total.toLocaleString()}円</strong>
              （全員合計）
            </p>
            <p>
              補助額 {result.subsidy.toLocaleString()}円 · 1人あたり
              {result.used}回使用、年度残り{result.remaining}回
            </p>
            {!result.inHours && <p>7時〜19時の乗車のみが対象です。</p>}
          </>
        ) : (
          <p>人数・時刻・使用回数の範囲を確認してください。</p>
        )}
      </div>
      <small>
        本人のみは半額で1回上限1,000円。複数人は1人1回最大500円。片道2回・1日4回まで。概算です。
      </small>
      {source?.url.startsWith("https://") && (
        <p className="note">
          <a href={source.url} target="_blank" rel="noreferrer noopener">
            制度の公式案内
          </a>
          （{source.checkedOn}確認）
        </p>
      )}
    </div>
  );
}
