import assert from "node:assert/strict";
import test from "node:test";
import { initial } from "../src/library.ts";
import { ageLabel, chooseTop, homeTabs, lengthLabel, metaLine, openingTab, timeLeftLabel } from "../src/home.ts";

const episode = (id: string, published = 0) => ({
  id, title: id, show: "Show", showId: "show", audio: "https://example.org/" + id,
  description: "", published,
});
const starter = episode("start");
const older = episode("a", 100);
const latest = episode("b", 200);
const find = (id: string) => [starter, older, latest].find(ep => ep.id === id);

test("first visit chooses only an available starter", () => {
  assert.deepEqual(chooseTop(initial(), find, [latest], [starter, older]), {kind:"start", episode:starter});
  assert.equal(chooseTop(initial(), find, [latest], []), null);
});

test("continue prefers a current episode, then an interrupted one, then most recent progress", () => {
  const lib = {...initial(), positions: { a: 600, b: 300, start: 42, zero: 0, missing: 42 }};
  const top = () => chooseTop(lib, find, [], [starter]);
  lib.current = "a";
  lib.returning = "b";
  assert.deepEqual(top(), {kind: "continue", episode: older, position: 600});
  lib.finished.push("a");
  assert.deepEqual(top(), {kind: "continue", episode: latest, position: 300});
  lib.returning = null;
  assert.deepEqual(top(), {kind: "continue", episode: starter, position: 42});
});

test("newest unstarted episode beats an unstarted starter on return", () => {
  const lib = {...initial(), followed: {show: "Show"}};
  assert.deepEqual(chooseTop(lib, find, [older, latest], [starter]), {kind:"new", episode:latest});
  lib.finished.push("a", "b");
  assert.deepEqual(chooseTop(lib, find, [older], [latest, starter]), {kind:"start", episode:starter});
  assert.equal(chooseTop(lib, find, [older], [latest]), null);
});

test("only relevant tabs are visible, remembered selection outranks new episodes", () => {
  assert.deepEqual(homeTabs({identity:false, following:false, sharedCount:1}), ["explore"]);
  assert.deepEqual(homeTabs({identity:true, following:true, sharedCount:0}), ["new","explore"]);
  const tabs = homeTabs({identity:true, following:true, sharedCount:2});
  assert.deepEqual(tabs, ["shared","new","explore"]);
  assert.equal(openingTab(tabs, undefined, true), "new");
  assert.equal(openingTab(tabs, undefined, false), "shared");
  assert.equal(openingTab(tabs, "explore", true), "explore");
  assert.equal(openingTab(["new","explore"], "shared", false), "explore");
});

test("time left and age labels handle sub-minute, day and year boundaries", () => {
  assert.equal(timeLeftLabel(3600, 3000), "10 min left");
  assert.equal(timeLeftLabel(5400, 0), "1 h 30 min left");
  assert.equal(timeLeftLabel(10, 12), "1 min left");
  assert.equal(lengthLabel(7200), "2 h");
  const now = Date.UTC(2026,11,17) / 1000;
  assert.equal(ageLabel(now, now), "now");
  assert.equal(ageLabel(now-300, now), "5 min ago");
  assert.equal(ageLabel(now-18000, now), "5 h ago");
  assert.equal(ageLabel(now-3*86400, now), "3 d ago");
  assert.equal(ageLabel(Date.UTC(2026,11,1)/1000, now), "1 Dec");
  assert.equal(ageLabel(Date.UTC(2025,11,1)/1000, now), "1 Dec 2025");
  assert.equal(metaLine(["Low Orbit", undefined, "", "3 d ago"]), "Low Orbit · 3 d ago");
});
