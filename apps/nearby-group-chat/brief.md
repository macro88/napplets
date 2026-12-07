# Nearby group chat

**Status** — Clarifying. Working title.

## First release

A student starts a room for classmates. With Wi-Fi and cellular data off, nearby classmates using Hypergolic in the foreground can exchange group text over FIPS on Bluetooth. The same journey should work for passengers traveling together. People come here to talk. Hypergolic handles device discovery, pairing and neighborhood approvals.

## Decisions

- Matt requested a first-party NAP-NEIGHBOR napplet with the familiar feel of a mobile group messenger. FIPS over Bluetooth is the first transport scenario to demonstrate. The guest should use the shell's neighborhood interface so it can work with other supported transports.
- Matt confirmed that the room list mirrors the active account’s neighborhood list. Each entry opens one group conversation. A room appears even before its first message and stays listed when everyone else goes out of range. The WhatsApp and Telegram reference is the familiar conversation list.
- The [NAP-NEIGHBOR draft used by Hypergolic](https://github.com/napplet/naps/blob/7b81774ae8d0ab5c8dc66778d5fe0aae3b4005c3/naps/NAP-NEIGHBOR.md#api-surface) says that `list()` returns every neighborhood the user carries. Hypergolic includes the proximity neighborhood, `nearby`, when supported and enabled. Rooms are distinguished by the shell-provided ID, since two neighborhoods can have the same name.
- The “v0.5.0 UI” chat and the Hypergolic brand book select Two Horizons for dark appearance and Coast Journal for light. Use warm charcoal and sea-glass in dark mode, warm paper and deep teal in light mode, softly rounded controls, readable type and fine dividers.
- Hypergolic's v0.5.0 development source at `c4e7f23d` lets a guest list neighborhoods and request shell-reviewed creation and invitations. The shell owns Bluetooth permissions, pairing and incoming invitations. See `src/neighbor/guest-operations.ts` and `docs/nap-support.md` in the Hypergolic repository.

## Acceptance examples to confirm

- With “Physics” and “Flight” in the shell, and zero reachable peers in “Flight”, the student sees both rooms and can open either. When the shell also lists “nearby”, a third row opens that conversation. Leaving “Physics” in the shell removes its row from the list.
- With mobile data and Wi-Fi off and Bluetooth on, two classmates open the same room on connected phones. One sends “Which page?” and sees the other’s “Page 12” arrive in the same conversation. Each can tell who wrote each message.
- If a classmate declines an invitation in the shell, the chat keeps their existing room list and does not show them as having joined the proposed room.

## Handoff

The room model is settled. Next decision for Matt: should someone sending to “Physics” expect their message to travel along the neighborhood as people share it, or should reading it require an explicit invitation to an encrypted group? The draft allows peers to forward ordinary neighborhood events. The behavior of Send when peers go out of range also remains open.
