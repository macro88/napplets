# Shortwave

Open a neighbourhood to talk to the people sharing it. The room list follows your active shell account. A green dot and a count show which rooms have directly reachable peers. On Hypergolic, Nearby handles Bluetooth discovery, pairing and invitations. FIPS over Bluetooth is one transport the shell can use with Wi-Fi and cellular data off.

Type a message and tap **Send**. With nobody reachable, the message stays on this phone under **Waiting for a connection**. Reopening the napplet with the same account restores the queue. Sending resumes while the app is active and the original room is reachable, subject to the shell’s review. A confirmed handoff displays **Sent**. A refused or uncertain send offers **Retry** for the same event. Each retry retains its timestamp and tags.

Recent conversation history can come from the device or reachable peers that share a copy. Live updates start as soon as you open a room. Once any current history request finishes, the open conversation takes priority over room previews. If history is incomplete, tap **Reconnect** to try again. Leaving, connectivity, storage limits and sharing permissions affect what is available. People can forward messages outside the room. A peer acknowledgement establishes a handoff to a phone. The protocol provides neither a complete participant roster nor read receipts.

[Try the gallery demo](https://macro88.github.io/napplets/nearby-group-chat/) · [Product brief and acceptance examples](brief.md)

## Shell integration

| Domain | Use |
| --- | --- |
| Neighbor, required | List the neighbourhoods the active account carries and listen for changes. New room and Invite people appear when supported. |
| Identity, required | Identify the author and use the shell’s profile name when available. A short public key identifies authors without a display name. |
| Storage, required | Keep the original outgoing message per account and opaque room ID. Storage refusal keeps unsaved text in the composer. |
| Outbox, required | Subscribe to the open room and query recent kind 1 notes tagged `room-chat`. Publish exclusively to the selected room address with own-outbox routing disabled. |
| Theme, optional | Follow the host’s appearance or use the device colour scheme. |

The shell signs plain text events. The address stays in the routing options. Missing required domains and signed-out identities show inline guidance. The gallery runs the same HTML against a local sample host. Its Physics lab switch simulates losing and recovering a connection.

## Build and verify

Use Node 24.20.0 and pnpm 10.34.5. From the workspace root run:

```sh
pnpm install --frozen-lockfile
pnpm --filter @napplets/nearby-group-chat build
pnpm --filter @napplets/nearby-group-chat verify
pnpm family:check
pnpm guests:verify
pnpm guests:quality
pnpm gallery:build --use-built-guests
pnpm gallery:verify
```

The build includes the [Studio family kit](../../packages/family-kit/README.md), the coastal photographs and the room artwork. Theme changes leave the conversation and any draft in place. The browser suite covers the conversation, room creation and invitation sheets at phone and split widths.

The independently buildable guest produces `dist/index.html` and an unsigned manifest. The stable identifier is `nearby-group-chat`. ExoSquare published [0.1.0-alpha.1](releases/0.1.0-alpha.1/receipt.json) for field testing. In Hypergolic v0.4.0, paste the receipt’s `naddr` under **Settings → Open a napplet → Verify and open**. The tagged v0.4.0 verifier accepted the [signed manifest](releases/0.1.0-alpha.1/signed-event.json) and all 27,371 HTML bytes. Both configured relays returned the event. Primal serves the verified HTML. The nostr.build mirror rejected its content type. Physical acceptance and shell bundling are unconfirmed.

The starter comes from [napplet/boilerplate at cbbebe9](https://github.com/napplet/boilerplate/tree/cbbebe9bd56271277b054535c0a8d720a588f61d), aligned to the workspace SDK and Vite plugin. The typed Neighbor binding follows [Hypergolic’s pinned draft](https://github.com/napplet/naps/blob/7b81774ae8d0ab5c8dc66778d5fe0aae3b4005c3/naps/NAP-NEIGHBOR.md). The Chromium and WebKit artifact scenarios use the missing-storage and successful-Outbox results from the [executable model at 635f317](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification/tree/635f317d8d10581d6e7e739ad9cfb8110fd3d876/lean/traces). The test host models per-phone history, checks the room-only routing options and adapts the model receipt to that room. These examples cover observable guest behaviour. Physical radio operation is outside the browser tests.


## Candidate verification

On 7 December 2026 the tested HTML was 27,371 bytes with SHA-256 `d2fe3d4d96da9c5f8dbf93b190a80a5ee868ec93c87d2a56cceaf2760264f574`. Chromium and WebKit exercised queue recovery, stable retries after an uncertain or refused send, identity and storage failures, live deduplication, and three simulated phones retrieving history after the sender left. Both appearances were exercised at 200×160, 320×560, 900×600 and 2400×1200.

The retained Hypergolic v0.5.0 development browser runtime (host JS SHA-256 `97c912d3318548d14d97d04845dc98202509eb24e7e834731f3ec379bd621f0b`) opened these bytes inside its guest sandbox and exercised a room read and declined send against a simulated native bridge. The gallery exercises creation and reconnect in an opaque-origin iframe. Physical two-phone FIPS acceptance remains open for this artifact. The upstream conformance runner passed its eight unsigned-guest checks, skipped five signed-manifest checks and did not measure lifecycle teardown.

## Discover artwork

[Shortwave 0.1.0-alpha.2](releases/0.1.0-alpha.2/receipt.json) embeds the Shortwave waveform icon and the coastal photographs in its offline HTML. The manifest also describes the icon and three screenshots of the running guest. The release job retains their bytes for verified Blossom upload. ExoSquare signed the [alpha.2 release](releases/0.1.0-alpha.2/signed-event.json) on 9 December 2026. Both relays resolved the same event at the original tester address. Primal served the verified HTML, icon and all three screenshots. The nostr.build copy is incomplete. The Hypergolic v0.4.0 verifier accepted the signed manifest and HTML.
