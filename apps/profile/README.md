# Profile

Open [the playable Profile preview](https://macro88.github.io/napplets/profile/). Start with **Edit profile** to change the sample account’s display name, or choose **Visiting Mira** to browse another author and try following. Mobile and Desktop use the same guest. Reloading resets the demo.

In a compatible Nostr shell, Profile opens on the active account. Another napplet can open a public author with `napplet:profile/open` and a hex `pubkey` payload. The owner can edit kind-0 metadata, replace avatar and banner images, and review a NIP-65 read/write relay list before publishing. Existing metadata fields and unrecognized relay tags survive edits. Signed-out visitors can read a profile opened by intent. The share screen displays a QR code and a copyable npub.

## Capabilities

| Domain | Use |
| --- | --- |
| Required `identity`, `outbox` | Identify the active user, read public events, and ask the shell to publish edits. Recheck the current author and latest record before sending a replacement. Declined writes retain the draft. |
| Optional `intent`, `inc` | Open a specific author through the standard profile convention. Direct launch opens the active account. |
| Optional `common` | Follow and unfollow another author when the shell supplies follow state and accepts the change. |
| Optional `resource` | Read media and Lightning-provider responses through the shell. Text remains readable when media is unavailable. |
| Optional `upload` | Choose an avatar or banner file. Hosted image URLs also work. |
| Optional `link`, `theme` | Open the website with shell permission and adopt the shell’s colors. Plain website text and the built-in theme work independently. |

**Notes** and **Replies** split recent kind-1 posts using NIP-10 references. **Media** includes image and video attachments from the recent author query, including NIP-92 media tags. The query window covers up to 80 events. **Zaps** queries up to 60 public receipts per direction. It checks the receipt and request signatures, recipient, BOLT11 description hash, amount when supplied, and the recipient’s advertised Lightning service. Sent discovery depends on the optional sender tag. A provider change, unavailable metadata or incomplete relay history can hide older zaps. The NIP-05 field displays the author's published identifier. [NIP-57 receipt rules](https://github.com/nostr-protocol/nips/blob/master/57.md) · [NIP-65 public relay lists](https://github.com/nostr-protocol/nips/blob/master/65.md)

## Build, verify and prepare for signing

Use Node 24.20.0 and pnpm 10.34.5 from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium webkit
pnpm --filter @napplets/profile verify
pnpm exec napplet-conformance apps/profile/dist
pnpm guests:quality
pnpm gallery:build
pnpm gallery:verify
```

The build writes a self-contained `apps/profile/dist/index.html` and an unsigned kind-35129 template at `apps/profile/dist/.nip5a-manifest.json`. The `x` tag is the SHA-256 of the exact HTML. CI retains both files as **profile-unsigned**. The Pages preview serves those same bytes. [Download HTML bytes](https://macro88.github.io/napplets/profile/guest.txt) · [Unsigned template](https://macro88.github.io/napplets/profile/unsigned-manifest.json)

The December 3 candidate is **94,319 bytes** with SHA-256 `8a2bf2a6c0caa109503caf7028fb775dd6a8d76822a4292c644f565607f07472`. From this guest directory, `napplet debug -i --format current --name profile` with the official CLI 0.16.0 found one buildable named target and the same artifact hash. The project configuration leaves announcement relays and Blossom servers empty for the publisher to select.

The stable identifier is `profile`. At signing time choose the publisher, artifact storage and announcement relays, compare the stored bytes with the template’s hash, and sign the event fields with the release timestamp. The plugin’s top-level `artifactHash` is build metadata. Add the resulting verified release to the catalog using the [workspace publication convention](../../README.md#playable-gallery). Each consuming shell owns its default-app selection and any bundling.

## Verification evidence

Profile uses the [family kit](../../packages/family-kit/README.md) for common controls, icons and shell theme updates. The regular browser suite checks accent use, screen headings, Zaps selection and field contrast. The separate migration comparison covers nine screens at 320 × 560, 390 × 844 and 900 × 600 in dark, light and a custom shell theme.

To repeat the migration check locally, use the same Chromium version and machine for both builds. With the migration tests present, first build the pre-migration Profile source, then run `FAMILY_BASELINE=1 pnpm --dir apps/profile exec playwright test -c playwright.migration.config.ts --update-snapshots`. This applies the three approved changes as a stylesheet overlay and writes 81 local reference images into `apps/profile/.family-move/`. Rebuild the migrated source and run `pnpm --dir apps/profile exec playwright test -c playwright.migration.config.ts` to compare. Keep the original references for the review.

- The unit suite checks NIP-10 classification, replaceable-event ordering, relay round trips, malformed metadata and zap receipts. Chromium and WebKit run the built HTML through owner and visitor flows, upload and URL entry, missing capabilities, declined and conflicting writes, public receipt validation, and themed sizes from 200 × 160 to 2400 × 1200. The Pages smoke test repeats the editor flows in an opaque sandbox with only scripts allowed.
- The pinned Lean model proves that only bound ports dispatch, dispatched sender identity derives from verified artifact bytes, and revocation drops the grants and closes the port. Profile's tests project signed-out identity, account change and profile intent delivery from the model’s trace outputs into the guest API. They substitute valid fixture pubkeys for the abbreviated keys in the traces. These scenarios exercise the built UI. The Lean theorems apply to the shell model. [Model guarantees](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification/tree/7fa21cd5bb54e4772879aeef08b0905d561c9016) · [Pinned trace excerpts](tests/model-traces.json)
- AISlop 0.16.0 reported zero Profile diagnostics and zero workspace security findings after updating the Vite build dependency. Four existing Discovery advisories remained.
- Upstream conformance CLI 0.7.8 runs its Chromium reference shell against the built directory. Boot, message envelopes, port transport, graceful degradation and document retention passed. Signed-event checks await publication. The runner leaves lifecycle teardown unmeasured.
- Hypergolic browser runtime 0.1.0, host JS SHA-256 `cd7ba8fc08826e547ad9b360dd892fa111e6c9b6810e0b03751fb8aef380b4cd`, opened the guest with only the required capabilities. Chromium exercised owner view, Replies, a declined edit with draft retention and the relay editor. With optional capabilities enabled, the same flow passed after retrying a query when the shell’s startup operation limit expired. The native bridge supplied local responses. Physical-device acceptance and live relay publication remain open.

[Agreed brief](brief.md) · [Approved mobile concept](design/mobile-profile-v1.png)

The release icon is an original Studio identity card generated from the Shortwave family reference. The listing screenshots in `artwork/` show the built guest with the gallery’s sample Mira Vale profile. CI retains the HTML, unsigned manifest and content-addressed screenshots for the ExoSquare publisher.
