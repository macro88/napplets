# People

**Ready for design · 12 December 2026**
The author confirmed the full first-release scope and acceptance examples after the Studio interview. The [design proposal](design/README.md) awaits visual approval. This directory contains design material only.

## First release

Choose who belongs in your feed, organise relationships privately and recover from accidental changes. Someone new can sample a community before following three people. An established user can find a particular person among 5,000, see what has changed and restore only the missing people they want back.

## Decisions

- **Following opens first.** Discovery and Groups are peers. Include followers, shared connections and mutual follows with honest coverage. An incomplete read must never turn into an empty account.
- **Six discovery paths.** Search names, NIP-05, npub or nprofile. Browse curated packs. Explain suggestions through observed shared connections. Explore interests. Browse another person's observed relationships. Accept QR input when the shell offers a compatible route.
- **Quick profiles.** Show available portrait, banner, name, NIP-05, bio, site, counts, shared connections, recent posts and visible memberships. Inspect the public key independently of names. Follow or place someone in a group. Offer full profile, messaging, zap, share, mute and report only on supported paths. The shell selects compatible handlers.
- **Organisation.** People can belong to multiple groups without being followed. Default to private. Offer explicit public lists and shareable packs. Preview posts from members of all three. Seek consent for every private feed handoff, naming the recipient and sharing only necessary public keys. Group names and private fields stay behind.
- **Pack membership.** Follow individuals or a chosen subset. Offer a one-time decision or subscription to changes. Present additions and removals separately. No automatic follow or unfollow.
- **Following Review.** Review observed inactivity over 3, 6 or 12 months, missing profiles, possible migrations, possible impersonation or duplication, apparent non-reciprocity and muted follows. Explain evidence gaps. Select multiple rows, inspect and confirm. No automatic clean-up.
- **Private address book.** Search private nicknames, notes, phone, email, messaging handles, city or country, date met and favourites. Allow explicit one-contact import, linking and export when supported. No address-book harvesting or automatic matching. Use encrypted sync where supported, otherwise label account-scoped local data “On this device only”.
- **Recovery.** Snapshot verified changes. Compare lists and restore only selected missing keys, preserving newer follows. Keep rolling history for 30 days, monthly snapshots for 12 months and user-designated permanent copies. Offer encrypted portable backups and manual import/export, category controls for history, private groups, favourites, subscriptions, private contact details and preferences. Sensitive contact data requires explicit opt-in before leaving the device.
- **Identity.** The shell owns switching and signing. Keep navigation, search, history, backups and personal data separate. A deliberate copy of selected contacts or groups between identities requires a conforming shell operation. No cross-account reads or automatic sharing.
- **Scale and distribution.** Full functionality through 5,000 follows is a production gate. Target progressive loading through 10,000 and graceful degradation beyond it. Shell defaults can be raised. Test them separately from relay restrictions. Aim for identical reviewed bytes on bundled and independently opened routes, with equal permissions. A constrained alpha would need separate authorisation.

## Evidence and acceptance

The [Studio research method](../../.agents/skills/napplet-research/SKILL.md) informed People benchmark v0.2. The research packet, source atlas and reader trial plan are retained in project knowledge. [Bluesky readers](https://github.com/bluesky-social/social-app/issues/5970) wanted to sample before following. [Mastodon's relationship filters](https://docs.joinmastodon.org/user/contacts/) inform Following Review. A [Nostur recovery report](https://apps.apple.com/us/app/nostur-nostr-client/id1672780508) motivates selective restoration. These examples do not establish prevalence.

| Checks | Starting point and action | What must happen |
| --- | --- | --- |
| P1, P2 | Four members of a 24-person pack are followed, ten existing follows are outside it. Inspect posts and choose three new people. | Review shows exactly three additions. Verify 17 keys, then undo one. A second reader sees the original 14 plus two. A refused profile handoff keeps the same row and choices. |
| P1, P4 | A subscribed pack gains ten members and loses five. Accept two additions. | Nothing changes before approval. Only the two selected keys are added. A revised edition requires review again. |
| P3, P4 | An incomplete read returns 23 of 1,500 follows. Later a verified newer list shows removals and additions. | Keep the prior snapshot during incomplete reads. Restore two selected missing keys only. Newer additions survive. Declining a bulk removal changes nothing. |
| P3, P8 | Find, review, remove and restore at 5,000 follows with hints and petnames. | Independently verify every retained tag and content byte. No truncation, including during quota or relay failures. A safe refusal fails the capacity test. |
| P5, P6 | Add an unfollowed author to two private groups. Open a private feed twice and decline the second handoff. | Both groups include the person. Following is unchanged. Only the first handoff receives keys. No names or notes leave. An unsupported handoff retains the preview. |
| P6, P7 | Link one phone contact. Switch identities during a lookup and pending review, then return. | Private search, location in the list and history belong to the original account. No late action crosses accounts. A refused export leaves the phone contact untouched. A permitted copy transfers only selected fields. |
| P4, P6 | Advance the clock across retention boundaries and restore an encrypted export on a second device. | Enforce all three retention rules. Excluded sensitive fields are absent until opted in. Cancel at comparison and verify no change. |

## Visual direction and handoff

Review [three studies and the two-person icon](design/README.md). The proposal pairs Two Horizons with Coast Journal. Photographs and people are synthetic examples. A future listing should show the actual selective-follow screen, separately captured from a verified build. The [build specification](design/spec.md) records required capabilities, fallbacks and unanswered contract questions. No design selection, device result, release or protocol conformance is claimed.
