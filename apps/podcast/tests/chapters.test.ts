import assert from "node:assert/strict";
import test from "node:test";
import { chapterAt, chapterSegments } from "../src/chapters.ts";

test("only distinct, timed chapters form ordered segments within the duration", () => {
  const segments = chapterSegments([
    {time: 600, text: "Burn"}, {time: 0, text: "Intro"}, {time: 600, text: "Duplicate"},
    {time: 1800, text: "Landing"}, {text: "Untimed"}, {time: 3600, text: "Out of bounds"},
  ], 3600);
  assert.deepEqual(segments, [
    { start: 0, end: 600, title: "Intro" },
    { start: 600, end: 1800, title: "Burn" },
    { start: 1800, end: 3600, title: "Landing" },
  ]);
  assert.equal(chapterAt(segments, 0), 0);
  assert.equal(chapterAt(segments, 600), 1);
  assert.equal(chapterAt(segments, 700), 1);
  assert.equal(chapterAt(segments, 3600), 2);
  assert.equal(chapterAt(segments, -1), -1);
});
test("untimed or single chapters give one bar", () => {
  assert.deepEqual(chapterSegments([{text: "x"}, {text: "One", time: 0}], 100), []);
  assert.equal(chapterAt([], 0), -1);
});
