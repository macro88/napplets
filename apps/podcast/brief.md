# Podcast

**Status** — Clarifying

## First release

A listener can discover a podcast published on Nostr or paste a public RSS feed for a show they already listen to. They can queue episodes from either source together. From Home they can resume the episode they left partway through.

## Decisions

Matt chose both sources for the first release in the Studio interview on 11 December 2026. Listening progress and the queue follow the episode across the player and Home. A pasted public feed is an entry point in its own right, including for shows the listener cannot find on Nostr.

On first launch, Home shows recent episodes published on Nostr. Each entry offers Play, and Add RSS feed is visible on the same screen. The listener can try a show before following it.

Playing a discovery while another episode is in progress saves the interrupted episode's position and preserves the existing queue. When the discovery finishes naturally, playback returns to the interrupted episode at its saved position. The queued episodes follow in their original order.

## Acceptance examples

- Open Podcast with an empty library and recent Nostr episodes available. Choose Play on a listed episode and hear that episode after any required shell approval. On a separate first launch, choose Add RSS feed directly from Home and paste a public feed.
- Discover a show on Nostr, add one of its episodes to the queue, then paste a public RSS feed and append an episode from that show. Opening the queue shows the two episodes in the chosen order.
- With episode A playing at 20:00 and B then C queued, tap Play on discovery D. Let D finish. A resumes at its saved position around 20:00. When A finishes, B plays, followed by C.
- Start either episode, listen partway, then leave and reopen Podcast. Home identifies the episode and Resume continues from the saved position. Repeat with the other source.
- Proposed recovery example for review during the interview. Paste a public feed that cannot be read. The listener can see which feed failed, retry it, and play the previously queued episodes in their original order.

## Host evidence

Hypergolic v0.6.0 is the target shell. Its development candidate decoded an 87-minute MP3 and a 77-minute M4A on Android and iPhone after seeking past one hour. End-to-end listening through screen lock and recovery of the position in Podcast still need a built guest. Design must verify how the target shell can resolve a pasted public RSS feed into episodes. [Candidate media behavior](https://github.com/nostrocket/hypergolic/blob/f8caa542/docs/media-playback.md)

## Handoff

The next interview decision is whether downloading an episode and playing it after reopening Podcast in airplane mode is required for the first release. Hypergolic's v0.6.0 progressive audio player can stream an episode. Playing a full episode after an offline cold start needs durable access to downloaded audio.
