# Architecture

## Mobile app

The React Native app runs independently of the web service. The phone and web workspace have separate databases. A user can import a web JSON export into the mobile vault once.

```mermaid
flowchart LR
    Input[Today or import] --> Review[Review proposed entries]
    Review --> Save[Check duplicates and conflicts]
    Save --> Vault[(SQLCipher)]
    Vault --> History[History]
    History -->|Edit| Save
    Vault --> Rules[On-device rules]
    Catalog[Bundled education] --> Rules
    Rules --> Week[This week]
```

[Mobile screens](../mobile/src/) collect observations and display results. The [shared core](../packages/bearing-core/) parses notes and matches saved observations to reading. Python generates reference fixtures and the education catalog during development. The app reads the bundled catalog offline.

The [vault](../mobile/src/vault/) handles unlocking, encrypted drafts, and backups. Shared PDFs leave the vault as plaintext. See the [mobile threat model](mobile-threat-model.md) for the limits of these protections.

## Local web app

FastAPI serves a React interface and two separate data paths. The local workspace defaults to plaintext SQLite and can open a separate encrypted vault. The example viewer accepts only a scenario name and a point in the invented history. Local imports cannot change an example or enter the demonstration model.

```mermaid
flowchart TD
    UI[React and TypeScript] --> API[FastAPI]
    API --> Preview[CSV, dated note or recall preview]
    Preview --> Confirm[Review and confirm]
    Confirm --> Store[(Local SQLite)]
    API --> Capture[Profile, direct entries and check-ins]
    Capture --> Store
    Store <-->|Optional encrypted snapshot| Vault[(Local vault)]
    Store --> Local[Timeline, gaps and cycle strip]
    Store --> Reading[Local education matcher]
    Catalog[Evidence catalog and claim ledger] --> Reading
    Store --> Export[JSON export]
    API --> Demo[Fixed invented histories]
    Demo --> Gates[Simulated cues and scope checks]
    Gates --> Model[Features, model and confidence limits]
    Model --> Example[Example explanation and weekly plan]
    Local --> PDF[One-page PDF for the selected record]
    Example --> PDF
```

### Interface and storage

The backend owns canonical validation. Exported JSON Schema contracts keep ingestion, models and the interface aligned. Pydantic's runtime validators additionally enforce cross-field conditions that standard JSON Schema does not express here.

The interface uses React, TypeScript and Vite under `frontend/`. A production build is served at `/` by FastAPI, with hashed bundles and self-hosted font files under `/assets`. Hash navigation keeps API routes, `/docs` and `/health` independent. Vite's development server proxies `/api` to the local backend. Before a build exists, FastAPI serves setup instructions while keeping its APIs usable.

Shared CSS tokens and components implement the [Bearing design guideline](design/bearing-design-guideline.html). The source reference is retained unchanged; [implementation notes](design/implementation.md) distinguish visual instructions from illustrative clinical copy. The cycle strip combines active starts and derived intervals for local profiles. Invented examples use only the selected snapshot. The interface keeps model levels internal.

Frontend API calls use the same preview/confirm boundary as the backend. When the date column cannot be detected, a structured validation detail returns exact CSV headers for a corrective mapping. No browser-side CSV parser or unconfirmed storage is needed. Only the selected profile UUID may be retained for resume; clinical observations and preview drafts are not persisted in browser storage.

SQLite avoids external infrastructure for a local synthetic demo. Profiles, temporal context, confirmed events, import batches, gap resolutions and confirmation receipts persist in `data/local/bearing.db` by default. Vault mode persists an encrypted snapshot at the chosen path. Synthetic fixtures have a separate tracked location. Tests inject an isolated database path and evaluation clock through `create_app`.

Unconfirmed proposals remain in process memory for up to 30 minutes, with a bounded cache. A restart or eviction requires another preview. Confirmation revalidates proposals against the unchanged event revision and writes the batch, events and retry receipt in one transaction. A confirmed request can be retried after a restart using its durable receipt. The local server binds to localhost. Vault sessions require a passphrase and profile IDs scope queries.

Raw events remain append-only at the API. Corrections create replacement events and preserve history. Cycle boundaries and intervals are computed on read from active events rather than stored as a materialized table. This rebuildable projection merges same-date starts across sources, recomputes flow-derived starts across imports and keeps unresolved gaps ineligible. Gap decisions are persisted by user and interval dates.

### Assessment and outputs

The example viewer uses deterministic rules for simulated escalation. The intelligence prototype uses a fixed-offset logistic model with exact per-feature contributions. Its fitted artifact is trained on invented trajectories, and its age offsets describe the artificial training composition. It is available only to closed synthetic scenarios, not ordinary health records. Clinical prior calibration remains pending.

The app sends the regional date order with interactive imports. Explicit order takes priority, then consistent numeric evidence across the input, then the regional order. API clients that omit the regional order retain the strict preview behavior. The text form previews observations and unparsed text before saving. Undated notes use the capture date for storage and carry an undated flag. They never supply cycle boundaries. The optional note on a single period start stays attached to that date.

Undo records a retraction for each event created by the confirmation. The control lasts ten seconds and the server allows thirty seconds for delivery. History and exports retain retracted records. Unknown gap answers are stored separately from confirmed intervals so they remain excluded across calculations. There is no model-provider integration yet. Any future provider must use the same schema validation and confirmation boundary.

An explicit assessment request stores local feature snapshots and inference-result wrappers in one transaction, including source/context inputs, gap status and configuration digest. Replay returns the saved response. It does not rerun the current model or read corrected events to reconstruct a past result.

Clinical rules and knowledge-base entries require cited sources and qualified review before activation. Production priors/rules remain inactive. Separate typed demo configuration references the checked source registry, permits only known predicates and preserves pending-review status. A caller cannot route ordinary profile data into the synthetic demonstration endpoint. Missing or inconsistent artifacts/configuration fail startup validation.

Hosted multi-user workspaces are outside the local prototype scope. A server that stores real health data would need a separate deployment and security design.

SQLite stores check-in receipts, in-app prompt preferences and delivery receipts. Check-ins share canonical event validation and provenance; monthly gap controls reuse the existing resolution API. No health data or preferences are added to browser storage. A capped prompt claim may write a delivery receipt, but does not change health records or enable clinical behavior.

One-page record summaries are generated in memory with ReportLab and bundled, licensed static brand-font instances. Local summaries evaluate the current record without storing an inference and preserve ordinary abstention. Separate closed demo summaries use the selected invented history. Reports omit free-text notes, birth dates and internal profile IDs; age and declared context are included. All report responses disable caching. A downloaded PDF is controlled by the user's browser/filesystem.


### Data lifecycle

Profile views load only the data needed by each route. Opening Overview computes a transient result. Only an explicit inference POST saves a replayable snapshot. The UI sends a generic import filename. The API still accepts caller-supplied filenames and mapping headers. Submitted notes and historical corrections may contain identifying details. Use invented records throughout.

JSON export reads one profile in a single SQLite transaction. The server builds the response in memory and creates no export file. A confirmed profile deletion overrides append-only retention. SQLite foreign keys cascade to context, events and revisions, batches, gap decisions, inference history, settings and receipts. The delete connection enables SQLite secure deletion. After commit, the running process discards matching previews. Successful confirmations also release their previews after commit, with retries served by the stored receipt. Other abandoned previews expire for use after 30 minutes and are pruned on new previews, eviction or process exit.

The browser clears the active ID after successful removal and responds to storage changes in other tabs of the same origin. The CLI suppresses access logs that would include UUID paths. Profile responses request no caching. Vault mode opens SQLite in memory and persists encrypted snapshots. The default plaintext database is readable by anyone with file access. A UUID is a lookup key. Copies, backups, open documents, memory and filesystem remnants are outside the database deletion guarantee.
