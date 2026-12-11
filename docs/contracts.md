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

The separate demonstration endpoint accepts only a closed set of invented scenario names. It accepts no user ID or arbitrary health records. Synthetic probabilities and confidence demonstrate software behavior; they are not calibrated estimates for a person.

Saved ordinary assessment responses are immutable records of the original snapshot, result and audit wrapper. Retrieving an earlier assessment must not recompute it from corrected observations or a newer model/configuration. Model contributions expose actual adjusted inputs and numerical effects so the demo logit can be reconstructed exactly.
