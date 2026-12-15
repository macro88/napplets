# How People uses the shell

The [approved design](design/spec.md) and [capacity study](design/capacity.md) describe the target. This implementation uses the pinned SDK and the shell's injected domains. Direct relay escape hatches: none. Relay is optional to satisfy Common's dependency. People never opens a socket.

Outbox supplies public events. Identity supplies the active key and a secondary follows check. Only complete readings can replace a previous snapshot. Common receives selected public references after a fresh account, edition and follow-list check. The shell owns replacement, preservation of tags, signing and publication. A successful receipt alone cannot close the review. The guest checks the resulting membership and any returned event ID. The comparison history records public key sets, not reusable signed events.

Local storage holds a per-key address book, view state and a dictionary of changes with time-based retention and pins. This is local storage with no guarantee of encryption, portability or remote deletion. Private queries never initiate public search. The guest never forwards a group to another app. Public reads can disclose interest in a key to relays. Only an explicit new public title and the reviewed public keys go to Lists.

[Supported paths, limitations and verification](README.md).

## Verification on 12 December 2026

Unsigned HTML, 107,568 bytes. SHA-256 `f883ee0058513774c0e6d5a1cb35f2b120760bb914c034f91104e8907f2a21dd`. Built with Node 24.20.0, pnpm 10.34.5, SDK 0.39.0, NAP 0.45.0 and Vite plugin 0.18.0. [The tests](tests/people.spec.ts) read the compiled artifact and use [an offline host](../../gallery/people-host.js). The gallery injects synthetic photography and accounts only after checking the HTML hash. The listing capture was reproduced byte for byte at 390 × 844.

- Six starter guidance checks, strict type checking and 21 cases in each of Chromium and WebKit passed. The mock host uses deterministic key references and fabricated events. These tests cover guest decisions and calls. They cannot prove cryptography, user consent at the signer, relay delivery or compatibility on a phone.
- Exercises include 14 → 17 → 16 follows, a denied profile route, 10 pack additions and 5 removals, an edition race, changed metadata, a lost receipt, 16 + 4 with refusal, one batch of 20, 23 partial results against 1,500, selective recovery, retention and quota failure, search and identity changes, a public pack with a new title, inactivity periods and narrow frames.
- An enriched 5,000-key mock list survived removal and selective restoration with exact ordered tags. Another case found the last key in 10,000 without complete names or images. The [capacity gate](design/capacity.md) stays open for real hosts. Neither is a timed full-name benchmark.
- Conformance CLI 0.7.8 passed eight checks for boot, isolation, message envelopes, ports, reduced capabilities and keeping the verified document. It skipped five unresolved publication manifest checks and unmeasured teardown. Separate tests compare HTML, icon and screenshot digests to the local unsigned manifest.
- [Reference-shell fixtures](https://github.com/nostrocket/hypergolic/tree/v0.5.0/tests/reference-shell/fixtures) at Lean model revision `7fa21cd5bb54e4772879aeef08b0905d561c9016` inform the Identity check. The guest requests the current public key and shows the signed-out view for the empty result (identity step 3). After a new identity starts a follows request, retiring that session suppresses a late result (identity-teardown steps 3–6). The test uses a full synthetic key, a session switch in place of port closure and a nonempty late reply so leakage is observable. The injected SDK host does not exercise wire correlation. No proof of Common replacement, Lists publication, transport or complete lifecycle behaviour is implied.

## Remaining acceptance

Hypergolic v0.5.0 was inspected as source only. Name searches may require an explicit search relay under Public search options. Retest with isolated relays, approved signer access, current and raised byte budgets and independent tag/content comparison. Repeat on a second shell, both physical phones, supported and refused permissions, and equivalent bundled and ordinary launch routes. Full production acceptance still requires the unsupported private transfer and recovery paths, participant comparison and accessibility recordings described in the [brief](brief.md).
