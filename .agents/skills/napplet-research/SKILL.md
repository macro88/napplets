---
name: napplet-research
description: Research competing apps, screens, user feedback and shell feasibility for a napplet, or turn that evidence into a product-specific quality rubric before design.
---

# Napplet Research

Start with the intended audience, the task they care about and any existing research. Reuse current evidence. For a major update investigate only affected journeys. Respect the requested stopping point. A research-only request ends with the findings. A benchmark request can use an existing packet and ends with the rubric. Neither starts an interview or implementation on its own.

## Research

Compare leading Nostr and mainstream products that solve the same problem. Follow a real journey across screens, including interruptions, errors and recovery.

- Build a screen atlas with attributed screenshots or direct source links, capture dates, platforms and the decision each example informs. Distinguish observed behavior from inferences about static screens.
- Map features to steps, trade-offs and missing outcomes. Check first-hand feedback for recurring frustrations, valued details and counterexamples. Link sources and distinguish anecdotes from measured prevalence.
- Identify a specific opportunity to outperform a leading alternative. Record how to measure it under comparable conditions. Treat competitor behavior as evidence for the interview. The author decides scope.
- Check feasibility where it changes the promise. Separate NIP and NAP rules, pinned SDK support, actual shell versions and guest responsibilities. Record unknowns, fallback choices and the smallest test that would settle each material uncertainty.

Save a linked Markdown handoff in the user's project knowledge store. Follow local vault rules, keep raw evidence outside the vault and link it. For reference, Matt's Notes project under `1-projects/nostr-shell/` includes `podcast-napplet-research/` and `notes-napplet/`. Use their research and quality rubrics as examples when available.

## Benchmark

Before design, translate the evidence into a versioned rubric for this product. Default to eight weighted dimensions totaling 100 points, each with four equally valued observable checks. Give the defining journey the most weight. Include relevant recovery, accessibility, privacy and performance risks.

For each check record a stable ID, starting conditions, action, measurable pass condition, evidence needed and research rationale. Mark critical journeys and safeguards. Define a named comparison task, baseline and winning measure in advance. Specify which checks need physical devices or independent participants.

For example, test whether a listener can interrupt an episode at 20 minutes, sample another and return within five seconds of the saved position with the queue intact. For a feed, test whether new arrivals preserve the visible sentence and a tap reaches the oldest unseen post.

Use the [evaluation rules](../napplet-evaluate/SKILL.md#score-one-candidate). Record any stricter product requirements. Hand off the source links, rubric version, comparison plan, constraints and unresolved choices to Understand. If confirmed scope changes the benchmark, document the reason and version the revision before scoring. Preserve earlier results.
