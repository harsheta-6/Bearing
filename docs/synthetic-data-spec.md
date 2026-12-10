# Synthetic data specification

Phase 1 implements the three reproducible synthetic ingestion scenarios in `data/synthetic/`. Their provisional parameters are for engineering evaluation. Any later use for modelling requires parameter verification.

## Reproducibility

Run `python -m scripts.generate_synthetic` from the repository root. The default seed is 42 and the default as-of date is 2026-12-01. Each persona has clean start dates, noisy CSV inputs and a manifest linking transformed rows to truth. See the fixture README for the filenames and generator options. [Fixture README](../data/synthetic/README.md)

## Personas and provisional parameters

These values come from the supplied blueprint, not independently verified population estimates. Phase 1 may use them for labelled engineering fixtures; clinical interpretation and model fitting require the source review below.

| Persona | Provisional fixture design | Required contrast |
| --- | --- | --- |
| Adolescent, about 15 | 4 recalled starts, uncertainty +/- 7 days, heavy-flow and tiredness observations | Sparse data, low certainty, adolescent-safe language |
| Reproductive age, about 28 | 10 completed irregular intervals, pain/acne observations | Irregularity must not imply perimenopause |
| Perimenopause, about 45 | 10 completed intervals, drifting lengths and night-sweat/sleep observations | Hero slice with changing evidence |

For ingestion fixtures, author explicit intervals instead of pretending to sample validated populations. Baseline regular intervals may use 28-30 days; a transition-shaped fixture may include differences of 7+ days and 40-90 day intervals, all marked blueprint-derived and unverified. Do not treat those fixture patterns as clinical labels. Use a separate generating specification for fitting after parameter sources are reviewed.

## Noise and import verification

- Noisy starts omit 0%, 30% or 50% of starts before adding duplicate and invalid rows. Small cohorts use integer removal counts. The manifest records omitted truth rows, duplicate links, row order and date shifts.
- Recall-style date jitter is recorded in the manifest. CSV imports retain `imported` provenance. Use the recall API to exercise an actual uncertain date range.
- Start imports mix ISO and day-first dates, including ambiguous dates. Tests also cover explicit month/day resolution, UTF-8 with a BOM, Windows-1252, and comma, semicolon and tab delimiters.
- Separate daily flow and wide symptom files exercise flow aliases/scales, spotting, short gaps, same-day conflicts and multiple symptoms per day. The acceptance suite covers explicit-date fallback text.

## Additional cases

The API accepts declared medication, recent hormonal stop, and PCOS or thyroid context. Tests exercise declared scope, adolescent age boundaries, unconfirmed missing starts and confirmed long intervals. The three fixture archetypes exercise ingestion under different data patterns.

## Source work before modelling

Create a provenance record for each parameter: parameter name, value/range, source URL/DOI, population, limitations, extraction notes, verification date and reviewer. Candidate source families named in the blueprint are STRAW+10, SWAN, ACOG adolescent guidance and FIGO. These are search leads, not verified citations. No external datasets are selected or downloaded in Phase 0.

Split evaluation by synthetic person and generator seed. Do not split neighboring rows from one trajectory across train/test. Keep stress cases separate. Synthetic performance must always be described as engineering validation, not clinical validation.
