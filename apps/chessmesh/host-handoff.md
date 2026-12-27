# Chessmesh shell requests

**For Hypergolic** · Checked against [`93e260d`](https://github.com/nostrocket/hypergolic/tree/93e260d61c2025a478d6f328acb42b60fdff7bed) on 27 December 2026 · Reading its source, without running it on phones

Players should connect, allow signing once and play until the game ends. The guest now does its share. These are the interruptions only a shell can remove, in the order players feel them.

## What the guest already does

- Uses the one live phone in the `nearby` neighborhood without asking the player to pick it or compare a second code.
- Sends one message per move. It no longer sends acknowledgements, so a typical game stays inside one session approval.
- Keeps every message under 4,096 bytes, on one topic, kind 1, to one peer address. That is the shape the session approval covers.
- Reconnects, compares records and restarts the clocks by itself. There is no Ready step.

## Requests

| # | Today | Change | Why it still conforms |
|---|---|---|---|
| 1 | Leaving the app closes the Bluetooth link on both platforms. Every new link needs a code comparison on both phones. | Remember a phone once its code has been confirmed. While both apps are open, reconnect to it by its verified peer key without another code. Keep the code for a new phone, and let the user forget a phone in Settings. | NAP-NEIGHBOR leaves discovery and connection setup to the runtime. The peer key is already proved on every link. Nothing new reaches the guest. |
| 2 | The session approval ends with the link, on leaving the app and after 120 messages. | Let it resume for the same account, napplet version, document, topic and peer key within 10 minutes of a dropped link. Raise the limit to 1,000 messages and add a four-hour expiry. Leaving the napplet, Stop signing, account changes and revoked grants still end it. | NAP-OUTBOX asks for consent or prior policy approval before signing. The shell still signs every event. The grant stays limited to one napplet, topic, kind and phone. |
| 3 | **Approve once** is the filled button. **Allow this session** is secondary. Choosing the first brings a prompt for every move. | For an eligible direct connection, make **Allow this session** the filled button. Lead with the napplet, the phone and the duration. Move the topic and byte limits into details. | Presentation only. The user still chooses, and both options remain. |
| 4 | **Session signing on · N signed · Stop signing · End link** stays above the board for the whole game. | Replace it with one small connected icon. Put the count and both controls in its menu. | The approval stays visible and can be revoked at any time. |
| 5 | The player opens Nearby in the shell header and Play nearby in the guest. The guest cannot open the pairing sheet. | When a focused guest calls `neighbor.invite` and no phone is connected, open the Nearby search in that request. Today the sheet says to pair a phone first. | NAP-NEIGHBOR lets `invite` offer nearby discovery as a way to reach people. The user still confirms. The guest would first create an auto-accepted Chessmesh neighborhood, because `invite` is unsupported on `nearby`. |
| 6 | The runtime asks for new peer messages 400 ms after the last answer. | Push arrivals to the guest, or poll at 100 ms while a direct link is active. | `outbox.event` is already a push message. Its timing is up to the shell. |

Requests 1 and 2 matter most. Without them, a locked screen or a phone call still costs both players a code and an approval, even though the game itself continues.

The guest needs no change for 1 to 4 and 6. It would adopt 5 once a shell supports it.

## Limits that remain

- Per-signature device authentication and external signers do not offer the session approval. Those players are asked for every move. The shell could say so before the game starts.
- Moves are signed kind 1 events and are readable by the other phone, as before.
- NIP-5D requires shell-mediated signing, so a guest can never sign quietly by itself.

Sources: [Outbox and session approval](https://github.com/nostrocket/hypergolic/blob/93e260d61c2025a478d6f328acb42b60fdff7bed/docs/outbox-routing.md#temporary-approval-for-one-direct-connection), [permit](https://github.com/nostrocket/hypergolic/blob/93e260d61c2025a478d6f328acb42b60fdff7bed/modules/napplet-host/android/src/main/java/org/nostrocket/hypergolic/host/NearbySessionSigning.kt), [Bluetooth link](https://github.com/nostrocket/hypergolic/blob/93e260d61c2025a478d6f328acb42b60fdff7bed/modules/napplet-host/android/src/main/java/org/nostrocket/hypergolic/host/NeighborBluetooth.kt), [header](https://github.com/nostrocket/hypergolic/blob/93e260d61c2025a478d6f328acb42b60fdff7bed/src/shell/WorkspaceNearby.tsx), [NAP-NEIGHBOR](https://github.com/napplet/naps/blob/e17ceb62a74f6bbbc29b80cce014ddaee9fb9b6b/naps/NAP-NEIGHBOR.md), [NAP-OUTBOX](https://github.com/napplet/naps/blob/8865f73d52a4864afee145f28d26520476273927/naps/NAP-OUTBOX.md), [NIP-5D](https://github.com/nostr-protocol/nips/pull/2303).

## Two-phone check

Both phones need this build. An older Chessmesh is named on screen instead of connecting.

1. Connect the phones in the shell, then open **Play nearby** on both. Expect one signing prompt per phone. Choose **Allow this session**.
2. Play 20 moves each at 5+0. Expect no prompt, no waiting message and no acknowledgement delay.
3. Lock one phone for ten seconds mid-game and reconnect in the shell. Expect stopped clocks, then play resuming by itself. Until requests 1 and 2 land, expect the code and one approval again.
4. In an untimed game, move while disconnected. Expect the move to arrive after reconnecting.
5. Finish, then tap **Rematch** on one phone and accept on the other. Expect no new approval.
