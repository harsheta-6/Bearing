# Phase 1 evaluation

Phase 1 covers local profile setup, ingestion, event history, and reviewable cycle intervals. Run the app from the repository root and open the interactive API. Use an invented profile and the included synthetic fixtures. [Interactive API docs](http://127.0.0.1:8000/docs)

```powershell
.\.venv\Scripts\python.exe -m app
```

For a separate evaluation database, launch the app with an unused path under `tmp/`.

```powershell
.\.venv\Scripts\python.exe -c "import uvicorn; from app.main import create_app; uvicorn.run(create_app('tmp/phase1-review.db'), host='127.0.0.1', port=8000)"
```

## Import a messy fixture

Run these commands in a second PowerShell terminal. They create a profile and preview one of the perimenopause archetype fixtures. Each rerun creates a separate synthetic profile.

```powershell
$base = 'http://127.0.0.1:8000/api/users'
$profile = Invoke-RestMethod -Method Post -Uri $base -ContentType 'application/json' -Body (@{
    consent = $true
    consent_version = 'phase-1-demo'
    nickname = 'Synthetic reviewer'
    dob = '1981-12-01'
    period_status = 'menstruating'
    pregnancy_status = 'not_pregnant'
    medication_context = @('none')
} | ConvertTo-Json)
$user = "$base/$($profile.user.id)"
$fixture = (Get-Item -LiteralPath 'data/synthetic/perimenopause/noisy_starts_missing_30pct.csv').FullName
$preview = Invoke-RestMethod -Method Post -Uri "$user/imports/csv/preview" -ContentType 'application/json' -Body (@{
    filename = (Split-Path -Leaf $fixture)
    base64_data = [Convert]::ToBase64String([IO.File]::ReadAllBytes($fixture))
    date_order = 'day_first'
    as_of_date = '2026-12-01'
} | ConvertTo-Json)
$preview.report | ConvertTo-Json -Depth 6
Invoke-RestMethod -Uri "$user/timeline" | ConvertTo-Json -Depth 6
```

The preview reports a date-column mapping, accepted rows, duplicate rows and invalid inputs. The timeline is empty. `rows_ok + dupes_removed + rejected` equals `rows_read`. A row with both valid and invalid fields retains its valid proposals and counts towards `rows_ok` and `flagged`. Its issues identify the invalid fields. Changes to the mapping or date order require a new preview.

```powershell
$confirmation = @{
    preview_id = $preview.id
    confirmed = $true
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "$user/imports/confirm" -ContentType 'application/json' -Body $confirmation
Invoke-RestMethod -Method Post -Uri "$user/imports/confirm" -ContentType 'application/json' -Body $confirmation
Invoke-RestMethod -Uri "$user/timeline" | ConvertTo-Json -Depth 8
Invoke-RestMethod -Uri "$user/cycles" | ConvertTo-Json -Depth 8
```

Both confirmations return the same stored event and batch IDs. The timeline shows active events and grouped start boundaries. CSV event source is `imported`, with quality weight `0.8`. `GET $user/imports` shows the confirmed import batch and its quality report.

## CSV options

- Send either `text` or `base64_data`. Base64 preserves the original encoding. The importer handles UTF-8, UTF-8 BOM, BOM-marked UTF-16 and Windows-1252, with comma, semicolon or tab delimiters.
- Use `shape` values `starts`, `daily` or `wide` to select a shape explicitly. The default `auto` uses detected columns. A start list can use a date header or a single headerless date column.
- `mapping` replaces the automatic mapping. Assign canonical fields to exact column headers, for example `{"date":"When","flow":"Bleeding","symptom.cramps":"Cramp Score"}`. Supported optional fields are `flow`, `period_start`, `period_end`, `notes`, `symptom`, `severity`, `tags`, `sleep_hours` and `symptom.<name>`. Symptom columns accept yes/no or integer severities from 1 to 5. Tags use commas or semicolons within a cell, and sleep uses decimal hours.
- Use ISO dates or numeric dates with a four-digit year. ISO timestamps in a CSV use the written calendar date. `auto` flags each numeric date with two possible calendar values. Preview again with `day_first` or `month_first` to resolve those rows. The selected order applies to every non-ISO date in that preview. An explicit `as_of_date` can tighten the date limit up to today.
- Default numeric flow scale `0-4` maps to none, spotting, light, medium, and heavy. Select `0-3` for none, light, medium, and heavy. Text levels include `spotting`, `light`, `medium`, `heavy` and `very heavy`, with aliases such as `moderate` and `H`.

Same-source observations with identical dates, types and values are deduplicated. A different value at the same key is surfaced as a conflict for correction. Symptom identity includes its normalized name. Observations from multiple sources remain traceable.

## Edit a preview and confirm recall or text

Use `POST /api/users/{user_id}/imports/text/preview` with an explicit date and semicolon-separated clauses. A date applies to following clauses on that line.

```json
{"text":"2026-11-20: period started; heavy flow; cramps 4/5; no headache"}
```

The deterministic parser supports period starts and ends, recognized flow levels, and common symptom names such as cramps, acne, tiredness, night sweats and poor sleep. Unsupported or negated clauses report a line and clause number for review. Text proposals carry `extracted_text` provenance.

Use `POST /api/users/{user_id}/imports/recall/preview` for an uncertain start.

```json
{"earliest_date":"2026-10-03","latest_date":"2026-10-16"}
```

The proposal uses the midpoint rounded to the earlier day. It stores both bounds and the larger midpoint distance, seven days in this example. Confirmed recall carries the `recalled` source and quality weight `0.5`.

Confirm either preview through the same confirmation endpoint. `edits` maps proposal IDs to full replacement events or `null` for omissions. The server validates dates, uncertainty and type-specific payloads again and assigns provenance and quality. A changed timeline returns a stale-preview response. Create a fresh preview after a process restart, after 30 minutes, or if the cache has evicted an older preview. An already confirmed request remains replayable after restart with the same edits.

## Review a gap and correct an event

On another synthetic profile, use `POST /api/users/{user_id}/events` to enter `period_start` events on `2026-01-01`, `2026-02-15`, and `2026-04-02`. The request body includes `type` and `event_date`. The cycle list shows a confirmed 45-day interval and an unconfirmed 46-day interval. The unconfirmed interval is ineligible.

- Send `{"resolution":"skipped_confirmed"}` to `POST /api/users/{user_id}/cycles/{cycle_id}/resolve` to confirm that no start occurred in between. The interval becomes eligible. A same-date correction preserves that resolution.
- In a long interval with a missing log, send `{"missing_start_date":"YYYY-MM-DD"}` to that route. The start must be strictly between the existing boundaries. The cycle list rebuilds, with any resulting intervals over 45 days still pending.
- Send the corrected candidate to `POST /api/users/{user_id}/events/{event_id}/corrections`. The new event references the old ID via `supersedes_id`. Fetch `timeline?history=true` to see both observations and the active boundaries.

Flow-only starts are derived from active flow observations on each read. Spotting can continue a run. The first light-or-higher flow establishes its start date, with one unlogged calendar day allowed inside a run. An explicit zero-flow day ends the run. Same-day start observations contribute to a single boundary, which exposes source event IDs and uses the weakest contributing weight. Intervals under 15 days and over 120 days carry additional engineering outlier flags. The gap and outlier cutoffs are engineering review settings.

The demo uses a local SQLite file and UUID-based profile grouping. Stage inference, clinical rules and the product interface are later checkpoints. [Clinical review register](clinical-review.md)

Onboarding reports exact age and scope based on the declared profile. Eligible profiles with a last period date receive an initial observation. Out-of-scope profiles receive the applicable scope reasons, and the under-13 path returns those reasons without creating a profile.

## Automated acceptance

Final verification on 2026-12-06: 28 tests passed. A separate audit previewed, confirmed and retrieved all 18 checked-in CSV fixtures through the API. Ownership, stale-preview rejection, correction history and receipt replay after restart passed an independent audit. The running server's HTTP checks returned phase `1`, healthy status and all 11 foundation contracts. Dependency consistency and whitespace checks passed. The suite emits one Starlette/AnyIO dependency deprecation warning.

The generator also preserved an unrelated sentinel file in its output directory. All checks used invented profiles; no staging, commits or pushes were performed. The owner review is the next step.

```powershell
.\.venv\Scripts\python.exe -m pytest
```

The acceptance run passed all 28 tests with one Starlette/AnyIO deprecation warning. Separate API checks previewed and confirmed all 18 generated CSV files, read their timelines and cycles, and checked cross-profile ownership, stale previews, and durable replay after restart. The fixture manifest records the archetype parameters and transformations. [Synthetic fixtures](../data/synthetic/README.md)
