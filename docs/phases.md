# Phase checkpoints

Each phase ends with a reviewable working tree, verification results and evaluation instructions. The owner evaluates, commits and pushes. Start the next phase only after the owner explicitly asks to continue. No automatic Git mutations or publishing.

| Phase | Deliverable | Acceptance checkpoint | State |
| --- | --- | --- | --- |
| 0 | Scope, runnable shell, contracts, config skeletons, data spec, review register | Empty app runs; schema inspectable; decisions documented | Completed; owner requested Phase 1 |
| 1 | Event store, cycles, synthetic fixtures, CSV/text/recall ingestion, onboarding backend | Messy input becomes a quality-tagged timeline; gap-rule tests pass | Completed checkpoint; owner requested continuation |
| 2 | Features, gates, fixed-offset model, maturity, rules, KB and explanations | Hero inference is explainable; medication case degrades; pending clinical config stays inactive | Completed engineering checkpoint; owner requested Phase 3 |
| 3 | Mobile interface and perimenopause hero flow | Welcome through stage card and weekly plan is usable | Completed engineering checkpoint; owner requested continuation |
| 4 | Other personas, escalation, brief PDF, check-ins and nudges | Three distinct outputs from one engine and reviewed decision content | Engineering checkpoint completed, owner requested continuation. Clinical acceptance pending |
| 5 | Evaluation, robustness, content review, privacy and polish | Fresh demo works and claims have sources and qualified sign-off | Engineering ready for evaluation. Qualified clinical sign-off outstanding |
| 6 | Setup/demo documentation, presentation and submission assets | New reader reproduces demo; owner handles publishing/submission | Not started |

The blueprint's cut line drops optional trends/reminders/polish first. Keep ingestion quality reports, gap handling, explanations, maturity/contraception gates, sourced plans/escalation, clinician brief and three-persona story.

The [Phase 5 evaluation guide](phase-5-review.md) covers reproduction, review steps, checks and limitations. See the [synthetic results](evaluation.md) and [source audit](phase-5-content.md). The [shared design guideline](design/bearing-design-guideline.html) governs future work. Phase 6 has not started.
