---
name: napplet-understand
description: Interview a napplet author one decision at a time and turn a rough idea or behavior change into an agreed, resumable brief with observable acceptance examples.
---

# Napplet Understand

Start with the user's own description. When available, read the research, screen references, feasibility findings and rubric. Use them to offer informed choices and surface constraints. Keep suggestions separate from confirmed requirements. Link the evidence and rubric version in the brief and connect acceptance examples to relevant checks. Read the relevant existing brief, guest code, tests, release metadata and project decisions. Answer factual questions from those sources first. Distinguish current behavior from requested behavior. For an existing guest, retain agreements outside the requested change.

## Conduct the interview

Give a short interpretation and ask the **one question whose answer most changes the first release**. Wait for the answer. Follow its consequences before moving to another decision. Offer concrete alternatives and your recommendation when they help the author choose. Keep a small change small.

Anchor questions in a person doing something. For “save a draft,” establish who uses it, what they expect to recover on reopening, and what should happen when they change identities. For an optional publish action, walk through a refusal: what stays on screen, what survives, and what can the person do next? Pick only the branches that matter for this idea.

Establish the smallest complete user journey, the meaningful failure cases, and what the author wants to defer. Clarify portability, identity, permission and distribution choices only where they change the promised behavior. A shell can bundle the guest, the publisher can release it independently, or both. Leave SDK and implementation choices for Design unless they impose a product constraint.

## Record and confirm

When saving a brief in the repository, use the napplet's feature branch so the brief travels with its implementation. Follow [Studio's pull request workflow](../napplet-studio/SKILL.md#one-pull-request-per-napplet).

When repository work is in scope, update the guest's existing requirements document as decisions settle. For a new guest use `apps/<slug>/brief.md` and the [brief outline](assets/brief.md). For advice alone, keep the recap in chat. Preserve explicit decisions, observed facts and open questions separately. On resuming, read the record, summarize what is settled, and continue with the highest-impact open question.

Challenge each acceptance example: could a builder tell, by observing the app, whether it passed? Include at least the main flow and a material failure when one exists. Recap in ordinary language what the first release promises, the limits and the examples. Mark the brief **Awaiting confirmation** when the only open item is the recap. Give the human an opportunity to correct it.

After corrections, update the affected examples and recap. Mark **Ready for design** when the scoped behavior is settled and the human has confirmed it or has already explicitly agreed to that exact scope. Record the basis for agreement. Until then retain **Clarifying** or **Awaiting confirmation** and the next question. Handoff points to the brief, acceptance examples and remaining design choices. Continue into building only when requested.
