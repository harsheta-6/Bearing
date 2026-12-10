# Bearing

A life-stage-aware women's health companion that turns scattered cycle and symptom data into explainable next steps.

**Triage support and education only. Not a medical device. Bearing does not diagnose or give medication advice.**

## Current checkpoint · Phase 2

The local API supports onboarding, import preview and confirmation, uncertain recall, append-only corrections, and cycle-gap review. Phase 2 adds saved feature snapshots and a closed synthetic simulation of stage scoring, eligibility, plans and alerts. Local profile assessments abstain while a reviewed stage model is unavailable. [Phase 2 evaluation guide](docs/phase-2-review.md)

## Run locally

Requires Python 3.11 or newer. Commands below use PowerShell from the repository root.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\python.exe -m app
```

Open the interactive API docs to create a profile and review an import. The app binds to your computer and keeps confirmed records in the Git-ignored SQLite file `data/local/bearing.db`. Stop the server with Ctrl+C. [Local app](http://127.0.0.1:8000) · [Interactive API docs](http://127.0.0.1:8000/docs) · [Contract index](http://127.0.0.1:8000/api/contracts)

On macOS/Linux use `python3` and `.venv/bin/python` in place of the Windows executable paths.

## Verify

```powershell
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m scripts.export_schemas
.\.venv\Scripts\python.exe -m scripts.generate_synthetic
.\.venv\Scripts\python.exe -m scripts.train_demo_model
git diff --check
```

The 47 tests use temporary databases for API scenarios. They cover ingestion and confirmation, feature provenance, maturity, synthetic scoring, rule isolation, model reproduction, schema consistency and immutable decision replay. [Phase 1 evaluation guide](docs/phase-1-review.md) · [Phase 2 evaluation guide](docs/phase-2-review.md)

## Structure

| Path | Purpose |
| --- | --- |
| `app/` | FastAPI, Pydantic contracts, SQLite storage, ingestion and intelligence |
| `schemas/` | Exported JSON Schema contracts |
| `config/` | Rules, priors and engineering quality settings |
| `docs/` | Scope, architecture, data specification, review list and checkpoints |
| `scripts/` | Reproducible schema, fixture and synthetic model generation |
| `tests/` | Foundation, ingestion and intelligence acceptance checks |
| `data/synthetic/` | Generated synthetic truth, noisy inputs and manifest |
| `data/local/` | Git-ignored local SQLite records |

## Scope and workflow

The target personas are adolescent, reproductive-age and perimenopause. Stage will be inferred from data, rather than chosen by the user. Pregnancy, postpartum, breastfeeding, pre-menarche and post-menopause are outside this build's inference scope. The full boundaries and decisions are in [scope](docs/scope.md).

Work stops at each phase for owner evaluation. The repository owner makes all commits and pushes. [Phase checklist](docs/phases.md) · [Phase 2 evaluation guide](docs/phase-2-review.md)

Clinical thresholds, priors and recommendation content are pending verification. [Clinical review register](docs/clinical-review.md)
