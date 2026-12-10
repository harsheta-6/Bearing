# Synthetic ingestion fixtures

Everything in this directory is **synthetic invented data**. It is not patient data, clinical evidence, or a validated model dataset. `manifest.json` records the seed, explicit as-of date, generator version, review status, persona truth dates, and row-level noise links.

Run `python -m scripts.generate_synthetic` from the repository root to regenerate these files. Defaults are seed `42` and as-of date `2026-12-01`; `--seed`, `--as-of YYYY-MM-DD`, and `--output PATH` override them.

Each persona directory contains `clean_truth.csv` (`date,row_id`), three shuffled date-list imports (`date,row_id`), `daily_flow.csv` (semicolon-delimited with UTF-8 BOM), and `wide_symptoms.csv` (tab-delimited with numeric `sleep_hours`). Requested omission rates are 0%, 30%, and 50%; the manifest reports actual omitted and total truth starts. Noisy date lists mix ISO and day-first dates; use explicit `day_first` parsing. The manifest maps each output CSV row to a stable row ID and records duplicate links, omitted starts, date jitter, and the resulting uncertainty window. These remain ordinary imported CSV fixtures; the server assigns provenance. Recall behavior is exercised through the recall request separately. Invalid dates, future dates and empty-date rows are deliberate parser cases.

Date-list, daily-flow, and wide-symptom files exercise distinct importer shapes. Fixture patterns and symptom values are deliberately simple and illustrative; they do not label or predict a person's health stage.
