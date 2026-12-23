import assert from "node:assert/strict";
import test from "node:test";
import type { NostrEvent } from "@napplet/sdk";
import { parseStartAt, sharedEpisodeRef, toSharedPost } from "../src/shared.ts";

const id = "a".repeat(64);
const ev: NostrEvent = {
  kind: 1, pubkey: "b".repeat(64), id: "c".repeat(64), created_at: 20,
  content: "Start at 12:04", sig: "", tags: [["q", id]],
};
test("timestamp syntax matches shared Podcast moments", () => {
  assert.equal(parseStartAt("Listen. Start at 18:42"), 1122);
  assert.equal(parseStartAt("Start at 1:02:03"), 3723);
  assert.equal(parseStartAt("Start at 0:02 (seek manually if needed)"), 2);
  for (const invalid of ["Start at 75:00", "Start at 12:99", "Start at 1:60:01",
    "Start at 2:003", "Start at 1:02:03:04", "no time"]) assert.equal(parseStartAt(invalid), null);
});
test("a valid quote takes precedence over a GUID", () => {
  const tags = [["i", "podcast:item:guid:abc:def"], ["q", "bad"]];
  assert.deepEqual(sharedEpisodeRef({...ev, tags:[...tags, ["q", id]]}), {eventId:id});
  assert.deepEqual(sharedEpisodeRef({...ev, tags}), {guid:"abc:def"});
  assert.equal(sharedEpisodeRef({...ev, tags:[]}), null);
});
test("unresolved posts are dropped, invalid times play from the start", () => {
  const episode = {id:"nostr:"+id, title:"A", show:"A", showId:"a", audio:"https://a.test/audio", published:1, description:""};
  assert.equal(toSharedPost(ev, () => undefined), null);
  assert.deepEqual(toSharedPost(ev, () => episode), {
    id: ev.id, author: ev.pubkey, createdAt: ev.created_at, text: ev.content,
    episodeId: episode.id, startAt: 724,
  });
  assert.equal(toSharedPost(ev, () => ({...episode, duration:724}))?.startAt, null);
  assert.equal(toSharedPost({...ev, content:"Start at 33:89"}, () => episode)?.startAt, null);
});
