# Notes

**Status** — In Build. Matt confirmed the first-release recap on 10 December 2026 and approved the phone layout on 11 December 2026.

## First release

The primary reader is someone who already follows people on Nostr. They open Notes to catch up on what those people have posted. From Following, they can open a note and reply in its thread, or choose **New note** to start a public conversation of their own.

## Decisions

On 10 December 2026, Matt chose “catch up with people you follow” as the most important job for the first release. Public replies from a thread and standalone public text notes from Following are in scope.

When a signed-in reader follows nobody yet, Following shows “Posts from people you follow will appear here” and a **Find people** action. Readers can open an existing Nostr follow pack, follow an individual member, or use **Follow all** with the member count to follow everyone currently in the pack.

Find people presents **Featured packs**, chosen by Studio, first. Below that, **Browse more packs** lets the reader discover packs from their connected relays.

Canceling a reply’s signing request leaves the reply unpublished. When the writer closes Notes and later reopens the thread with the same account, restore the exact draft text with the note being answered visible above it.

Reply drafts belong to the account that wrote them. An account opening the same thread with no draft of its own sees an empty reply box. Switching back to the original account restores its draft beneath the note it answers.

After the reader signs a reply, if connectivity drops before a relay confirms acceptance, show **Delivery unconfirmed**. When connectivity returns, automatically retry the same signed event with its original event ID. The reader’s initial send authorizes this retry.

When a reader reopens Notes, restore the passage they left. If newer notes have arrived, show a tappable cue with the number of new notes. Tapping the cue takes the reader to the oldest of those new notes.

For the first release, a reply appears in Following and counts toward new notes only when the reader follows both the person replying and the author of the note they directly answered.

Opening a note’s thread shows all available public replies, including replies from people the reader does not follow. The follow rule still determines which replies enter Following and its new-notes count.

A repost from someone the reader follows can bring a note from another author into Following. Show who reposted it above the note and keep the original author visible.

When two followed people repost the same previously unseen note before the reader returns, group their names above a single entry. Count that note once.

On someone else’s note, offer **Repost**, **Bookmark** and **React** alongside **Reply**. Matt chose to drop **Zap** from the first release if sending one required shell work. Hypergolic currently meets that condition.

Tapping the heart on a note sends the standard Nostr like (`+`). Pressing and holding the heart opens an emoji picker. Choosing an emoji sends that reaction to the note.

Bookmarks are private to the reader’s Nostr account and sync across devices. Only the account owner can see which notes they saved. Matt requires this for the first release, including the shell work needed for private sync. If private sync is unavailable, Notes must never publish the bookmark as a public entry.

## Research input

Primal’s new-post cue shows one way to let a reader know more notes are available while they finish the current one. Readers of X and Bluesky described losing their place after reopening or refreshing a feed.

Damus puts its default reaction on tap and emoji selection on long press. NIP-25 distinguishes a standard like from a specific emoji reaction. [Damus reaction gestures](https://github.com/damus-io/damus/blob/4a94f666d7e159e380e10b4dbbb2967d1688709e/damus/Features/Actions/ActionBar/Views/EventActionBar.swift#L411-L459) · [NIP-25 reactions](https://github.com/nostr-protocol/nips/blob/master/25.md)

Nostr defines shareable starter packs as kind 39089 events listing the recommended profiles. These are the existing follow packs readers can open from **Find people**. [NIP-51 starter packs](https://github.com/nostr-protocol/nips/blob/master/51.md#sets)

NIP-51 defines account bookmarks as kind 10003 and supports entries encrypted for the account owner. Hypergolic’s current identity interface exposes public bookmark entries. Private bookmark sync needs shell support for reading and updating encrypted entries. [NIP-51 lists](https://github.com/nostr-protocol/nips/blob/master/51.md) · [Hypergolic capability profile](https://github.com/nostrocket/hypergolic/blob/v0.4.0/src/runtime/support-report.ts)

The NAP-VALUE draft covers shell-mediated zaps. Hypergolic v0.4.0 omits the `value` domain from its supported capabilities, as does the v0.5.0 development checkout reviewed on 10 December 2026. Sending a zap through Hypergolic would require shell payment support. [NAP-VALUE proposal](https://github.com/napplet/naps/pull/30) · [Hypergolic v0.4.0 capability list](https://github.com/nostrocket/hypergolic/blob/v0.4.0/src/runtime/capability-protocol.ts#L12)

## Acceptance examples

A signed-in reader opens Following after their follow list has loaded with zero people. They see **Posts from people you follow will appear here** and can select **Find people**.

Studio has featured a photography pack. A reader’s connected relay also carries a walking pack outside the Studio selection. On opening Find people, the reader sees the photography pack under **Featured packs** first and can reach the walking pack through **Browse more packs** below it.

The reader opens a pack of 12 people, including Maya. Choosing **Follow** beside Maya adds only Maya to their follows. In a separate run, choosing **Follow all 12** adds all 12 distinct members and preserves any existing follows.

A reader closes Notes halfway through a long post. Twenty newer notes from people they follow arrive. When they reopen Notes, the sentence they were reading is still visible and a tappable **20 new notes** cue is present. They can finish the passage without scrolling back to find it.

In that same case, the new notes arrived a minute apart from 09:01 through 09:20. When the reader taps **20 new notes**, Notes takes them to the 09:01 note.

The reader follows Maya and Jules. Lee is outside their follow list. While the reader is away, Maya replies to Jules, Maya replies to Lee, and Lee replies to Maya. Of those three replies, only Maya’s reply to Jules appears in Following. The new-notes count increases by one.

Maya reposts Lee’s note. Robin, whom the reader does not follow, replies to Lee. Once Robin’s reply is available, the reader can see it by opening Lee’s thread. That reply adds zero to the new-notes count in Following.

In a fresh session, Maya reposts a previously unseen standalone note by Lee. The new-notes count increases by one. Following shows **Maya reposted** above the note, with Lee identified as its author.

If Jules also reposts Lee’s note before the reader returns, Following shows Lee’s note once with **Maya and Jules reposted** above it. The new-notes count still increases by one in total.

When Maya reposts Lee’s note, the reader can reply to, repost, bookmark or react to Lee’s original note. The reader bookmarks it on their phone, then opens Notes on a second device signed in to the same Nostr account. After sync, the reader can find Lee’s note in their bookmarks and open the original without saving it again.

In that two-device example, an observer reading the bookmark event from the relay sees no readable reference to Lee’s note. Switching the phone to another account with no bookmarks shows an empty bookmark list. Switching back shows Lee’s note again.

In one run, the reader taps the heart under Lee’s note. After approval, a Nostr client reading the note receives one `+` reaction from that reader. In a fresh run, the reader holds the heart and chooses 🔥. The client receives exactly one reaction from the reader, containing 🔥. Dismissing the picker without making a choice sends nothing.

The reader opens Lee’s note from that grouped repost and writes “Which route did you take?” in the thread. After a successful send, the question appears as a public reply to Lee’s original note under the reader’s identity.

While reading Lee’s note in Following, the reader chooses **New note** and writes “I’m walking the ridge on Sunday.” After a successful send, it appears under their identity as the start of its own conversation. Their place in Following is preserved.

In a separate attempt, the reader types these two lines in reply to Lee:

```text
Which route did you take?
I’m planning a walk there on Sunday.
```

They cancel signing, close Notes, and reopen Lee’s thread with the same account. Lee’s original note is visible above the editable draft. Both lines, their punctuation and the line break are intact. No public reply has been sent.

With that two-line reply still unsent, the reader switches to a second account that has no draft for Lee’s note. Lee’s thread opens with an empty reply box. Switching back to the original account shows both lines exactly as written beneath Lee’s note.

The reader signs a reply to Lee. A relay accepts it, but the connection drops before its acknowledgement reaches Notes. Notes shows **Delivery unconfirmed**. On reconnect, the retry uses the same event ID without asking the reader to sign or send again. After acknowledgement, the unconfirmed status clears and Lee’s thread contains one copy of the reply.

## Design handoff

The [build spec](build-spec.md) maps these examples to screens and shell capabilities. The [phone study](design/following-thread.png) proposes the layout for Following and a restored reply draft. Matt approved the behavior and this visual treatment. The [guest README](README.md) records the working implementation and its limits.
