# Architecture

Phases 0 and 1 implement the API shell, shared contracts, consented profiles, preview/confirmation ingestion and SQLite event storage. Phase 2 adds the intelligence prototype and auditable assessment storage, with ordinary clinical estimates disabled pending review. Phase 3 adds the local React interface. The remaining decision outputs are planned for later checkpoints.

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

The interface uses React, TypeScript and Vite under `frontend/`. A production build is served at `/` by FastAPI, with hashed bundles and self-hosted font files under `/assets`. Hash navigation keeps API routes, `/docs` and `/health` independent. Vite's development server proxies `/api` to the local backend. Before a build exists, FastAPI serves setup instructions while keeping its APIs usable.

Shared CSS tokens and components implement the owner's [Bearing design guideline](design/bearing-design-guideline.html). The source reference is retained unchanged; [implementation notes](design/implementation.md) distinguish visual instructions from illustrative clinical copy. Confidence wedges are qualitative, and local abstentions remain neutral.

Frontend API calls use the same preview/confirm boundary as the backend. When the date column cannot be detected, a structured validation detail returns exact CSV headers for a corrective mapping. No browser-side CSV parser or unconfirmed storage is needed. Only the selected profile UUID may be retained for resume; clinical observations and preview drafts are not persisted in browser storage.

SQLite avoids external infrastructure for a local synthetic demo. Profiles, temporal context, confirmed events, import batches, gap resolutions and confirmation receipts persist in ignored `data/local/bearing.db`. Synthetic fixtures have a separate tracked location. Tests inject an isolated database path and evaluation clock through `create_app`.

Unconfirmed proposals remain in process memory for up to 30 minutes, with a bounded cache. A restart or eviction requires another preview. Confirmation revalidates proposals against the unchanged event revision and writes the batch, events and retry receipt in one transaction. A confirmed request can be retried after a restart using its durable receipt. Local profile IDs scope queries; this demo has no authentication and is bound to localhost.

Raw events remain append-only at the API. Corrections create replacement events and preserve history. Cycle boundaries and intervals are computed on read from active events rather than stored as a materialized table. This rebuildable projection merges same-date starts across sources, recomputes flow-derived starts across imports and keeps unresolved gaps ineligible. Gap decisions are persisted by user and interval dates.

Deterministic rules handle escalation because each decision needs an auditable source. The intelligence prototype uses a fixed-offset logistic model with exact per-feature contributions. Its fitted artifact is trained on invented trajectories, and its age offsets describe the artificial training composition. It is available only to closed synthetic scenarios, not ordinary health records. Clinical prior calibration remains pending.

Text extraction uses a deterministic explicit-date parser and proposes structured events; it cannot save them automatically. Unsupported or negated clauses are reported for review. There is no model-provider integration yet. Any future provider must use the same schema validation and confirmation boundary.

Phase 2 stores ordinary feature snapshots and inference-result wrappers in one transaction, including source/context inputs, gap status and configuration digest. Replay returns the saved response. It does not rerun the current model or read corrected events to reconstruct a past result.

Clinical rules and knowledge-base entries require cited sources and qualified review before activation. Production priors/rules remain inactive. Separate typed demo configuration references the checked source registry, permits only known predicates and preserves pending-review status. A caller cannot route ordinary profile data into the synthetic demonstration endpoint. Missing or inconsistent artifacts/configuration fail startup validation.

Deployment, authentication and multi-user access are outside the local demo scope. A server that stores real health data would need a separate deployment and security design.

Phase 4 adds transactional check-in receipts and opt-in in-app prompt preferences/delivery receipts to SQLite. Check-ins share canonical event validation and provenance; monthly gap controls reuse the existing resolution API. No health data or preferences are added to browser storage. A capped prompt claim may write a delivery receipt, but does not change health records or enable clinical behavior.

One-page record summaries are generated in memory with ReportLab and bundled, licensed static brand-font instances. Local summaries evaluate the current record without storing an inference and preserve ordinary abstention. Separate closed demo summaries use the selected invented checkpoint. Reports omit free-text notes, birth dates and internal profile IDs; age and declared context are included. All report responses disable caching. A downloaded PDF is controlled by the user's browser/filesystem.

Fast-forward mode trims one of three fixed invented histories to an earlier observation cutoff and recomputes through the same engine. Context declarations are explicitly made available from that simulated beginning. Later symptom observations and clinical demonstration cues are excluded from earlier checkpoints. This is an invented capture history, not a prospective prediction, and cannot receive ordinary profile data.

## Phase 5 data lifecycle

Profile views load only the data needed by each route. Opening Overview computes a transient result. Only an explicit inference POST saves a replayable snapshot. The UI sends a generic import filename. The API still accepts caller-supplied filenames and mapping headers. Submitted notes and historical corrections may contain identifying details. Use invented records throughout.

JSON export reads one profile in a single SQLite transaction. The server builds the response in memory and creates no export file. A confirmed profile deletion overrides append-only retention. SQLite foreign keys cascade to context, events and revisions, batches, gap decisions, inference history, settings and receipts. The delete connection enables SQLite secure deletion. After commit, the running process discards matching previews. Successful confirmations also release their previews after commit, with retries served by the stored receipt. Other abandoned previews expire for use after 30 minutes and are pruned on new previews, eviction or process exit.

The browser clears the active ID after successful removal and responds to storage changes in other tabs of the same origin. The CLI suppresses access logs that would include UUID paths. Profile responses request no caching. The demo uses a single local process without authentication or database encryption. Anyone with local database access can read the data. A UUID is a lookup key. Copies, backups, open documents, memory and filesystem remnants are outside the database deletion guarantee.
