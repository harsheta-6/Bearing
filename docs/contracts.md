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

Dates use ISO `YYYY-MM-DD`; timestamps use ISO 8601 with a timezone at ingestion. IDs are UUIDs except stable config/KB entry IDs. Every contract forbids unknown fields. No stored records exist yet.

`payload_json` is intentionally extensible within the six event types. Phase 1 ingestion will validate type-specific payloads (flow vocabulary, symptom severity, check-in answers, confirmed note extraction). Structural event validity alone does not mean that content is clinically meaningful or accepted for storage. Ingestion also owns future-date rejection, consent and age checks, quality assignment and deduplication.

Deduplication key from the blueprint is `(user_id, type, event_date, source)`; symptom events additionally need symptom identity so different symptoms on one day survive. Corrections and cross-source overlaps must be surfaced in the Phase 1 quality report, rather than silently counted as extra starts.

Quality report counters: `rows_ok` counts accepted unique rows, `dupes_removed` counts duplicate rows, `rejected` counts unusable rows. These partition `rows_read`; `flagged` is a subset of accepted rows requiring attention and may overlap `rows_ok`. Store the complete report once in the batch, rather than duplicating counters on the batch and report.

Cycle `length_days` must equal the difference between start dates. Inference probabilities must sum to 1 and the top stage must be a maximum. L0/L1 estimates must have low confidence. Abstentions have empty probabilities/contributions, null stage/confidence and an explanation. These relationships are enforced by Pydantic runtime validators; clients should not rely on JSON Schema alone.

No hard-coded medical inference result is returned by the Phase 0 API. The output contract extends the blueprint without asserting that a model exists.
