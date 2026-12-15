import assert from "node:assert/strict";
import test from "node:test";
import { outbox } from "@napplet/sdk";
import { shareRef, type Episode } from "../src/catalog.ts";
import { parseSharedMoment, resolveMoment } from "../src/shared-moment.ts";

const eventId = "a".repeat(64);
const note = shareRef({ id: "nostr:" + eventId } as Episode)!;
const content = "Pasted title\nStart at 0:08 (seek manually if needed)\n" + note;

test("only the episode ID and canonical start time survive a Podcast share", () => {
  assert.deepEqual(parseSharedMoment(content), { eventId, time: 8 });
  assert.deepEqual(
    parseSharedMoment(content.replace("0:08", "1:01:03").replaceAll("\n", "\r\n")),
    { eventId, time: 3663 },
  );
  assert.equal(parseSharedMoment(content.replace("0:08", "0:00"))?.time, 0);
});

test("incomplete, ambiguous and corrupt shares never identify an episode", () => {
  for (const value of [
    "", note, content + "\n" + note,
    content.replace("0:08", "0:68"),
    content.replace("0:08", "-0:08"),
    content.replace(note, "https://example.org/episode"),
    content.slice(0, -1) + (content.endsWith("q") ? "p" : "q"),
  ]) assert.equal(parseSharedMoment(value), undefined);
});

test("only the requested playable OUTBOX event supplies episode data", async (t) => {
  const event = {
    id: eventId, kind: 54, created_at: 1, pubkey: "b".repeat(64), sig: "",
    content: "Publisher description",
    tags: [["title", "Publisher title"], ["audio", "https://example.org/episode.mp3"]],
  };
  const rows = [
    { event: { ...event, id: "f".repeat(64) } },
    { event: { ...event, kind: 10154 } },
  ];
  t.mock.method(outbox, "query", async (filters, options) => {
    assert.deepEqual(filters, [{ ids: [eventId] }]);
    assert.deepEqual(Object.keys(options), ["timeoutMs"]);
    return { events: rows };
  });
  assert.equal(await resolveMoment(eventId), undefined);
  rows.push({ event });
  assert.equal((await resolveMoment(eventId))?.title, "Publisher title");
  rows.pop();
  rows.push({ event: { ...event, kind: 1, tags: [], content: "Audio note\nhttps://example.org/note.mp3" } });
  assert.equal((await resolveMoment(eventId))?.title, "Audio note");
});
