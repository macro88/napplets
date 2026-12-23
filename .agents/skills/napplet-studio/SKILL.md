---
name: napplet-studio
description: Start or resume authoring a portable Nostr napplet in this workspace, from competitive research and benchmarking through interview, design, build, verification, evaluation, refinement and authorized release.
---

# Napplet Studio

## Choose the starting point

Respect the requested stage and stopping point. Reuse existing research, the brief, source, scorecard and release record when resuming.

- **New napplet.** Use [Research](../napplet-research/SKILL.md) to gather evidence and define the benchmark. Then conduct [Understand](../napplet-understand/SKILL.md) in this conversation, one decision at a time. Confirm the brief before design.
- **Major feature.** Refresh evidence and rubric checks for affected journeys. Reopen Understand only for changed behavior.
- **Product improvement.** Resume from the current [evaluation](../napplet-evaluate/SKILL.md) and refine within scope.
- **Bug fix.** Reproduce, fix and verify the regression. Rerun affected checks without restarting discovery.
- **Single stage.** Research, interview, scoring, verification and release preparation can each stand alone. Stop after the requested work.

## One pull request per napplet

For each new napplet or update, create a feature branch from current `main` or resume the branch for that napplet's open PR. Commit its brief, implementation, tests and gallery changes on that branch as they are ready. Push the branch and open one PR into `main` for that napplet. Route all napplet changes through a PR.

Before merging, verify that the [Playable gallery workflow](../../../.github/workflows/gallery.yml) ran on the PR's latest commit and its `build` job succeeded, along with any other required checks. Keep the PR open while results are missing or pending. If CI fails, fix it on the same branch and wait for CI again. Merge the commit that passed using GitHub's expected head SHA check (for example, `gh pr merge --match-head-commit <tested-sha>`). Signing and publication follow the user's release authorization.

## First-party visual design

Read [the Studio family design rules](family-design.md) and the guest brief before designing, choosing artwork or building any interface. Those rules take precedence over the pinned upstream UI skill where the two differ. Take colours, type and shared components from the family kit in `packages/family-kit`. Bring a distinct subject and icon to each napplet. For new guests, major visual changes or requested reviews, show original studies of the key journeys and family icon in context. Explain how the research and rubric informed the choices. Obtain design approval before development. Record the selected direction in the brief.

For a Discover release, include an icon and at least one screenshot of the working guest. Verify the actual Discover feed and detail views with the candidate event, including small-screen cropping and a failed media fetch. During the release dry run check the media declarations and byte hashes. Before relay publication, download and verify the HTML and every referenced artwork blob from at least one common mirror.

## Design and build

After Understand, read the [pinned upstream design skill](../../../studio/upstream/napplet-web/skills/napplet-design/SKILL.md) with the confirmed brief. Use its build spec as the handoff. During implementation read [build](../../../studio/upstream/napplet-web/skills/napplet-build/SKILL.md), [UI](../../../studio/upstream/napplet-web/skills/napplet-ui/SKILL.md) for interface work, and [SDK](../../../studio/upstream/napplet-web/skills/napplet-sdk/SKILL.md) when making shell calls. Read [interop](../../../studio/upstream/napplet-web/skills/napplet-interop/SKILL.md) for cross-guest behavior. For ports, icon work or migration, select the relevant specialist from the [pinned skill tree](../../../studio/upstream/napplet-web/skills/). Follow the agreed scope and the guest's installed API when upstream examples assume a newer SDK.

Use the agreed acceptance examples to choose required and optional NAP capabilities. Resolve the relevant draft, SDK and target shell revisions from owning sources. Keep shell-specific enhancements optional wherever the core flow can work without them. State what the guest does with a missing domain or refused operation. The shell mediates network, storage and signing.

Use the workspace pnpm version and an independently buildable guest under `apps/<slug>/`. Inspect a guest's own package scripts before running its build or verify commands. For a new guest, use an upstream starter compatible with the chosen protocol revision. Produce a self-contained HTML artifact and record the hash of the exact bytes tested.

## Verify and release

Read the [upstream test skill](../../../studio/upstream/napplet-web/skills/napplet-test/SKILL.md). Give each guest a package-local `verify` script that runs its existing source checks, builds `dist/index.html` and tests the result. Run `pnpm guests:verify` and `pnpm guests:quality` from the workspace. The first runs each package's verification followed by upstream artifact conformance. The second reports advisory findings and engine coverage. For a React guest pin React Doctor in that guest's devDependencies and supply a `quality:react` script that scans it. Review diagnostics in context. Track skipped checks explicitly.

Exercise the brief's acceptance examples against the built artifact. Use appropriate pinned traces from the [executable Lean model](https://github.com/nostrocket/Nostr-Applet-Protocol-Formal-Verification) for protocol exchanges the guest uses. Compare the actual guest requests and observable outcomes with those examples. Identify any gaps or deliberate model choices. Record the proof's scope, the artifact scenarios exercised, and the shell versions on which the user flow ran. Hypergolic is one possible shell. Use the installed Hypergolic dev-install workflow when physical Hypergolic acceptance is requested.

After technical verification in the full workflow, [evaluate the build](../napplet-evaluate/SKILL.md) against its benchmark. When refinement is in scope, fix, verify and rescore until the target is demonstrated or remaining work is blocked. Keep technical verification and product scores separate. An explicitly authorized alpha may proceed with disclosed quality gaps.

On release preparation, check the publisher, stable identifier, required capabilities, artifact hash and destinations in a dry run. Publish only within the user's release authorization. Retrieve the signed event and artifact from the destinations, verify their identity and hash, and open the exact release on the intended shell. On partial failure preserve the event and retry the missing destination under the same authorization.

Maintain a reader-facing `apps/<slug>/README.md` with every guest. At build handoff, document its purpose, a first useful action, required and optional shell capabilities and fallbacks, and exact build/test commands. At release, update its demo link, signed publication address when available, known bundling, shell/version evidence and meaningful limitations. Link detailed evidence and the living brief where available. Check commands and claims against the implementation. Scale the detail to the guest.

Use the [gallery release convention](../../../README.md#playable-gallery) for a verified named publication. Record bundling independently for each shell. On an update, keep the publisher and identifier and check that resolving that address reaches the expected revision. Report the release evidence and any untested platform or capability.

Use [Napplet Publish](../napplet-publish/SKILL.md) for ExoSquare releases and Amber connection checks.
