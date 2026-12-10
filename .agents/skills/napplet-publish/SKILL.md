---
name: napplet-publish
description: Prepare, preview, publish or verify an ExoSquare Studio napplet using the existing Amber registration on the Studio Mac. Use for signing connection checks and interrupted releases too.
---

# Publish an ExoSquare napplet

Work from the repository root. Read the guest policy in `studio/releases/` and the [release runbook](../../../studio/releases/README.md) for candidate preparation, retry modes and acceptance.

For a connection test, run `pnpm release:local check-signer` and stop after the live public-key comparison. A timeout calls for opening Amber and checking connectivity, then retrying the same registration. Reserve registration replacement for explicit recovery on a new machine or after confirmed loss or revocation. Keep session secrets in Keychain.

For a release, prepare the successful CI build, then run `pnpm release:local plan "$candidate"`. Check the stable identifier, version, permissions, destinations and artwork hashes. With publication authorized for that candidate, run `pnpm release:local publish "$candidate"` and have the operator review Amber’s signature requests. Resume interrupted releases from the same directory. Report the event ID, tester address and independently verified destinations from the receipt.
