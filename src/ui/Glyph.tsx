/** 状態や操作を表す記号。フォントの字形ではなく図形で描くので、丸や四角の中心にそろう。 */
export type GlyphKind =
  | "circle"
  | "triangle"
  | "triangle-fill"
  | "cross"
  | "question"
  | "exclamation"
  | "plus"
  | "caret-up"
  | "caret-down";

// statusView の記号（○△▲×？！）を図形の種類に対応づける
const OF: Record<string, GlyphKind> = {
  "○": "circle",
  "△": "triangle",
  "▲": "triangle-fill",
  "×": "cross",
  "？": "question",
  "！": "exclamation",
};
export const glyphOf = (mark: string): GlyphKind => OF[mark] ?? "circle";

const line = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function Glyph({ kind }: { kind: GlyphKind }) {
  return (
    <svg
      className="glyph"
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
    >
      {kind === "circle" && <circle cx="12" cy="12" r="6.5" {...line} />}
      {kind === "triangle" && (
        <polygon points="12,5.2 19.6,18.4 4.4,18.4" {...line} />
      )}
      {kind === "triangle-fill" && (
        <polygon
          points="12,4.8 20,18.8 4,18.8"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      )}
      {kind === "cross" && (
        <path d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5" {...line} />
      )}
      {kind === "question" && (
        <>
          <path
            d="M8.8 8.6a3.3 3.3 0 1 1 5 2.8c-1.2.8-1.8 1.4-1.8 2.8"
            {...line}
          />
          <circle cx="12" cy="18.2" r="1.5" fill="currentColor" />
        </>
      )}
      {kind === "exclamation" && (
        <>
          <path d="M12 5.2V13.4" {...line} />
          <circle cx="12" cy="18.2" r="1.5" fill="currentColor" />
        </>
      )}
      {kind === "caret-down" && (
        <polygon
          points="5,8 19,8 12,17"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      )}
      {kind === "caret-up" && (
        <polygon
          points="5,16 19,16 12,7"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      )}
      {kind === "plus" && <path d="M12 5.5V18.5M5.5 12H18.5" {...line} />}
    </svg>
  );
}
