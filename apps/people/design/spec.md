# People · Proposed build specification

**Approved design handoff.** See the [implementation notes](../build-spec.md) for current coverage. The [brief](../brief.md) defines outcomes. The [capacity study](capacity.md) separates tunable limits from contract gaps.

## Studio handoff

| Field | Proposal |
| --- | --- |
| nappletType / purpose | `people` · Choose, organise and protect Nostr relationships. Confirm identifier availability before release. |
| topics | nostr, people, contacts, follows |
| NAPs used / requires | `identity`, `outbox`, `storage` for the personal workspace. |
| optional | `common`, `relay`, `lists`, `intent`, `resource`, `theme`, `link`, `fs`. Only declare used integrations on the actual build. |
| SDK helpers | Target the [Notes pin](../../notes/package.json) @napplet/sdk 0.39.0 and @napplet/nap 0.45.0 declarations checked in the installed workspace. Recheck the final lockfile, host profiles and [draft pins](https://github.com/nostrocket/hypergolic/blob/v0.5.0/tools/conformance/specs.json) before build. |
| Data flow | Read current key, then account-specific workspace and observed follows. Page visible public profiles, recent posts, packs and relevant lists. Resolve conflicts before review. Reconcile each approved action by event identity and observed membership. Persist only scoped state. |
| Relay escape hatches | No guest relay I/O planned. The [Common draft](https://github.com/napplet/naps/blob/8cd0eae8550575771bb616a384e2dfbcade31673/naps/NAP-COMMON.md) declares Identity and Relay dependencies. Request Relay only to satisfy that dependency on the Common path. Hypergolic's Outbox alternative cannot be assumed elsewhere. |
| Config schema / keyboard | None initially. Use native controls and ordinary text input. No custom shortcuts. |
| Interop | Invoke a compatible profile via `napplet:profile/open` with one validated hex pubkey. Other actions require verified conventions and the capabilities below. No fixed target publisher, broadcast of keys or guest-selected default. |
| Density / minimum | Compact. No minimum declared. The host supplies the title and window chrome. |
| Theme | Optional. Pass initial and changed shell colours to the [family kit](../../../packages/family-kit/README.md). Use its Coast Journal and Two Horizons defaults with the system appearance when no theme is available. Show selections with a check mark and an accessible pressed state. |
| Output | One self-contained HTML file for a sandboxed frame. Use the injected SDK. No direct networking, browser persistence, camera or address book access, raw signing, browser navigation or direct parent messages. |

A hard requirement is a load condition. A guest can open with no Common write authority and still support browsing, but a read-only demonstration cannot meet the production benchmark.

## Journeys and state

**Following.** Search the loaded relationships locally by public name, key or private fields. Keep private search text out of remote queries. Favourites are shortcuts, not a second copy of the list. All following opens a selector for Following, observed followers and mutuals. Review leads to comparisons, clean-up categories and history. Account tools expose local storage status, backup categories, export, import and copy where supported. A contact detail separates public biography from **Only me** fields. A private nickname never replaces the public identity in a public review.

**Discover.** Offer explicit public search, pasted references, packs, suggestions with named evidence, interests and routes into others' lists. QR is conditional. Do not resolve a private query remotely as a side effect of local filtering. Show a pack's curator, edition, number already followed, separate Members and Recent posts, a multi-selection and a review button. Distinguish follow once from tracking future editions. Use a local subscription record with last-reviewed event ID and membership, refreshed on open and resume. An update never triggers a write. Background push is outside this proposal.

**Groups.** Keep private membership independent of follows. Save a group locally only on confirmed storage success. Offer public sets and packs through explicit, separate publication review. Never publish a private name as a public identifier without review. Preserve edits on refusal where scoped storage permits. List members and recent posts even if no handler exists. A private handoff is conditional on a named, bound recipient and fresh consent. Hide personal annotations, and explain that querying public posts may reveal interests to relays.

**Review and recovery.** Show the current identity, distinct target keys, change direction and what remains intact. Revalidate account, latest list and pack revision before each request. Recompute additions and removals from the new baseline if any change. A decline before dispatch leaves the selection intact. Distinguish partial success from unknown delivery. Never auto-replay. On an unknown receipt, show “Checking whether your follows changed”, use fresh evidence and keep unresolved items separate. An uncertain read cannot create a replacement snapshot. Signer consent belongs to the shell. No operation may overwrite unrelated changes.

**Restore and backup.** Keep verified bases plus ordered differences and periodic full checkpoints. Confirm replay matches the intended event before compacting. Keep at least one usable preceding state during updates. Test retention boundaries and explicit pins, including quota failure. Export requires confirmed categories, authenticated encryption and an interoperable key recovery path. Import verifies identity, format, completeness and authenticity before comparing. Show conflicts rather than silently replacing newer edits. No plaintext export or invented encryption scheme. Do not promise remote erasure when local retention expires.

## Capability and fallback decisions

| Path | Contract and evidence | Failure behaviour or next test |
| --- | --- | --- |
| Active identity | [Identity](https://github.com/napplet/naps/blob/5ac0490461ca6fec2f0d2e45b4835cf9bc08de24/naps/NAP-IDENTITY.md) via `getPublicKey/onChanged/getFollows`. Bind outstanding work to the current account and session. [Switching](https://github.com/nostrocket/hypergolic/blob/v0.5.0/docs/identity-switching.md) can remount guests. | On disconnect discard private views and pending authority. Save navigation incrementally. Ignore retired results. Signed-out visitors see only public content allowed by the host. Never infer account access from a cached key. |
| Public reads | [Outbox](https://github.com/napplet/naps/blob/8865f73d52a4864afee145f28d26520476273927/naps/NAP-OUTBOX.md) `query` with bounded authors and visible windows. Check valid events by kind, author and identifier. Resolve [NIP-01](https://github.com/nostr-protocol/nips/blob/master/01.md) ordering, including tie by lowest ID. | For inbound matches query kind 3 by p tag, then recheck each author without that filter. Label coverage. A missing response proves neither non-reciprocity nor inactivity. Use host-supported search when available, fall back to exact keys and local results. Handle claimed NIP-05 as unverified until verified through a supported path. |
| Follows and reports | `common.encodeNip19/decodeNip19/follow/unfollow/report` when individually supported. [NIP-02](https://github.com/nostr-protocol/nips/blob/master/02.md) requires the complete replacement. Never use visible rows as a basis. | Show read-only status on denial or no support. Reconcile after each batch. Test no-op, interrupted approval and a changed basis. No manual write fallback. |
| Sets, packs, mute | Read [NIP-51](https://github.com/nostr-protocol/nips/blob/master/51.md) 30000 and 39089 public entries through Outbox. Check `lists.supported` per kind, operation and privacy before `add/remove`. | A Lists grant alone does not establish creation, metadata editing, replacement or encrypted reads. [v0.5.0](https://github.com/nostrocket/hypergolic/blob/v0.5.0/docs/capability-contract.md) only documents selected public curation. Require a proven path for each, preserve local work and explain unavailable actions. |
| Storage and files | `storage.getItem/setItem` for bounded per-account indexes and preferences. Optional `fs.info/read/write/pickFile/pickSaveFile` for larger history and user-selected documents. Reserve headroom for recovery. | Report quota failures, offer retry. A virtual save does not mean another device can retrieve the file. Encrypted sync, remote backups, file export and cross-identity transfer need independent round trips. Never use raw keys, shared caches or INC as substitutes. |
| Photos, links, theme | `resource.bytes` for visible images on demand, `link.open` for explicit links, theme as above. | Fall back to initials, visible text and system colour preference. No missing media may move or hide the main action. |
| Other tools | [Intent](https://github.com/napplet/naps/blob/43cb3a4e855570ec4b90b9cc05f0c721e5ad0aab/naps/NAP-INTENT.md) `open/invoke` for registered conventions. Test with a substitute handler and a refused dispatch. | Keep the preview when unavailable. Do not invent a feed payload or assume message, share, zap, contact-picker or QR contracts from a domain label. Verify a conforming path first. A denial sends no private payload to another guest. |

## Frames and interaction

| Available frame | Contents |
| --- | --- |
| Tiny, below 240 px | One current task, compact section switcher, one row per line, no photo strip. Wrap names and reflow controls. Scroll full review before submission. |
| Compact, 240–479 px | Single stack per tab with independent row anchor, filter and selection. Scrollable tabs at large text. Reserve space for the review control. |
| Regular, 480–900 px | At 480–639 retain a full-width list with denser actions and wider previews. From 640 use a list and detail pane when both fit. |
| Wide, above 900 px | Navigation and saved groups at left, searchable list in the centre, author or comparison detail at right. One selection model. |
| Short height or keyboard | Collapse optional photos, allow inline scrolling actions, never cover the focused control. Restore focus by key on return. |

Use 48 px hit areas, keyboard activation, announced selection counts, labelled controls and logical focus order. Loading keeps known text in place. Empty is available only after a successful read. Partial and offline states show the last check with Retry. Protect selections during refresh. Test both themes, enlarged text, narrow frames and missing imagery before considering a build complete.

## Before claiming support

Compare the actual candidate hash, pinned contracts, [Lean trace coverage](https://github.com/nostrocket/hypergolic/blob/v0.5.0/docs/reference-shell-traces.md) and runtime evidence separately. Common and Lists lack traces in the cited model map. Verify preserving edits with controlled accounts and relays, physical Android and iPhone and a second conforming shell. Compare identical bytes and grants from preloaded and ordinary admission. Check screencasts, accessible names and measured timings against v0.2. No evidence from a study counts as a product pass.
