import assert from "node:assert/strict";
import test from "node:test";
import { finalizeEvent } from "nostr-tools/pure";
import policy from "../../../studio/releases/podcast.json" with { type: "json" };
import fixture from "../src/starters/fixture.json" with { type: "json" };
import release from "../src/starters/release.json" with { type: "json" };
import { newestStarters, starterQuery, verifiedStarterIds, verifyStarters } from "../src/starters.ts";

const { set, episodes, shows } = fixture;
const publisher = set.pubkey;
const resign = (tags: string[][]) => finalizeEvent(
  { kind: 30004, content: "", created_at: set.created_at, tags },
  new Uint8Array(32).fill(1),
);

test("fixture keeps the signed order across differently dated episodes and shows", () => {
  const result = verifyStarters({ ...fixture, episodes: [...episodes].reverse() }, publisher);
  assert.ok(result);
  assert.equal(result.createdAt, set.created_at);
  assert.deepEqual(result.episodes.map(e => e.id), episodes.map(e => "nostr:" + e.id));
  assert.deepEqual(result.episodes.map(e => e.show), ["Low Orbit", "Field Notes", "Low Orbit"]);
  assert.equal(result.episodes[0].duration, 24);
  assert.equal(result.episodes[1].image, undefined);
  assert.equal(result.episodes[1].duration, undefined);
  assert.ok(result.episodes[1].title.length > 90);
});

test("only a set from the pinned publisher at the exact address can drive a query", () => {
  assert.deepEqual(starterQuery(publisher), [
    { kinds: [30004], authors: [publisher], "#d": ["podcast-starters"], limit: 5 },
  ]);
  assert.deepEqual(verifiedStarterIds(set, publisher), episodes.map(e => e.id));
  assert.equal(verifyStarters(fixture, "f".repeat(64)), null);
  for (const bad of [
    { ...set, kind: 54 }, { ...set, created_at: set.created_at + 1 },
    { ...set, sig: "0".repeat(128) }, { ...set, tags: [null] },
    resign(set.tags.slice(1)), resign([["d", "other"], ...set.tags]),
    resign([["d", "podcast-starters"], ["e", "bad"]]),
  ]) {
    assert.equal(verifyStarters({ ...fixture, set: bad }, publisher), null);
    assert.deepEqual(verifiedStarterIds(bad, publisher), []);
  }
});

test("tampering after an earlier verification cannot reuse a cached signature result", () => {
  const copy = structuredClone(fixture);
  assert.equal(verifyStarters(copy, publisher)?.episodes.length, 3);
  copy.episodes[0].content = "tampered";
  copy.shows[0].tags[0][1] = "forged";
  const valid = verifyStarters(copy, publisher);
  assert.deepEqual(valid?.episodes.map(e => e.id), episodes.slice(1).map(e => "nostr:" + e.id));
  assert.equal(valid?.episodes[1].show, "Nostr podcast");
  copy.set.tags.reverse();
  assert.equal(verifyStarters(copy, publisher), null);
});

test("missing, unlisted and repeated episodes cannot fill a set", () => {
  assert.equal(verifyStarters({ ...fixture, episodes: [] }, publisher), null);
  assert.equal(verifyStarters({ ...fixture, set: null }, publisher), null);
  const first = resign([set.tags[0], set.tags[1], set.tags[1]]);
  assert.equal(verifyStarters({ ...fixture, set: first, episodes: episodes.slice(1) }, publisher), null);
  const result = verifyStarters({ set: first, episodes: [...episodes, ...episodes], shows }, publisher);
  assert.deepEqual(result?.episodes.map(e => e.id), ["nostr:" + episodes[0].id]);
});

test("an unresolvable refresh keeps the latest valid set", () => {
  const early = verifyStarters(fixture, publisher)!;
  const later = { ...early, createdAt: early.createdAt + 5 };
  assert.equal(newestStarters([early, null, later, null]), later);
  assert.equal(newestStarters([later, early, null]), later);
  assert.equal(newestStarters([null]), null);
});

test("release never trusts fixture data", () => {
  assert.notEqual(policy.publisher, publisher);
  assert.equal(verifyStarters(fixture, policy.publisher), null);
  if (release.set === null) assert.deepEqual(release, {set: null, episodes: [], shows: []});
  else assert.ok(verifyStarters(release, policy.publisher));
});

test("refresh ignores untrusted and unresolved sets, looks up only verified references and keeps cached data on denial", async t => {
  const { fetchStarters } = await import("../src/fetch-starters.ts");
  const queries: any[] = [];
  const unavailable = "e".repeat(64);
  const newer = finalizeEvent({
    kind: 30004, created_at: set.created_at + 2, content: "",
    tags: [["d", "podcast-starters"], ["e", unavailable]],
  }, new Uint8Array(32).fill(1));
  const forged = { ...newer, created_at: set.created_at + 3, tags: [["d", "podcast-starters"], ["e", "f".repeat(64)]] };
  const outbox = {
    async query([filter]) {
      queries.push(filter);
      const rows = filter.kinds[0] === 30004 ? [set, forged, newer]
        : filter.kinds[0] === 10154 ? shows : episodes.filter(e => filter.ids.includes(e.id));
      return { events: rows.map(event => ({ event })) };
    },
  };
  globalThis.window = { napplet: { outbox } };
  t.after(() => { delete globalThis.window; });
  const result = await fetchStarters(publisher, 0);
  assert.equal(result?.createdAt, set.created_at);
  assert.deepEqual(queries.map(q => q.kinds[0]), [30004, 54, 54, 10154]);
  assert.deepEqual(queries[1].ids, [unavailable]);
  assert.deepEqual(queries[2].ids, episodes.map(e => e.id));
  assert.deepEqual(queries[3].authors, shows.map(s => s.pubkey));
  queries.length = 0;
  assert.equal(await fetchStarters(publisher, newer.created_at), null);
  assert.equal(queries.length, 1);
  outbox.query = async () => { throw Error("denied"); };
  assert.equal(await fetchStarters(publisher, 0), null);
  delete window.napplet.outbox;
  assert.equal(await fetchStarters(publisher, 0), null);
});
