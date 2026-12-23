import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { appearances, contrast, mixes, shellThemes, tokenColours } from "../src/palette.ts";

test("the same tokens define the stylesheet and contrast calculations", () => {
  const css = readFileSync(new URL("../src/family.css", import.meta.url), "utf8");
  const media = css.indexOf("prefers-color-scheme: light");
  assert.ok(media > 0);
  for (const [name, value] of Object.entries(appearances.dark)) {
    assert.match(css.slice(0, media), new RegExp(`--${name}:\\s*${value};`, "i"));
  }
  for (const [name, value] of Object.entries(appearances.light)) {
    assert.match(css.slice(media), new RegExp(`--${name}:\\s*${value};`, "i"));
  }
  for (const [name, [from, pct]] of Object.entries(mixes)) {
    assert.ok(css.includes(`--${name}: color-mix(in srgb, var(--${from}) ${pct}%, var(--bg))`), name);
  }
});

for (const [label, base] of Object.entries({ ...appearances, ...shellThemes })) {
  test(`${label} meets text, glyph, focus, selection and field contrast requirements`, () => {
    const t = tokenColours(base);
    for (const [a, b] of [
      ["ink", "bg"], ["muted", "bg"], ["ink", "surface"], ["muted", "surface"],
      ["accent", "bg"], ["accent", "surface"], ["on-accent", "accent"], ["ink", "tint"],
    ] as const) {
      assert.ok(contrast(t[a], t[b]) >= 4.5, `${a} on ${b}`);
    }
    for (const [a, b] of [
      ["field-line", "bg"], ["field-line", "surface"], ["accent", "tint"],
    ] as const) {
      assert.ok(contrast(t[a], t[b]) >= 3, `${a} on ${b}`);
    }
  });
}

test("field line preserves the approved contrast in both appearances", () => {
  const dark = tokenColours(appearances.dark);
  const light = tokenColours(appearances.light);
  assert.equal(contrast(dark["field-line"], dark.bg).toFixed(2), "6.05");
  assert.equal(contrast(light["field-line"], light.bg).toFixed(2), "3.82");
});
