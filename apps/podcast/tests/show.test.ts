import assert from "node:assert/strict";
import test from "node:test";
import type { NostrEvent } from "@napplet/sdk";
import { byline, confirmedHosts, showActions, showInfo, showShareText } from "../src/show.ts";

const host = "a".repeat(64);
const channel = "b".repeat(64);
const show: NostrEvent = {
  pubkey: channel, kind: 10154, created_at: 1, id: "c".repeat(64), sig: "", content: "",
  tags: [
    ["title", "Low Orbit"], ["image", "https://fieldnotes.example/cover.jpg"],
    ["description", "Space, explained at walking pace."],
    ["website", "javascript:void(0)"], ["website", "https://loworbit.example/"],
    ["p", host, "host"], ["p", "d".repeat(64), "editor"], ["p", host, "host"],
    ["p", "malformed", "host"],
  ],
};
test("showInfo reads metadata and host candidates from the pinned NIP-F4 tags", () => {
  assert.deepEqual(showInfo(show), {
    id: "nostr:" + channel, title: "Low Orbit", image: "https://fieldnotes.example/cover.jpg",
    description: "Space, explained at walking pace.", website: "https://loworbit.example/", hosts: [host],
  });
});
test("unconfirmed or revoked host claims never receive a byline", () => {
  const info = showInfo(show);
  const claim = {...show, pubkey: host, kind: 10164, tags: [["p", channel]]};
  const revoked = {...claim, created_at: 2, tags: []};
  assert.deepEqual(confirmedHosts(info, []), []);
  assert.deepEqual(confirmedHosts(info, [claim]), [host]);
  assert.deepEqual(confirmedHosts(info, [{...claim, kind: 0}, {...claim, pubkey:channel}]), []);
  assert.deepEqual(confirmedHosts(info, [revoked, claim]), []);
  assert.deepEqual(confirmedHosts(info, [claim, {...revoked, created_at: 1, id: "0".repeat(64)}]), []);
});
test("bylines respect known names and public feed hostnames", () => {
  assert.equal(byline(["Ada Okafor"]), "Hosted by Ada Okafor");
  assert.equal(byline(["A","B"]), "Hosted by A and B");
  assert.equal(byline(["A","B","C"]), "Hosted by A, B and C");
  assert.equal(byline([], "https://fieldnotes.example/feed.xml"), "From fieldnotes.example");
  assert.equal(byline([], "import:private:xyz"), null);
  assert.equal(byline([]), null);
});
test("actions follow the listening state", () => {
  assert.deepEqual(showActions(false, false), { primary: "play-newest", secondary: "follow" });
  assert.deepEqual(showActions(true, false), { primary: "follow", secondary: "play-newest" });
  for (const started of [true, false]) {
    assert.deepEqual(showActions(started, true), { primary: "play-newest", secondary: "following" });
  }
});
test("show shares use the show npub or a separate, safe RSS website", () => {
  const info = showInfo(show);
  assert.equal(showShareText(info, "npub1sample"), "Low Orbit\n\nnostr:npub1sample");
  assert.equal(showShareText(info), null);
  const rss = {...info, id:"rss:https://loworbit.example/feed.xml"};
  assert.equal(showShareText(rss), "Low Orbit\n\nhttps://loworbit.example/");
  for (const website of [undefined, "https://loworbit.example/feed.xml", "https://loworbit.example/?key=abc"]) {
    assert.equal(showShareText({...rss, website}), null);
  }
  assert.equal(showShareText({...rss, id:"import:private:abc"}), null);
});
