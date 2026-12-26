import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 高齢の利用者を想定し、文字は7:1以上（WCAG AAA）、部品の境界は3:1以上を保つ。
const css = readFileSync("src/ui/base.css", "utf8");
const root = css.slice(
  css.indexOf(":root"),
  css.indexOf("}", css.indexOf(":root")),
);
const color = (name: string) => {
  const m = root.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`変数 --${name} がありません`);
  return m[1];
};
const lum = (hex: string) => {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const white = "#ffffff";

describe("配色の明暗差", () => {
  const text: [string, string, string][] = [
    ["ink", "ground", "本文と背景"],
    ["ink", "plate", "本文と標識板"],
    ["ink", "band", "判定の帯"],
    ["mute", "ground", "補足文字と背景"],
    ["mute", "plate", "補足文字と標識板"],
    ["mute", "band", "補足文字と判定の帯"],
    ["ink", "sign", "黄の面の文字"],
    ["sign", "ink", "紺黒の面の黄"],
    ["ink", "off", "無効状態の文字"],
    ["mute", "off", "無効状態の補足"],
    ["hard", "hard-bg", "困難の表示"],
    ["hard", "plate", "困難の色の文字"],
    ["ok", "plate", "往復可能の色の文字"],
  ];
  it.each(text)("%s と %s は7:1以上（%s）", (fg, bg) => {
    expect(ratio(color(fg), color(bg))).toBeGreaterThanOrEqual(7);
  });
  it("往復可能の白文字は7:1以上", () => {
    expect(ratio(white, color("ok"))).toBeGreaterThanOrEqual(7);
  });
  it.each(["plate", "band", "ground"])("境界線は %s に対して3:1以上", (bg) => {
    expect(ratio(color("line"), color(bg))).toBeGreaterThanOrEqual(3);
    expect(ratio(color("rule"), color(bg))).toBeGreaterThanOrEqual(3);
  });
  it("黄は白地や薄い地の上で線や文字に使わない", () => {
    // 黄と白の明暗差は小さく、水晶体が黄ばむと判別しにくい
    expect(ratio(color("sign"), white)).toBeLessThan(3);
    const risky =
      css.match(
        /(?:color|border[a-z-]*|background-image):[^;]*var\(--sign\)/g,
      ) ?? [];
    // 黄を文字色・枠に使うのは、紺黒の地の上（上部バー・選択中・チェック）だけ
    expect(risky.length).toBeLessThanOrEqual(6);
  });
});
