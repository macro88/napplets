# Activity · Design review

**Approved for Build · 12 December 2026** · [Confirmed brief](../brief.md) · [Build handoff](../build-spec.md)

These are static studies with fictional content. The frame starts at the guest’s first control. The shell supplies the app name, account controls and signing review.

## Two questions and forty reactions

![Conversations with two questions, a restored public reply to Maya, and All with separate reactions and reposts in Coast Journal.](coast-journal.png)

![The same three 390 by 860 phone frames in Two Horizons.](two-horizons.png)

Read left to right. A reader asks about the reflections in Mira’s tide pool photograph. A second reader spots a broken link. Both questions are visible before the first scroll. The first source preview has the photograph. The next row points back to the same article with one quiet text line. The **New** label and the verb tell the reader why each row is here.

**Reply** keeps the reader inside Activity. The larger image and article title confirm which work Maya meant. The reply box sits under her actual words. The author and public audience remain beside Send. **Open thread** opens the chosen compatible reader after shell review. It never carries the private draft.

**All** groups reactions and reposts separately. Three people appear in the expanded preview. The full list preserves who reacted, how and when. Maya is read across views. Lee is still new in this example because the reader opened Maya immediately, before Lee’s row qualified as viewed. The five pending replies are outside the current passage. Their arrival never moves either question.

## Audience, confirmation and the quieter signals

![Everyone, Following and Wider Network in a bottom sheet, Mira’s published reply and an earlier section of All with a zap, follower and indirect reply.](return.png)

The audience control says who appears in Conversations. It never controls who can read a public reply. The middle frame is the outcome after acceptance. The right frame is another sample of All with a validated zap message, an observed follow with no start date, and a reply addressed to Maya. Times on activity rows indicate observed activity where the occurrence time is unknown.

## Three interruptions

![Failed refresh with replies intact, missing reader with an editable draft, and unconfirmed delivery without a second Send button.](recovery.png)

A failed refresh leaves the questions readable. A missing handler leaves the editor usable. After signing, an uncertain send replaces the composer with the submitted text and status. The retry sentence illustrates a shell that guarantees redelivery. Omit that sentence unless the contract covers this exact send. A confirmed refusal before signing returns to the draft. Do not put a second Send button on an unresolved publication.

## Less space and more space

![A 320 pixel layout using initials without remote imagery and a 930 pixel split layout with the selected row and reply side by side.](adaptive.png)

The left frame assumes no image access. On the right, the selected row anchors a dedicated exchange pane. Its highlight differs from the small New marker. Only time spent in the active reading pane counts toward marking an item read. See the [size and access rules](../build-spec.md#layout-and-input) for tighter frames and larger type.

## Why these choices

- [Amethyst readers](https://github.com/vitorpamplona/amethyst/issues/879) described losing off-screen items after opening their inbox. The cue, visible New labels and scoped read action address cases 03–05.
- [A Bluesky reader](https://github.com/bluesky-social/social-app/issues/642) described direct and indirect replies blending together. Activity names the immediate recipient and keeps discussion between others in All. Cases 01, 02 and 10 check the distinction.
- [Mastodon feedback](https://github.com/mastodon/mastodon/issues/32610) cautions that summaries can hide people. Expandable rows and individual times address case 11. Test whether readers can still find a specific reposter.
- [Profile](../../profile/design/mobile-profile-v1.png), [Notes](../../notes/design/following-thread.png) and [Discover](../../discovery/artwork/directory.png) inform type, spacing, rounded portraits and the separation between article photography and controls.

## Family icon and Discover

![Profile, Discover, Notes, People and Activity at 64 pixels, followed by the bell at 16, 24, 32, 48 and 64 pixels on charcoal and paper and two circular crops.](family-preview.png)

The [bell master](activity-icon.png) is a 1,254 px square opaque RGB PNG. The single orange silhouette leaves a small gap above its clapper. It stays recognisable at 24 and 48 px on both surfaces and within round masks. The gap becomes faint at 16 px. No badge is baked into the artwork. The bell represents the inbox. First release has no device push.

**Proposed listing copy** — Find and answer public replies across Nostr. Catch up on mentions, quotes, reactions, reposts, follows and zaps.

See the [working guest capture](../artwork/conversations.png). Suggested alt text — Two readers ask about a tide pool article while five new replies wait above. Test Discover feed and detail cropping and a missing image before any release. None of these studies is publication media.

**Artwork provenance.** Original static layouts typeset in Chromium at 2×. Screen illustrations use bounded views of the project’s generated [Notes study](../../notes/design/following-thread.png) and [People coastal study](https://github.com/macro88/napplets/blob/320bb19474926020c9502fb4693dc5c46fba4dd8/apps/people/design/coast-journal.png). Portraits are fictional and names are illustrative. The comparison uses the project artwork for [Profile](../../profile/artwork/profile.webp), [Discover](../../discovery/artwork/discover.webp), [Notes](../../notes/artwork/notes.webp) and [People](https://github.com/macro88/napplets/blob/46d1f54700992d43f98fba3df1cd692d8afff28f/apps/people/artwork/people.png). No peer asset is a runtime dependency. The Activity icon was generated for this study with OpenAI image generation. The brief was an upright, solid orange notification bell with a separate clapper, centred on a full square of warm charcoal, flat geometry and no text, motion lines, badges or frame.
