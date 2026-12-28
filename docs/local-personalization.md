# Local personalization

Bearing keeps profile data on the device. Weekly suggestions use structured observations and a curated library. Matching preserves separate dates for flow and symptoms, so it can distinguish a shared date from observations recorded farther apart. Missing days remain unknown.

The local graph compiles 75 education entries into nodes with a signal, age range, dietary eligibility and registered source IDs. It combines the latest 28 days with supported patterns from up to three comparable completed cycles and descriptive comparisons within 183 days. Reading cards can show recorded severity, consecutive logged days, or dates from the prospective symptom diary. Inferred and uncertain starts and unresolved gaps cannot establish a comparable interval. Mobile reading questions can save food preferences, declared PCOS and contraception context or a skip.

## Parser evaluation

Run `python -m scripts.evaluate_note_extraction` to measure the deterministic parser on 21 fictional English, Spanish and French notes. It reports per-language field F1, handling of negation, missing context and ambiguous dates, local execution times and Python allocation peak. The fixture only includes English ratings for sleep, energy and severity. The benchmark measures no summarization and establishes no model quality or clinical safety.

Bearing uses the deterministic parser. Local model candidates have yet to be benchmarked.
