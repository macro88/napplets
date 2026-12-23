import { writeFile } from "node:fs/promises";
import { finalizeEvent } from "nostr-tools/pure";
import { podcastSample } from "../../../gallery/podcast-sample.mjs";

// Public, intentionally predictable test keys. Only --mode fixture trusts this set.
const { audio } = await podcastSample();
const url = file => "https://fieldnotes.example/" + file;
const event = (key, kind, time, tags) => finalizeEvent(
  { kind, created_at: time, tags, content: "" },
  new Uint8Array(32).fill(key),
);
const shows = [
  event(2, 10154, 1700000200, [
    ["title", "Low Orbit"],
    ["description", "Space, explained at walking pace."],
    ["website", "https://loworbit.example/"],
    ["image", url("cover.jpg")],
    ["p", "a".repeat(64), "host"],
  ]),
  event(3, 10154, 1700000201, [
    ["title", "Field Notes"],
    ["description", "Sounds from the field."],
    ["p", "b".repeat(64), "host"],
  ]),
];
const episodes = [
  event(2, 54, 1700000250, [
    ["audio", url("harbour.m4a"), "audio/mp4"],
    ["title", "Why satellites fall slowly"],
    ["description", "What keeps a satellite in orbit?"],
    ["image", url("cover.jpg")],
    ["duration", "24"],
    ["chapters", url("chapters.json")],
    ["transcript", url("transcript.vtt")],
  ]),
  event(3, 54, 1700000260, [
    ["audio", url("city.m4a"), "audio/mp4"],
    ["title", "How to follow a river through an unfamiliar city using only the sound of its bridges and the birds on its banks"],
    ["description", "A walk through the city by ear."],
  ]),
  event(2, 54, 1700000240, [
    ["audio", url("clay.m4a"), "audio/mp4"],
    ["title", "Who owns a crater?"],
    ["description", "How lunar features get their names."],
    ["image", url("cover.jpg")],
  ]),
];
for (const episode of episodes) {
  if (!audio[episode.tags[0][1]]) throw Error("Episode has no gallery audio");
}
const set = event(1, 30004, 1700000300, [
  ["d", "podcast-starters"],
  ...episodes.map(({ id }) => ["e", id, "wss://relay.example"]),
]);
await writeFile(new URL("../src/starters/fixture.json", import.meta.url),
  JSON.stringify({ set, episodes, shows }, null, 2) + "\n");
