# Activity · Design handoff

**12 December 2026 · Proposed for visual review.** [Seventeen acceptance examples](brief.md) define the first release. [Study boards and icon](design/README.md) show the proposed treatment. Technical choices below are design assumptions for validation during Build.

## Build spec

```yaml
nappletType: activity
purpose: Find and answer public conversations across Nostr without losing the next question.
topics: [nostr, replies, mentions, activity]
NAPs used: "Identity, Outbox and Storage required. Common, Relay, Resource, Theme and Intent optional."
requires: [identity, outbox, storage]
optional: [common, relay, resource, theme, intent]
optional domains and fallbacks:
  common: Keep undecoded references as text and qualify only independently verified mentions.
  relay: Omit dependent Common features where required by the host.
  resource: Show initials and text.
  theme: Use local paper or charcoal palette.
  intent: Keep the exchange inline.
SDK helpers:
  identity: [getPublicKey, onChanged, getRelays, getFollows, getMutes, getZaps]
  outbox: [query, subscribe, getEvent, publish]
  storage: [getItem, setItem, removeItem]
  common: [decodeNip19]
  resource: [bytes]
  theme: [themeGet, themeOnChanged]
  intent: [open]
data flow: Account → public event candidates → verified relationships → two views sharing read IDs. Draft → reviewed public reply → receipt.
relay escape hatches: none
config schema: none
interop: Outbound reader handoff only
archetype metadata: none
INC topics: none
intent dispatch: Shell-reviewed open for the exact selected question when a matching reader contract exists
density: Compact controls with scalable 17 px reading text on phones
tiers: Tiny stacked, compact single pane, regular text and context, wide list and exchange, short height scrolls controls away
minimum size: none
theme: "Optional. Paper #F8F5EE / ink #25241F / rust #AA4708. Charcoal #22211F / ivory #F8F5EE / orange #F5A04B."
states: "Loading replies… | No public replies found on the relays checked | Some replies may be missing · Retry | Connect an account in your shell · Retry"
```

Use the [Notes package](../notes/package.json) as a reference for SDK 0.39.0, NAP 0.45.0 and plugin 0.18.0. Recheck the selected packages and [manifest rules](https://github.com/nostr-protocol/nips/pull/2303) before Build. Relay is listed solely for Common’s dependency where enforced. Remove it if the selected contract permits. Use no raw relay calls. Guard every optional namespace and handle refused operations independently. The shell owns network access, identity, storage, review and signing. No browser storage, direct fetches, keys, push, private-message access, wallet or background guest worker.

## How a question reaches the inbox

1. **Identify the reader.** Bind all work to the active public key and a session generation. On change, cancel subscriptions, stop timers and clear the visible content, pending reviews, images and counts before starting another read. Reject stale callbacks. An [empty key](https://github.com/nostrocket/hypergolic/blob/v0.5.0/docs/public-identity-data.md) means show the account prompt. Never ask for a signature to read.
2. **Find candidates.** Use independent bounded [Outbox](https://github.com/napplet/naps/blob/8865f73d52a4864afee145f28d26520476273927/naps/NAP-OUTBOX.md) searches for conversation kinds 1 and 1111, interaction kinds 7, 6 and 16, and follow lists of kind 3. Combine separate lower-case p and upper-case P searches with targeted e, a and q searches for known authored IDs and addresses. Keep replies independent of reaction page limits. Request permitted read-relay hints. Subscribe while active, overlap history on reconnect and deduplicate verified events by ID. Bound parent and profile lookups. Ignore self-generated alerts while retaining the author’s own replies in context.
3. **Check who answered whom.** For [note threads](https://github.com/nostr-protocol/nips/blob/f6a79e472742d4fe925337906ce0adf0a771fff9/10.md), use the marked reply or a lone root for a first-level answer. For [comments](https://github.com/nostr-protocol/nips/blob/f6a79e472742d4fe925337906ce0adf0a771fff9/22.md), uppercase tags identify the root and lowercase tags the immediate parent. Resolve authors against actual events. Preserve address and revision where known. An inherited participant tag cannot establish a direct answer. A missing parent leaves the child readable with **Original unavailable · Retry** where independently eligible. Withhold uncertain labels and unsafe reply targets.
4. **Give each item one identity.** A verified [inline mention](https://github.com/nostr-protocol/nips/blob/f6a79e472742d4fe925337906ce0adf0a771fff9/27.md) or [quote](https://github.com/nostr-protocol/nips/blob/f6a79e472742d4fe925337906ce0adf0a771fff9/18.md) qualifies independently. A reply that also mentions the reader has one row and one read decision. Discussions between others on my work belong in All unless a separate reason qualifies. Keep unrelated posts out. Handle text and profile names as untrusted plain text.
5. **Apply exclusions before showing content or counting.** Honour known mutes and host exclusions before previews, counts or remote media. If mute access fails, disclose limited filtering and suppress optional previews. Conversations starts at Everyone. Following uses my observed follow set. Wider Network adds one hop through those keys’ current public lists, with bounded batches and cycle removal. Explain incomplete coverage or an unavailable filter. Never silently widen a selection. All remains independent.
6. **Expose limits.** [Hypergolic v0.5.0](https://github.com/nostrocket/hypergolic/blob/v0.5.0/docs/outbox-routing.md) bounds queries at 200 results and subscription backfill at 32. Authorless fallback routing can miss the reader’s inbox relays. Test a reply present on only one read relay. Overlap inclusive boundaries, split saturated ranges and retain unresolved gaps across reconnect. A full second of tied timestamps, missing peers or untagged mentions can limit coverage. Preserve loaded items and position on failure. Distinguish a partial result, total failure and a successful empty search.

## What stays new

**Proposed threshold for testing.** Mark an item read after 1.5 uninterrupted seconds with its author and at least half its message visible in the active pane. For a message taller than the pane, use its opening lines and author. Pause on scroll, obscuring sheets, loss of focus or backgrounding. Reset on exit or row reuse. Test fast scrolling, assistive reading focus and the two visible questions with readers before settling the timing. Exclude related previews such as Lee’s question under **More on this article** and secondary list rows while the editor has focus. A collapsed group summary never marks unseen members read.

**Mark all.** Use the overflow menu in Conversations and a visible action beside Today in All. Name the scope in the label. Snapshot every known matching unread ID, including offscreen and pending items. In Conversations honour the selected audience and label a narrowed action accordingly. All covers every category including collapsed groups. Apply the same IDs in both views. Exclude later arrivals and previously unseen backfill. A new reaction changes only its group. A new answer has its own unread ID.

**Position.** Reserve space for the count beside the audience control. Persist the view, audience, question ID, text offset, scroll offset and focus target per account. Hold new replies apart until the reader taps the cue. Freeze that batch and land on the earliest created reply, breaking ties by ID. Admit a delayed older reply once. Later arrivals form a new batch. Other updates preserve the anchor. Restore the passage after reflow, image loading, reply or handoff. If the row disappears explain the change and focus the nearest surviving neighbour.

**Local durability.** Namespace [Storage](https://github.com/napplet/naps/blob/f71e84ebca7474db260346cbfc2d88f41b4e421e/naps/NAP-STORAGE.md) by schema and account. Separate read IDs, pending IDs, anchors, follow observations, drafts and pending publication states. Bound the review history to a disclosed local window, evict expendable media and history before unsent text, and never silently drop unresolved sends. On failure show **Read status lasts for this session** or **Draft could not be saved** next to the affected control. Test restart, concurrent windows, exhaustion and version change. No promise of migration or cross-device recovery.

## What All adds

- Group [reactions](https://github.com/nostr-protocol/nips/blob/f6a79e472742d4fe925337906ce0adf0a771fff9/25.md) and reposts separately by validated target and action. Count distinct keys for people and IDs for actions. Expand to individual reactions, names, distinguishing key fragments and times. One actor can act twice. Keep a way to reach every member beyond the three-person preview.
- Establish a silent baseline of [follow lists](https://github.com/nostr-protocol/nips/blob/f6a79e472742d4fe925337906ce0adf0a771fff9/02.md). Requery each candidate author without the recipient filter to catch removals. Compare winning revisions by time then lowest ID. First sighting after baseline permits **follows you** with observation time. Only comparable absent-to-present revisions permit **started following you since the last check**. Unrelated edits stay silent.
- Admit [zaps](https://github.com/nostr-protocol/nips/blob/f6a79e472742d4fe925337906ce0adf0a771fff9/57.md) only with validated receipt, provider, signed request, recipient, invoice amount and description binding. Verify target references against the receipt and request before attributing a post. A profile zap can have no post. Respect anonymity. Never identify the provider as the sender. Count nothing unverified. A public message also qualifies for Conversations. Receipt validation establishes no payment settlement.

## Answer without losing the question

Keep **Reply** and **Open thread** distinct. Save editable text on change with ordered revisions keyed by account and exact question ID. Show the author and **Public reply** beside Send. Audience filtering controls incoming rows only. Recheck the account, target and draft revision before review. Publish a kind 1 NIP-10 reply for a short note or kind 1111 NIP-22 comment for an article or video discussion. Carry the original root and exact selected parent with correct kinds, authors and references. Route to the intended inbox through the shell.

| Outcome | What the reader sees |
| --- | --- |
| Refused before signing | Restore the exact editable text including whitespace. No send or retry. |
| Signed, acknowledgement missing | Preserve submitted text and **Delivery unconfirmed** across reopen. Lock duplicate submission. Only promise automatic retry if the shell covers this publication. |
| Acceptance confirmed for this event | Show **Published** once, reconcile the echo by ID, clear the warning and remove only the corresponding draft revision. |
| Definite rejection | Explain the failure. Keep the text and offer a new review only after the previous attempt has definitively ended. |

## Three open acceptance checks

1. **Retry and receipt, case 08.** The [released host](https://github.com/nostrocket/hypergolic/blob/v0.5.0/docs/outbox-routing.md#review-publication-and-receipts) needs new review for another send. The [development delivery journal](https://github.com/nostrocket/hypergolic/blob/9b2bc9f5f6d58ee38332bbfc943b0b4557f7afdc/docs/outbox-routing.md#internal-delivery-journal) can retry exact signed bytes and reviewed destinations under an eligible grant, account and app version in the foreground, up to six attempts in 24 hours. Prove the guest can observe eventual acceptance after reconnect. Never recreate the unsigned request or infer delivery from a similar public post. Until proven, keep the warning and omit the retry assurance in the study.
2. **Zap coverage, cases 13–14.** The [Identity draft](https://github.com/napplet/naps/blob/005a70fd3e3f80f8221219c298c3a74170735b82/naps/NAP-IDENTITY.md) describes receipt reads. The released host defers them. The [development implementation](https://github.com/nostrocket/hypergolic/blob/9b2bc9f5f6d58ee38332bbfc943b0b4557f7afdc/src/identity/zap-receipts.ts#L56-L79) skips anonymous requests. Its [bounded projection](https://github.com/nostrocket/hypergolic/blob/9b2bc9f5f6d58ee38332bbfc943b0b4557f7afdc/docs/public-identity-data.md#zap-receipt-reads) needs a permitted lookup by receipt ID to associate a post. Test provider change, unavailable validation, anonymity and tampered targets. Explain unavailable coverage. Never bypass denied access.
3. **Exact reader destination, cases 06 and 09.** Validate the signed handler role, queryless action and parameter names against a shared payload contract before [Intent](https://github.com/napplet/naps/blob/005a70fd3e3f80f8221219c298c3a74170735b82/naps/NAP-INTENT.md) dispatch. The convention `napplet:note/open` alone leaves the event field versus nested target ambiguous. [Notes](../notes/.napplet/config.yaml) advertises no reader role at this baseline. Article and video handlers remain unverified. Send only public target data via the shell chooser. No fixed publisher, draft, read state or INC broadcast. Acceptance means the shell took responsibility. Verify the exact question in two interchangeable readers, including cold launch. On denial, absence or busy review retain the editor, focus and public reference.

## Layout and input

Use a system sans for messages, metadata and controls, with serif headings for article titles and dates. No app masthead. Map theme background, foreground and primary colours through html, body, root, surfaces, separators, selection, focus and status tokens. Check contrast for both themes. Use the proposed [orange bell](design/activity-icon.png) only after visual approval. Keep the full opaque square and test actual Discover masks and crops with the working guest.

| Available space | Behaviour |
| --- | --- |
| Below 240 px | Stack tabs, audience, cue and actions. Text first. Allow names and links to wrap. |
| 240–479 px | One pane with labelled Back from the exchange. Replace large media with a source line when space is tight. |
| 480–900 px | Keep a readable text measure and use extra width for source context and actor detail. |
| Above 900 px | Independently scrolling list and selected exchange. Preserve list position while editing. Collapse to one pane when enlarged text needs the space. |
| Short height or keyboard visible | Scroll the active pane including controls. Keep the caret, selected question and Send reachable. Respect safe areas. |

Use semantic tabs, buttons, expandable lists and a labelled audience sheet with focus return. Allow 44 px touch areas and visible focus. Pair New with text and announce a single summary per burst. Keep standard text editing, keyboard traversal and activation. No custom shortcuts. Check 200% text, reduced motion, image denial, TalkBack and VoiceOver.

## Evidence required after visual approval

Run all [17 cases](brief.md) against one hashed self-contained artifact on two compatible shells. Record shell versions, permissions, relay scope, failures and skipped cases. Compare actual request, response, denial and disposal sequences with applicable [pinned Lean traces](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification/tree/635f317d8d10581d6e7e739ad9cfb8110fd3d876/lean). Record model gaps separately from phone and reader evidence. Include package verification, workspace conformance and quality checks, then capture real Discover media. These studies establish visual intent only.
