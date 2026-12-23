# Activity · First release

**Visual direction approved for Build · 12 December 2026.** The author confirmed the first-release recap, limits and recovery behaviour after the Studio interview. The author approved the [visual studies and bell](design/README.md) for Build. [Build handoff](build-spec.md) lists technical gaps. See the [working guest and verification scope](README.md).

## The promise

I post an article. Two readers ask questions and forty people react. I can find both questions, answer one in context, and return to the other without losing it. Activity covers public Nostr conversations from any compatible client. I can replace the reader or use the quick reply on its own.

## Decisions and acceptance examples

These examples map to the eight dimensions of the Activity research benchmark v0.2. The examples below are sufficient to exercise the product decisions independently of the internal scorecard. All people and posts in the studies are fictional.

| Case | What a reader can observe | Checks |
| --- | --- | --- |
| 01 · First view | Open on **Conversations** with **Everyone** selected by default. Maya’s question and Lee’s request for a working link both appear. Forty reactions do not bury them. **All** is one tap away. | 1A–C |
| 02 · Quotes | Jo quotes my note without mentioning me. Both views show the quotation as a quote, with the original identifiable. | 3A |
| 03 · Read on view | Pause to read three of fifteen replies. The twelve off screen stay new after reopening. Opening a list alone clears nothing. | 2A, 2D |
| 04 · Mark all | With twelve unread replies and forty unread reactions, mark all conversations read. The replies are read in both views. The forty reactions remain unread. Mark all in All and both counts clear without removing any items. | 2C, 4D |
| 05 · New arrivals | Five replies arrive from 09:01 through 09:05. The sentence under my eyes stays still. Tap **5 new replies** and land on the 09:01 reply. A previously unseen delayed reply still appears once. | 5B, 8C |
| 06 · Two ways to answer | Read the parent, then reply here. Alternatively open the full discussion in my chosen compatible reader at the exact question. Declining or losing the handoff leaves the inline exchange and my place intact. | 7A–B, 7D |
| 07 · Cancel | Cancel signing a two-line reply, close, then return. The same account recovers the editable draft with punctuation and line break intact under that question. Another account or another question sees none of it. Nothing is sent. | 2D, 6A |
| 08 · Lost acknowledgement | A relay accepts my signed reply, then connectivity drops before confirmation. I see **Delivery unconfirmed**. Reconnect and retry the same signed event with no new signing prompt. On confirmed acceptance clear the warning. The thread shows one reply. | 5A |
| 09 · Supported content | Repeat the inline reply under a short note, a long-form article and a video. Verify the same account, correct root and exact parent from an independent reader in each case. | 3B, 7B |
| 10 · Indirect replies | Jo answers Maya on my article. Only All lists that reply unless it also explicitly mentions me or quotes my work. An inherited participant tag alone is insufficient. | 1C, 3A–B |
| 11 · Groups | Forty people react and twelve repost. All shows two expandable summaries for that post, with actors, individual reactions and times. Actions on another post stay separate. Duplicate relay copies add nothing. | 4A–C |
| 12 · Followers | Observe eighty followers on first use without generating eighty alerts. Later show a newly observed relationship without inventing a date. Distinguish an actual addition between observed lists. An unrelated edit generates no repeat. | 3C |
| 13 · Zaps | A validated 1,000 sat receipt shows the amount, identifiable sender, message and associated content where available. Preserve anonymity. Invalid or unverifiable receipts appear nowhere and affect no counts. No payment settlement claim. | 3D |
| 14 · Zap messages | A validated zap with a public message appears in both views. One without a message appears only in All. | 3D, 4C |
| 15 · Audience | I can find a stranger’s direct question by default, narrow Conversations to Following, then return to Everyone without following the stranger. | 1B |
| 16 · Wider Network | I follow Maya, Maya follows Jo, Jo follows Lee. With no other connections or exclusions, Following includes Maya, Wider Network includes Maya and Jo, and Everyone includes all three. | 1B |
| 17 · Private exchange | A private message changes no view, count or preview. Activity never requests private conversations or notifications. A subsequent public reply reveals no link to the private exchange. | 6C |

**Failures and limits.** Retain loaded rows and position on refresh failure and offer Retry. A missing parent leaves the child readable. Keep drafts and read state local and account-specific. Defer individual Mark unread, cross-device sync and device push. No shell privilege, hardcoded peer, wallet management or general notification aggregation.

**Shared design.** Activity uses the [family kit](../../packages/family-kit/README.md) for both appearances, buttons, tabs, avatars, attachment previews and the editor. The full article title is the only serif heading. **Send reply** is the only filled action. A shell theme can change while a draft stays open.

**Approved visual direction.** Two Horizons and Coast Journal, warm orange bell, a coastal photography story with fictional authors. Proposed listing capture after development is the working Conversations view with two public questions, a source preview and the new-replies cue. Release approval remains separate.
