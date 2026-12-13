# Podcast

Try an episode on Nostr, bring a public RSS feed, or resume the one you left. If you try another episode, open **Queue** and choose **Resume at** to return to the one you left. Tap its title for full details. Choose **Edit** to reorder or remove episodes. A bookmark is private. Share moment opens a separate preview of the exact public post and asks the shell for approval. [Playable Studio preview](https://macro88.github.io/napplets/podcast/)

Select **Play episode** to hear an original 24-second harbour sound study. Tap **Bookmark**, try another episode, and open **Queue** to see where playback will return. To try RSS in the gallery, paste `https://fieldnotes.example/feed.xml`. The gallery contains three fictional shows, resets its library on reload, and declines public posting. A compatible shell supplies real events, public resources, scoped storage and the player.

![Podcast playing the harbour study](artwork/podcast-playing.png)

## Shell capabilities

| Capability | Listening behavior |
| --- | --- |
| MEDIA and STORAGE, required | A shell-owned finite player reports available controls, position and natural completion. One scoped library record persists the queue, return episode, progress, follows, private bookmarks and Wi-Fi preference. A storage refusal leaves the last saved plan available. |
| OUTBOX, optional | Read kind 54 episodes and kind 10154 show information. An unavailable relay leaves the saved library usable. A public timestamp post needs a reviewed kind 1 publication. Unconfirmed delivery disables retry on that draft. |
| RESOURCE, optional | Read approved podcast artwork, public RSS/Atom XML, chapter JSON, plain transcripts, SRT and WebVTT. Missing extras leave the episode playable. The guest sends no direct network requests. |
| THEME and KEYS, optional | Host colors and registered play/pause, rewind and bookmark actions. The standalone controls also support keyboard navigation and system light/dark appearance. |

The first native Play on a new Hypergolic source requires listener approval. Offline audio, Wi-Fi transfers, automatic switching while locked, rate and native sleep timer await host integration. Ordinary RSS XML also needs an approved feed-reading path on Hypergolic. Download settings currently store only the listener's preference. The checked target, proposed contract and exact phone tests are in the [Hypergolic v0.6.0 handoff](host-handoff.md).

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

The unsigned HTML is 68,268 bytes, SHA-256 `d16b0edb2b9cceb42038d793d3f658adb8df3d57d397d12cd24f714ae7fc09c0`.

The production guest is one standalone `dist/index.html`. The build emits an unsigned kind 35129 manifest with identifier `podcast`, icon and two real screenshots. The Studio build retains these files together as `podcast-unsigned`. The source starts from the [upstream boilerplate](https://github.com/napplet/boilerplate/tree/cbbebe9bd56271277b054535c0a8d720a588f61d) and uses SDK 0.39.0.

- Chromium and WebKit exercise real sample audio, pause, mixed-source queue editing and reopen, returning to 20:00, saved and refused writes, public feed failure and recovery, publisher text, private bookmarks and public share review in a restricted frame. Four layouts range from 200 × 160 to 2400 × 1200.
- Long positions, delivery results, denial, native Play and session retirement use controlled host observations. The trace fixture draws on the pinned model's destroyed-session, storage-success and relay-acknowledged publication records. Model coverage ends at those protocol observations. [Model revision](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification/tree/7fa21cd5bb54e4772879aeef08b0905d561c9016) · [Artifact tests](tests/podcast.spec.ts)
- The share regressions inspect the unsigned kind 1 template handed to the shell. Recent and followed-show episodes carry a NIP-18 quote tag with the referenced event ID, its author and an available relay hint. Public RSS episodes with a shareable item GUID carry the NIP-73 identifier and type. Cancelling and bookmarking make zero publish calls. [NIP-18 quote reposts](https://github.com/nostr-protocol/nips/blob/97d3531c44bf2e0869855fc95f6421da75016372/18.md#quote-reposts)
- The regression suite includes queued RSS enclosure changes, title targets and saving or sharing while waiting for a resume seek. Only full journeys in Hypergolic count for product acceptance.
- Upstream unsigned-artifact conformance passed eight checks. Five signed-manifest checks and the clean-teardown measurement were skipped. The source scan reported three size advisories for the controller and screen rendering.
- Device acceptance for startup, 30 minutes locked, native interruptions, continuous play, offline replay and accessibility is pending. This is an unsigned Studio preview. Release and bundling are separate milestones. [Brief](brief.md) · [Design](design.md) · [Native acceptance](host-handoff.md#first-phone-run)

Use **Search** on Home to find a publisher by show name. Submitting a name sends it and its version without spaces to the Nostr search relay at search.nos.today. Repeating the same search keeps existing matches visible during refresh. Open a result to load episodes through the publisher’s relay list. If those relays return a partial or empty listing, Podcast also checks the search relay for episodes from that same publisher. Podcast recognizes both podcast episode events and short notes with a title followed by a direct HTTPS audio link. Search requires Outbox access.
