# Chessmesh

Play a friend offline on one phone, challenge a nearby player through compatible shells, or practise against a computer. This unsigned development build uses the [approved brief](brief.md) and [visual direction](design/README.md). It has no dependency on a particular shell or radio transport.

## First game

Choose **Pass and Play**, then **Start game**. Tap a piece and a destination. Use Options for the larger square picker or animation speed. Both renderers use the same position. Battle opens with the illustrated armies from the design. Choose **Options → Battle pieces → 3D models** for the sculpted set. Both use software-rendered 3D capture scenes. Computer practice runs locally. Easy chooses randomly, Medium evaluates one move and Hard searches deeper within a time budget. These levels have no Elo calibration.

For two phones, open **Play nearby** on both while the shells are connected. Otherwise establish the link in the shell. A guest cannot start Bluetooth discovery. If multiple paths exist, choose the verified connection first. Compare the displayed game code and opponent on both phones before challenging or accepting. Cancel on a mismatch. The code helps identify the session and does not replace the shell's trusted first pairing. Keep both apps open. If the link drops, check the shared position and clocks before both choosing Ready.

## Host capabilities

No hard launch requirement. The optional Identity, Neighbor and Outbox domains are jointly required for nearby play. Each peer needs an explicit direct read/write route. The game uses shell-signed kind 1 events carrying Chessmesh game data tagged `chessmesh-v1`. The routing address stays outside the event. No public, room, inbox or relay fallback. The shell may review every invitation, acknowledgement and move. Use untimed play on such shells. Physical transport support and reliable blitz have yet to be demonstrated.

Game content and optional chat travel without end-to-end encryption. Both players must enable direct chat. A recipient or shell can retain a copy. Clearing the local transcript leaves moves intact. Storage enables durable history, settings and Cups via two alternating account-scoped snapshots. Without Storage, progress lasts only in memory. Leave space for both snapshots. On failure, keep the game open and retry. Theme is optional and defaults to the device appearance.

## Development

Use the repository's pinned Node and pnpm versions from its root.

```sh
pnpm install --frozen-lockfile
pnpm --dir apps/chessmesh build
pnpm --dir apps/chessmesh verify
pnpm --dir apps/chessmesh test:conformance
pnpm guests:verify
pnpm guests:quality
pnpm gallery:build --use-built-guests
pnpm gallery:verify
```

The guest is `apps/chessmesh/dist/index.html`. The [Studio PR](https://github.com/macro88/napplets/pull/33) includes an offline gallery preview. No signed publication, shell bundle or release is implied. See [the handoff](design/build-spec.md) for proposed device checks and protocol limits.

## Verification scope

The [Studio starter used by Shortwave](../nearby-group-chat/README.md) is the basis for the package, using the same locked SDK, Vite plugin and family kit. The unsigned manifest declares five optional domains. Studio CLI 0.17.1 supplies discovery topics at release. The [alpha policy](../../studio/releases/chessmesh.json) uses the stable chessmesh identifier. The gallery and the named release must use the same tested HTML.

The mock shells adapt the [pinned Lean trace results](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification/tree/635f317d8d10581d6e7e739ad9cfb8110fd3d876/lean/traces) for missing storage and successful publishing to synthetic peer addresses. They test guest behaviour, including duplicate deliveries and reconnection. They cannot prove the peer transport, signer, radio permissions or clock latency. Test the packaged file on two physical shells before relying on it for a flight. Repeated reviews, device backgrounding, time disagreement, more than one provisional round and interrupted Cup adjudication need device trials. No automatic key binding or transport-specific discovery is assumed.
