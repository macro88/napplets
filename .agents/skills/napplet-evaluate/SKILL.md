---
name: napplet-evaluate
description: Score a napplet build against its research rubric, report missing evidence and blockers, or iteratively fix and retest when refinement is requested.
---

# Napplet Evaluate

Read the confirmed brief, versioned rubric and prior scorecard. If the rubric is missing, use [Research](../napplet-research/SKILL.md) to establish it from evidence before assessing the build. Identify the exact artifact hash, commit, shell versions, devices and date. Use [Studio verification](../napplet-studio/SKILL.md#verify-and-release) for technical checks and the installed Hypergolic dev-install workflow for physical Hypergolic acceptance.

## Score one candidate

Keep a Markdown scorecard beside the research. For each check record the expected outcome, observed result and evidence link separately for Android and iPhone. Mark pass only for a fully demonstrated outcome, fail for an observed violation and open for missing evidence. Explain blockers and who can resolve them. A missing required feature fails. An unavailable test phone leaves its checks open. Keep browser, device and participant evidence distinct.

- Per platform, award each dimension its weight times passes divided by total checks in that dimension. Sum before rounding. The earned score counts passes alone. The ceiling counts passes plus open checks. For a 20-point dimension with two passes, one failure and one open check, report 10 earned and 15 possible.
- Default to the lower platform total for the product, taking the lower ceiling separately. Honor an existing rubric's declared aggregation. For shared checks, count a pass only on both platforms, fail if either fails and otherwise leave it open. Never combine different builds into one result.
- Claim best-in-class only with complete evidence, at least 90/100 on each phone and overall, every critical journey and safeguard passing, and a demonstrated win against a leading alternative. Apply any stricter rubric criteria. Report remaining gaps even when the numerical threshold is met.

Report the score range, critical failures, comparison results and highest-impact next steps. A request to run the rubric ends here.

## Refine

When asked to improve the build, work through actionable gaps autonomously within the agreed scope and [Studio PR workflow](../napplet-studio/SKILL.md#one-pull-request-per-napplet). Prioritize critical failures, then user impact and recoverable points. Reproduce each issue, fix it, add regression coverage, verify the new artifact and rerun affected checks. Refresh evidence on the exact candidate before claiming its score. Keep previous scores tied to their builds.

Continue until the agreed target is demonstrated or no in-scope work can advance it. Keep working on independent fixes while other checks are blocked. For missing shell support, prepare a reproducible handoff with versions, expected and actual behavior and a retest. For unavailable readers or devices, retain the trial steps. Report blockers without relaxing the rubric or assuming permission to modify another project.

An authorized tester alpha can gather missing evidence below the target. Keep publication separate and resume outstanding checks on the verified release.
