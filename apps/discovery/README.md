# Napplet discovery catalog

Browse, search and inspect signed named Napplet publications. The guest reads the shell’s Network relays and can ask Hypergolic to open the exact release shown through native review.

## Try Discovery

[Open Discovery in the playground](https://macro88.github.io/napplets/discovery/), search for **Orbit**, and open **Orbit Tiles** to inspect its publication. The browser preview uses three sample listings and works without an account. Hypergolic ships a bundled copy that reads real relay data. A standalone signed release address has yet to be published.

## Build and verify

From the workspace root, use Node.js 24.20.0 and pnpm 10.34.5.

```sh
pnpm install --frozen-lockfile
pnpm --filter @napplets/discovery exec playwright install chromium webkit
pnpm --filter @napplets/discovery verify
pnpm exec napplet-conformance apps/discovery/dist
```

The build writes one unsigned `dist/index.html` and prints its size and SHA-256. The artifact includes its runtime license notices. The browser tests inject a test shell and signed fixtures. The shipped directory reads from the active shell. Browser tests exercise Chromium and WebKit. Upstream conformance runs the built artifact in a sandboxed Chromium reference shell. Its unsigned run covers boot, wire messages, forbidden globals and missing capabilities. Signed-manifest checks need an actual release event. The runner reports lifecycle teardown as unmeasured.

## Guest contracts

- The pinned `@napplet/sdk` 0.27.2 uses `relay.query` for kind 35129 and matching kind-0 profiles. Theme and resource access are optional. Publishers and app identifiers remain separate, even when names match.
- The catalog reads the [named NIP-5D draft](https://github.com/dskvr/nips/blob/c041f84667c1781c3c1d5bfbd970943131b38cc9/5D.md) and the [legacy single-file format](https://github.com/napplet/web/blob/54a1fe6a3dd050e06c4a6081cda9091ea0a23ae7/apps/docs/guide/event-migration.md). Legacy aggregate and HTML hashes keep their distinct meanings. The current admission profile requires a nonempty exact identifier of at most 255 UTF-8 bytes.
- Hypergolic’s schema-v2 support report describes published capability and format availability. The exact-open API is Hypergolic-specific. The bundled guest calls `window.hypergolic.publishedOpen.open(naddr, eventId)` when version 1 is available. The host resolves the target using Lookup relays and verifies the release. Settings fallback resolves the latest eligible revision at an address, which can differ from the release shown.
- Media uses the host’s configured Blossom download origins. The guest checks SHA-256, static image format and dimensions before decoding before displaying a Blob image. Unavailable media leaves the listing intact.

## Coverage

The initial window starts at refresh time. Load more queries progressively older publications, with up to 20 successful queries per window and bounds of 250 signed events and 4 MiB of verified metadata. The catalog reports a gap if a timestamp boundary saturates the relay limit. The host can return partial coverage even when a query succeeds.

Search covers loaded titles, descriptions, topics, identifiers and fetched publisher names. It accepts exact signing keys, npubs, named addresses and event IDs. Profile reads prioritize the first 12 matching rows and the detail selection. Search also looks up publisher names for up to 24 loaded rows, within a session-wide limit of 48 publishers. Games, Tools and Creative use signed `t` tags. All also includes publications with unrecognized or missing topics.

Verified results stay in memory for this guest session. A failed refresh marks the last results stale and pauses Open until refresh succeeds. A bounded high-water mark prevents older versions seen on partial relays from replacing versions already observed in this session. The directory does not track NIP-09 deletions, so it has no durable offline index. Release acceptance on Android and iOS requires a separate Hypergolic run.
