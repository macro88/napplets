import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePassages,
  parseTime,
  formatTime,
  shareRef,
  publicReferenceTags,
  nostrEpisodes,
  type Episode,
} from "../src/catalog.ts";
test("timed cues remain seekable, plain text readable and malformed chapters are isolated", () => {
  assert.deepEqual(
    parsePassages(
      "WEBVTT\n\n01:01:30.000 --> 01:01:33.000\nThe engine hums.",
      "transcript",
    ),
    [{ time: 3690, text: "The engine hums." }],
  );
  assert.deepEqual(parsePassages("Two shores", "transcript"), [
    { text: "Two shores" },
  ]);
  assert.throws(() => parsePassages('{"chapters":{}}', "chapters"));
  assert.equal(formatTime(parseTime("1:01:30")!), "1:01:30");
});
test("only public RSS episode pages or Nostr identifiers enter a post", () => {
  const e = {
    feed: "https://show.example/feed",
    page: "https://show.example/episodes/harbour",
    id: "rss:1",
    audio: "https://cdn.example/harbour.aac",
  } as Episode;
  assert.equal(shareRef(e), e.page);
  const itemGuid = "d98d189b-dc7b-45b1-8720-d4b98690f31f";
  assert.deepEqual(publicReferenceTags({ ...e, itemGuid }), [
    ["i", "podcast:item:guid:" + itemGuid],
    ["k", "podcast:item:guid"],
  ]);
  assert.deepEqual(
    publicReferenceTags({ ...e, itemGuid: "subscriber-key" }),
    [],
  );
  for (const link of [
    "https://user:password@show.example/feed",
    "https://show.example/feed?key=red",
    "https://show.example/member/red",
    "https://show.example/private/red",
  ]) {
    assert.equal(shareRef({ ...e, feed: link }), undefined);
  }
  assert.equal(shareRef({ ...e, page: e.audio }), undefined);
  assert.match(
    shareRef({ ...e, id: "nostr:" + "d".repeat(64) })!,
    /^nostr:note1/,
  );
});
test("collection deduplicates events, joins metadata and excludes non HTTPS audio", () => {
  const e = {
    id: "a".repeat(64),
    pubkey: "b".repeat(64),
    sig: "",
    created_at: 11,
    kind: 54,
    content: "",
    tags: [
      ["audio", "file:///other"],
      ["audio", "https://a.example/show.mp3", "audio/mpeg"],
      ["title", "Episode"],
    ],
  };
  const s = { ...e, kind: 10154, tags: [["title", "Show"]] };
  assert.deepEqual(
    nostrEpisodes(
      [{ event: e }, { event: e }, { event: { ...e, kind: 1 } }],
      [s],
    ).map((v) => [v.show, v.audio]),
    [["Show", "https://a.example/show.mp3"]],
  );
});

test("quote tags use the episode ID, with an empty relay slot for a known show author", () => {
  const id = "4".repeat(64),
    author = "1".repeat(64);
  const ep = { id: "nostr:" + id, showId: "nostr:" + author } as Episode;
  assert.deepEqual(publicReferenceTags(ep), [["q", id, "", author]]);
  assert.deepEqual(
    publicReferenceTags({
      ...ep,
      relayHint: "wss://relay.example/reader?access=private",
    }),
    [["q", id, "", author]],
  );
  for (const relayHint of ["wss://relay.example/private/access-key", "wss://relay.example/key/..", "wss://relay.example/?access=private"]) {
    assert.deepEqual(publicReferenceTags({ ...ep, relayHint }), [["q", id, "", author]]);
  }
  assert.deepEqual(publicReferenceTags({ ...ep, showId: "" }), [["q", id]]);
});

test("private transcript imports preserve long passages and reject excessive cue lists", () => {
  const text = "word ".repeat(900) + "last phrase";
  assert.deepEqual(parsePassages(text, "transcript"), [{ text }]);
  assert.deepEqual(parsePassages("1\n00:00:08,240 --> 00:00:10,130\n" + text, "transcript"), [{time: 8.24, text}]);
  assert.throws(() => parsePassages("cue\n\n".repeat(5001), "transcript"));
});
