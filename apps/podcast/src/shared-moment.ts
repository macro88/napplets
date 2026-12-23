import { bech32, hex } from "@scure/base";
import { outbox } from "@napplet/sdk";
import { formatTime, nostrEpisodes, parseTime } from "./catalog.ts";
import { button, heading } from "./presentation.ts";

export function sharedMomentForm(loading: boolean) {
  return (
    heading("Open shared moment", "", true) +
    `<div class="feedForm">
      <label for="sharedText">Shared moment</label>
      <p class="sub" id="momentHint">Paste the episode title, start time and nostr:note link from a Podcast share. Only the episode ID is sent for lookup.</p>
      <textarea id="sharedText" rows="5" required aria-describedby="momentHint" autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="none" ${loading ? "readonly" : ""}></textarea>
      ${button("find-moment", loading ? "Finding episode…" : "Find episode", {
        style: "primary",
        disabled: loading,
      })}
    </div>`
  );
}

// Discard the pasted title. Only the OUTBOX event supplies episode metadata.
export function parseSharedMoment(raw: string) {
  if (raw.length > 512) return;
  const match = /^(.{1,240})\nStart at (\d{1,6}(?::\d{2}){1,2}) \(seek manually if needed\)\nnostr:(note1[a-z0-9]{58})$/.exec(
    raw.trim().replaceAll("\r\n", "\n"),
  );
  if (!match) return;
  const time = parseTime(match[2]!);
  if (time === undefined || formatTime(time) !== match[2]) return;
  try {
    const { bytes, prefix } = bech32.decodeToBytes(match[3]!);
    if (prefix === "note" && bytes.length === 32)
      return { eventId: hex.encode(bytes), time };
  } catch {
    // An invalid checksum cannot identify an episode.
  }
}

export async function resolveMoment(eventId: string) {
  // The shell verifies incoming events. An unrelated result must never
  // substitute for the requested episode, even when it has playable audio.
  const { events } = await outbox.query([{ ids: [eventId] }], { timeoutMs: 9000 });
  return nostrEpisodes(events.filter(({ event }) => event.id === eventId), [])[0];
}
