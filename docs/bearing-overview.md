# Bearing

Bearing is a local web app for tracking periods, symptoms, and everyday observations. It helps you build a record over time, understand which entries contribute to a cycle pattern, and find educational reading relevant to what you logged. You can also bring a one-page summary to a healthcare appointment. A new profile starts with an empty timeline.

## What you can do

| Screen | What it offers |
| --- | --- |
| **Add log** | Save an exact period start, record an approximate date, import a CSV, or write a note. Use **Symptoms and flow** for structured check-ins, including symptom severity and ratings for sleep, energy, or stress. |
| **Saved logs** | Search observations, compare completed cycles, review possible missing starts, edit saved entries, and download a PDF. A start inferred from flow is labeled separately. |
| **This week** | Browse **Food**, **Movement**, **What to watch**, and **Myths**. Matched reading appears ahead of general reading. **Why this?** shows which observations contributed, with dates, sources, and evidence limits where available. |
| **Profile** | Manage profile details, export records as JSON, or delete the profile. The optional vault mode also supports encrypted workspace backups. |

## From a note to a suggestion

1. Open **Add log → Write a note** and enter `10th December 2026: I felt really tired`.
2. Select **Review note**. Bearing proposes a dated tiredness observation. You can edit or exclude the proposal before saving. Unrecognized text can be kept as a note.
3. Once saved, the observation appears in **Saved logs**. A later correction replaces the active entry and preserves its history.
4. If the same record also includes relevant heavy-flow observations, **This week** can surface iron-related education. **Why this?** shows the entries that contributed. The link between those observations is a reason to show reading, and the timing alone cannot establish a cause.

The optional note on the **Period start** form is stored as text attached to that date. **Write a note** is the workflow that extracts observations. It uses a local rule-based parser for supported date formats and symptom phrases. Unstructured prose has limited coverage.

## How it works

```mermaid
flowchart LR
    UI["React interface"] --> API["Local FastAPI service"]
    API --> Review["Validate and review entries"]
    Review --> Store[("Local records")]
    Store --> History["Timeline and cycle history"]
    Store --> Match["Education matcher"]
    Catalog["Source-linked reading catalog"] --> Match
    Store --> Export["PDF and JSON exports"]
```

The education matcher uses observations from the latest 28 days, selected patterns across up to three comparable completed cycles, and some comparisons within 183 days. Age, declared context, and food preferences can affect which cards appear. Missing days remain unknown, and uncertain dates or unresolved gaps limit cycle comparisons. The matcher selects from 66 authored education cards. The ordinary workspace runs without an LLM or cloud service.

## Where the app stops

| Area | Current boundary |
| --- | --- |
| **Clinical features** | Diagnosis, stage estimates, emergency screening, and personalized clinical plans are outside the active local workflow. Source links support education. Clinical wording and matching criteria still need qualified review. |
| **Food and movement** | The app surfaces relevant reading and practical ideas. Individualized meal plans, nutrient targets, comprehensive allergy and medication checks, and tailored exercise programs remain outside the active workflow. |
| **Health coverage** | The catalog covers selected topics. Sparse records or topics outside that catalog may yield general reading. Broader coverage and more representative evaluation are still needed. |
| **Validation** | Automated checks cover ingestion, corrections, and fictional recommendation cases. Live browser interaction with the saved-entry editor, broader device and accessibility testing, participant testing, and independent vault security review remain outstanding. |

## Storage and setup

The default launch uses unencrypted SQLite on your device and opens without a passphrase. Browser storage retains the active profile ID. An optional passphrase-protected vault keeps a separate encrypted workspace. PDF and profile JSON downloads are unencrypted. Deleting a profile removes its local records. Previously downloaded files remain on disk.

Bearing is a prototype intended for fictional test data. Setup requires Python and Node.js. After building the frontend, launch with `python -m app` from the virtual environment and open [the local workspace](http://127.0.0.1:8000/). [Setup guide](../README.md) · [Architecture](architecture.md) · [Evaluation methods](evaluation-methods.md)
