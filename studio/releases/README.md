# Publish a named napplet with Amber

A release policy in this directory identifies the guest, the unsigned artifact produced by the Playable gallery workflow, the publisher's public key, two relays, and two Blossom servers. Shortwave uses the official ExoSquare account listed at [exosquare.com](https://exosquare.com/.well-known/nostr.json?name=_).

## Prepare the tested build

In GitHub Actions, run **Prepare napplet release** on main. Select the guest and enter the release version and the successful **Playable gallery** main push run ID. Download the resulting release-candidate artifact into the ignored `.local-release/` directory. Its top-level guest-version directory contains the exact HTML, unsigned manifest, config and candidate receipt.

Alternatively, from the repository root, prepare the same directory directly with GitHub CLI access. For the first Shortwave alpha use the following command.

```sh
pnpm release:prepare shortwave 0.1.0-alpha.1 48218848624
```

## Sign and publish

Install the repository's pinned dependencies with pnpm. Use the [Napplet CLI 0.17.1 standalone release](https://github.com/napplet/napplet/releases/tag/%40napplet%2Fcli%400.17.1) for your platform and verify the downloaded executable against its SHA256SUMS. Set NAPPLET_CLI to the executable path if it is outside PATH.

```sh
candidate=.local-release/shortwave-0.1.0-alpha.1
pnpm release:local plan "$candidate"
pnpm release:local publish "$candidate"
```

The CLI builds the current-format manifest template from the tested files. Preview uses an unsigned temporary configuration even when the candidate contains an old signer reference. On the Studio Mac, all ExoSquare guests use the existing Napplet CLI registration `exosquare-shortwave-alpha2` stored in macOS Keychain. The name dates from its first release. The official signing key stays in Amber.

1. To test the saved connection independently, run `pnpm release:local check-signer`. It sends an encrypted NIP-46 public-key request and checks Amber’s reply against the official ExoSquare key. On timeout, open Amber, check relay connectivity and retry. Only use the CLI’s interactive `keys connect --name exosquare-shortwave-alpha2` during explicitly authorized recovery on a replacement machine or after confirmed loss or revocation.
2. Review the named release (kind 35129), version, identifier, permissions and file hash. The publisher compares the account returned by Amber with the policy and checks each signed field.
3. Review one kind 24242 upload authorization per missing mirror. Each names the HTML and artwork hashes, server and expiration. The publisher downloads and hashes each file from each mirror before sending the saved release event to the relays.
4. After independent readback, the candidate directory contains signed-event.json, receipt.json with the event ID and naddr, and tester.svg. Keep these with the candidate; use the naddr or tester QR for field testing.

Run `pnpm release:local verify "$candidate"` to repeat readback. After a partial failure, rerun **publish** against the same directory. It reuses signed-event.json and skips destinations already holding the release. An interrupted process can leave a .publishing directory. Confirm the prior process has exited before removing that empty lock directory. Retain the signed event for the gallery's release record after its documented shell acceptance.

If a mirror refuses the file and another serves the exact bytes, use `pnpm release:local publish-available "$candidate"` to publish the saved signed event. This reads every configured mirror, tolerates a missing copy (HTTP 404), requires one mirror to serve every declared file with its matching hash, and records the verified mirrors in the receipt. Use `verify-available` for the same readback policy.

## Hypergolic v0.4.0 field check

On both phones, while online, open **Settings → Open a napplet**, paste the naddr and choose **Verify and open**. Check the ExoSquare publisher and review Identity, Neighbor, Outbox and Storage access. Open the same neighbourhood on both phones. With Bluetooth enabled and internet access off, send a message each way. Disconnect one phone, queue another message, then reconnect and check **Sent** on the sender and the actual text on the receiver. Record the shell version, phone models and release event ID with the result.
