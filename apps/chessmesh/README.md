# Chessmesh

Play a friend offline on one phone, challenge a nearby player through compatible shells, or practise against a computer. This tester alpha follows the [approved brief](brief.md) and [visual direction](design/README.md). It has no dependency on a particular shell or radio transport.

[Play the demo](https://macro88.github.io/napplets/chessmesh/) · [Verified build](https://github.com/macro88/napplets/actions/runs/51757718709)

## Try the signed alpha

In a compatible shell, open this named napplet address and verify the ExoSquare publisher. The address follows future releases.

```text
naddr1qvzqqqyf8ypzq858q5ctprlqa5hm5f53qh2nr662lrq57wsadka29ql8q6lsrngfqy28wumn8ghj7un9d3shjtnyv9kh2uewd9hszrthwden5te0dehhxtnvdakqqztrdpjhxumdv4eksatknlx
```

ExoSquare published **0.1.0-alpha.1** on 25 December 2026. The two release relays returned event `11178be68fdcb27bbd68e837ba2c6742197e49cfa197bfc7a8c3927345bef64e`. The [HTML on Primal](https://blossom.primal.net/e2ccdfb9191e5a54026459ab5d4beacbac0a512d86945f97d60126928bdcf803) and the live demo matched SHA-256 `e2ccdfb9191e5a54026459ab5d4beacbac0a512d86945f97d60126928bdcf803`. The second mirror refused the HTML. No shell bundle has been verified.

## Changes since alpha.1

The development build adds a three-way board selector. Both Battle styles animate moves and captures on the board. Untimed computer practice plays the move before the computer responds, unless you skip it. Timed games continue immediately. A new capture can replace the previous scene. The result screen shows the ending, winner or draw, score and final position. Use **Review game** to replay the moves.

When one connection changes several rooms at once, Chessmesh now refreshes them together. If several routes are available, the automatic Nearby route appears first and named alternatives remain selectable. Each player still checks the game code. The shell controls discovery, trust and signing. These changes have browser coverage and await two-phone verification.

## First game

Choose **Pass and Play**, then **Start game**. Tap a piece and a destination. Use Options for the larger square picker or animation speed. Choose **Classic** (the default), **Battle** for illustrated armies or **Battle 3D** for a movable camera. Drag to orbit, pinch to zoom and tap **Reset view** to return. Switching ends the current animation and keeps the position and clocks. Your opponent can choose a different view. The shell saves your preference when storage is available. Without WebGL 2, Battle 3D falls back to Battle. Reduced motion or **Instant** skips playback.

Computer practice runs locally. Easy chooses randomly, Medium evaluates one move and Hard searches deeper within a time budget. These levels have no Elo calibration.

For two phones, open **Play nearby** on both while the shells are connected. Otherwise establish the link in the shell. A guest cannot start Bluetooth discovery. If multiple paths exist, choose the verified connection first. Compare the displayed game code and opponent on both phones before challenging or accepting. Cancel on a mismatch. The code helps identify the session and does not replace the shell's trusted first pairing. Keep both apps open. If the link drops, check the shared position and clocks before both choosing Ready.

## Host capabilities

No hard launch requirement. The optional Identity, Neighbor and Outbox domains are jointly required for nearby play. Each peer needs an explicit direct read/write route. The game uses shell-signed kind 1 events carrying Chessmesh game data tagged `chessmesh-v1`. The routing address stays outside the event. No public, room, inbox or relay fallback. The shell may review every invitation, acknowledgement and move. Use untimed play on such shells. Allow time for approval on both phones. A reply that takes more than eight seconds can pause even an untimed game.

Game content and optional chat travel without end-to-end encryption. Both players must enable direct chat. A recipient or shell can retain a copy. Clearing the local transcript leaves moves intact. Storage enables durable history, settings and Cups via two alternating account-scoped snapshots. Without Storage, progress lasts only in memory. Leave space for both snapshots. On failure, keep the game open and retry. Theme is optional and defaults to the device appearance.

## Three-view development check

On 26 December 2026 the unsigned HTML ran in Chrome on a Redmi and Safari on an iPhone 16. Automated browser input on both phones confirmed a fresh Classic board, moves and captures from both sides in Battle and Battle 3D, switching during a move, skipping a capture and a checkmate result. Each animated style averaged about 60 browser animation callbacks per second during one pawn capture per phone. Display presentation and sustained performance remain unmeasured. This local game check did not exercise a shell or Nearby.

## Two-phone field check for alpha.1

On Hypergolic 0.7.1 development build 10, a Redmi and an iPhone 16 opened the same signed release. Both showed 1.e4 e5 with White to move in Classic and Battle over FIPS Bluetooth. Internet access remained available. Flight mode without network access, blitz, other shells and tournament recovery remain unverified.

In this shell, pair using **Settings → Nearby → How phones connect → FIPS over Bluetooth** on each phone. Compare the codes before confirming. Return to Chessmesh and use **Try again** if the connection list fails to load. Saved rooms can produce several indistinguishable numbered paths for the same phone. If the intended peer is unclear, cancel and use Pass and Play.

The test needed eight one-time approvals across both phones to reach the board. Each move needed two more, one from the sender and one from the receiver. A delayed acknowledgement triggered six extra approvals to reconcile and resume. Check the position on both phones before choosing **Ready**. On iPhone, swipe up below the board to reveal Moves and Pause.

Live Moves shows notation only. Reviewing past positions is available after the game. Rematch opens setup again. In browser tests, retrying chat after a lost receipt duplicated a delivered message. Check with your opponent before resending.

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

The guest is `apps/chessmesh/dist/index.html`. The [Studio PR](https://github.com/macro88/napplets/pull/33) includes an offline gallery preview. The preview runs without shell pairing. See [the handoff](design/build-spec.md) for proposed device checks and protocol limits.

## Verification scope

The [Studio starter used by Shortwave](../nearby-group-chat/README.md) is the basis for the package, using the same locked SDK, Vite plugin and family kit. The manifest declares five optional domains. Studio CLI 0.17.1 supplies discovery topics at release. The [alpha policy](../../studio/releases/chessmesh.json) uses the stable chessmesh identifier. When checking the signed candidate, run `pnpm exec napplet-conformance apps/chessmesh/dist --manifest <signed-event.json>` against those exact bytes. The pinned checker reported 12 passes, one warning for Neighbor missing from its domain registry and one skipped lifecycle check.

The mock shells adapt the [pinned Lean trace results](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification/tree/635f317d8d10581d6e7e739ad9cfb8110fd3d876/lean/traces) for missing storage and successful publishing to synthetic peer addresses. They test guest behaviour, including duplicate deliveries and reconnection. They cannot prove the peer transport, signer, radio permissions or clock latency. Test the packaged file on two physical shells before relying on it for a flight. Repeated reviews, device backgrounding, time disagreement, more than one provisional round and interrupted Cup adjudication need device trials. No automatic key binding or transport-specific discovery is assumed.
