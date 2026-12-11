# Notes · Design handoff

**10 December 2026.** Matt confirmed the [first-release brief and acceptance examples](brief.md). This is the proposed design for that scope. The [phone study](design/following-thread.png) shows Following and a restored reply draft using fictional posts and original generated imagery.

## Reading and responding

**Following.** The first row contains the current view, Bookmarks and **New note**. Reserve a shallow band for the new-notes cue so its appearance cannot push a sentence down the screen. The note itself gets the space. Show repost credit once, then the original author's portrait, name, time, text and any image. Put Reply, Repost, React and Bookmark beneath the content. A portrait or image failure leaves the author and text readable.

Persist a reading anchor per account and view with the original note ID, the visible text position and its offset within the reading area. Reflow after resizing, font enlargement or image arrival should keep that passage visible. Restore a bounded slice around the anchor first, then fetch around it. If the note is unavailable, show the closest retained neighbour and explain that the original is unavailable. Back from a thread or composer restores the same anchor and focus.

Keep new eligible notes pending until the reader taps the cue. Deduplicate by original ID across subscriptions, pages, standalone appearances and reposts. Use the time a note first qualified for Following to order catch-up, including an older note newly surfaced by a repost. Use event ID to break ties. Freeze the pending batch on tap and land on its oldest item. Later arrivals can raise a fresh cue. Check the research rubric’s one-action catch-up task against Matt’s chosen **oldest new note** destination.

**Thread and writing.** A reply names the person it answers. Show the immediate parent above the selected reply, give deeper threads a route to the root, and keep the selected branch in place if a missing parent arrives late. On compact screens, opening **Reply** places the editable draft directly beneath the target note. Keep the target and input reachable when the keyboard opens. **New note** opens a standalone public text composer from Following. The shell presents signing review. Canceling returns to the exact draft. The review target is the original note even when a repost led the reader there.

**Reactions.** Tap the heart for the standard like. Long press opens the emoji picker and consumes the tap. Keyboard and assistive-technology users can choose **More reactions** from the note actions. Selecting 🔥 sends only 🔥. Dismissing the picker returns focus to React. A refused signing request leaves the previous state visible.

**Bookmarks.** The toolbar bookmark opens the active account’s saved notes. Distinguish **Loading bookmarks**, a successfully loaded empty list, and **Private bookmarks unavailable in this shell**. The last state must not imply that the reader has lost their saves. Add and remove through a private account mutation. Preserve other clients’ entries and their visibility. Re-read after a conflict. Mark a bookmark as synced only when the host confirms the mutation. Verify on a second device with a fresh local store.

**Find people.** Show the approved empty-state copy and action only after establishing the account has zero follows. Featured packs come first from a Studio-selected set of public pack coordinates. Resolve each pack and its current membership through the shell. **Browse more packs** uses authorless kind 39089 queries on the reader’s configured relay connections. Deduplicate packs by author and identifier. Preview the curator, members and distinct member count before following. **Follow all N** adds missing members, preserves prior follows and reports any partial completion before a retry. When a pack changes during review, refresh its count and membership before submitting new work.

## Build spec

```yaml
nappletType: notes
purpose: Catch up with people you follow and return to the passage you left.
topics: [nostr, notes, following]
requires: [identity, outbox, storage]
optional: [common, lists, relay, resource, theme]
SDK baseline: "@napplet/sdk 0.39.0, @napplet/nap 0.45.0, @napplet/vite-plugin 0.18.0"
SDK helpers:
  identity: [getPublicKey, onChanged, getFollows]
  outbox: [query, subscribe, getEvent, publish]
  storage: [getItem, setItem, removeItem]
  common: [encodeNip19, decodeNip19, follow, unfollow, react]
  lists: [supported, add, remove]
  resource: [bytes]
  theme: [themeGet, themeOnChanged]
data flow: "Verified events → eligible original note IDs → reading anchor, pending batch and thread. Account drafts → shell review → publication outcome."
relay escape hatches: none
config schema: none
interop: "Internal feed, thread, composer, bookmark and pack navigation. Shell owns signing."
density: "Compact controls and 16–18 px reading text at phone size, scalable with the reader’s font settings."
tiers: "Tiny single note; compact single pane; regular wider measure; wide feed and detail side by side; short height scrolls the entire active pane."
minimum size: none
theme: "Optional shell palette across the full surface. Light paper #F8F5EF, ink #24221F, rust #AA4708. Dark charcoal #211F1D, ivory #F6F1E7, orange #F5A04B."
states: "Loading follows; confirmed empty with Find people; offline or partial with retained notes and Retry; signed out with public notes and an account prompt when replying."
```

**Authority and fallbacks.** Ship one self-contained HTML artifact. The shell owns identity, relay connections, signatures, approvals, encryption and persistent storage. Image, audio and video bytes use Resource. Playback begins on request and stops when the reader leaves the view. No raw network, browser storage or signer keys in the guest. Identity, Outbox and Storage are required to deliver the core reading journey. A missing Common or Lists integration leaves reading usable and gives an explanation at the affected action. Full v1 acceptance still requires follows, reactions and private bookmarks on the target shell. Missing Resource uses initials and text. Missing Theme uses the local palette. References are the [pinned authoring guidance](../../studio/upstream/napplet-web/README.md), [NAP-COMMON](https://github.com/napplet/naps/pull/67), [NAP-LISTS](https://github.com/napplet/naps/pull/68) and [NAP-OUTBOX](https://github.com/napplet/naps/pull/32).

**Feed data.** Read the active account and follow set. Query kinds 1 and 6 for followed authors in bounded batches, then subscribe and reconcile overlapping history by event ID. Resolve a repost to its verified original. For a reply, resolve the direct parent’s author before including it in Following or its new-notes count. A missing parent stays unresolved; it does not establish an eligible relationship. Threads load available replies irrespective of follow membership. Preserve branch selection during backfill. Keep separate states for an incomplete relay response and a verified empty result. [NIP-10 threads](https://github.com/nostr-protocol/nips/blob/master/10.md) · [NIP-18 reposts](https://github.com/nostr-protocol/nips/blob/master/18.md)

**Writes and local state.** Publish an unsigned kind 1 template through Outbox for a new note or reply. A reply carries the root, direct parent and author references. Request the original author’s inbox for a directed reply. A kind 6 repost includes the original ID and its observed source relay in the e-tag, and the original author in the p-tag. A protected original has empty repost content. If Outbox cannot supply a usable observation for the original, Notes leaves the repost unsent. [Pinned NIP-18](https://github.com/nostr-protocol/nips/blob/97d3531c44bf2e0869855fc95f6421da75016372/18.md) Common owns follows and kind 7 reactions. For packs, deduplicate targets and respect Hypergolic’s limit of 16 follow targets per request. If multiple approvals are needed, show progress and resume with the remaining members. Scope storage keys by account, view and original target. Save draft text on edit, serialize updates, and clear only the successfully submitted draft revision. Discard late callbacks from a previous account. Bound disposable feed/media cache before evicting any unsent work. [NIP-25 reactions](https://github.com/nostr-protocol/nips/blob/master/25.md) · [Hypergolic Common limits](https://github.com/nostrocket/hypergolic/blob/v0.4.0/src/common/common-contract.ts)

## Two shell dependencies for full v1

| Promise | Verified gap in the reviewed Hypergolic checkout | Acceptance on the target shell |
| --- | --- | --- |
| Private bookmarks that sync across devices | The SDK can request a private event entry in list kind 10003 through Lists. Hypergolic’s Lists implementation currently handles public napplet recommendations. Its bookmark read projects public tags. Add owner-authorized private reads and private list mutations, preserving existing entries and merging against the latest list. [List handler](https://github.com/nostrocket/hypergolic/blob/v0.4.0/src/lists/napplet-recommendations.ts) · [Identity projection](https://github.com/nostrocket/hypergolic/blob/v0.4.0/src/identity/identity-projection.ts) · [NIP-51 lists](https://github.com/nostr-protocol/nips/blob/master/51.md) | Save Lee’s note on phone A. The same account on phone B can open it after sync. Another account and a relay observer cannot identify the saved note from the bookmark event. A shell that lacks private support sends no public fallback. |
| Automatic retry of the exact signed reply | Hypergolic freezes the signed event for the approved fanout. An unknown result currently returns an error without the signed event ID, and a retry requires new review. The shell needs a durable, account-bound pending send and an observable outcome through a portable contract. Keep the original signed bytes and approved destinations inside the shell. The guest must never resubmit an unsigned template as a retry. [Publication policy](https://github.com/nostrocket/hypergolic/blob/v0.4.0/docs/outbox-routing.md#review-publication-and-receipts) · [Receipt mapping](https://github.com/nostrocket/hypergolic/blob/v0.4.0/src/outbox/publication-receipt.ts) | Drop the acknowledgement after the relay accepts Lee’s reply. Show **Delivery unconfirmed**. After reconnect, the shell reuses the same ID and approved destinations. One acknowledgement clears the status, Lee sees one reply, and the author signs once. A declined or revoked approval never starts a retry. |

On the Hypergolic v0.6 API pins, Notes retains an unconfirmed draft and blocks duplicate submission. Private bookmark writes require advertised support, and the guest can list only its account-scoped, device-local record of confirmed saves. Cross-device private reads and observable redelivery remain acceptance targets.

## Layout and verification

- **Below 240 px** show one readable note at a time. Wrap controls or group secondary actions in a labelled menu. At **240–479 px** use a single pane with explicit Back. At **480–899 px** keep one pane and add room for text, media and branch context. At **900 px and above** keep Following visible beside the selected thread, composer or pack. Short heights and large text use normal vertical scrolling so the keyboard cannot cover Send.
- Give controls distinct accessible names such as “Bookmark Lee’s note” and a 44 px touch target on phones. Keep focus on the current sentence as notes arrive. Announce the new count once per batch. Restore focus to the originating note on Back. Exercise text enlargement, keyboard, VoiceOver and TalkBack in light and dark appearances.
- The proposed listing icon subject is two offset paper notes with one folded corner. The first Discover screenshot should show a **working** Following feed with the new-notes cue and repost attribution. Use a second capture for reply recovery. The design study is review material. At Build, select the Studio featured pack coordinates and capture the actual guest.
- Run the [brief’s acceptance examples](brief.md#acceptance-examples) on iOS and Android, including close/reopen halfway through a note, a delayed parent, interrupted signing, account switch, private sync and lost acknowledgement. Exercise more than one page of new notes, simultaneous arrivals with equal timestamps, and a failed image request. Use the internal Notes research rubric to score the working build and compare reading continuity, thread comprehension and draft recovery under equivalent conditions.
