# Synthetic data specification

Status: specification only; generator is Phase 1. All records must be invented and clearly labelled synthetic. They are demonstration fixtures, not clinical evidence or patient data.

## Reproducibility

Use a fixed random seed and an explicit `as_of_date`, never the system clock. Start with seed 42 and date 2026-12-01. Keep a clean ground-truth fixture, a separate noisy input and a manifest linking transformations. Every output identifies persona, seed, date range, generator version and parameter review state.

## Personas and provisional parameters

These values come from the supplied blueprint, not independently verified population estimates. Phase 1 may use them for labelled engineering fixtures; clinical interpretation and model fitting require the source review below.

| Persona | Provisional fixture design | Required contrast |
| --- | --- | --- |
| Adolescent, about 15 | 4 recalled starts, uncertainty +/- 7 days, heavy-flow and tiredness observations | Sparse data, low certainty, adolescent-safe language |
| Reproductive age, about 28 | 10 completed irregular intervals, pain/acne observations | Irregularity must not imply perimenopause |
| Perimenopause, about 45 | 10 completed intervals, drifting lengths and night-sweat/sleep observations | Hero slice with changing evidence |

For ingestion fixtures, author explicit intervals instead of pretending to sample validated populations. Baseline regular intervals may use 28-30 days; a transition-shaped fixture may include differences of 7+ days and 40-90 day intervals, all marked blueprint-derived and unverified. Do not treat those fixture patterns as clinical labels. Use a separate generating specification for fitting after parameter sources are reviewed.

## Noise matrix

- Missing starts: 0%, 30% and 50%. Preserve deleted-start truth for evaluation; never pass it to inference.
- Duplicate rows: 10% added duplicates, with original row IDs retained in the manifest.
- Recall: perturb dates by up to 7 days and store the uncertainty window with source `recalled`.
- Date formats: ISO, day-first, month-first and deliberately ambiguous dates; an ambiguous import requires confirmation.
- Encodings/delimiters: UTF-8, UTF-8 BOM and Windows-1252; comma, semicolon and tab.
- Flow: text aliases and numeric scales, spotting-only runs, short gaps between bleeding days.
- Validation: future dates, invalid dates, outliers, empty rows, shuffled order and conflicting same-day entries.
- Input shapes: start-date list, daily flow log and wide symptom log. Provide fallback-parser notes separately.

## Additional cases

Include hormonal medication, unknown medication status, recent medication stop, PCOS/thyroid context, confirmed long intervals, unconfirmed missing starts, pregnancy declarations, under-13 and post-menopause gates. Verify that age alone does not override a gate. Early and late transition fixtures are not separate model classes.

## Source work before modelling

Create a provenance record for each parameter: parameter name, value/range, source URL/DOI, population, limitations, extraction notes, verification date and reviewer. Candidate source families named in the blueprint are STRAW+10, SWAN, ACOG adolescent guidance and FIGO. These are search leads, not verified citations. No external datasets are selected or downloaded in Phase 0.

Split evaluation by synthetic person and generator seed. Do not split neighboring rows from one trajectory across train/test. Keep stress cases separate. Synthetic performance must always be described as engineering validation, not clinical validation.
