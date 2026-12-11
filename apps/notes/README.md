# Notes

Open Following with your Nostr account. Tap a note to read the conversation or reply, and tap the new-notes cue to continue from the oldest new arrival. **Find people** offers Studio’s featured Photography and Napplet Developers packs plus packs from your connected relays. Featured packs stay available while you browse. If a relay fails, use **Retry relay packs** to try that search again. For a large pack, Notes shows how many people you follow after each approval. If you stop partway, **Follow remaining** continues with the missing members. Tap the heart to like or hold it to choose an emoji.

Use Back to return from a profile, image or thread root to the note you opened it from. Replies you have already loaded appear while Notes checks the relays. If a read fails, tap **Retry** to load the rest of the branch and keep your draft. From a pack you can read a member’s recent notes, follow them or undo a follow. Public notes can be read while signed out on shells that allow public Outbox reads. Visitors can open a note by event ID, or by its Nostr address on shells with Common. Audio and video use shell-provided Resource bytes and play on request. Closing the view stops playback.

Notes uses Identity, Outbox and account-scoped Storage. Common enables follows and reactions. Resource loads images and Theme supplies shell colours. Reposts include the relay where the shell observed the original. If the shell cannot supply a usable relay, Notes keeps the repost unsent. Protected originals are referenced with empty repost content.

The Bookmarks view shows confirmed saves from this device for the current account. Notes requests private kind 10003 entries only when the shell advertises them. Otherwise it shows **Private bookmarks unavailable in this shell**. The pinned API has no cross-device private bookmark read.

Notes saves draft edits in order for each account. If the shell temporarily refuses a save, Notes tries the pending edit again when you leave or return to the app.

If a post or reply may have reached a relay, Notes shows **Delivery unconfirmed**, keeps the draft and blocks another submission of it. The pinned Outbox API has no subsequent delivery receipt. Reopening Notes or reconnecting keeps the same draft and status.

From the workspace run `pnpm --dir apps/notes verify` and `pnpm guests:verify`. The guest artifact is `apps/notes/dist/index.html`. The gallery runs this artifact with an isolated sample account. Its simulated actions do not reach relays. The [brief](brief.md) and [design handoff](build-spec.md) describe the intended behavior and host dependencies.

Browser checks exercise the built HTML in Chromium and WebKit. They measure the position of the same sentence when the arrival cue appears at enlarged text sizes, after reopening a short window and after 105 arrivals across two relay pages. The signed-out and successful Outbox examples use [pinned trace excerpts](tests/model-traces.json) from the [executable NAP model](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification/tree/7fa21cd5bb54e4772879aeef08b0905d561c9016). The model covers host message authority. The browser fixtures test the reader’s visible response.
