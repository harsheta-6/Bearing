# Scope and foundation decisions

Project: **Bearing**. Reference: the supplied Women's Health App Blueprint, planning document v1.0, especially sections 3, 6, 7.7, 8 and 9.

The blueprint supplies requirements and candidate clinical content. It does not authorize commits, pushes, publishing, messaging reviewers or external submissions. The owner's chat instructions govern the workflow: finish one phase, leave changes for evaluation, and wait before starting the next phase. All Git commits and pushes belong to the owner.

## Product boundaries

- Responsive web application; adolescent, reproductive-age and perimenopause personas.
- Minimum viable input: period start dates, including uncertain recall.
- Capture: onboarding, recall, CSV, confirmed text extraction and check-ins.
- Decisions: explainable stage estimate and maturity, evidence-tagged weekly plan, escalation and a clinician brief.
- Privacy: nickname, minimal data, local-first storage, export and delete. No real patient records in the repository.
- No diagnosis, medication advice, calorie or weight targets, height/weight collection, under-18 sexual history, accounts, wearable integrations or native mobile builds.
- Pregnancy is declared, never inferred. Pregnant, breastfeeding, postpartum, pre-menarche, periods stopped for 12+ months, hysterectomy and oophorectomy lead to supportive out-of-scope handling.
- Under 13 is unsupported; ages 13-17 use adolescent safeguards. Exact age is calculated from birth date and the evaluation date.

## Decisions resolving blueprint ambiguities

1. **Phase boundaries:** use phases 0-6 as acceptance checkpoints, not a forced six-day deadline. Phase 0 includes no ingestion or clinical inference.
2. **Stack:** FastAPI and Pydantic, SQLite through Python's standard library in Phase 1, YAML configuration. Plan React/TypeScript with Vite for Phase 3; ReportLab and matplotlib for the Phase 4 brief. Stage fitting uses an explicit fixed-offset logistic objective in Phase 2. No API service is required to run the local baseline; optional extraction has a deterministic fallback.
3. **Cycle count:** a cycle is a completed interval between two starts, not a single start. Maturity uses eligible completed intervals: non-recalled = 1, any recalled endpoint = 0.5. Unconfirmed gaps do not count. L0 below 2 effective cycles, L1 from 2 to below 3, L2 from 3 to below 6, L3 from 6. This covers the unspecified interval between 0 and 2 in section 7.5.
4. **Quality and maturity:** quality weights retain provenance and affect later features/confidence; they do not replace the explicit maturity formula. Cycle quality will use the weaker endpoint. Recalled date uncertainty must remain visible.
5. **Gaps:** intervals over 45 days require review and are excluded from variability/maturity until confirmed. This conservative engineering trigger is not a medical abnormality threshold. `skipped_confirmed` means the user confirmed no intervening period; `confirmed` means the interval is otherwise resolved.
6. **Safety order:** urgent-input screening precedes scope gates; an out-of-scope state must not suppress urgent handling. Candidate red-flag wording still requires qualified review. Bleeding after 12+ months has contradictory urgency in the blueprint; review must resolve it before activation.
7. **Abstention:** output adds `status`, `gate_reason` and `limitations` to section 7.7. Out-of-scope, urgent and insufficient-data results contain no stage estimate. Sparse eligible users may receive a low-confidence prior only once reviewed priors exist. Phase 0 serves contracts only.
8. **Explanations:** feature `effect` is a numeric log-odds contribution, formatted for display later. No diagnosis labels masquerading as probabilities.
9. **Storage:** raw events are append-only. Corrections append replacements via `supersedes_id`; derived tables are rebuildable. Privacy deletion explicitly overrides append-only retention.
10. **Confirmation:** imported and extracted inputs are previews until confirmed. Extraction quality is never presented as a clinically validated score.

No implementation scope decisions remain open for Phase 0. Qualified clinical review remains a named dependency for later clinical outputs, not evidence of completed validation.
