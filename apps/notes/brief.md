# Notes

**Status** — Clarifying

## First release

The primary reader is someone who already follows people on Nostr. They open Notes to catch up on what those people have posted.

## Decisions

On 10 December 2026, Matt chose “catch up with people you follow” as the most important job for the first release. The scope of discovery, composing and replying is still open.

When a reader reopens Notes, restore the passage they left. If newer notes have arrived, show a tappable cue with the number of new notes. Tapping the cue takes the reader to the oldest of those new notes.

For the first release, a reply appears in Following and counts toward new notes only when the reader follows both the person replying and the author of the note they directly answered.

A repost from someone the reader follows can bring a note from another author into Following. Show who reposted it above the note and keep the original author visible.

When two followed people repost the same previously unseen note before the reader returns, group their names above a single entry. Count that note once.

## Research input

Primal’s new-post cue shows one way to let a reader know more notes are available while they finish the current one. Readers of X and Bluesky described losing their place after reopening or refreshing a feed.

## Acceptance examples

A reader closes Notes halfway through a long post. Twenty newer notes from people they follow arrive. When they reopen Notes, the sentence they were reading is still visible and a tappable **20 new notes** cue is present. They can finish the passage without scrolling back to find it.

In that same case, the new notes arrived a minute apart from 09:01 through 09:20. When the reader taps **20 new notes**, Notes takes them to the 09:01 note.

The reader follows Maya and Jules. Lee is outside their follow list. While the reader is away, Maya replies to Jules, Maya replies to Lee, and Lee replies to Maya. Of those three replies, only Maya’s reply to Jules appears in Following. The new-notes count increases by one.

In a fresh session, Maya reposts a previously unseen standalone note by Lee. The new-notes count increases by one. Following shows **Maya reposted** above the note, with Lee identified as its author.

If Jules also reposts Lee’s note before the reader returns, Following shows Lee’s note once with **Maya and Jules reposted** above it. The new-notes count still increases by one in total.

## Next interview question

When the reader opens Lee’s note from Following, should they be able to send Lee a public reply from the thread in the first release?
