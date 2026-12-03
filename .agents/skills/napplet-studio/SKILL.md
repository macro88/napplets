---
name: napplet-studio
description: Start or resume authoring a portable Nostr napplet in this workspace, from the human interview and design through artifact verification and an authorized release.
---

# Napplet Studio

For a new idea, open [Napplet Understand](../napplet-understand/SKILL.md) first. Carry out its interview in this conversation. For an existing guest, read its current brief, source, release record and the user's request. Resume at the requested stage. Reopen Understand on the affected behavior when the requested outcome has changed. A request to discuss, verify, or prepare a release ends at that stage.

## Design and build

Use the agreed acceptance examples to choose required and optional NAP capabilities. Resolve the relevant draft, SDK and target shell revisions from owning sources. Keep shell-specific enhancements optional wherever the core flow can work without them. State what the guest does with a missing domain or refused operation. The shell mediates network, storage and signing.

Use the workspace pnpm version and an independently buildable guest under `apps/<slug>/`. Inspect a guest's own package scripts before running its build or verify commands. For a new guest, use an upstream starter compatible with the chosen protocol revision. Produce a self-contained HTML artifact and record the hash of the exact bytes tested.

## Verify and release

Exercise the brief's acceptance examples against the built artifact. Use appropriate pinned traces from the [executable Lean model](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification) for protocol exchanges the guest uses. Compare the actual guest requests and observable outcomes with those examples. Identify any gaps or deliberate model choices. Record the proof's scope, the artifact scenarios exercised, and the shell versions on which the user flow ran. Hypergolic is one possible shell. Use the installed Hypergolic dev-install workflow when physical Hypergolic acceptance is requested.

On release preparation, check the publisher, stable identifier, required capabilities, artifact hash and destinations in a dry run. Publish only within the user's release authorization. Retrieve the signed event and artifact from the destinations, verify their identity and hash, and open the exact release on the intended shell. On partial failure preserve the event and retry the missing destination under the same authorization.

Use the [gallery release convention](../../../README.md#playable-gallery) for a verified named publication. Record bundling independently for each shell. On an update, keep the publisher and identifier and check that resolving that address reaches the expected revision. Report the release evidence and any untested platform or capability.
