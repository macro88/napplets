# Activity

Find the public conversations that need an answer. Start in **Conversations**, open **Reply** below a question, and review the account and public text before sending. **Open thread** asks the shell for a compatible reader. **All** also shows discussions between other readers, reactions, reposts, follower changes and eligible zaps.

[First-release brief](brief.md) · [Design](design/README.md) · [Shell requirements and open checks](build-spec.md#three-open-acceptance-checks)

| Conversations | Answer in context |
| --- | --- |
| ![Two public questions about a tide pool article and five arrivals](artwork/conversations.png) | ![Replying to Maya while Lee’s question stays new](artwork/reply.png) |

## Try it

The Studio gallery uses a fictional offline account. Catch up on five new questions or reply to Maya. Reload to reset the sample. No signer or relay is involved in this preview. The guest itself contains no sample account.

A visible question becomes read after 1.5 seconds at rest. **More actions** lets you mark the current conversation audience read. In **All**, the equivalent action covers every known category. New arrivals wait behind a count. Selecting it takes you to the oldest in that batch. **Following** shows your immediate connections. **Wider Network** also includes people they follow.

## Shell and privacy

- **Required** — Identity selects the account, Outbox reads verified public events and reviews public replies, and Storage keeps drafts and read decisions on this device. An empty key prompts you to connect an account. If storage cannot preserve a pending send, Activity keeps the editor and stops before publication.
- **Optional** — Common decodes inline Nostr mentions. Relay accompanies Common in the manifest. All event reads use Outbox. Without Resource you see text and initials. Without Theme the [family kit](../../packages/family-kit/README.md) follows your system appearance. Without compatible Intent delivery you can still answer here and inspect the selected event ID.
- The shell owns network access, permissions, signing and delivery. Remote images are limited to the active account and followed authors with available mute data. Private messages, device notifications and wallet operations are outside Activity.
- History is bounded. Each query requests up to 200 events. The candidate window and each review list retain up to 720 IDs. Wider Network examines up to 192 follow lists. Initial follower observation is silent. Follow timestamps indicate observation. Relay gaps, unsupported operations and untagged references can leave the inbox incomplete. Switching shell, version or device may lose local state. Simultaneous windows do not merge edits.

Activity shows verified conversation text and restores the selected reply before
optional profile and receipt enrichment completes. A partial or failed refresh
keeps useful results within the current guest session and shows the time of the
last complete check. Saved reading position and drafts use account-scoped
Storage. Event bodies, profiles and images are held in memory. Changing
accounts, selecting a different relay set or removing Outbox access retires the cached feed.

## Build and verify

From the repository root with the pinned Node and pnpm versions and Playwright Chromium and WebKit installed, run

```sh
pnpm install --frozen-lockfile
pnpm --dir apps/activity build
pnpm --dir apps/activity verify
pnpm family:check
pnpm --dir apps/activity test:conformance
pnpm guests:verify
pnpm guests:quality
pnpm gallery:build --use-built-guests
pnpm gallery:verify
```

The CLI boilerplate was adapted to existing workspace dependency pins. The plugin emits a self-contained HTML file, a local manifest and two content-addressed screenshots. The 256 px WebP derives from the [approved bell](design/activity-icon.png). The [gallery host](../../gallery/activity-host.js) uses artwork from the [Coast Journal board](design/coast-journal.png). To regenerate the two screenshots on the reference machine after building, run `ACTIVITY_SHOTS=artwork pnpm --dir apps/activity exec playwright test --project chromium -g "small and large"`, then rebuild and verify. Browser and platform fonts can affect image bytes.

## Verification scope

[Browser tests](tests/activity.spec.ts) exercise the built HTML under the offline SDK host in Chromium and WebKit. Cases 01–05, 07, 10–12 and 15–17 cover classification, read state, grouping, filtering and failure recovery with controlled inputs. Cases 06 and 09 check the outgoing target and reply tags. Cases 08 and 13–14 have partial coverage as described below. Layout checks cover 200×160, 320×560, 390×860, 900×600 and 2400×1200 in both appearances. The tests check live theme changes with a draft open, the single filled Send action and 48 px phone controls. Gallery verification separately exercises the restricted iframe.

[Trace excerpts](tests/model-traces.json) come from the [pinned Lean model](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification/tree/7fa21cd5bb54e4772879aeef08b0905d561c9016/lean) via the Notes fixtures. The tests use the empty identity result and successful Outbox result shape, substituting the selected account, reply and event ID for illustrative fields. This comparison covers observable SDK outcomes. It does not execute Lean, replay the transport, prove signatures or establish delivery.

**Outstanding acceptance**

- An unresolved publication remains locked as **Delivery unconfirmed**. Only the shell can retry the original signed bytes. After reconnect, reopen or **Check delivery**, Activity uses an unchanged recipient write plan and reads back the exact event ID, author, timestamp, kind, content and tags. Every inbox must appear in a complete result's verified relay sources. Missing evidence keeps the draft. The pinned protocol does not guarantee write receipts from relay hints. Verify the shell's actual source reporting, reviewed destinations and acknowledgements before claiming cross-shell delivery.
- Activity relies on a shell that validates provider, signed request, amount and invoice. It checks receipt ID, recipient, amount, message and target. A verified anonymous projection requires the corresponding anon marker and hides the request key and message. Browser fixtures check association and privacy with synthetic receipts.
- To test Notes cold launch alongside the offline alternative fixture, set `ACTIVITY_NOTES_DIST` to the built Notes directory containing `index.html` and `.nip5a-manifest.json` before running `verify`. The interoperability run used Notes at `09b8163`.
- The reader must advertise the note role and `napplet:note/open` with the target parameter. Shell acceptance is not evidence of the final screen. Test two independent readers, live relay coverage, the same artifact on two compatible shells, physical devices and assistive technologies before claiming full acceptance. No signed publication or shell bundling is claimed.
