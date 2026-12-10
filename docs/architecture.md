# Architecture

Phases 0 and 1 implement the API shell, shared contracts, consented profiles, preview/confirmation ingestion and SQLite event storage. Phase 2 adds the intelligence prototype and auditable assessment storage, with ordinary clinical estimates disabled pending review. The React interface and full decision outputs remain planned work.

```mermaid
flowchart TD
    UI[Mobile-first React interface] --> API[FastAPI]
    API --> Preview[Validate and preview CSV, text and recall]
    Preview --> Confirm[User confirmation]
    Confirm --> Store[SQLite events and temporal context]
    Store --> Safety[Urgent input screening and scope gates]
    Safety --> Features[Derived cycles and feature snapshots]
    Features --> Model[Age prior plus evidence]
    Model --> Maturity[Maturity and confidence caps]
    Maturity --> Decision[Rules, curated recommendations and explanations]
    Decision --> UI
    Decision --> PDF[One-page clinician brief]
    Config[Reviewed, versioned config] --> Safety
    Config --> Model
    Config --> Decision
```

The backend owns canonical validation. Exported JSON Schema contracts keep ingestion, models and the interface aligned. Pydantic's runtime validators additionally enforce cross-field conditions that standard JSON Schema does not express here.

SQLite avoids external infrastructure for a local synthetic demo. Profiles, temporal context, confirmed events, import batches, gap resolutions and confirmation receipts persist in ignored `data/local/bearing.db`. Synthetic fixtures have a separate tracked location. Tests inject an isolated database path and evaluation clock through `create_app`.

Unconfirmed proposals remain in process memory for up to 30 minutes, with a bounded cache. A restart or eviction requires another preview. Confirmation revalidates proposals against the unchanged event revision and writes the batch, events and retry receipt in one transaction. A confirmed request can be retried after a restart using its durable receipt. Local profile IDs scope queries; this demo has no authentication and is bound to localhost.

Raw events remain append-only at the API. Corrections create replacement events and preserve history. Cycle boundaries and intervals are computed on read from active events rather than stored as a materialized table. This rebuildable projection merges same-date starts across sources, recomputes flow-derived starts across imports and keeps unresolved gaps ineligible. Gap decisions are persisted by user and interval dates.

Deterministic rules handle escalation because each decision needs an auditable source. The intelligence prototype uses a fixed-offset logistic model with exact per-feature contributions. Its fitted artifact is trained on invented trajectories, and its age offsets describe the artificial training composition. It is available only to closed synthetic scenarios, not ordinary health records. Clinical prior calibration remains pending.

Text extraction uses a deterministic explicit-date parser and proposes structured events; it cannot save them automatically. Unsupported or negated clauses are reported for review. There is no model-provider integration yet. Any future provider must use the same schema validation and confirmation boundary.

Phase 2 stores ordinary feature snapshots and inference-result wrappers in one transaction, including source/context inputs, gap status and configuration digest. Replay returns the saved response. It does not rerun the current model or read corrected events to reconstruct a past result.

Clinical rules and knowledge-base entries require cited sources and qualified review before activation. Production priors/rules remain inactive. Separate typed demo configuration references the checked source registry, permits only known predicates and preserves pending-review status. A caller cannot route ordinary profile data into the synthetic demonstration endpoint. Missing or inconsistent artifacts/configuration fail startup validation.

Deployment, authentication and multi-user access are outside the local demo scope. A server that stores real health data would need a separate deployment and security design.
