# Nearby group chat

**Status** — Clarifying. Working title.

## First release

A student starts a room for classmates. With Wi-Fi and cellular data off, nearby classmates using Hypergolic in the foreground can exchange group text over FIPS on Bluetooth. The same journey should work for passengers traveling together. People come here to talk. Hypergolic handles device discovery, pairing and neighborhood approvals.

## Decisions

- Matt requested a first-party NAP-NEIGHBOR napplet with the familiar feel of a mobile group messenger. FIPS over Bluetooth is the first transport scenario to demonstrate. The guest should use the shell's neighborhood interface so it can work with other supported transports.
- The “v0.5.0 UI” chat and the Hypergolic brand book select Two Horizons for dark appearance and Coast Journal for light. Use warm charcoal and sea-glass in dark mode, warm paper and deep teal in light mode, softly rounded controls, readable type and fine dividers.
- Hypergolic's v0.5.0 development source at `c4e7f23d` lets a guest list neighborhoods and request shell-reviewed creation and invitations. The shell owns Bluetooth permissions, pairing and incoming invitations. See `src/neighbor/guest-operations.ts` and `docs/nap-support.md` in the Hypergolic repository.

## Acceptance examples to confirm

- With mobile data and Wi-Fi off and Bluetooth on, two classmates open the same room on connected phones. One sends “Which page?” and sees the other’s “Page 12” arrive in the same conversation. Each can tell who wrote each message.
- If a classmate declines an invitation in the shell, the chat keeps their existing room list and does not show them as having joined the proposed room.

## Handoff

Proposed first interaction: each named neighborhood appears as one room. Someone who has already joined “Physics” can tap its name and start chatting. Decide whether the class also needs separately named conversations inside that neighborhood. The audience for messages and behavior when peers go out of range still need agreement.
