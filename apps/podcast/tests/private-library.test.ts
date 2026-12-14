import test from "node:test";
import assert from "node:assert/strict";
import { storage } from "@napplet/sdk";
import { shareRef, type Feed } from "../src/catalog.ts";
import { retainImport, LibraryStore, lineUp, initial, reconcileDownload, reviewedEpisode } from "../src/library.ts";
import {
  loadTranscripts, localTranscript, savedTexts, storeTranscript,
} from "../src/transcripts.ts";

const showId = "import:https://example.org/feed.xml";
const episode = {
  id: JSON.stringify([showId, "guid"]),
  showId, show: "Stories", title: "Crossing",
  audio: "https://example.org/old.mp3",
  feed: "https://example.org/feed.xml",
  page: "https://example.org/episode",
  description: "", published: 0,
};

test("a private import survives refresh, pruning and cold restart", async (t) => {
  let value: string | null = null;
  t.mock.method(storage, "getItem", async () => value);
  t.mock.method(storage, "setItem", async (_: string, raw: string) => { value = raw; });
  const store = new LibraryStore();
  await store.load();
  const removed = { ...episode, id: "older" };
  const feed: Feed = { id: showId, title: episode.show, episodes: [episode, removed] };
  await store.change((l) => {
    retainImport(l, feed);
    lineUp(l, episode);
    l.positions[episode.id] = 42;
  });
  const fresh = { ...episode, audio: "https://example.org/fresh.mp3" };
  await store.refreshEpisodes({ ...feed, episodes: [fresh] });
  const cold = new LibraryStore();
  await cold.load();
  assert.deepEqual(cold.data.queue, [episode.id]);
  assert.equal(cold.data.positions[episode.id], 42);
  assert.deepEqual(cold.data.imported?.[showId], [episode.id]);
  assert.equal(cold.data.episodes.older, undefined);
  assert.equal(cold.data.episodes[episode.id]?.audio, fresh.audio);
  assert.equal(shareRef(fresh), undefined);
  assert.equal(shareRef({ ...fresh, page: fresh.page + "?token=FAKE" }), undefined);
  const large = Array.from({ length: 170 }, (_, i) => ({
    ...episode, id: String(i), description: "x".repeat(1500),
  }));
  await cold.refreshEpisodes({ ...feed, episodes: large });
  assert.equal(cold.data.imported?.[showId]?.length, 170);
  assert.equal(cold.data.episodes[episode.id]?.audio, fresh.audio);
  assert.deepEqual(cold.data.queue, [episode.id]);
});

test("saved text is recoverable and removable without the source episode", async (t) => {
  let value: string | null = null;
  let fail = false;
  t.mock.method(storage, "getItem", async () => value);
  t.mock.method(storage, "setItem", async (_: string, raw: string) => {
    if (fail) throw Error("storage unavailable");
    value = raw;
  });
  await loadTranscripts();
  await storeTranscript(episode.id, "First passage", episode.title);
  await loadTranscripts();
  assert.deepEqual(savedTexts(), [{ id: episode.id, title: episode.title }]);
  assert.equal(localTranscript(episode.id), "First passage");
  fail = true;
  await assert.rejects(storeTranscript(episode.id, "replacement"));
  assert.equal(localTranscript(episode.id), "First passage");
  fail = false;
  await storeTranscript(episode.id);
  await loadTranscripts();
  assert.deepEqual(savedTexts(), []);
});

test("a retried progress write cannot overtake a rewind or replace a durable save on failure", async (t) => {
  let value: string | null = null, failures = 0;
  const writes: number[] = [];
  t.mock.method(storage, "getItem", async () => value);
  t.mock.method(storage, "setItem", async (_: string, raw: string) => {
    writes.push(JSON.parse(raw).positions[episode.id]);
    if (failures > 0) {
      failures--;
      throw Error("not available");
    }
    value = raw;
  });
  const lib = new LibraryStore();
  await lib.load();
  await lib.change(l => { lineUp(l, episode); });
  writes.length = 0;
  failures = 1;
  await Promise.all([lib.saveProgress(episode.id, 1142), lib.saveProgress(episode.id, 1127)]);
  assert.deepEqual(writes, [1142, 1142, 1127]);
  failures = 2;
  await assert.rejects(lib.saveProgress(episode.id, 1147), /not available/);
  assert.equal(lib.data.positions[episode.id], 1127);
  const cold = new LibraryStore();
  await cold.load();
  assert.equal(cold.data.positions[episode.id], 1127);
});

test("a terminal save receipt can recover from a missing file without replacing rotated links", () => {
  const lib = initial();
  lib.episodes[episode.id] = episode;
  const rotated = {...episode, id:"rotated", audio:"https://example.org/renewed.mp3"};
  lib.episodes[rotated.id] = rotated;
  lib.queue = [episode.id, rotated.id];
  lib.offline = [episode.id];
  lib.pendingDownloads = [rotated.id];
  const revision = "d".repeat(32);
  lib.downloadReview = {revision, mode:"wifi", completed:2, items:[
    reviewedEpisode(episode), reviewedEpisode({...rotated, audio:episode.audio}),
  ]};
  assert.equal(reconcileDownload(lib, revision, 1, false), false);
  assert.equal(reconcileDownload(lib, "e".repeat(32), 0, true), false);
  reconcileDownload(lib, revision, 0, true);
  assert.equal(lib.downloadReview, undefined);
  assert.deepEqual(lib.queue, [episode.id, rotated.id]);
  assert.deepEqual(lib.pendingDownloads, [rotated.id, episode.id]);
  assert.deepEqual(lib.pendingWifi, [episode.id]);
  assert.deepEqual(lib.offline, []);
  assert.equal(lib.episodes[rotated.id]?.audio, rotated.audio);
});

test("per-item terminal receipts preserve rotated copies and reject late live progress", () => {
  const lib = initial();
  const rotated = {...episode, id:"rotated", audio:"https://example.org/new.mp3"};
  const original = {...rotated, audio:"https://example.org/original.mp3"};
  lib.episodes = {[episode.id]:episode, [rotated.id]:rotated};
  lib.queue = [episode.id, rotated.id];
  lib.offline = [episode.id];
  lib.pendingDownloads = [rotated.id];
  const revision = "d".repeat(32);
  lib.downloadReview = {revision, mode:"wifi", completed:1, items:[reviewedEpisode(episode), reviewedEpisode(original)]};
  reconcileDownload(lib, revision, 0, true, 2);
  assert.equal(reconcileDownload(lib, revision, 2, false), false);
  assert.deepEqual(lib.offline, []);
  assert.deepEqual(lib.pendingDownloads, [rotated.id, episode.id]);
  assert.deepEqual(lib.previousCopies?.map(item => item.audio), [original.audio]);
  assert.deepEqual(lib.queue, [episode.id, rotated.id]);
});
