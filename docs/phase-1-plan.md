# Phase 1 implementation plan

Based on the supplied blueprint sections 5, 7.2, 8 and Phase 1 in section 9, plus the established Phase 0 scope decisions. The owner authorized Phase 1 and requested Sol review, Luna boilerplate and Sol implementation. Commits and pushes remain with the owner.

## Build order

1. Luna writes typed request/response boilerplate and the initial SQLite DDL. No endpoint stubs that pretend to work.
2. Sol implements storage, onboarding, ingestion, cycles, synthetic generation, API integration and meaningful acceptance tests.
3. The primary agent reviews boundaries and failure cases, runs the complete suite and records reproducible owner-evaluation steps. Stop after Phase 1.

## Deliverables and boundaries

- Local SQLite storage under ignored `data/local/`, with foreign keys, per-user queries and transactions. Events are append-only; corrections use `supersedes_id`. Derived cycles can be rebuilt.
- Onboarding stores consent, nickname, birth date and declared temporal context. Calculate age precisely; distinguish unsupported states, hormonal medication, copper IUD and unknown status. These are input eligibility/reliability hints, not stage inference or clinical triage.
- CSV preview supports text or base64 bytes, encoding/delimiter detection, auto/corrected mappings, ISO and day/month formats, explicit resolution of ambiguous dates, flow aliases/scales, daily-flow start derivation and wide symptom columns.
- Shared ingestion validates candidate payloads/dates, preserves source/quality/uncertainty, deduplicates without losing distinct symptoms, surfaces conflicts/outliers and produces row-accounted quality reports. Preview does not append events. Confirmation is explicit, transactional and retry-safe. Edited proposals are validated again.
- Text notes use a deterministic fallback parser with schema-validated editable proposals, no network requirement and no unconfirmed save. Do not imply an LLM provider is integrated if only a future boundary exists.
- Recall ingestion retains uncertainty windows and lower source weights. Corrections, cross-source duplicate starts and gap resolutions must not create duplicate cycle boundaries.
- Completed intervals over 45 days remain unconfirmed and excluded from eligible cycles until resolved. Confirming no intervening period marks `skipped_confirmed`; adding a missing start rebuilds intervals. Outliers stay visible with flags. Engineering triggers are not medical norms.
- Three explicitly synthetic archetypes have fixed seed/as-of date, clean truth, noisy inputs and a transformation manifest. Preserve parameter review status; no claim of population or clinical validation.
- API docs provide an inspectable MVP. The React product interface, stage model, recommendations, urgent rules and clinician brief remain in later phases.

## Acceptance checks

- Fresh isolated database: create synthetic profile, preview messy persona CSV, inspect mapping/issues, confirm, fetch clean provenance-tagged timeline and cycles.
- A preview writes no health events; repeat confirmation creates no duplicates; bad or cross-user input fails without partial writes.
- Missing log vs confirmed long interval, recall uncertainty, correction rebuild and multiple-source starts have regression coverage.
- Exercise all three CSV shapes; encoding/delimiter variations; ambiguous/future/invalid dates; duplicates/conflicts; flow merging/spotting; distinct same-day symptoms; empty or malformed inputs.
- Text and recall proposals require confirmation and reject invalid edits. Unsupported text is reported rather than fabricated.
- Generator is deterministic and clearly labelled synthetic. Existing schema-contract and inactive-clinical-config tests keep passing.
- README, checkpoint status and Phase 1 evaluation guide match actual tested behavior. No staging, commits, pushes or publishing.
