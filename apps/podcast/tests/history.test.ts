import assert from "node:assert/strict";
import test from "node:test";
import { storage } from "@napplet/sdk";
import { advancePlan } from "../src/listening.ts";
import {
  HISTORY_LIMIT, initial, isFinished, isFirstVisit, isStarted, LibraryStore,
  markFinished, migrate,
} from "../src/library.ts";

const ep = (id: string) => ({
  id, title: id, show: "Show", showId: "show", audio: "https://example.org/" + id,
  description: "", published: 1,
});

const legacy = {
  version: 1, episodes: { a: ep("a") }, followed: {}, queue: ["a"], current: null,
  returning: null, positions: { a: 1200 }, bookmarks: [{ id: "a", time: 1122 }], wifi: false,
};

test("a 0.2.0 library migrates with its queue, positions, bookmarks and an empty history", () => {
  assert.deepEqual(migrate(legacy), { ...legacy, version: 2, finished: [] });
  assert.equal(legacy.version, 1);
  for (const bad of [null, {}, { ...legacy, version: 3 }, { ...legacy, version: 2 },
    { ...initial(), finished: [42] }, { ...initial(), starters: {createdAt: 100, ids: ["a"]} }]) {
    assert.throws(() => migrate(bad), /preserved/);
  }
});

test("a cold restart preserves starter episodes and version 2 state at the old key", async t => {
  let raw = JSON.stringify(legacy);
  t.mock.method(storage, "getItem", async () => raw);
  t.mock.method(storage, "setItem", async (key: string, value: string) => {
    assert.equal(key, "podcast.library.v1");
    raw = value;
  });
  const store = new LibraryStore();
  await store.load();
  await store.change(l => {
    l.starters = {createdAt: 120, ids: ["b"]};
    l.episodes.b = ep("b");
    l.episodes.c = ep("c");
    l.seenNewAt = 1000;
    l.homeTab = "new";
    markFinished(l, "d");
  });
  const cold = new LibraryStore();
  await cold.load();
  assert.equal(cold.data.version, 2);
  assert.equal(cold.data.episodes.c, undefined);
  assert.deepEqual(cold.data.episodes.b, ep("b"));
  assert.deepEqual(cold.data, store.data);
});

test("history retains the newest 1,000 distinct completions", () => {
  const lib = initial();
  for (let i = 0; i <= HISTORY_LIMIT; i++) markFinished(lib, String(i));
  markFinished(lib, "5");
  assert.equal(lib.finished.length, 1000);
  assert.equal(lib.finished[0], "5");
  assert.equal(new Set(lib.finished).size, lib.finished.length);
  assert.ok(!isFinished(lib, "0"));
});

test("a saved position or a finish counts as started", () => {
  const lib = initial();
  lib.positions = { a: 1, d: 0 };
  markFinished(lib, "b");
  for (const id of ["a", "b", "d"]) assert.ok(isStarted(lib, id));
  assert.ok(!isStarted(lib, "c"));
});

test("only listening state ends a first visit", () => {
  const lib = { ...initial(), episodes: {a: ep("a")}, starters: { createdAt: 1, ids: ["a"] } };
  assert.ok(isFirstVisit(lib));
  for (const change of [
    { positions: {a: 1} }, { queue: ["a"] }, { bookmarks: [{id:"a", time: 3}] },
    { followed: {show: "Show"} }, { finished: ["a"] }, { current: "a" }, { returning: "a" },
  ]) assert.ok(!isFirstVisit({...lib, ...change}));
});

test("cumulative natural completion records each finish, latest first", () => {
  const l = initial();
  const episodes = ["a", "b", "c"].map(ep);
  l.current = "a";
  l.queue = ["b", "c"];
  l.positions = {a: 4, b: 5};
  for (const item of episodes) l.episodes[item.id] = item;
  assert.ok(advancePlan(l, episodes, 0, 2));
  assert.deepEqual(l.finished, ["b", "a"]);
  assert.deepEqual(l.positions, {});
  assert.equal(l.current, "c");
});
