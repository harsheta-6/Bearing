# Phase 2 plan: intelligence core

The owner requested continuation on 2026-12-10. Preserve the uncommitted Phase 1 working tree. No staging, commits or pushes. Complete this checkpoint and stop for owner evaluation.

## Implementation

1. Build reproducible features over the last 12 completed intervals and recent symptoms. Unresolved gaps contribute neither cycle statistics nor maturity, and cannot be bridged for consecutive differences. Preserve recall windows, quality, source IDs, context IDs and gap-resolution inputs.
2. Apply declared scope gates and hormonal/confounder handling. Hormonal medication removes cycle evidence and caps confidence at low; copper IUD does not. Unknown declarations must constrain outputs explicitly. Safety rules precede scope once enabled, including in synthetic tests.
3. Train a deterministic fixed-offset logistic model on generated invented trajectories. The offset is fixed during optimization, with no fitted intercept. Any age offsets reflect artificial training composition, never clinical prevalence or calibration. Record generator seed, training split, coefficients, objective and model/config digests. Report exact adjusted feature contributions.
4. Apply maturity levels from configured eligible effective cycle counts: recalled endpoints count 0.5, other completed intervals 1. Bound confidence by maturity, uncertainty, quality and medication context. Do not present synthetic confidence as clinical validation.
5. Implement a typed, deterministic rules engine and metadata KB retrieval with citations, age/adolescent/dietary filtering and evidence tags. Source research is not qualified clinical sign-off. Keep pending clinical candidates disabled for ordinary profiles.
6. Add `POST /api/users/{id}/inference` and persisted snapshot/result retrieval. Ordinary profiles return scope/insufficient-data results while reviewed clinical priors are unavailable. Preserve all inputs and immutable outputs in one transaction for audit and restart replay.
7. Add a separate `POST /api/demo/inference` restricted to a closed set of invented built-in scenarios. It accepts no user UUID or arbitrary health payload. The same engine demonstrates hero, medication, sparse, confounder, adolescent and safety cases. Responses explicitly identify synthetic simulation, pending content and limitations.

## Division of work

- Sol high reviews scope and acceptance criteria; review completed before implementation.
- Luna writes the small source-registry boilerplate from verified metadata.
- Sol implements the engine, demo training, API, persistence and acceptance tests.
- The primary agent verifies research sources, reviews the changes, runs independent checks and maintains checkpoint documentation.

## Acceptance

- Synthetic hero returns stage, confidence, reasons, next data actions, evidence-tagged plan and auditable model decomposition. The probability reconstructed from offset plus contributions matches the returned probability.
- The same hero on hormonal medication has zero cycle effects and low confidence; copper remains unmasked. A 28-year-old irregular-cycle fixture is not relabelled perimenopause solely from variability.
- Maturity boundaries, confirmed vs unresolved gaps, recalled endpoints, symptom recency, confounder discounts and rule precedence have meaningful tests.
- Ordinary data cannot activate the demo or pending clinical rules/KB. Invalid config and arbitrary predicate expressions fail validation. Synthetic recommendations never appear as reviewed clinical advice.
- Existing SQLite databases upgrade additively; snapshots replay unchanged after corrections, restart and config changes. Existing 11 contracts and Phase 1 checks still pass.
- Document reproduction commands, actual validation results and unresolved clinical review. The interface, full persona pathways, clinician brief and clinical sign-off remain later checkpoints.
