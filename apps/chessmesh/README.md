# Chessmesh

Play a friend offline on one phone, challenge a nearby player through compatible shells, or practise against a computer. This tester alpha follows the [approved brief](brief.md) and [visual direction](design/README.md). It has no dependency on a particular shell or radio transport.

[Play the demo](https://macro88.github.io/napplets/chessmesh/) · [Verified build](https://github.com/macro88/napplets/actions/runs/52090962031)

## Try the signed alpha

In a compatible shell, open this named napplet address and verify the ExoSquare publisher. The address follows future releases.

```text
naddr1qvzqqqyf8ypzq858q5ctprlqa5hm5f53qh2nr662lrq57wsadka29ql8q6lsrngfqy28wumn8ghj7un9d3shjtnyv9kh2uewd9hszrthwden5te0dehhxtnvdakqqztrdpjhxumdv4eksatknlx
```

ExoSquare published **0.1.0-alpha.5** on 27 December 2026. Both relay.damus.io and nos.lol returned event `5ac3805440da003c5052ca3e6a4275ecae8b52e0abcdef788a94661a6b9b60ac`. The [HTML on Primal](https://blossom.primal.net/3ac0c1681014ea99eb3452d71af9ae2f58814932f43573f80c6697121eb5c604) matched the tested build. The nostr.build mirror lacks the HTML. No shell bundle has been verified.

## Changes for alpha.5

For two players sitting opposite each other, choose **Pass and Play → Face to face**. Leave the phone on the table. In Classic, Battle and Battle 3D, the pieces turn towards the next player while the squares stay put. Each clock faces its owner. Choose **Pass the phone** to rotate the whole position instead.

On two phones, **Play nearby** compares unfinished games with the connected opponent before offering a shared game to resume. Other saved games remain in History. Leaving setup or returning home after a finished game no longer sends a goodbye. Leaving an unfinished game still tells the opponent to wait, which may require the shell to ask for signing permission if it has expired.

## Changes for alpha.4

**Use alpha.4 or later on both phones for Nearby games.** Alpha.3 and earlier expect acknowledgements on a different topic. On a shell with session signing, choose **Allow this session** when prompted. The shell sets the limits and may ask again after a disconnection.

Chessmesh uses the single live Nearby phone without a second code. A dropped link stops the clocks until play resumes automatically. If the final move fails to arrive, choose **Send again** on the result screen. Accepting a rematch swaps colours without another setup form.

## Changes in alpha.3

Choose **Series** to play several games against the same person and keep score. Give the series a name and pick the rounds and tie-break. Existing names, rounds and results carry over whenever the shell retains the saved library.

Both Battle views use armoured horses, walking towers, split mitres, a wide crown and a cross to distinguish the back rank on small screens. Pawns wear round helmets. The revised icon and screenshot fit within the image budget for Discover and pinned cards.

## Changes in alpha.2

Alpha.2 adds a three-way board selector. Both Battle styles animate moves and captures on the board. Untimed computer practice plays the move before the computer responds, unless you skip it. Timed games continue immediately. A new capture can replace the previous scene. The result screen shows the ending, winner or draw, score and final position. Use **Review game** to replay the moves.

When one connection changes several rooms at once, Chessmesh now refreshes them together. If several routes are available, the automatic Nearby route appears first and named alternatives remain selectable. Each player still checks the game code. The shell controls discovery, trust and signing.

## First game

Choose **Pass and Play**, then **Start game**. Tap a piece and a destination. Use Options for the larger square picker or animation speed. Choose **Classic** (the default), **Battle** for illustrated armies or **Battle 3D** for a movable camera. Drag to orbit, pinch to zoom and tap **Reset view** to return. Switching ends the current animation and keeps the position and clocks. Your opponent can choose a different view. The shell saves your preference when storage is available. Without WebGL 2, Battle 3D falls back to Battle. Reduced motion or **Instant** skips playback.

Computer practice runs locally. Easy chooses randomly, Medium evaluates one move and Hard searches deeper within a time budget. These levels have no Elo calibration.

For two phones, connect them in the shell and open **Play nearby** on both, in either order. When the shell asks to sign, allow it for the session. Challenge or accept, then play. If the link drops, the clocks stop and the game waits on its board. It carries on once the phones reconnect. An untimed game accepts your move meanwhile. **Finish on this phone** continues in Pass and Play.

## Host capabilities

No hard launch requirement. The optional Identity, Neighbor and Outbox domains are jointly required for nearby play. Each peer needs an explicit direct read/write route. The game uses shell-signed kind 1 events carrying Chessmesh game data tagged `chessmesh-v2`. The routing address stays outside the event. No public, room, inbox or relay fallback. A typical move takes one message. Longer records travel in parts of at most 4,096 bytes each. A shell without session approval asks for every move. The [shell requests](host-handoff.md) list what would remove the remaining interruptions.

Game content and optional chat travel without end-to-end encryption. Both players must enable direct chat. A recipient or shell can retain a copy. Clearing the local transcript leaves moves intact. Storage enables durable history, settings and series via two alternating account-scoped snapshots. Without Storage, progress lasts only in memory. Leave space for both snapshots. On failure, keep the game open and retry. Theme is optional and defaults to the device appearance.

## Three-view development check

On 26 December 2026 the unsigned HTML ran in Chrome on a Redmi and Safari on an iPhone 16. Automated browser input on both phones confirmed a fresh Classic board, moves and captures from both sides in Battle and Battle 3D, switching during a move, skipping a capture and a checkmate result. Each animated style averaged about 60 browser animation callbacks per second during one pawn capture per phone. Display presentation and sustained performance remain unmeasured. This local game check did not exercise a shell or Nearby.

## Two-phone field check for alpha.5

On 27 December 2026 a Redmi and an iPhone 16 ran the signed alpha in Hypergolic 0.7.1 development build 10. Both phones showed matching Bluetooth FIPS codes. Black won a fresh Classic game by checkmate after **1. f3 e5 2. g4 Qg5 3. a3 Qh4#**. On the Redmi, one session approval covered seven signed messages. Choosing **Stop signing → Back to home → History** opened the saved result without another signing request.

Wi-Fi and mobile data were off on the Redmi at pairing, during play and at checkmate. The iPhone started in airplane mode with Wi-Fi off and sent the winning move. We could not independently check its final settings or exit prompts. The iPhone ran a development build with the [Hypergolic fix for landscape approval](https://github.com/nostrocket/hypergolic/pull/235).

In separate **Face to face** games, both phones turned the pieces towards the next player while keeping the squares fixed in Classic, Battle and Battle 3D.

## Two-phone field check for alpha.4

A Redmi and an iPhone 16 running Hypergolic 0.7.1 development build 10 played to checkmate, swapped colours and started a rematch on one approval per phone. After a deliberate disconnect at 1. e4, both players confirmed the Bluetooth codes and allowed signing again. The boards resumed from 1. e4. Battle and Battle 3D exchanged captures and both showed the agreed draw. Internet remained available. With multiple unfinished games, the two resume shortcuts reported different move counts.

## Two-phone field check for alpha.2

On 26 December 2026 a Redmi and an iPhone 16 updated from alpha.1 to the signed alpha.2 in Hypergolic 0.7.1 development build 10. Each phone used **Nearby** in the shell header, compared the FIPS over Bluetooth codes and confirmed the match. Inside **Play nearby**, each player chose **Nearby** above eight other saved connections and allowed one signing session. Compare the game codes before accepting. The shell handled every move and acknowledgement without another approval.

The untimed game began in Classic with 1.e4 d5. Both players saw the captures 2.exd5 Qxd5 in Battle, then 3.Nc3 Qxd2+ 4.Bxd2 in Battle 3D. The players used different views for 4...Nc6 5.Qg4 Nb8 6.Qxc8#. Both saw Checkmate and 1–0. Ending the link returned both phones to the search screen. Find the completed game in **History**.

Internet access remained available. This test did not measure frame rates in the shell, blitz latency, airplane mode or series recovery. Other compatible shells may offer different pairing and signing controls.

Live Moves shows notation only. Reviewing past positions is available after the game. In alpha.2, Rematch opened setup again. In browser tests, retrying chat after a lost receipt duplicated a delivered message. Check with your opponent before resending.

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

The mock shells adapt the [pinned Lean trace results](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification/tree/635f317d8d10581d6e7e739ad9cfb8110fd3d876/lean/traces) for missing storage and successful publishing to synthetic peer addresses. They test guest behaviour, including duplicate deliveries and reconnection. They cannot prove the peer transport, signer, radio permissions or clock latency. Test the packaged file on two physical shells before relying on it for a flight. Repeated reviews, device backgrounding, time disagreement, more than one provisional round and interrupted series adjudication need device trials. No automatic key binding or transport-specific discovery is assumed.
