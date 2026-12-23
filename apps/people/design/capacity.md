# Capacity plan for large follow lists

## Hypergolic v0.7.1 · Android build 10

The [release checks](https://hypergolic.sh/capabilities/v0.7.1/tests/) report controlled reads at 10,000 and changes at 5,000. These are tested examples. The limits below belong to the shell. Relays may impose their own limits.

- [Own kind 3](https://github.com/nostrocket/hypergolic/blob/v0.7.1/src/common/follow-bounds.ts) can be read up to 1.5 MiB and 12,000 tags. A [reviewed Common replacement](https://github.com/nostrocket/hypergolic/blob/v0.7.1/docs/common-social.md) has a 960 KiB EVENT frame limit. The enriched 5,000 example below fits. The enriched 10,000 example exceeds the write limit. A smaller batch still sends the entire replacement.
- [Storage](https://github.com/nostrocket/hypergolic/blob/v0.7.1/docs/workspace-storage.md) allows 512 KiB per value and 1 MiB per namespace. History stores changes to public key membership. Churn and pinned copies can still exhaust storage.
- [Public list membership](https://github.com/nostrocket/hypergolic/blob/v0.7.1/docs/public-identity-data.md#public-list-membership) accepts up to 16 keys per approval. The permission review, signer and publication checks are separate from the follow-list capacity tests.

Keep the 5,000-follow production gate open until the guest completes the journey with a real signer and independent relay readback. Measure before raising another limit.

## What has to fit

A [NIP-02 replacement](https://github.com/nostr-protocol/nips/blob/master/02.md) contains the whole resulting list. Sending groups of 16 requested changes still produces a full replacement per approval. Splitting the list into several kind-3 events would lose data.

Reproduction uses UTF-8 compact JSON with empty content, kind 3, a ten-digit timestamp, 64-character author and event ID, and 128-character signature placeholder. Keys are distinct zero-padded 64-character lower-case hex numbers. Each minimal tag contains p and a key. The enriched case appends wss://relay.example and Photographer to every tag. These are synthetic byte counts, not signed relay results.

| Follows | Keys as JSON array | Minimal EVENT frame | Enriched EVENT frame |
| ---: | ---: | ---: | ---: |
| 500 | 33,501 B | 36,851 B | 55,351 B |
| 5,000 | 335,001 B | 365,351 B | 550,351 B |
| 10,000 | 670,001 B | 730,351 B | 1,100,351 B |

The event object alone is ten bytes smaller than the frame. At 5,000 the enriched frame already exceeds 512 KiB. Unbounded user data cannot be captured by a guaranteed count. Include non-ASCII names, extra tags and legacy content in tests.

## Historical baseline and proposals · 12 December 2026

Reference [Hypergolic v0.5.0](https://github.com/nostrocket/hypergolic/tree/v0.5.0) at 21c07dd. Treat proposed numbers as test points. Do not raise every global bound, and do not special-case a bundled app.

| Step | Current evidence | First experiment |
| --- | --- | --- |
| Receive and verify | [Relay query](https://github.com/nostrocket/hypergolic/blob/v0.5.0/src/network/relay-query-contract.ts) caps one event at 64 KiB and a result at 512 KiB. [Identity bundles](https://github.com/nostrocket/hypergolic/blob/v0.5.0/src/identity/identity-contract.ts) allow 256 KiB. | For one-author replacement reads, test a bounded 1 MiB event budget at 5,000 and 2 MiB at 10,000. Budget separately for multiple versions, native transport, verified cache and message envelopes. Avoid increasing the ordinary feed budget just to serve one list. |
| Project keys | [Identity projection](https://github.com/nostrocket/hypergolic/blob/v0.5.0/src/identity/identity-projection.ts) checks 256 matching tags before deduplication. | Exercise 5,000 and 10,000 plus one and duplicates with an independent byte ceiling. Do not truncate or substitute empty on overflow. |
| Review and publish | [Outbox](https://github.com/nostrocket/hypergolic/blob/v0.5.0/src/outbox/publication-contract.ts) caps EVENT at 8 KiB. Native [Android](https://github.com/nostrocket/hypergolic/blob/v0.5.0/modules/napplet-host/android/src/main/java/org/nostrocket/hypergolic/host/NativeOutboxPlan.kt) and [iOS](https://github.com/nostrocket/hypergolic/blob/v0.5.0/modules/napplet-host/ios/NativeOutboxPlan.swift) check native frame bounds too. | Test matching publication budgets. Capture the complete replacement through planning, review, signer, native transport, receipt and independent readback. Preserve unrelated tags and content. Keep subscription requests and approval batch sizes separately bounded. |
| Retain history | [Storage](https://github.com/nostrocket/hypergolic/blob/v0.5.0/docs/workspace-storage.md) allows 256 KiB per value and 512 KiB per namespace. [Documents](https://github.com/nostrocket/hypergolic/blob/v0.5.0/docs/documents.md) has 128 KiB operations, 2 MiB files and 8 MiB total. | Thirty daily minimal 5,000-entry events alone take 10,960,230 bytes. Use verified checkpoints and changes between them. Measure 30 days of churn plus 12 monthly versions and pins. Increase scoped quotas only after measuring. Never purge pinned copies silently. |

## Other checks from the original study

- The [Swift outgoing frame encoder](https://github.com/nostrocket/hypergolic/blob/v0.5.0/modules/napplet-host/ios/PublishedRelayWebSocketClientFrames.swift) uses only short and two-byte extended lengths. A single frame of 65,536 bytes or more needs a larger encoding path. The [Android encoder](https://github.com/nostrocket/hypergolic/blob/v0.5.0/modules/napplet-host/android/src/main/java/org/nostrocket/hypergolic/host/PublishedRelayWebSocketClientFrames.java) already includes the eight-byte form. Verify the actual publication path at 65,535 and 65,536 on both. A socket read chunk size is separate from the logical message limit.
- Relay operators can set their own [NIP-11 message and tag limits](https://github.com/nostr-protocol/nips/blob/master/11.md). Test complete acceptance, split acceptance, all refusals and a lost receipt. Never silently change destinations or delete tags to fit. A confirmed write on one relay does not prove agreement everywhere.
- [Common social access](https://github.com/nostrocket/hypergolic/blob/v0.5.0/docs/common-social.md) currently depends on reviewed published admission. Preloading the same verified publication and granting equal terms requires an admission test, not extra bytes. Likewise private backup encryption, safe cross-account copy, contact exchange, camera input, supported list operations and a recipient-bound feed convention need capability evidence.
- A [32 KiB Intent payload](https://github.com/nostrocket/hypergolic/blob/v0.5.0/docs/intent-inc.md) cannot carry 500 ordinary JSON hex keys, even before envelope overhead. A larger supported transfer still needs one-time consent and a confirmed destination. Keep the preview when the operation cannot be completed safely.

## Acceptance before choosing new defaults

Test 0, 107, 108, 256, 257, 500, 5,000, 5,001, 10,000 and 10,001 entries and exact byte boundaries. Use controlled relays and isolated identities. Measure peak memory, time to first useful row, local search latency, event sizes, approval duration and cancellation under concurrency on both phones. Include a signer round trip, a stale version, an account change, a full store and a competing edit. Independently check resulting event IDs and every retained tag and content field. A safe refusal is required outside supported limits. Within the 5,000 target, refusal alone cannot pass.
