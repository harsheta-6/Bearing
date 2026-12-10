# Phase 2 evaluation

Start Bearing from the repository root and open the interactive API. This checkpoint adds a saved feature and decision history for local profiles and a closed synthetic simulation. [Interactive API docs](http://127.0.0.1:8000/docs)

```powershell
.\.venv\Scripts\python.exe -m app
```

For a separate evaluation database, use an unused path under `tmp/`.

```powershell
.\.venv\Scripts\python.exe -c "import uvicorn; from app.main import create_app; uvicorn.run(create_app('tmp/phase2-review.db'), host='127.0.0.1', port=8000)"
```

## Run the invented scenarios

Use `POST /api/demo/inference` with the scenario identifier. Each request accepts only a scenario from the built-in set and returns `synthetic: true`.

```powershell
$demo = 'http://127.0.0.1:8000/api/demo/inference'
$run = Invoke-RestMethod -Method Post -Uri $demo -ContentType 'application/json' -Body '{"scenario":"hero"}'
$run | ConvertTo-Json -Depth 15
```

| Scenario | What to inspect |
| --- | --- |
| `hero` | L3 estimate, contribution text, exact score decomposition, and three food, two movement and one watch item |
| `hero_hormonal` | Zero adjusted cycle inputs and effects, with low confidence |
| `hero_copper` | The hero score with cycle inputs intact |
| `reproductive_pcos` | Age 28, discounted cycle features, reproductive-stage demo result |
| `sparse` | Recall bounds, pending gap, 0.5 effective intervals, L0 fixed-offset score |
| `adolescent` | Adolescent-safe plan, low confidence and a sourced synthetic alert |
| `urgent_out_of_scope` | An invented urgent cue interrupts before pregnancy scope |
| `postmenopausal_bleeding` | Out-of-scope result and a candidate prompt-review alert |
| `unknown_context` | Declared-status abstention and data that could clarify context |
| `hero_vegan` | Food entries compatible with the declared vegan preference |

The confidence labels, estimates, alerts and plan are part of the simulation. Every sourced recommendation carries its URL, evidence tag and pending review status. Inspect `snapshot.features_json` for source IDs, recall ranges, gap dispositions, observed symptom frequency, adjusted inputs and active context. Inspect `model` and `result.result_json.contributions` to reconstruct the adult probability. [Model and feature notes](phase-2-model.md)

## Save a local feature snapshot

Create an invented local profile and add observations through the Phase 1 workflow. Send an empty `POST /api/users/{user_id}/inference`. It returns a stored run with `synthetic: false`. An in-scope profile receives `reviewed_model_unavailable`. A profile with an out-of-scope declaration returns that scope reason. Clinical escalation is unassessed on this route.

Read the stored run with `GET /api/users/{user_id}/inference/{run_id}`, using `result.id` from the response. Read the associated feature snapshot with `GET /api/users/{user_id}/feature-snapshots/{snapshot_id}` using `snapshot.id`. The stored IDs reproduce the original assessment after a correction or server restart. A new POST uses the current data and configuration. The capture endpoint uses the current server date. [Phase 1 workflow](phase-1-review.md)

## Verification

```powershell
.\.venv\Scripts\python.exe -m scripts.train_demo_model
.\.venv\Scripts\python.exe -m pytest
git diff --check
```

The suite passed all 47 tests with one Starlette/AnyIO deprecation warning. Separate API checks exercised all ten scenarios, the isolation of local profiles, and replay after restart. Automated checks cover additive SQLite upgrade, immutable snapshots after corrections and configuration changes, rule precedence, source and diet filters, reproducible fitting, and unchanged foundation contracts.

Final local verification on 2026-12-10 also confirmed HTTP health reports phase `2`, the foundation index still contains 11 contracts, and dependency consistency checks pass. All changes remain unstaged and uncommitted for the owner's review. Qualified clinical review remains pending; the ordinary-profile endpoint does not return clinical estimates or activated clinical guidance.
