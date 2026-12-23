import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { check, kitUsers, lintColours } from "./family-check.mjs";

function fixture(name) {
  return fileURLToPath(new URL("fixtures/family-check/" + name, import.meta.url));
}

test("raw hex colours have exact source locations, even in multiline values", () => {
  const css = "a {\n  color: #fff;\n  --x: /* comment\n  */ linear-gradient(#c0FFee,\n #fff0, #12345678);\n}";
  assert.deepEqual(lintColours(css, "x.css"), [
    { file: "x.css", line: 2, value: "#fff" },
    { file: "x.css", line: 4, value: "#c0FFee" },
    { file: "x.css", line: 5, value: "#fff0" },
    { file: "x.css", line: 5, value: "#12345678" },
  ]);
});

test("selectors, at-rule preludes, strings, urls and comments are ignored", () => {
  const css = String.raw`
    @supports (color: red) {
      #add, #bad:is(#fed) {
        content: "#1 red" 'close \' #faf';
        background: url(x.svg#fff), URL("red) #fff"), url(blue);
        color: var(--red); /* color: red */
        &:hover { --blue: var(--ink); }
      }
    }`;
  assert.deepEqual(lintColours(css, "x.css"), []);
});

test("reports named colours, functions, mixes of raw values and variable fallbacks", () => {
  const css = `a {
    box-shadow: 0 0 2px rgb(0 0 0 / 50%);
    border-color: white;
    background: color-mix(in srgb, var(--ink, rebeccapurple), OKLCH(45% 0.3 200));
    --x: var(--red, DarkSlateGrey);
    --y: color(srgb 1 1 1);
  }`;
  assert.deepEqual(lintColours(css, "x.css").map(f => f.value),
    ["rgb(", "white", "rebeccapurple", "OKLCH(", "DarkSlateGrey", "color("]);
});

test("all raw colour functions are recognised without matching partial names", () => {
  const names = ["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch", "color"];
  const calls = names.map(name => name + "(0 0 0)").join(", ");
  const css = `a { --values: ${calls}, not-rgb(), color-mix(), labelling(), tan(45deg); }`;
  assert.deepEqual(lintColours(css, "x.css").map(f => f.value), names.map(name => name + "("));
});

test("malformed stylesheets fail closed", () => {
  assert.throws(() => lintColours("a { color: var(--ink)", "x.css"), /Unclosed block/);
});

test("allows token mixes, neutral keywords and names containing colour substrings", () => {
  const css = `a {
    background: color-mix(in srgb, var(--accent) 18%, var(--bg));
    animation-name: red-arrow, red2, blue_white;
    --values: transparent currentColor inherit initial unset revert none;
    --invalid-lengths: #ffee1 #0000000 #00000000a #fffsuffix;
  }`;
  assert.deepEqual(lintColours(css, "x.css"), []);
});

test("a kit user without a test fails with a relative path", () => {
  assert.deepEqual(check(fixture("missing-test")), ["apps/sample: no test uses accentFills"]);
});

test("a compliant kit user passes", () => {
  const root = fixture("good");
  assert.deepEqual(kitUsers(root), [join(root, "apps", "sample")]);
  assert.deepEqual(check(root), []);
});

test("checks all adopters, including nested CSS, and rejects commented, skipped or unused imports", t => {
  const root = mkdtempSync(join(tmpdir(), "family-check-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(fixture("good"), root, { recursive: true });
  const extra = join(root, "apps/extra");
  cpSync(join(root, "apps/sample"), extra, { recursive: true });
  mkdirSync(join(extra, "src/cards"));
  writeFileSync(join(extra, "src/cards/post.css"), "a { color: blue; }");
  mkdirSync(join(root, "apps/brief-only"));
  writeFileSync(join(extra, "tests/app.spec.ts"), `
    import { accentFills } from "@napplets/family-kit/testing";
    test.skip("one fill", async ({ page }) => { expect(await page.evaluate(accentFills)).toHaveLength(1); });
    test("accentFills()", () => { console.log(accentFills); /* page.evaluate(accentFills) */ });
  `);
  assert.deepEqual(check(root), [
    "apps/extra/src/cards/post.css:1: raw colour blue",
    "apps/extra: no test uses accentFills",
  ]);
});

test("CLI reports the count and fails on findings", () => {
  const script = fileURLToPath(new URL("./family-check.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script], {
    cwd: fixture("missing-test"), encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /family check: 1 napplets, 1 findings/);
  assert.match(result.stderr, /apps\/sample: no test uses accentFills/);
});
