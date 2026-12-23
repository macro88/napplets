# Shortwave

**Status** — Ready for design. Matt confirmed the full first-release recap and requested design and build on 7 December 2026. Product title: Shortwave.

## First release

A student starts a room for classmates. With Wi-Fi and cellular data off, nearby classmates using Hypergolic in the foreground can exchange group text over FIPS on Bluetooth. The same journey should work for passengers traveling together. People come here to talk. Hypergolic handles device discovery, pairing and neighborhood approvals.

## Decisions

- Matt requested a first-party NAP-NEIGHBOR napplet with the familiar feel of a mobile group messenger. FIPS over Bluetooth is the first transport scenario to demonstrate. The guest should use the shell's neighborhood interface so it can work with other supported transports.
- Matt confirmed that the room list mirrors the active account’s neighborhood list. Each entry opens one group conversation. A room appears even before its first message and stays listed when everyone else goes out of range. The WhatsApp and Telegram reference is the familiar conversation list.
- Each room row indicates whether the shell currently reports a reachable peer. Use a small green dot and a short visible label such as “2 reachable” when the count is positive. At zero, remove the dot and show “None reachable”. Derive the indicator from the neighborhood’s `reachable` count and update it as connections change. A reachable peer is a directly connected device. Reading a conversation and receiving a message are separate observations.
- Matt chose “No expectation of privacy” for room chat. Send ordinary signed messages to the selected neighborhood. A peer may forward or publish what it receives. Use plain wording in room details, such as “People can forward messages outside this room.” App-level group encryption is outside the first release.
- Matt confirmed that tapping Send with nobody reachable queues the message. Show one outgoing bubble marked “Waiting for a connection”. Keep the pending message on this phone for the sending account and room. Resume the send when the napplet is active and that room has a usable connection, respecting the shell’s signing and publication review.
- The [NAP-NEIGHBOR draft used by Hypergolic](https://github.com/napplet/naps/blob/7b81774ae8d0ab5c8dc66778d5fe0aae3b4005c3/naps/NAP-NEIGHBOR.md#api-surface) says that `list()` returns every neighborhood the user carries. Hypergolic includes the proximity neighborhood, `nearby`, when supported and enabled. Rooms are distinguished by the shell-provided ID, since two neighborhoods can have the same name.
- The “v0.5.0 UI” chat and the Hypergolic brand book select Two Horizons for dark appearance and Coast Journal for light. Use warm charcoal and sea-glass in dark mode, warm paper and deep teal in light mode, softly rounded controls, readable type and fine dividers.
- Hypergolic's v0.5.0 development source at `c4e7f23d` lets a guest list neighborhoods and request shell-reviewed creation and invitations. The shell owns Bluetooth permissions, pairing and incoming invitations. See `src/neighbor/guest-operations.ts` and `docs/nap-support.md` in the Hypergolic repository.

## Acceptance examples

- With “Physics” and “Flight” in the shell, and zero reachable peers in “Flight”, the student sees both rooms and can open either. When the shell also lists “nearby”, a third row opens that conversation. Leaving “Physics” in the shell removes its row from the list.
- While the student is looking at the room list, the last reachable classmate in “Physics” goes out of range. The green “1 reachable” changes to “None reachable” in the same row. When that device reconnects, “1 reachable” returns with its green dot. Both states are distinguishable from the text alone.
- With mobile data and Wi-Fi off and Bluetooth on, two classmates open the same room on connected phones. One sends “Which page?” and sees the other’s “Page 12” arrive in the same conversation. Each can tell who wrote each message.
- Mira taps Send in “Physics” while nobody is reachable, closes the napplet and reopens it under the same identity. Her message still appears once as “Waiting for a connection”. When a classmate reconnects and the shell confirms that a phone accepted the event, the same bubble changes to “Sent”. If the connection drops mid-send and the outcome is unknown, keep the message and show that the handoff is unconfirmed. Retrying the same message must leave a single bubble on each phone.
- If a classmate declines an invitation in the shell, the chat keeps their existing room list and does not show them as having joined the proposed room.

## Handoff

Delivery rule: once Hypergolic confirms a peer accepted the event for that room, retire the pending send and retain the message in the conversation. The sender tracks one outgoing message. A neighbourhood exposes direct peers and has no complete membership roster. A room acknowledgement cannot establish who else received or read it. Keep the message identity stable across retries so receiving the same message twice creates one bubble. [NAP-NEIGHBOR scope and delivery semantics](https://github.com/napplet/naps/blob/7b81774ae8d0ab5c8dc66778d5fe0aae3b4005c3/naps/NAP-NEIGHBOR.md#non-goals)

Matt confirmed late-arrival catch-up. If Mira leaves after Ben receives “Page 12”, Jo can open Physics later and see it from Ben when his reachable phone permits history reads. Jo sees one copy even if several phones provide it. When no reachable phone holds a shareable copy, the app shows the history actually available.

## Build spec

Build one portable group-text guest, `nearby-group-chat`. Require Neighbor for the room list, Identity for authorship, Storage for the durable queue and Outbox for room-scoped reads and reviewed publishes. Theme is optional. The system appearance supplies a fallback. Use the named room address only as a routing option. A closed or refused review leaves the text recoverable.

Start with a list on phones and a list beside the conversation on wide frames. Give each room a small landscape medallion, a name, a last-message preview and a reachable count. Keep the composer in reach below the scrolling conversation. Follow the Studio family kit for Two Horizons and Coast Journal. The primary action is Send. Tapping the room header reveals sharing details.

## Visual identity, 9 December 2026

Matt selected the orange waveform speech-bubble mark and coastal photographic direction after reviewing the generated design board. The icon, coastal artwork and room photographs are original generated assets. Use Two Horizons charcoal and orange, Coast Journal paper and rust, with green reachability indicators. Discover displays the icon and real dark and light captures from the built guest.


## Family kit

Keep the waveform icon, coastal photographs and the green dot alongside the reachable count. Use the kit’s controls and colours across the room list and conversation. The open room name is the content title. Send owns the filled action while chatting. Opening a sheet moves the filled action to Create room or Invite people, including when two panes are visible.
