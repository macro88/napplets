import { readFile } from "node:fs/promises";
const origin = "https://fieldnotes.example";
export async function podcastSample() {
  const items = [
    [
      "harbour",
      "The harbour after dark",
      "Crossing Lines",
      "The last ferry crosses the harbour. Listen for three distant calls over the sound of the engines.",
    ],
    [
      "city",
      "A city tuned by ear",
      "Room Tone",
      "A study of the notes that carry across a city after dark.",
    ],
    [
      "clay",
      "What clay remembers",
      "Hand to Hand",
      "A short studio sound study of rhythm and resonance.",
    ],
  ];
  const resources = {},
    events = [],
    audio = {};
  const artwork = await readFile(
    new URL("../apps/podcast/design/night-ferry-study.jpg", import.meta.url),
  );
  resources[origin + "/cover.jpg"] = ["image/jpeg", artwork.toString("base64")];
  const textResource = (key, type, value) => {
    resources[origin + key] = [type, Buffer.from(value).toString("base64")];
  };
  textResource(
    "/transcript.vtt",
    "text/vtt",
    "WEBVTT\n\n00:00:00.000 --> 00:00:07.000\nThe engine hums. A low ferry horn sounds across the water.\n\n00:00:08.000 --> 00:00:15.000\nA higher horn answers the first.\n\n00:00:15.500 --> 00:00:24.000\nThe last call fades into the engine noise.",
  );
  textResource(
    "/chapters.json",
    "application/json",
    JSON.stringify({
      chapters: [
        { startTime: 0, title: "At the pier" },
        { startTime: 8, title: "Between two shores" },
        { startTime: 15.5, title: "The last crossing" },
      ],
    }),
  );
  for (const [i, [file, title, show, description]] of items.entries()) {
    const pubkey = String(i + 1).repeat(64),
      url = origin + "/" + file + ".m4a";
    const bytes = await readFile(
      new URL("./podcast-audio/" + file + ".m4a", import.meta.url),
    );
    audio[url] = bytes.toString("base64");
    const tags = [
      ["audio", url, "audio/mp4"],
      ["title", title],
      ["description", description],
      ["duration", "24"],
    ];
    if (i === 0)
      tags.push(
        ["image", origin + "/cover.jpg"],
        ["chapters", origin + "/chapters.json"],
        ["transcript", origin + "/transcript.vtt"],
      );
    events.push(
      {
        id: String(i + 4).repeat(64),
        pubkey,
        kind: 54,
        created_at: 1700000200 - i,
        tags,
        content: "",
        sig: "",
      },
      {
        id: String(i + 7).repeat(64),
        pubkey,
        kind: 10154,
        created_at: 1700000000,
        tags: [["title", show]],
        content: "",
        sig: "",
      },
    );
  }
  textResource(
    "/feed.xml",
    "application/rss+xml",
    `<rss version="2.0" xmlns:podcast="https://podcastindex.org/namespace/1.0"><channel><title>Harbour Sound Journal</title><item><title>The last crossing</title><guid>crossing-one</guid><link>${origin}/episodes/last-crossing</link><description>A sound portrait from the water.</description><enclosure url="${origin}/harbour.m4a" type="audio/mp4"/><podcast:chapters url="${origin}/chapters.json"/><podcast:transcript url="${origin}/transcript.vtt"/></item></channel></rss>`,
  );
  return { events, resources, audio };
}
