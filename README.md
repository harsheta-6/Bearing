# Bearing

A life-stage-aware women's health companion that turns scattered cycle and symptom data into explainable next steps.

**Triage support and education only. Not a medical device. Bearing does not diagnose or give medication advice.**

## Current checkpoint · Phase 5

The interface supports onboarding, imports, timeline and gap review, check-ins, optional logging prompts and one-page PDF summaries. Profile now includes JSON export and confirmed deletion. Use invented data only. The local database and downloads are unencrypted and there is no authentication.

Three invented personas demonstrate stage explanations and plans. The [synthetic evaluation](docs/evaluation.md) shows calibration weaknesses and sensitivity to missing dates. Local estimates, personal plans and clinical alerts remain disabled pending qualified review. [Phase 5 evaluation guide](docs/phase-5-review.md)

## Run locally

Requires Python 3.11 or newer and Node.js 22.12 or newer. Commands below use PowerShell from the repository root. Installing dependencies requires internet access; the built interface bundles its fonts locally.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m app
```

Open the local app to explore the invented example or create a local profile. FastAPI serves the built interface and API together. The app binds to your computer and keeps confirmed records in the Git-ignored SQLite file `data/local/bearing.db`. Stop the server with Ctrl+C. Rebuild after frontend changes. [Local app](http://127.0.0.1:8000) · [Interactive API docs](http://127.0.0.1:8000/docs) · [Contract index](http://127.0.0.1:8000/api/contracts)

On Windows, stop the server and let tests finish before rebuilding so open asset files do not block Vite from replacing the build.

For evaluation with a separate database:

```powershell
.\.venv\Scripts\python.exe -m app --database tmp/phase5-review.db --port 8005
```

Open [the evaluation app](http://127.0.0.1:8005). For frontend development, keep the backend on port 8000 and run `npm.cmd --prefix frontend run dev` in a second terminal. Vite proxies `/api` to it. Browser storage retains only the active profile UUID. Clearing browser data removes this link but leaves the SQLite record intact.

On macOS/Linux use `python3`, `.venv/bin/python` and `npm` in place of the Windows executable paths.

## Verify

```powershell
.\.venv\Scripts\python.exe -m pytest
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m scripts.export_schemas
.\.venv\Scripts\python.exe -m scripts.generate_synthetic
.\.venv\Scripts\python.exe -m scripts.train_demo_model
.\.venv\Scripts\python.exe -m scripts.evaluate_demo
git diff --check
```

The tests use temporary databases. They cover ingestion, provenance, maturity, synthetic scoring, rule isolation, model and evaluation reproduction, decision replay, interface routing, check-ins, prompt delivery, invented checkpoints, PDF summaries, export and deletion. The evaluation command uses the existing frozen model independently of the training command.

## Structure

| Path | Purpose |
| --- | --- |
| `app/` | FastAPI, Pydantic contracts, SQLite storage, ingestion and intelligence |
| `frontend/` | React/TypeScript/Vite interface, shared tokens and bundled fonts |
| `schemas/` | Exported JSON Schema contracts |
| `config/` | Rules, priors and engineering quality settings |
| `docs/` | Scope, architecture, data specification, review list and checkpoints |
| `scripts/` | Reproducible schema, fixture and synthetic model generation |
| `tests/` | Foundation, ingestion and intelligence acceptance checks |
| `data/synthetic/` | Generated synthetic truth, noisy inputs and manifest |
| `data/local/` | Git-ignored local SQLite records |

## Scope and workflow

The target personas are adolescent, reproductive-age and perimenopause. Stage will be inferred from data, rather than chosen by the user. Pregnancy, postpartum, breastfeeding, pre-menarche and post-menopause are outside this build's inference scope. The full boundaries and decisions are in [scope](docs/scope.md).

Work stops at each phase for owner evaluation. The repository owner stages, commits and pushes. [Phase checklist](docs/phases.md) · [Phase 5 evaluation guide](docs/phase-5-review.md)

The [canonical design guideline](docs/design/bearing-design-guideline.html) and [implementation notes](docs/design/implementation.md) govern this interface and future phases.

Clinical thresholds, priors and recommendation content are pending verification. [Clinical review register](docs/clinical-review.md)
