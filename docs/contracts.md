# Contracts v1.0.0

`app/contracts.py` is authoritative. `schemas/*.schema.json` are generated using `python -m scripts.export_schemas` and are available from `/api/contracts/{name}`. Breaking wire changes require a contract version update and a corresponding migration plan once persistence exists.

| Contract | Meaning |
| --- | --- |
| user | Nickname, birth date, adolescent mode and consent |
| user_context | Time-bounded context, including pregnancy and period status |
| event | Append-only dated observation with provenance, uncertainty and quality |
| import_batch | Mapping and nested quality report for a confirmed import |
| cycle | Rebuildable completed interval with gap status and source event IDs |
| feature_snapshot | As-of date, features, event IDs and configuration version |
| inference_output | Stage probabilities or explicit abstention, maturity, explanation and limits |
| inference_result | Stored output linked to user and snapshot |
| alert | Rule, level, evidence and acknowledgment |
| kb_entry | Curated, sourced, age-filtered recommendation with review state |
| recommendation_log | Exposure and optional feedback linked to an inference |

Dates use ISO `YYYY-MM-DD`; stored timestamps use ISO 8601 with a timezone. IDs are UUIDs except stable config/KB entry IDs. Every contract forbids unknown fields. Phase 1 stores profiles, context, events and confirmed import batches; the inference and recommendation contracts remain foundations for later phases.

`payload_json` is intentionally extensible within the six event types. Phase 1 ingestion validates type-specific payloads (flow vocabulary, symptom severity, check-in answers, confirmed note extraction). Structural event validity alone does not mean that content is clinically meaningful or accepted for storage. Ingestion also owns future-date rejection, consent and age checks, quality assignment and deduplication. Capture request dates require `YYYY-MM-DD`; CSV date parsing has its own explicit format and ambiguity handling.

Deduplication key from the blueprint is `(user_id, type, event_date, source)`; symptom events additionally need symptom identity so different symptoms on one day survive. Corrections and cross-source overlaps must be surfaced in the Phase 1 quality report, rather than silently counted as extra starts.

The Phase 1 API models live in `app/ingestion/models.py` and appear in OpenAPI. They add no entries to the 11-contract foundation index. Candidate events exclude provenance and weight fields: the server assigns these from the ingestion path. Preview responses include proposal IDs, mapping, detected input details and a quality report. Confirmation accepts explicit `confirmed: true` and optional edits/omissions by proposal ID. New source data or mapping/date-order changes require another preview.

Recall candidates retain exact earliest/latest bounds in their payload as well as a representative midpoint and conservative uncertainty radius. Their source weight is 0.5. These dates are approximate and must not be treated as exact observations by future features.

Quality report counters: `rows_ok` counts accepted unique rows, `dupes_removed` counts duplicate rows, `rejected` counts unusable rows. These partition `rows_read`; `flagged` is a subset of accepted rows requiring attention and may overlap `rows_ok`. Store the complete report once in the batch, rather than duplicating counters on the batch and report.

A row with at least one accepted observation counts as `rows_ok` even if other fields fail validation or are duplicates. Such issues remain in the report and make the accepted row flagged. Review them before confirming; confirmation stores only the valid, non-omitted proposals. An all-invalid or all-duplicate confirmation returns a validation error and creates no batch.

For Phase 3 mapping recovery, a CSV without a detected date column returns HTTP 422 with `detail: {code: "csv_date_mapping_required", headers: [...], message: ...}`. The exact header array preserves names containing commas. The interface can submit an explicit mapping on a new preview; the failed preview persists no observations. Other validation errors retain their existing forms.

Cycle `length_days` must equal the difference between start dates. Inference probabilities must sum to 1 and the top stage must be a maximum. L0/L1 estimates must have low confidence. Abstentions have empty probabilities/contributions, null stage/confidence and an explanation. These relationships are enforced by Pydantic runtime validators; clients should not rely on JSON Schema alone.

## Phase 2 assessment boundary

The original 11 contracts remain stable. Phase 2 wraps `FeatureSnapshot` and `InferenceResult` in an `InferenceRun` response containing a synthetic flag, optional built-in scenario name, model decomposition, plan, alerts and configuration digest. These request/response models are exposed in OpenAPI rather than added to the foundation contract index.

Ordinary assessments use the current stored profile and observations. Their request accepts no synthetic flag, custom prior, model weights or historical cutoff. Pending clinical configuration yields an explicit abstention with no probabilities, recommendations or activated clinical rules. Empty alerts do not mean that symptoms were assessed as safe.

The separate demonstration endpoint accepts only a closed set of invented scenario names and a Phase 4 `checkpoint` (`starting`, `growing`, `full`). Earlier checkpoints are limited to the three main personas. It accepts no user ID or arbitrary health records. Synthetic probabilities and confidence demonstrate software behavior; they are not calibrated estimates for a person.

Saved ordinary assessment responses are immutable records of the original snapshot, result and audit wrapper. Retrieving an earlier assessment must not recompute it from corrected observations or a newer model/configuration. Model contributions expose actual adjusted inputs and numerical effects so the demo logit can be reconstructed exactly.

## Phase 4 capture and outputs

`POST /api/users/{id}/checkins` accepts an explicit request UUID, observation date, cadence, optional topic module, selected ratings/symptoms/flow and an optional monthly date-review confirmation. The entire candidate set is validated before any write. Existing observations conflict rather than being silently overwritten. A same-request retry returns the persisted receipt; reusing that UUID with different content returns 409. Clinical assessment is always `disabled_pending_review`.

Check-in payloads retain `answers` plus optional `cadence`, `module` and `reviewed_dates`. Empty ratings are valid for a cadence-marked check-in accompanied by observations or a date-review confirmation. Check-in event identity includes cadence, allowing a weekly check-in and monthly review on the same day. Symptom and flow identity rules remain unchanged. A weekly module records a single observation date, never seven presumed symptom-days.

`GET/PUT /api/users/{id}/prompt-preferences` stores opt-in, weekly day (Monday = 0) and a cap of 1-3 in-app cards per Monday-based week. `POST /prompts/next` transactionally claims one eligible card and records its delivery in SQLite; repeated same-day reads replay it without consuming another slot. `POST /prompts/dismiss` suppresses that card for its period. Turning off prompts hides existing cards too. Delivery receipts survive restart. These endpoints do not send notifications or run background jobs.

The optional period logging window uses the minimum/maximum of the latest six qualifying exact, resolved intervals, with at least three required. The latest start must be exact. Known non-hormonal medication and declared in-scope status are required. Unresolved gaps suppress it. It is a descriptive logging range, not a fertility or clinical forecast. Monthly and weekly cards share the same cap; unanswered days remain unknown.

`GET /api/users/{id}/brief.pdf` reads current active records in one transaction and returns an in-memory PDF with `Cache-Control: no-store`. It creates no inference result, receipt or report file. Local output includes no stage estimate, plan or active clinical alert. `GET /api/demo/brief.pdf?scenario=...&checkpoint=...` uses only a closed invented history. Both include date range, source quality, timeline, observed symptom days, declared context, five general conversation questions and limitations. The 11 foundation contracts remain unchanged; new request/response types are in OpenAPI.

## Phase 5 profile controls

All profile responses under `/api/users` set `Cache-Control: no-store`. Unknown profile IDs return 404. No accounts or identity verification are provided. Keep this service on loopback and use synthetic data.

- `GET /api/users/{id}/overview` calculates the same current result as the explicit inference POST. It does not save the run. Its transient identifiers cannot be used for replay.
- `GET /api/users/{id}/export` returns a UTF-8 JSON attachment named `bearing-records.json` in format `bearing-local-v1`. It contains the UTC export time, profile and consent, declared contexts, event history including replaced events, import metadata and reports, gap resolutions, saved snapshots and assessments, effective prompt preferences and delivery history. Use `supersedes_id` to follow corrections. Unsaved previews, duplicate retry receipts, request fingerprints and recomputable timeline projections are omitted. This is a readable export. There is no restore endpoint.
- `DELETE /api/users/{id}` requires the exact JSON body `{"confirmation":"delete-local-profile"}`. On success it returns 204. Missing or invalid confirmation returns 422. Both privacy actions remain available for saved out-of-scope profiles.
