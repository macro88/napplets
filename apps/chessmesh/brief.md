# Chessmesh

**Brief and design approved** · Napplet Studio / Build · 25 December 2026

## First release

Two people sitting together can play a complete game of chess on their phones in airplane mode. Each can choose a traditional board or watch an animated battle. If one phone loses power, they can finish together on the other one. A single player can practise against an adjustable offline computer opponent.

The shortest journey is to open the installed game, choose nearby play, find the intended opponent, agree on the game and exchange two legal moves. The result, moves and any retained conversation remain available offline.

## Decisions

### Connection and consent

- Ship one self-contained guest for compatible shells. Use existing NAPs only. No custom extensions, shell identification, special privileges or dependency on a particular transport. The shell owns pairing, radio permissions, network access, storage and signing.
- Minimise setup. Show only willing players as game candidates. A reachable phone alone does not establish game intent or identity. Respect peer verification and refuse an ambiguous or mismatched opponent. Use Outbox only on the selected direct peer route. Never fall back to group or public delivery.
- The target is uninterrupted play. If either shell reviews every move, keep two-phone untimed chess available. If repeated approvals interrupt a timed game, pause and preserve the agreed state. Offer to resolve the approval issue, switch to untimed by agreement, or continue on one phone. Never silently relax consent.
- On a lost connection, freeze both clocks and reconnect automatically where supported. Reconcile the opponent, history, last move, position and remaining time, then resume without asking. Do not count a move twice or award a win for losing the link. *Changed 27 December 2026: the author removed the Ready step.*
- Ask to sign once, when the phones connect. During a game, never mention signing, approval or delivery unless a move fails to arrive. A move appears at once and needs no acknowledgement. *Added 27 December 2026.*
- Match the same unfinished game on both phones even when the libraries have different orders. Keep unrelated games private. Returning home after a completed game should never need a signature.

### Play and presentation

In Face to face, two players sit on opposite sides of one stationary phone. Keep the squares fixed, turn the pieces and promotion choices towards the active player, and keep each clock readable from its own seat. Apply this to all three boards. Keep Pass the phone as the rotating-board option.

Use standard chess rules. Support these controls, with starting minutes followed by increment in seconds.

| Mode | Options |
|---|---|
| Casual | Untimed |
| Bullet | 1+0, 2+1 |
| Blitz | 3+0, 3+2, 5+0, 5+3 |
| Rapid | 10+0, 10+5, 15+10 |
| Classical | 30+0, 60+0 |
| Custom | Choose starting time and increment |
| Handicap | Different clocks for each player |

**Classic** is the default. **Battle** uses the illustrated armies. **Battle 3D** uses the full perspective board and a movable camera. A single selector appears during setup and above the board. Remember the choice per player using optional shell storage. Fall back to Battle when WebGL 2 is unavailable. Either player can switch at any moment. Their choice never changes the other screen, the legal position, the connection or the clock.

The phone study informed the characters in both views. Give pawns a round helmet, knights a horse profile, bishops a split mitre, rooks battlements, queens a wide crown and kings a cross. Keep the shapes legible from both sides without labels.

Both Battle styles animate travel, attacks and reactions on the board. Each move reaches its legal destination even if playback is skipped or the view changes. Battle features one original pair of armies, Medieval Knights and Undead. The tone is cinematic fantasy with a wicked sense of humour. Adaptive presentation uses each player's own remaining time. Blitz captures are short and interruptible. Untimed battles can play in full with a Skip action. Players can independently override Adaptive with Cinematic or Instant. No effect may obstruct the next move or pause a clock.

### Chat, history and challenges

- Chat is optional. Prefer verified end-to-end encryption. If unavailable, explain direct delivery and ask explicitly before using that fallback. Never downgrade silently. If refused, leave chat off and keep playing.
- Include text, emojis, quick reactions, predefined taunts and animated reactions from both armies. Each player can mute reactions independently. Keep pieces, clocks and controls available.
- Save chat locally alongside moves. Replay shows messages and reactions at their place in the game. Each player can clear their own Chessmesh transcript while retaining the chess record. This does not erase another player's copy.
- **Prove It** lets either player challenge from a previous playable position in a finished game, keep or swap sides, and choose fresh clocks. Show the terms before acceptance. Preserve the original result and link the new game to the chosen position.

### Series

Two players can name a series, select best of 3, 5, 7 or 11 or configure the rounds, vary clocks by round and alternate colours. Save progress offline, award a travelling trophy and retain champions and lifetime head-to-head statistics.

Offer four ways to break a tie. Default to sudden death with alternating colours until a decisive result. Alternatives are defending champion advantage, a blitz playoff and Armageddon. In Armageddon a draw wins the series for Black while the game record remains a draw.

### One phone

**Pass and Play** includes local profiles, board rotation, all three views, all clock modes, history, Series and Prove It. No second device or Neighbor access is required. Continue an interrupted two-phone game from the agreed position on either remaining device.

A shared series continued on one phone can proceed through multiple rounds. Record those results provisionally until both players confirm on their respective phones. Keep undisputed results. Either player can review a disputed replay. Both must agree to accept a result, void the round or replace it. Count each resolved round once. A pending result cannot award a shared title. A fully local series needs no other device.

**Play the computer** works entirely offline with adjustable strength. Engine analysis, hints, blunder detection and personalised puzzles are deferred. Additional armies and chess variants are outside the launch scope.

## Visual direction

Follow the [Studio family rules](../../.agents/skills/napplet-studio/family-design.md) and [family kit](../../packages/family-kit/README.md). Keep the board legible on small phones, with accessible squares, turn and clock cues and reduced motion. The [studies](design/README.md) propose an orange knight, a traditional board and two carved armies. The author approved this direction on 25 December 2026, including both family appearances, the knight icon, Play nearby and the two board treatments. A future Discover screenshot should show real play in the finished guest. Release artwork and distribution require separate review.

## Acceptance examples

These examples map to the internal [Chessmesh benchmark v1.16](#research-and-benchmark). All remain untested.

| Checks | Scenario | Pass condition |
|---|---|---|
| C1–C4, S3–S4 | Open on two phones with no internet. An unrelated phone appears first. | Only the intended, willing opponent joins. Both boards reach 1.e4 e5 with White to move. With no route, offer local play. Cancellation or account change carries no pending action forward. |
| S1, K2–K3 | A timed move stalls for approval. Decline it and try each recovery choice in separate runs. | No unapproved move, extra increment or loss on time from the interruption. Both agree on the same position and chosen continuation. Normal timed play needs no confirmation. |
| R1–R4 | Break the link during a move, then restore it. | Clocks stay frozen until both phones agree, then resume without a tap. Recover the same history, rights and time. Duplicate delivery never adds a move. A failed save leaves the last good record intact and warns the player. |
| G1–G4, K1–K4, V1–V4 | Reply immediately from Classic during a Battle capture. Switch one view. Test promotion, castling, en passant, draws and mate. | Both histories, legal moves, time charges and results match. Neither player waits on animation. |
| S2, M1–M3 | Lose encrypted chat with a draft pending. Decline the fallback. Separately send a reaction, replay, delete locally and reconnect. | Nothing sends on refusal. The game continues. Deleted chat stays cleared locally. The opponent's transcript and both move histories survive. |
| M4 | Replay 1.e4 a6 2.e5 d5 and start Prove It after 2...d5 with sides swapped and 3+2. | The new White can play 3.exd6 en passant. Both start with three minutes. Only White gets the increment. Original game unchanged. |
| R3, O3 | Continue a series on one phone, finish two rounds, dispute one on reconnection and agree on a replacement. | Only confirmed results affect the shared trophy. Reconnecting twice preserves the same champion and counts the replacement once. |
| O1–O4 | Disable all radios. Play the computer at two strengths, then share the device with a second player. | Legal offline replies, measurable strength difference, usable rotation and local histories. No remote dependency. Core play works with screen readers and large text. |

## Research and benchmark

The private Chessmesh research packet holds the source atlas, comparison trials and quality rubric v1.16. The [acceptance examples](#acceptance-examples) above use its check IDs. See the [Studio research method](../../.agents/skills/napplet-research/SKILL.md). [Blue Duel](https://blueduel.app/) is the mixed-phone comparison. Measure total time to the first reply, including shell steps. Record a portable guest result separately.

The [Neighbor draft](https://github.com/napplet/naps/blob/e17ceb62a74f6bbbc29b80cce014ddaee9fb9b6b/naps/NAP-NEIGHBOR.md) exposes reachable peers. It cannot command a FIPS scan. Hypergolic's one-action FIPS discovery target belongs to generic shell UX. Compatible transports are still needed between shells. The [reference shell's approval policy](https://github.com/nostrocket/hypergolic/blob/d61646d33d1b4165e51dc69b9669fa067d022b19/docs/outbox-routing.md#private-conversation-approval) excludes peer-only sends from remembered room approvals.

## Handoff

**Approved defaults.** Offer an ordinary colour-swapped rematch. If an approval prompt is invisible to the guest, offer a manual pause and reconcile disputed time with the opponent. A delay alone cannot identify a signing prompt. For a series without a defending champion, disable champion advantage. For a blitz playoff use alternating 3+2 games until a win. Continue the colour rotation for Armageddon with White on five minutes and Black on four.

**Open verification.** Prove direct offline delivery, consent and recovery on real phones before claiming timed play. Verify any encrypted chat path. Check that the 3D assets and an offline engine fit together and remain responsive within shell limits. No external dependency has been selected. Verify file size, licensing, storage limits and capture timings during development.

The author approved decisions 1–20 and the defaults on 25 December 2026. The author approved the [design studies](design/README.md) and requested Build using the [specification](design/build-spec.md). The optional shell concept is separate work. Signing and publication require separate authorisation.
