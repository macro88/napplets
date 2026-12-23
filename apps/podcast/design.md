# Podcast design

11 December 2026 · Studio design handoff · [Confirmed first-release brief](brief.md)

The [family redesign of 15 December](family-redesign.md) replaces this document's screen studies, its Home description and the visual parts of its layout section. The playback, state, build, host and accessibility rules below still apply.

A listener can try an episode they just discovered, hear something worth keeping, and return to the exact place they left in their own queue. A compact row pairs the interrupted episode with **Resume at** and its saved time. Tap the title to read it in full. Numbered episodes show what follows. That sequence is the organizing idea for the player.

## Screen studies

![First visit offers recent episodes and Add RSS feed. The player has a one-tap private bookmark. The queue sets an interrupted episode apart from the two episodes that follow.](design/listening.jpg)

![Completed downloads are available offline. A search result offers playback from 18:42. The public share preview shows the episode link, audience, timestamp and Cancel.](design/library.jpg)

![A returning phone listener can resume at 20:00. An RSS feed preview supports following, playing or downloading. The chapter view includes the current chapter and a sleep timer.](design/episode.jpg)

![A returning listener sees Resume, the queue and private bookmarks side by side on a wide screen. The smaller studies show a 200 by 160 player, public feed entry and a saved bookmark.](design/returning.jpg)

The studies show proposed guest screens. The episode titles, URLs and transcript are fictional. The sample share uses a public RSS episode page. The design pairs **Two Horizons** charcoal and orange with **Coast Journal** paper and rust. A documentary cover gives the episode its identity. A narrow accent beside the return position or selected passage marks where listening will resume. The same text and actions remain available with the cover hidden.

The [launcher study](artwork/podcast.png) uses an orange ribbon microphone on charcoal. At 24 px its capsule, grille and stand read as one silhouette. The [original episode artwork](design/night-ferry-study.jpg) and the icon generation prompts are documented in the [artwork notes](design/artwork.md). For the future gallery listing, capture a real discovery playing with the interrupted episode and time visible in Queue.

## What the listener can do

| Place | Interaction and result |
| --- | --- |
| **Home** | On first visit, show recent playable Nostr episodes in publication order. Every episode has Play. Add RSS feed is visible even during loading, when no episodes are found, or when a relay is unavailable. On return, put the unfinished episode and **Resume** before new discoveries. Tapping an episode title opens its details without starting audio. |
| **Show and episode** | A pasted public feed opens a preview with show title, publisher hostname and episodes. Play or follow locally from the preview. Episode details offer Play, Play next, Add last, Download, and supplied chapters or transcript. If feed access fails, keep the entered URL for correction or retry and leave the library intact. |
| **Now playing** | The shell owns the audio. Show source approval, buffering, playing and paused as distinct states. The primary row contains Back 15s, Play/Pause and Bookmark. Share, playback speed and Sleep timer are separate controls. Open chapters or transcript before or during playback. The compact player on other phone views exposes title, transport and a route back to Now playing. |
| **Queue** | Play next inserts at the head of the ordinary queue. Add last appends. Selecting Play on a discovery saves the current position. Show the active discovery, the return episode, then the queued items. Choosing a second discovery replaces the first discovery and retains the original return point. The listener can tap the return item early. Edit reveals Move up, Move down and Remove. Play stays available on each row. When all queued durations are known, the footer shows the remaining time for those items, excluding the current and interrupted episodes. Queue edits survive relaunch. |
| **Library** | Followed shows, Downloads and Bookmarks have separate destinations. Follow is local. Download on an episode works independently of queue order. Automatic queue downloads start only after opt-in and Wi-Fi availability. A completed copy stays playable in airplane mode after reopening. Removing its audio preserves the follow, queue entry, progress and bookmarks. |
| **Transcript and chapters** | Search publisher-supplied text. For timed cues, show the time and a Play from action when the source can seek. Plain text remains readable and searchable. Use publisher chapter titles and times when available. Missing or malformed extras leave playback usable. |
| **Bookmark and share** | Bookmark records the episode and current position privately in one tap while audio continues. Show a brief confirmation such as “Saved at 18:42”. Share freezes its own timestamp when opened. Preview the exact public content, episode link and audience. Review post in shell opens trusted approval. Cancel or denial leaves the private bookmark, playback and queue intact. |

## Playback and state

**Store a listening position against the episode.** Use the signed event ID for a Nostr episode and the feed identity plus item GUID for RSS. Preserve the record when a feed changes its enclosure URL. For items without a GUID, use a stable, validated item permalink when available and otherwise a feed-scoped enclosure fallback. Treat ambiguous matches as distinct episodes. Merge Nostr and RSS records only when an explicit shared identifier establishes the relationship.

**Protect the interrupted episode.** Keep the current episode, saved return episode and time, and ordered queue together in one versioned storage record. Serialize mutations and persist the original position before switching the native player. If the write fails, keep the original episode active and offer retry. Coalesce position writes to at most one per five seconds during continuous playback and flush on reported pause, completed seek or track switch. Key pending observations to the current canonical session and ignore late callbacks from replaced sessions. Restore stable episode IDs on a cold start and open a fresh session. Only show a successful seek when the player reports the new position.

**Advance once on natural completion.** Handle a stopped state with reason `ended`, or retirement with that same reason. Apply a completion once. User stop, interruption, replacement, failed playback and revoked access preserve the next item. If a new source requires trusted Play, show “Resume at 20:00” for the interrupted episode and keep the queue intact while waiting. If the guest is suspended, reconcile the host’s latest state when it returns. Automatic continuation during lock needs host support even when the guest cannot run. [NAP-MEDIA lifecycle](https://github.com/napplet/naps/blob/7806f438530251fce5129f8e6239d6b642278759/naps/NAP-MEDIA.md#transition-reasons)

**Transfer downloads in the shell.** The shell would own durable files, quotas, transfer policy and an account-scoped reference the player can open offline. Reconcile guest references with the shell on reopen. Distinguish waiting for Wi-Fi, downloading, interrupted, ready and removed. Wait or pause when an automatic transfer loses Wi-Fi. Resume or retry through the same job so a network change cannot create duplicate files. Mark **Available offline** only after the shell confirms the full file. A refusal, quota failure or expired reference offers retry or removal and preserves listening state. Titles and local access to completed episodes must be available without a relay query.

**Share a public identifier.** Publish a reviewed kind 1 post with the episode title, a literal “Start at 18:42” and a public reference. Use a NIP-19 event reference for kind 54. For RSS use a publisher’s validated public **episode page**, with a NIP-73 episode identifier where supplied. Never fall back to a pasted feed URL or an enclosure that may contain subscriber or signed-download credentials. If no safely shareable reference exists, explain the problem and keep private bookmarking available. Preserve the readable time when another client cannot seek. Mark an uncertain delivery as pending or unconfirmed and avoid creating another post on retry. [NIP-F4](https://github.com/nostr-protocol/nips/blob/7b2b4633a305db26e8356bb5454a6c190ad6083e/F4.md) · [NIP-73](https://github.com/nostr-protocol/nips/blob/7b2b4633a305db26e8356bb5454a6c190ad6083e/73.md)

## Build spec

```yaml
nappletType: podcast
purpose: Discover, play, and return to an episode from Nostr or a public RSS feed.
topics: [podcast, audio, listening, nostr]
requires: [media, storage]
optional: [outbox, resource, theme, keys]
SDK: "@napplet/sdk 0.39.0 (Studio lockfile)"
SDK helpers:
  media: [mediaCreateSession, mediaSendCommand, mediaOnState, mediaOnCapabilities, mediaOnEnded, mediaDestroySession]
  storage: [storage.getItem, storage.setItem, storage.removeItem]
  outbox: [outbox.query, outbox.publish]
  resource: [resource.bytes]
  theme: [themeGet, themeOnChanged]
  keys: [keys.registerAction, keys.onAction, keys.unregisterAction]
data flow: bounded catalog reads -> episode records -> durable queue -> shell-owned playback -> position and private moments
relay escape hatches: none
config schema: none; queue download preference is scoped listening state
interop: outbound public Nostr post with a public episode reference and a readable timestamp
density: compact lists; larger player transport and transcript reading text
tiers: tiny transport; compact single pane; regular list and detail; wide library, player and queue; short height transport strip
minimum size: none
theme: optional; host surface, text and primary mapped throughout
states: loading, empty, partial results, offline, declined access, signed out, and unsupported source
```

**Authority and fallbacks.** MEDIA and STORAGE are required for the napplet’s listening and resume job. The full first release also exercises the optional catalog, supporting-material and public-post paths on the target. Keep these domains optional in the manifest so losing access to an online service preserves local listening.

| Domain or dependency | Use and fallback |
| --- | --- |
| MEDIA | Request finite shell-owned playback with a validated public source and MIME hint. Use the returned session ID and announced actions. Gate seeking, short rewind and timed-text jumps on actual seek capability. A missing or refused player leaves an explanation and a route back to the queue. |
| STORAGE | Persist small, account-scoped episode records, follows, queue, return position, preferences and private bookmarks. Keep metadata bounded, prioritize user-saved items and store no audio or raw transcripts here. On quota failure, keep the last durable state and identify the edit that needs retry. On account replacement discard in-memory catalog drafts, playback handles and pending shares before showing that account’s state. |
| OUTBOX | Query kind 54, newest first with deterministic ID tie-breaks, then resolve show metadata kind 10154 by podcast pubkey in bounded batches. Read supported public audio alternatives and label incomplete relay results. On denial or signed-out read restrictions keep local content available. A listener may listen without composing or signing. Only the explicit public-share action calls publish. |
| RESOURCE | Fetch approved artwork, chapter JSON and supported transcript formats as bounded bytes. Treat publisher text as inert text, limit size and cues, and show a text-only row if artwork fails. Prefer an explicit, shell-mediated public-feed reader for RSS. Accept a supported typed feed response once its host contract exists. |
| THEME and KEYS | Use system dark/light fallbacks when THEME is absent. Register focused play/pause, rewind and bookmark actions if KEYS is present. Keep labelled buttons and ordinary keyboard navigation available. Respect the host’s system media controls. |
| Host-owned work | Durable offline playback, Wi-Fi transfer policy, playback rate and suspension-safe timer expiry need defined, tested host operations. Their names and grants must come from an owning contract. Keep unavailable actions identifiable and do not count the affected journey as passed. |

Use the Studio-installed SDK types and helpers against the target’s injected binding. Run in one self-contained HTML artifact with a shell-mediated network, storage and signer. The guest never fetches URLs directly. [Studio SDK pin](../../pnpm-lock.yaml) · [Pinned upstream design guidance](../../studio/upstream/napplet-web/README.md)

## Host readiness and release gates

Target revision **Hypergolic v0.6.0 candidate f8caa542**, checked on 11 December. Its progressive profile covers a public MP3 or AAC/M4A with validated ranges and stable representation. The finite sequential fallback stages a temporary file and omits seek. The background profile needs the appropriate reviewed grant. Both phones decoded long episodes past one hour in diagnostics. Audible start, lock-screen continuity and recovery with the signed Podcast guest still require device evidence. [Target media behavior](https://github.com/nostrocket/hypergolic/blob/f8caa54288308b68d0a28d3e0f91e9e5354ad38a/docs/media-playback.md#shell-owned-progressive-audio)

| First-release promise | Evidence required before calling it supported |
| --- | --- |
| Public RSS paste | Target RESOURCE currently rejects ordinary RSS XML. Agree a bounded, host-mediated feed path that returns inert metadata. Exercise an unindexed public feed, malformed input and a changed enclosure with the same GUID. Avoid silently routing feed URLs through a public third party. [Target classifier](https://github.com/nostrocket/hypergolic/blob/f8caa54288308b68d0a28d3e0f91e9e5354ad38a/src/resources/resource-mime.ts#L133) |
| Returns to the interrupted episode and advances the queue | Each new source currently needs its own native Play. The UI preserves the listening plan. Autonomous cross-source playback requires shell-authorized sequencing or another reviewed mechanism. Prove A → discovery → A at 20:00 → B → C with audible output. Exercise the locked and awake cases, failure, replacement and refusal. [Target source approval](https://github.com/nostrocket/hypergolic/blob/f8caa54288308b68d0a28d3e0f91e9e5354ad38a/docs/media-playback.md#locked-playback-and-system-controls) |
| Offline download and Wi-Fi queue | Agree safe file retention, offline session creation, removal and network constraints. Cold-launch in airplane mode, seek near the end, interrupt a transfer, change from Wi-Fi to cellular mid-download, then retry. Test manual and automatic paths on both phones. |
| Speed and sleep | The pinned MEDIA action list covers neither feature. Choose a host-owned rate control with reported applied rate and a native timer that survives screen lock. A suspended guest timer is insufficient. Verify actual audible 1.5× playback and a locked timer expiry with saved progress. [MEDIA actions](https://github.com/napplet/naps/blob/7806f438530251fce5129f8e6239d6b642278759/naps/NAP-MEDIA.md#schemas) |
| Private and public moments | Save while playing and reopen within ±5 seconds. Preview and cancel independently of the bookmark. Approve one post, then open it in another client. Test the no-permalink and credential-bearing cases. |
| Library and accessible listening | Run the complete examples in the brief, including 30 minutes locked, headset controls, interruptions, playable sparse feeds and untimed transcripts. Recheck each journey with large text, VoiceOver and TalkBack. Compare against the existing Podcast research rubric before claiming best-in-class. |

## Layout and accessibility

| Available space | Layout |
| --- | --- |
| Tiny, below 240 px | Show one playable or resumable episode, title, time and one transport action. With no episode, offer Add RSS feed. Preserve navigation and listening state on resize. |
| Compact, 240–479 px | Single pane. Home, Queue and Library are primary destinations. Episode and reading views have Back. Collapse supporting actions into an accessible More menu as space tightens. At 320 px and enlarged text allow wrapping and vertical scroll. |
| Regular, 480–900 px | Use a browse or library list beside episode detail. At large text, return to a single pane whenever both columns cannot fit. |
| Wide, above 900 px | Keep the list, player or transcript, and queue with private bookmarks visible together. Give transcript text a comfortable line length. |
| Short height | Collapse the cover first. Keep title, timestamp, transport and a route to supporting actions. Restore the original scroll position when the frame expands. |

Apply host background, text and primary color across all views. Fall back to charcoal #1B1E20, ivory #F6F2E8, orange #F5A04B in dark and paper #F7F4ED, ink #242725, rust #AA4708 in light. Use a restrained editorial serif for episode titles and reading, system sans for controls, tabular numerals for time. Preserve visible keyboard focus and use text alongside color for every download state. Use touch targets of at least 44 pt on iOS and 48 dp on Android, including small visible glyphs with larger hit areas. Offer adjustable seek and short skips as alternatives to dragging. Restore focus after closing a sheet, avoid announcing every second, and announce bookmark, download, and share outcomes once.

The static review covers thirteen views or layouts, including compact, tiny and wide examples in the two appearances. Of the eight fallback color pairs checked for primary text, secondary text, accent text and filled actions, the lowest contrast was 5.29:1 for rust on paper. The implementation pass must exercise live resize, short heights, 200×160, 320×560, 900×600 and a large pane, both appearances and large text. Verify focus and content visibility against the actual artifact.
