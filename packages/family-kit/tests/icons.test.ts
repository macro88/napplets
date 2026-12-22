import assert from "node:assert/strict";
import test from "node:test";
import { iconPaths, iconMarkup } from "../src/icons.ts";

test("Profile's glyphs move unchanged", () => {
  assert.equal(iconPaths.share, "M12 15V3m-4 4 4-4 4 4M7 10H4v11h16V10h-3");
  assert.equal(iconPaths.link, "m10 14 4-4m-6 2-2 2a3 3 0 0 0 4 4l3-3m-2-6 3-3a3 3 0 0 1 4 4l-2 2");
  assert.equal(iconPaths.back, "m14 5-7 7 7 7");
  assert.equal(iconPaths.plus, "M12 5v14M5 12h14");
  assert.equal(iconMarkup("back"), '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5-7 7 7 7"/></svg>');
});

test("each glyph has a distinct path on the same decorative grid", () => {
  const names = ["share", "link", "back", "plus", "close", "search", "play", "pause"] as const;
  assert.equal(new Set(names.map(name => iconPaths[name])).size, names.length);
  for (const name of names) assert.match(iconMarkup(name), /viewBox="0 0 24 24" aria-hidden="true"><path d="[mM]/);
});
