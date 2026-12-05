# Architecture

Phase 0 implements the API shell and shared contracts. The rest of this diagram describes the planned build.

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

SQLite avoids external infrastructure for a local synthetic demo. No persistence is implemented in Phase 0. Future local records live under ignored `data/local/`; synthetic fixtures have a separate tracked location.

Deterministic rules handle escalation because each decision needs an auditable source. The model handles overlapping reproductive/perimenopause evidence with an age-prior offset and exact per-feature contributions. No model training occurs in Phase 0.

Text extraction proposes structured events; it cannot save them automatically. An optional model provider will remain behind schema validation and confirmation, with a deterministic parser fallback. There is no provider integration yet.

Each stored inference will point to a feature snapshot, source event IDs, model version and configuration version. Clinical rules and knowledge-base entries require cited sources and review before activation. The empty Phase 0 clinical config fails startup if it is populated accidentally; that temporary guard is replaced by reviewed-config validation in Phase 2.

Deployment, authentication and multi-user access are outside the local demo scope. A server that stores real health data would need a separate deployment and security design.
