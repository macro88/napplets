# Chessmesh build specification

[Brief and acceptance cases](../brief.md) · [Static review](README.md) · Design approved for Build · 25 December 2026

## Guest contract

| Field | Design |
|---|---|
| nappletType | `chessmesh` pending publisher and identifier checks |
| purpose | Play and finish an offline chess game together, on one phone or two. |
| topics | chess, offline, games, nearby |
| requires | `[]` because Pass and Play and computer practice have a complete in-memory path |
| optional | `[identity, neighbor, outbox, storage, theme]` |
| relay escape hatches | None. Fail closed if a single peer route cannot be isolated. |
| config schema and interop | None. In-game options stay local. |
| density and minimum size | Touch-first Studio controls. No minimum frame. |
| Discover | **Chessmesh** · Play offline with a friend nearby, share a phone or take on the computer. Use the knight icon and a future real game screenshot. |

Use one self-contained HTML artifact with inline assets. Read the injected `window.napplet` domains directly. No host detection, readiness wait, native Bluetooth, browser persistence, network requests, external assets or private keys. The shell owns permissions, pairing, signing, transport and durable storage. Declare the domains actually used in the manifest and check the emitted capability tags. A portable core does not waive the two-phone release tests.

| NAP and candidate helpers | Dependency and failure behaviour |
|---|---|
| Identity · `getPublicKey`, `onChanged` | Require an active identity for two phones. Signed out, show local play. On change, close listeners, cancel pending work, discard stale responses, clear private views and load only the new account. |
| Neighbor · `info`, `list`, `peers`, `onEvent` | During Play nearby, check supported features and refresh the list on change. A missing grant, peer extension or address blocks nearby play. Keep local play available. Only the shell establishes a link. |
| Outbox · `subscribe`, `publish` | Require explicit peer-only routing and shell signing for remote play. Limit reads and writes to the selected opaque address, with `toOutbox: false` and no inbox recipients. Never include the route in signed content. No public retry, implicit default relay or room fallback. |
| Storage · `getItem`, `setItem`, `removeItem` | Required for durable history, chat, series and restart recovery. Warn before volatile play. On refusal or quota failure keep the last good save, expose retry and mark unsaved progress. Never promise recovery of a volatile game. |
| Theme · `get`, `onChanged` | Apply the family kit theme initially and on change. Follow system appearance when unavailable. |

Check the [Neighbor draft](https://github.com/napplet/naps/blob/e17ceb62a74f6bbbc29b80cce014ddaee9fb9b6b/naps/NAP-NEIGHBOR.md) and [Outbox draft](https://github.com/napplet/naps/blob/8865f73d52a4864afee145f28d26520476273927/naps/NAP-OUTBOX.md) against the actual injected bindings at Build. The [Shortwave package](../../nearby-group-chat/package.json) uses SDK 0.39.0. Its [local interface](../../nearby-group-chat/src/host.ts) lacks peers. Verify support independently on each shell. No external dependency has been selected or approved.

## Game and data flow

1. **Enter.** Show local actions immediately while restoring saves. Empty history collapses to a short line. On Play nearby, listen until the player leaves the screen. Stop listening on cancellation, loss of permission or account change. Never advertise on launch.
2. **Find a player.** Prove a verified binding between the chosen peer route and the opponent's signing identity. Test a short-lived, reciprocal game invitation on that one route. Accept only fresh intent bound to this encounter. No broadcast to probe who is playing. A previously linked device, service name or profile alone is insufficient. Where a peer must first be chosen, ask the player to identify the verified connection before exchanging intent. If this is impossible, keep waiting or offer one-phone play. The automatic shortlist is conditional on that evidence.
3. **Agree.** Show opponent, sides, game or series, clocks per side and starting position. Keep board choice local. Expire cancelled offers and collapse crossed challenges to one agreed game. Start once both sides have accepted identical terms and loaded the board. Never infer acceptance from a transport receipt.
4. **Move.** Share one legal game state across renderers. Validate signed sender, game, expected ply, predecessor, side, move, promotion and result. Play a move at once and send it without waiting for an acknowledgement. On reconnection both games exchange records and adopt a missing last move only from the player who could make it. Deduplicate retries. Rebuild from the starting position and agreed moves, retaining castling, en passant, repetition and draw counters. Stop at a conflicting history. Agree on an existing event representation and test its routing before committing to it. NIP-64 alone provides no live agreement.
5. **Time.** Use the [approved controls](../brief.md#play-and-presentation). Measure thinking time monotonically, agree remaining times, apply increment once. Test latency and near-zero cases. Freeze on interruption. A delay gives no reliable reason for it. Offer manual pause, check move status, mutually switch to untimed, or finish on one phone. Reconcile history, the last move and both clocks, then resume the active side automatically. Each phone calls time on its own player. Repeated reviews block uninterrupted blitz. Keep untimed play available with approvals.
6. **Save.** Version and bound the per-account game index, agreed history, outstanding action, local profiles, preferences, series and separate transcript by game ID. Commit a new verified record before advancing its index. Preserve old data on failure. Separate anonymous local play. Reopen offline and test version boundaries. Derive head-to-head results from unique settled rounds.
7. **Chat.** Default off. Prefer proven end-to-end encryption. Otherwise require explicit consent for direct unencrypted chat with this opponent for this game. On loss of protection hold drafts and ask again. Store text, emoji, taunts and reactions against the relevant ply. Mute independently. Clear locally with a deletion marker to prevent restored events repopulating the transcript. Keep moves and the other copy intact.
8. **Replay.** An ordinary rematch swaps colours. Prove It branches from a playable ply of a finished game. Reconstruct all rights from history, preview sides and fresh clocks, and preserve the parent result. In a shared series, continued one-phone rounds stay provisional pending separate confirmations. Disputes allow replay and mutual acceptance, void or replacement. Keep other rounds. Count a replacement once. Defer the trophy until settled. Apply [series rules](../brief.md#flight-cup) and [tie defaults](../brief.md#handoff), separating Armageddon game and series results. Local Cups need no remote approval.

## Board and layout

Use [family tokens and controls](../../../.agents/skills/napplet-studio/family-design.md). Background, ink and accent fall back to Two Horizons (#211e1d, #f7efe6, #f5a04b) or Coast Journal (#f5f2e9, #252c29, #aa4708). System sans at 16px/1.5, serif for a content title, tabular clocks, one filled action, labelled status and visible focus. Keep illustrations removable. Use the [square knight](chessmesh-icon.png) without a baked mask.

| Frame | Behaviour |
|---|---|
| Tiny under 240 px | Show turn, clocks, last move and a scrollable action list. Offer a full-size square selector and enlarged board region. |
| Compact 240–479 px | Stack player strips, board, moves, view switch and tools. Hide the banner first. Offer chat with a board overview and direct return to play. |
| Regular 480–900 px | Enlarge the board. Put history alongside only when there is space for full targets. |
| Wide above 900 px | Board left, player strips, history, chat and actions right. |
| Short height | Collapse artwork and move strip. Put clocks beside play in landscape. Scroll secondary actions. Keep promotion and turn available above the keyboard. |

Support tap source then destination, optional drag, keyboard focus, spoken square and piece names, legal destinations, check and result. Show the last move with a border and text. Provide file/rank and legal destination buttons or magnification where individual targets would fall below 44 pt iOS or 48 dp Android. No small board preview should require precision taps. Test text scaling, contrast, missing art and accessible promotion.

Classic uses clean silhouettes. Battle uses original 3D geometry, articulated characters and a stable overhead view. Treat [armies](armies.png) and [duel](duel.png) as art references. Keep the live board independent of the animation. Cancel on reply, Skip or renderer change. On graphics loss switch locally to Classic without losing play. Test Adaptive at over 5 minutes or untimed for full scenes, 1–5 minutes for short scenes, 15–59 seconds for quick captures and under 15 seconds for Instant. Cap blitz at short. Respect local Cinematic, Instant and reduced motion. Nothing can block input or stop time. Keep computer search offline and interruptible.

## First proof after approval

- Run two legal moves each and chat offline, with an unrelated third phone present. Count all taps, approvals and elapsed time through the first reply. Measure the portable journey separately from any optional shell shortcut. Verify direct routing on reconnect and after internet returns. The [reference shell policy](https://github.com/nostrocket/hypergolic/blob/d61646d33d1b4165e51dc69b9669fa067d022b19/docs/outbox-routing.md#private-conversation-approval) excludes peer-only sends from remembered room approvals.
- Break the connection mid-move, restore, retry, decline approval and change accounts. Check both clocks, peer identity, the last move, save failure and automatic resume. Prove a one-phone continuation with a disputed round.
- Measure one real capture and an offline computer reply on small phones before expanding the art set. Check actual shell limits. Examples from one implementation include a [20 MiB file limit](https://github.com/nostrocket/hypergolic/blob/eb5ddeffd43d4f57f4f7d1d37d639584d05ced1a/src/napplets/artifact-limits.ts), [1 MiB namespace and 512 KiB values](https://github.com/nostrocket/hypergolic/blob/eb5ddeffd43d4f57f4f7d1d37d639584d05ced1a/src/runtime/capability-registry.ts). Avoid assuming worker availability.
- Verify the exact packaged bytes against [all acceptance cases](../brief.md#acceptance-examples), applicable protocol traces and real compatible shells. Record presentation, playability and delivery evidence separately. No implementation, physical acceptance, scoring or release is implied by these studies.
