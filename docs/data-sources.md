# Synthetic fixture provenance

## Current status

The CSV fixtures are invented engineering inputs. There are no external datasets, patient records, or independently verified clinical parameter sources in this repository. The values are explicitly marked `pending` review in `data/synthetic/manifest.json`.

The adolescent, reproductive-age, and perimenopause persona shapes and example interval contrasts were transcribed from the project's [synthetic data specification](synthetic-data-spec.md), which describes them as blueprint-derived provisional examples. They are not population estimates, clinical thresholds, or validated parameters. The generated symptom fields are illustrative test values, not prevalence or association claims. The CSV noise operations are software test cases, not a model of real-world reporting behavior.

| Parameter / fixture choice | Current value or range | Provenance | Population and limitations | Verification / reviewer |
| --- | --- | --- | --- | --- |
| Adolescent interval examples | 42, 35, 51 days | Blueprint-derived illustrative values recorded in `docs/synthetic-data-spec.md` | One synthetic trajectory; not an estimate of adolescent cycles | Not verified; pending qualified review |
| Reproductive-age interval examples | 26–39 days, explicit list in manifest | Blueprint says to use explicit irregular intervals for engineering fixtures | One synthetic trajectory; irregularity is not a stage label | Not verified; pending source review |
| Perimenopause-shaped interval examples | 28–61 days, explicit list in manifest | Blueprint-derived illustrative transition-shaped fixture | One synthetic trajectory; not a clinical definition or diagnostic pattern | Not verified; pending qualified review |
| Symptoms, flow, and sleep values | Small hand-authored categorical/integer examples | Generator code, for parser demonstrations | Invented; no population or clinical inference is intended | Not applicable; engineering fixture only |
| Noise rates and transformations | 0/30/50% missing-start cases, duplicates, date perturbation and malformed rows | Synthetic data specification's ingestion stress cases | Deterministic parser stress inputs; not real-world frequencies | Reproducibility can be checked from seed and manifest |

Candidate source families named in the blueprint (including STRAW+10, SWAN, ACOG adolescent guidance, and FIGO) remain research leads only. They are not cited here as support for a parameter. Before using data to fit or evaluate clinical outputs, record a verified source URL or DOI, relevant population, limitations, extraction notes, verification date, and reviewer for each parameter. Synthetic performance can support engineering checks only, never clinical validation.
