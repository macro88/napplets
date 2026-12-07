# Nearby group chat

**Status** — Clarifying. Working title.

## First release

A student starts a room for classmates. With Wi-Fi and cellular data off, nearby classmates using Hypergolic in the foreground can exchange group text over FIPS on Bluetooth. The same journey should work for passengers traveling together. People come here to talk. Hypergolic handles device discovery, pairing and neighborhood approvals.

## Decisions

- Matt requested a first-party NAP-NEIGHBOR napplet with the familiar feel of a mobile group messenger. FIPS over Bluetooth is the first transport scenario to demonstrate. The guest should use the shell's neighborhood interface so it can work with other supported transports.
- Matt confirmed that the room list mirrors the active account’s neighborhood list. Each entry opens one group conversation. A room appears even before its first message and stays listed when everyone else goes out of range. The WhatsApp and Telegram reference is the familiar conversation list.
- Each room row indicates whether the shell currently reports a reachable peer. Use a small green dot and a short visible label such as “2 reachable” when the count is positive. At zero, remove the dot and show “None reachable”. Derive the indicator from the neighborhood’s `reachable` count and update it as connections change. A reachable peer is a directly connected device. Reading a conversation and receiving a message are separate observations.
- Matt chose “No expectation of privacy” for room chat. Send ordinary signed messages to the selected neighborhood. A peer may forward or publish what it receives. Use plain wording in room details, such as “People can forward messages outside this room.” App-level group encryption is outside the first release.
- The [NAP-NEIGHBOR draft used by Hypergolic](https://github.com/napplet/naps/blob/7b81774ae8d0ab5c8dc66778d5fe0aae3b4005c3/naps/NAP-NEIGHBOR.md#api-surface) says that `list()` returns every neighborhood the user carries. Hypergolic includes the proximity neighborhood, `nearby`, when supported and enabled. Rooms are distinguished by the shell-provided ID, since two neighborhoods can have the same name.
- The “v0.5.0 UI” chat and the Hypergolic brand book select Two Horizons for dark appearance and Coast Journal for light. Use warm charcoal and sea-glass in dark mode, warm paper and deep teal in light mode, softly rounded controls, readable type and fine dividers.
- Hypergolic's v0.5.0 development source at `c4e7f23d` lets a guest list neighborhoods and request shell-reviewed creation and invitations. The shell owns Bluetooth permissions, pairing and incoming invitations. See `src/neighbor/guest-operations.ts` and `docs/nap-support.md` in the Hypergolic repository.

## Acceptance examples to confirm

- With “Physics” and “Flight” in the shell, and zero reachable peers in “Flight”, the student sees both rooms and can open either. When the shell also lists “nearby”, a third row opens that conversation. Leaving “Physics” in the shell removes its row from the list.
- While the student is looking at the room list, the last reachable classmate in “Physics” goes out of range. The green “1 reachable” changes to “None reachable” in the same row. When that device reconnects, “1 reachable” returns with its green dot. Both states are distinguishable from the text alone.
- With mobile data and Wi-Fi off and Bluetooth on, two classmates open the same room on connected phones. One sends “Which page?” and sees the other’s “Page 12” arrive in the same conversation. Each can tell who wrote each message.
- If a classmate declines an invitation in the shell, the chat keeps their existing room list and does not show them as having joined the proposed room.

## Handoff

Next decision for Matt — when a student writes a message while nobody is reachable, should Send queue it for the next connection, or should the text stay as an editable draft for the student to send? The [draft’s delivery semantics](https://github.com/napplet/naps/blob/7b81774ae8d0ab5c8dc66778d5fe0aae3b4005c3/naps/NAP-NEIGHBOR.md#non-goals) make delivery best effort. The UI must distinguish holding text locally from handing it to the shell.
