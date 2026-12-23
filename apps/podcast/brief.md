# Podcast

**Status** — 0.3.0 unsigned build. Release awaits the publisher’s signed starter selection and device acceptance. The original goals below guide work towards 1.0. See the [current capabilities](README.md#podcast-030) for the features available in this version. [Design and build handoff](design.md)

## First release

A listener can discover a podcast published on Nostr or paste a public RSS feed for a show they already listen to. They can queue episodes from either source together. From Home they can resume the episode they left partway through. Before losing connectivity, they can download a full episode and later play and seek through it offline.

## Decisions

Matt chose both sources for the first release in the Studio interview on 11 December 2026. Listening progress and the queue follow the episode across the player and Home. A pasted public feed is an entry point in its own right, including for shows the listener cannot find on Nostr.

On first launch, Home shows recent episodes published on Nostr. Each entry offers Play, and Add RSS feed is visible on the same screen. The listener can try a show before following it.

On 15 December 2026 Matt chose a newcomer-first redesign built from Profile's design parts, for listeners new to podcast apps. On first launch, a starter episode picked by Studio leads Home, above the recent Nostr episodes. Studio's first-party napplets will share a family kit taken from Profile. Podcast adopts it first, and Profile moves onto it unchanged. [Family redesign](family-redesign.md)

Playing a discovery while another episode is in progress saves the interrupted episode's position and preserves the existing queue. When the discovery finishes naturally, playback returns to the interrupted episode at its saved position. The queued episodes follow in their original order.

Offline listening is required for the first release. A listener can download an individual episode or enable **Download my queue on Wi-Fi**. With the setting off, adding an episode to the queue does not start a download. With it on, queued episodes download automatically on Wi-Fi. A completed download must survive closing and reopening Podcast.

Keep a moment and share a moment are separate actions. One tap bookmarks the current episode and playback position privately. Sharing opens a preview with the public episode link, a readable timestamp and the public Nostr audience. Publication requires the listener’s approval. The timestamp remains readable in clients that open the episode at the beginning.

## Player and release scope

Include playback speed, short rewind, a sleep timer, and publisher-supplied chapters and transcripts in the first release. Where a transcript includes timing, a listener can search for a phrase and play from it. A show with plain text still offers reading and search. An episode with only an audio enclosure still plays. Assess the mobile player with VoiceOver and TalkBack.

Keep show-associated live audio for a later release. A station directory, generated transcripts, exported audio clips and cross-device listening history fall outside the first release.

## Acceptance examples

- Open Podcast with an empty library and recent Nostr episodes available. Choose Play on a listed episode and hear that episode after any required shell approval. On a separate first launch, choose Add RSS feed directly from Home and paste a public feed.
- Discover a show on Nostr, add one of its episodes to the queue, then paste a public RSS feed and append an episode from that show. Opening the queue shows the two episodes in the chosen order.
- Queue an RSS episode, then reopen its feed after the publisher changes the audio URL for the same item. Close and reopen Podcast. Play from Queue uses the new audio and resumes at the saved position. The bookmark and queue order survive.
- On a touch screen, open an episode from its Home or Queue title and return to the player from its mini-player title. Each title offers at least 48 × 48 CSS pixels of tappable space, including short titles.
- With episode A playing at 20:00 and B then C queued, tap Play on discovery D. Let D finish. A resumes at its saved position around 20:00. When A finishes, B plays, followed by C.
- Start either episode, listen partway, then leave and reopen Podcast. Home identifies the episode and Resume continues from the saved position. Repeat with the other source.
- Download a full episode while connected and wait for completion. Close Podcast, enable airplane mode, then reopen it. Find the downloaded episode, start it, seek beyond the opening minutes and hear playback continue from that point. Exercise this journey on Android and iPhone.
- With automatic downloads off, queue two episodes and tap Download on only the first. Only the first becomes available offline. Enable the Wi-Fi setting while on cellular. The second stays queued without transferring audio. Join Wi-Fi and verify it downloads in place. Queue a third episode on Wi-Fi and verify it downloads automatically. The queue order stays the same.
- Bookmark a public episode at 18:42 while listening. Playback continues. Reopen Podcast and use the bookmark to hear the same passage within five seconds. Saving it requires no signature or publication.
- Preview a public Nostr share for 18:42. Cancel or decline the signature. The bookmark and playback survive, and nothing is published. Approve a fresh share and open the resulting post in another client. It shows the public episode link and “Start at 18:42.” Check both an episode discovered on Nostr and one added by public RSS. Never include private feed credentials in a post.
- Paste a public feed that cannot be read. The listener can see which feed failed, retry it, and play the previously queued episodes in their original order.
- Play a long episode on both target phones, lock for 30 minutes, pause and resume with system controls, then reopen Podcast and resume within five seconds of the saved position. A user pause during an interruption takes precedence over automatic resumption.
- Search a supplied timed transcript for a phrase and hear the matching passage. On an episode without a transcript, short rewind still lets the listener repeat what they heard. Check that selecting 1.5× audibly changes the pace and that a sleep timer stops playback and preserves position.

## Host evidence

Hypergolic v0.6.0 is the target shell. Its development candidate decoded an 87-minute MP3 and a 77-minute M4A on Android and iPhone after seeking past one hour. End-to-end listening through screen lock and recovery of the position in Podcast still need a built guest. Design must verify how the target shell can resolve a pasted public RSS feed into episodes. [Candidate media behavior](https://github.com/nostrocket/hypergolic/blob/f8caa542/docs/media-playback.md)

## Handoff

Offline listening depends on the shell retaining the complete audio and making it playable again after reopening without a network connection. The target candidate's documented progressive playback covers streaming. Durable downloads remain a dependency for design and verification.

Design must also establish how the shell enforces Wi-Fi-only transfers when connectivity changes.

The design uses the Two Horizons and Coast Journal appearances, a field-recording episode study and a microphone launcher mark. Matt confirmed the product scope. The screen studies and visual direction are Studio’s design recommendation. The [build handoff](design.md) documents the public link strategy, host support and acceptance checks.

### Show search

A listener can enter “no solution”, open the No Solutions publisher and play “30: Napplets w/ Sandwich” without following the show first. Search uses the shell's Outbox permission. The search relay receives the submitted term. Show selection reads the publisher's episodes, including titled audio notes.
