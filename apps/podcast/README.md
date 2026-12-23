# Podcast

Try an episode on Nostr, bring a public RSS feed, or resume the one you left. If you try another episode, open **Queue** and choose **Resume** to return to the one you left. Tap its title for full details. Choose **Edit** to reorder or remove episodes. A bookmark is private. **Share this moment** opens a separate preview of the exact public post and asks the shell for approval. [Playable Studio preview](https://macro88.github.io/napplets/podcast/)

Select Play beside **The harbour after dark** to hear an original 24-second harbour sound study. Tap **Bookmark**, try another episode, and open **Queue** to see where playback will return. To try RSS in the gallery, paste `https://fieldnotes.example/feed.xml`. The gallery contains three fictional shows, resets its library on reload, and declines public posting. A compatible shell supplies real events, public resources, scoped storage and the player.

![Podcast playing the harbour study](artwork/podcast-playing.png)

## Shell capabilities

| Capability | Listening behavior |
| --- | --- |
| MEDIA and STORAGE, required | A shell-owned finite player reports available controls, position and natural completion. One scoped library record persists the queue, return episode, progress, follows, private bookmarks and Wi-Fi preference. A storage refusal leaves the last saved plan available. |
| OUTBOX, optional | Read kind 54 episodes and kind 10154 show information. An unavailable relay leaves the saved library usable. A public timestamp post needs a reviewed kind 1 publication. Unconfirmed delivery disables retry on that draft. |
| IDENTITY, optional | Read the active public key and follows to show shares. Changing identity clears the previous results. |
| LINK, optional | Ask the shell to open a show’s public website. |
| RESOURCE, optional | Read approved podcast artwork, public RSS/Atom XML, chapter JSON, plain transcripts, SRT and WebVTT. Missing extras leave the episode playable. The guest sends no direct network requests. |
| THEME and KEYS, optional | Host colors and registered play/pause, rewind and bookmark actions. The standalone controls also support keyboard navigation and system light/dark appearance. |

## Podcast 0.3.0

Home offers the last unfinished episode, new episodes from shows you follow and a starter when available. The library upgrades in place on its next save. Completed episodes appear as Played. Use Search to find a show, or add a public feed in Explore. The player keeps chapters, timed transcripts and show notes together. Up next shows where playback will return before the rest of the queue.

The optional Shared tab shows resolved podcast references in recent public posts by people you follow. Listening and following stay private. A show or moment can be posted only after you review its public text and approve it in the shell.

### Starter selection blocks release

The release bundle is an empty placeholder. Until the publisher chooses and signs a set, the release build opens with Add RSS feed and recent episodes. The separate fixture build uses fictional data and must never be distributed. Run `pnpm starters check` from the repository root to verify the signed set before preparing a release. Rebuild and verify the guest after selection.

### Shell support

In Hypergolic v0.6.1, review a new audio source before playback. For compatible files, choose **Save offline** at approval. The speaker menu offers playback speed, a sleep timer and removal of saved audio. The player manages these files. Podcast cannot enumerate them or schedule Wi-Fi transfers through the standard interface. A transition to a new episode can require another approval.

Public RSS and Atom feeds use Resource. Use private import for membership feeds. Podcast can detect some credentials in URLs but cannot reliably distinguish every private link from a public one. [Shell behavior and development experiments](host-handoff.md)

## Verification

From the repository root, use its pinned Node and pnpm versions.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium webkit
pnpm --dir apps/podcast verify
pnpm guests:verify
pnpm guests:quality
pnpm gallery:build --use-built-guests
pnpm gallery:verify
```

The unsigned HTML is 120,830 bytes, SHA-256 `5f018c34632bfa04aa10ed8ebb07c7ad36c58fb76ccfdfaa2f32817e64209f5d`.

The production guest is one standalone `dist/index.html`. The build emits an unsigned kind 35129 manifest with identifier `podcast`, icon and two real screenshots. The Studio build retains these files together as `podcast-unsigned`. The source starts from the [upstream boilerplate](https://github.com/napplet/boilerplate/tree/cbbebe9bd56271277b054535c0a8d720a588f61d) and uses SDK 0.39.0.

- Chromium and WebKit exercise real sample audio, pause, mixed-source queue editing and reopen, returning to 20:00, saved and refused writes, public feed failure and recovery, publisher text, private bookmarks and public share review in a restricted frame. Four layouts range from 200 × 160 to 2400 × 1200.
- Long positions, delivery results, denial, native Play and session retirement use controlled host observations. The trace fixture draws on the pinned model's destroyed-session, storage-success and relay-acknowledged publication records. Model coverage ends at those protocol observations. [Model revision](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification/tree/7fa21cd5bb54e4772879aeef08b0905d561c9016) · [Artifact tests](tests/podcast.spec.ts)
- The share regressions inspect the unsigned kind 1 template handed to the shell. Recent and followed-show episodes carry a NIP-18 quote tag with the referenced event ID, its author and an available relay hint. Public RSS episodes with a shareable item GUID carry the NIP-73 identifier and type. Cancelling and bookmarking make zero publish calls. [NIP-18 quote reposts](https://github.com/nostr-protocol/nips/blob/97d3531c44bf2e0869855fc95f6421da75016372/18.md#quote-reposts)
- The regression suite includes queued RSS enclosure changes, title targets and saving or sharing while waiting for a resume seek. Only full journeys in Hypergolic count for product acceptance.
- Run unsigned conformance with `pnpm --dir apps/podcast test:conformance`. Signed checks require a release event.
- Device acceptance for startup, 30 minutes locked, native interruptions, continuous play, offline replay and accessibility is pending. This is an unsigned Studio preview. Release and bundling are separate milestones. [Brief](brief.md) · [Design](design.md) · [Native acceptance](host-handoff.md#first-phone-run)

Use **Search** on Home to find a publisher by show name. Submitting a name sends it and its version without spaces to the Nostr search relay at search.nos.today. Repeating the same search keeps existing matches visible during refresh. Open a result to load episodes through the publisher’s relay list. If those relays return a partial or empty listing, Podcast also checks the search relay for episodes from that same publisher. Podcast recognizes both podcast episode events and short notes with a title followed by a direct HTTPS audio link. Search requires Outbox access.
