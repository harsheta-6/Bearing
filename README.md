# Bearing

A life-stage-aware women's health companion that turns scattered cycle and symptom data into explainable next steps.

**Triage support and education only. Not a medical device. Bearing does not diagnose or give medication advice.**

## Current checkpoint: Phase 0

The foundations include a runnable, read-only API shell, versioned data contracts, inactive clinical configuration skeletons, a synthetic-data specification and a review register. Data ingestion, persistence, inference and the product interface are planned for subsequent phases.

## Run locally

Requires Python 3.11 or newer. Commands below use PowerShell from the repository root.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\python.exe -m app
```

Open [Bearing](http://127.0.0.1:8000), [interactive API docs](http://127.0.0.1:8000/docs), or the [contract index](http://127.0.0.1:8000/api/contracts). Stop the server with Ctrl+C. No API key, account or database service is needed for Phase 0. Bind remains local to your computer.

On macOS/Linux use `python3` and `.venv/bin/python` in place of the Windows executable paths.

## Verify

```powershell
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m scripts.export_schemas
git diff --check
```

The tests check the API shell, generated schema consistency, output guardrails and inactive clinical configs. Export regenerates `schemas/*.schema.json` from `app/contracts.py`; review and version both when contracts change.

## Structure

| Path | Purpose |
| --- | --- |
| `app/` | FastAPI shell and Pydantic contracts |
| `schemas/` | Exported JSON Schema contracts |
| `config/` | Rules, priors and engineering quality settings |
| `docs/` | Scope, architecture, data specification, review list and checkpoints |
| `scripts/` | Reproducible schema export |
| `tests/` | Foundation checks |
| `data/synthetic/` | Future generated, explicitly synthetic demo inputs |
| `data/local/` | Future local health records; ignored by Git |

## Scope and workflow

The target personas are adolescent, reproductive-age and perimenopause. Stage will be inferred from data, rather than chosen by the user. Pregnancy, postpartum, breastfeeding, pre-menarche and post-menopause are outside this build's inference scope. The full boundaries and decisions are in [scope](docs/scope.md).

Work stops at each phase for owner evaluation. The repository owner makes all commits and pushes. See the [phase checklist](docs/phases.md) and the [Phase 0 evaluation guide](docs/phase-0-review.md).

Clinical thresholds, priors and recommendation content are **not verified yet**. Phase 0 contains no active clinical rules, age-prior probabilities or medical recommendations. See the [clinical review register](docs/clinical-review.md).
