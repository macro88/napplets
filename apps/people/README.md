# People

Choose who to follow on Nostr. Open **Discover → Coastal photographers** in the offline gallery, read recent posts, choose two people and open Review. Open a name for a closer look. The tick changes the selection. Only the approval step asks the shell to change your public follows. The gallery uses synthetic accounts, simulated approvals and temporary data.

![Selecting two people for review in a sample pack](artwork/members.png)

## What works

- Following restores the first visible public key and its position within the saved view. New follows above it have a shortcut back to the start. A saved list is read-only while People checks for changes. A partial check keeps edits paused.
- Rows show public keys immediately. Visible names load first and photos use the optional Resource permission. Selecting a key stays independent of its display name. **Show more** reveals the next page even when profile requests are slow.
- Search loaded names, keys and local contact details in Following. Discover searches loaded profiles by default. For a public name search, select a NIP-50 relay under **Public search options** or enter its WSS address. A relay failure leaves local matches available. Topic search uses public relays. Paste an npub, nprofile or hex key to open the person directly. Shared follows and follower counts reflect the relays checked.
- Type a NIP-05 address and choose **Check** to contact the named domain. People checks whether its returned key and the latest public profile agree. The domain sees the requested name. Relay hints in the response are ignored. The shell must reject redirects for NIP-05. Profile claims alone are unverified.
- Choose **Public key and actions → Public lists and mutes** on a profile to review one public membership change. Creating a list or pack from a group uses a separate public title. Each batch shows at most 16 keys and needs its own approval. If a later batch is declined, the earlier approved members stay public.
- Save private groups, contact details and favourites on this device. Preview posts from people you do not follow. Subscribe to check for pack changes when opening Groups. Review additions and removals separately.
- In **Following → Review**, inspect possible changes, pin a snapshot or restore selected missing keys. A restore adds people back without recovering their old relay hints or petnames. Review clues include similar names, missing metadata, move announcements in English bios, muted follows, apparent non-reciprocity and old short posts. Never infer inactivity from a missing response.
- Changes use batches of 16 by default. Request one approval for a larger selection when supported. A partial or uncertain response requires a fresh check. Never retry a public change solely because a receipt is missing.

## Shell support

| Capability | Behaviour |
| --- | --- |
| Identity, Outbox, Storage (required) | Active account, public reads and account-scoped local data. A signed-out session can browse public results where allowed. Failed list reads pause edits. Storage failure leaves changes unconfirmed. |
| Common, Relay | Optional key conversion, follow, unfollow and report. Without Common, following is read-only. Local groups and separately authorised Lists operations remain available. All relay access goes through the shell. |
| Lists and Relay | Create follow sets and starter packs, change public membership and manage public mutes. People checks the advertised public-key kinds before each request. The shell handles approval and signing. |
| Resource, Theme, Link, Intent | Optional photos and explicit NIP-05 checks, colours, explicit website opening and full profile routing. Fallbacks are initials, system appearance and an in-place profile. |
| FS | Optional QR image selection requires a compatible picker and BarcodeDetector. Paste a public key otherwise. |

### Hypergolic v0.7.1 for Android

Review Lists access again when the shell prompts you. Public list changes also require Relay, Identity and a compatible signer. If a batch is declined, the remaining selection stays available. If a reply is lost, check the public list before starting another change.

The [release checks](https://hypergolic.sh/capabilities/v0.7.1/tests/) cover controlled reads at 10,000 follows and changes at 5,000. A list can be readable and still too large to change. See the [byte limits and open checks](design/capacity.md).

**Unsigned development build.** Private data stays in local shell storage. Clearing it can remove history and private details. There is no encrypted sync, portable backup, phone contact exchange, cross-account copy, direct camera access, private feed transfer, messaging or zap route in this build. Only public posts are previewed. A public query can expose interest in its authors to relays. No phone, signer, publication or bundling result is claimed.

## Build and verify

Use the [workspace](../../README.md) Node and pnpm pins. From the repository root run `pnpm install --frozen-lockfile`. With Chromium and WebKit installed, run `pnpm family:check`, `pnpm --dir apps/people verify` then `pnpm exec napplet-conformance apps/people/dist`. The single-file artifact is `apps/people/dist/index.html`. Run `pnpm guests:verify`, `pnpm guests:quality`, `pnpm gallery:build --use-built-guests` and `pnpm gallery:verify` for workspace coverage.

Set `PEOPLE_SHOTS` to an absolute directory outside the checkout when running verification to capture the [family kit](../../packages/family-kit/README.md) views in both appearances. The gallery listing uses `chromium/members-light.png` from that run.

See the [brief](brief.md), [implementation notes](build-spec.md), [tests](tests/people.spec.ts), [approved studies](design/README.md) and [capacity plan](design/capacity.md). The 5,000-follow gate requires a real shell and independent readback. Larger simulated accounts exercise guest behaviour only.
