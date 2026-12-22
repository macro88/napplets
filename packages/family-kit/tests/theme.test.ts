import assert from "node:assert/strict";
import test from "node:test";
import { onAccentFor, relativeLuminance } from "../src/theme.ts";
import { contrastOf } from "../src/testing.ts";

test("on-accent follows the luminance of the primary colour", () => {
  assert.equal(onAccentFor([245, 160, 75]), "#000000");
  assert.equal(onAccentFor([170, 71, 8]), "#ffffff");
  assert.equal(onAccentFor([125, 186, 152]), "#000000");
  assert.equal(onAccentFor([117, 117, 117]), "#ffffff");
  assert.equal(onAccentFor([118, 118, 118]), "#000000");
});

test("relative luminance follows WCAG", () => {
  assert.equal(relativeLuminance([255, 255, 255]), 1);
  assert.equal(relativeLuminance([0, 0, 0]), 0);
  assert.equal(relativeLuminance([255, 0, 0]), 0.2126);
});

test("contrast handles computed sRGB and legacy CSS formats", () => {
  assert.equal(contrastOf("rgb(0, 0, 0)", "color(srgb 1 1 1)"), 21);
  assert.equal(contrastOf("rgba(255, 0, 0, 1)", "color(srgb 1 0 0)"), 1);
});
