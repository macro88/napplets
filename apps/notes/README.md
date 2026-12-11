# Notes

Open Following with your Nostr account. Tap a note to read the conversation or reply, and tap the new-notes cue to continue from the oldest new arrival. **Find people** offers Studio’s featured Photography and Napplet Developers packs plus packs from your connected relays. Tap the heart to like or hold it to choose an emoji.

Use Back to return from a profile, image or thread root to the note you opened it from. From a pack you can read a member’s recent notes, follow them or undo a follow. Public notes can be read while signed out on shells that allow public Outbox reads. Visitors can open a note by event ID, or by its Nostr address on shells with Common. Audio and video use shell-provided Resource bytes and play on request. Closing the view stops playback.

Notes uses Identity, Outbox and account-scoped Storage. Common enables follows and reactions. Private bookmarks require Lists support for private kind 10003 entries and an owner-authorized bookmark read. Resource loads images and Theme supplies shell colours. Limited shells keep the reader usable and report unavailable actions. A shell advertising private kind 10003 writes can save and remove a private entry. Notes labels its device-local view of those confirmed saves. A fresh device can read the synced list when the shell supports owner-authorized private reads.

An uncertain reply retains its draft and blocks another submission. Finding the reply on an unrelated relay cannot confirm delivery to the requested inboxes. Automatic retry and the subsequent delivery receipt require shell support.

From the workspace run `pnpm --dir apps/notes verify` and `pnpm guests:verify`. The guest artifact is `apps/notes/dist/index.html`. The gallery runs this artifact with an isolated sample account. Its simulated actions do not reach relays. The [brief](brief.md) and [design handoff](build-spec.md) describe the intended behavior and host dependencies.

Browser checks exercise the actual built HTML in Chromium and WebKit. They include returning to the same line after 105 arrivals across two relay pages. The signed-out and successful Outbox examples use [pinned trace excerpts](tests/model-traces.json) from the [executable NAP model](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification/tree/7fa21cd5bb54e4772879aeef08b0905d561c9016). The model covers host message authority. The browser fixtures test the reader’s visible response.

On a shell advertising the private bookmark read selector, Notes loads the account's saved event IDs after the owner approves access. Lists and optional Relay access enable bookmark changes on Hypergolic. On shells with durable Outbox delivery, Notes persists a delivery ID before the first submission. It follows the host’s receipt for the same signed event and keeps an uncertain reply from being submitted twice. The browser suite exercises both flows with controlled host responses.
