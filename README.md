# Bearing

Bearing is a local period and symptom tracker. It brings dates, flow, symptoms and check-ins into one record, then connects supported patterns to source-linked education. A new workspace starts empty. Fictional examples are available in a separate sample mode.

## What you can do

| Screen | Purpose |
| --- | --- |
| Add log | Enter period dates, flow and symptoms. Preview CSV imports and observations extracted from notes. |
| Saved logs | Review the timeline, compare completed cycles, resolve gaps and download a one-page PDF. |
| This week | Explore Food, Movement, What to watch and Myths. Open **Why this?** for matched observations, sources and evidence limits. |
| Profile | Manage your local records, download a backup, export JSON or delete the profile. |

Bearing is a prototype for record keeping and education. Use fictional data for testing. Stage estimates, personalized clinical plans and emergency screening are disabled for local profiles. The vault and educational content await independent review.

## Run locally

Install Python 3.11 or newer and Node.js 22.12 or newer with npm. Open the repository folder in VS Code and run these commands from the folder containing `pyproject.toml`.

### Windows PowerShell

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m app
```

### macOS and Linux

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -e ".[dev]"
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python -m app
```

Open [Bearing](http://127.0.0.1:8000/) and create a fictional profile. On subsequent visits, run the last command for your platform. To try the app, save several period starts and a symptom check-in, then compare **Saved logs** with **This week**. [Fictional CSV fixtures](data/synthetic/README.md)

## Architecture

```mermaid
flowchart LR
    UI["React and TypeScript UI"] -->|Same-origin API| API["FastAPI"]
    API --> Capture["Validation and import preview"]
    Capture -->|Validated entries| DB[("Local SQLite")]
    DB <-->|Optional encrypted snapshots| Vault[("Vault on disk")]
    DB --> Cycles["Cycle history and gap review"]
    DB --> Reading["Local education matcher"]
    Catalog["Evidence catalog and claim ledger"] --> Reading
    Cycles --> API
    Reading --> API
    DB --> Exports["PDF and JSON exports"]
```

FastAPI serves the Vite production build and the API from the same local address. The matcher uses the last 28 days, patterns from up to three comparable completed cycles, and selected comparisons within 183 days. It selects from an authored catalog using recorded observations and profile context. It requires no cloud service or LLM.

```mermaid
sequenceDiagram
    actor User
    participant UI as Add log
    participant API as FastAPI
    participant DB as Local store
    User->>UI: Submit CSV or request a note preview
    UI->>API: Request preview
    API-->>UI: Proposed entries and validation issues
    User->>UI: Review and confirm
    UI->>API: Submit accepted entries
    API->>DB: Validate and save in one transaction
    API-->>UI: Return saved results
```

The default CLI stores records in unencrypted SQLite at `data/local/bearing.db`. Encrypted vaults are available through an explicit launch flag. Only the active profile ID is retained in browser storage. An encrypted workspace backup includes every local profile. Downloaded PDFs and profile JSON are plaintext. Existing vault files open separately with `--vault` and their original passphrase. [Vault and backup guide](docs/vault-and-demo.md)

## Development and evaluation

| Task | Command |
| --- | --- |
| Build the interface | `npm --prefix frontend run build` |
| Run frontend tests | `npm --prefix frontend test` |
| Run backend tests | `python -m pytest` |
| Check evidence metadata | `python -m scripts.check_claim_ledger` |
| Start an isolated workspace | `python -m app --database tmp/review.db --port 8001` |
| Start the fictional sample viewer | `python -m app --public-samples --port 8002` |

Run Python commands with the virtual environment active. On Windows PowerShell, use `npm.cmd` if PowerShell blocks `npm`. The local server also exposes [API documentation](http://127.0.0.1:8000/docs) and a [health check](http://127.0.0.1:8000/health).

[Architecture details](docs/architecture.md) · [API contracts](docs/contracts.md) · [Design system](docs/design/implementation.md) · [Evaluation methods](docs/evaluation-methods.md) · [Clinical review register](docs/clinical-review.md)
