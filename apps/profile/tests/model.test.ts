import assert from "node:assert/strict";
import test from "node:test";
import type { NostrEvent } from "@napplet/sdk";
import sample from "../../../gallery/profile-sample.json" with { type: "json" };
import {
  isReply,
  latest,
  mediaItems,
  metadata,
  relayChanges,
  relayRows,
  relayTags,
  safeUrl,
} from "../src/model.ts";
import { zapDetails } from "../src/zaps.ts";
const post = sample.events.find((e) => e.kind === 1)!;
test("NIP-10 marks replies and keeps mention-only notes in Notes", () => {
  for (const marker of ["root", "reply", ""])
    assert(isReply({ ...post, tags: [["e", "a".repeat(64), "", marker]] }));
  assert(!isReply({ ...post, tags: [["e", "a".repeat(64), "", "mention"]] }));
  assert.equal(mediaItems(post)[0]?.type, "image");
});
test("public relay replacement preserves extension tags and merges repeated roles", () => {
  const extra = [
    ["client", "desktop"],
    ["r", "wss://custom.example", "future"],
  ];
  const tags = [
    ...extra,
    ["r", "wss://relay.example", "read"],
    ["r", "wss://relay.example/", "write"],
  ];
  const original = relayRows(tags);
  assert.deepEqual(original, [{ url: "wss://relay.example/", role: "both" }]);
  const updated = [{ url: "wss://relay.example/", role: "write" as const }];
  assert.deepEqual(relayTags(updated, tags), [
    ...extra,
    ["r", "wss://relay.example/", "write"],
  ]);
  assert.equal(relayChanges(original, updated).length, 1);
});
test("latest replaceable tie breaks by lowest id; malformed metadata cannot be edited", () => {
  const a = { ...post, id: "a".repeat(64) },
    b = { ...post, id: "b".repeat(64) };
  assert.equal(latest([b, a]), a);
  assert.throws(() => metadata({ ...post, content: "null" }));
  assert.equal(safeUrl("javascript:void(0)"), "");
});
test("authenticated receipt and embedded request bind amount, direction, recipient and invoice", () => {
  const original = sample.events.find((e) => e.kind === 9735)!;
  const receipt = () => structuredClone(original) as NostrEvent;
  assert.equal(zapDetails(receipt(), sample.authors[0]!, false)?.sats, 21);
  assert.equal(zapDetails(receipt(), sample.authors[1]!, true)?.sats, 21);
  assert.equal(zapDetails(receipt(), sample.authors[0]!, true), undefined);
  const altered = receipt();
  altered.content = "changed";
  assert.equal(zapDetails(altered, sample.authors[0]!, false), undefined);
});
