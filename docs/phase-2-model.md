# Synthetic model and feature notes

The Phase 2 model runs only on invented profiles selected from the demo endpoint. Local profile runs store feature snapshots and abstain while a reviewed model is unavailable. The simulation demonstrates feature preparation, confidence limits, exact score contributions and decision audit. Clinical prevalence, calibration and qualified review remain pending. [Clinical review register](clinical-review.md)

## Reproduce the fit

```powershell
.\.venv\Scripts\python.exe -m scripts.train_demo_model
```

The command writes `config/demo_model.json`. The default seed is 42. The generator authors 200 invented adult trajectories anchored on 2026-12-01. Each of five age bands contains 40 people. Within each band, four people per invented label are held out. The artifact lists 160 training IDs and 40 disjoint holdout IDs. The separately authored API scenarios do not participate in fitting.

The age-band offset is `log(training_positive / training_negative)`, fixed from the invented composition. The objective is mean binary cross-entropy plus `0.025 × sum(weight²) / 2`. It uses 900 projected gradient steps, learning rate 0.5 and zero initialization, with weights constrained to be nonnegative. The optimizer changes the feature weights while keeping the offsets fixed. The artifact carries the feature-configuration digest, generator version, split, objective and its own SHA-256 digest. Runtime startup verifies artifact integrity and checks the current feature-configuration digest against training.

| Seed 42 metric | Value |
| --- | ---: |
| Initial regularized training objective | 0.536970 |
| Final regularized training objective | 0.481909 |
| Held-out log loss | 0.699403 |

The labels and associations are authored. The holdout verifies the person split and measures performance on invented cases. Ordinary profiles receive an abstention even when their inputs resemble these cases.

| Feature | Fitted coefficient |
| --- | ---: |
| Cycle variability | 0.000000 |
| Recurrent cycle shifts | 0.000000 |
| Confirmed long interval | 0.629180 |
| Recent hot flashes and night sweats | 0.545857 |
| Recent sleep disruption | 0.587737 |

Variability and recurrent shift remain visible in the snapshot and currently add zero log-odds. For each scored adult demo, `sigmoid(age_log_odds_offset + sum(contributions.effect))` reconstructs the perimenopause probability from the unrounded response. Each effect multiplies the adjusted feature value by its fitted coefficient. The adolescent scenario uses the declared age range and a low-confidence adolescent label.

## Feature and confidence policies

- The window contains up to 12 consecutive completed interval positions. Unresolved intervals remain visible and contribute zero to statistics and maturity. Consecutive differences compare only neighboring eligible positions. The trend regresses midpoint length on original interval position, preserving spacing around exclusions.
- The snapshot reports weighted mean and population standard deviation, weighted coefficient of variation, midpoint median, range and trend when there are enough observations. Recalled endpoints contribute their bounds to conservative change and long-interval checks. Paired observations on one date retain their sources. An eligible interval contributes 0.5 effective cycles if either grouped endpoint includes recall, otherwise it contributes 1.
- In the simulation, a shift uses a minimum plausible difference of seven days and the recurrence feature requires two such adjacent differences among the latest ten interval positions. A resolved long interval contributes a signal when its plausible lower bound is at least 60 days. The cycle dates, assumptions and unresolved gaps remain inspectable. [Original STRAW+10 executive summary](https://integration.sart.org/globalassets/_asrm/practice-guidance/practice-guidelines/pdf/executive-summary-of-the-straw.pdf)
- Symptom frequency counts distinct observed days per symptom in a 28-day window and divides by four for observed days per week. These are logged observations with unknown coverage. Scoring weights observed severity, source quality and recency. Same-day descriptions contribute one signal per symptom group.
- The cycle inputs use average eligible source quality and a declared-context multiplier. Hormonal medication gives cycle inputs zero weight. Copper IUD keeps the original input weight. Unknown medication, recent hormonal stop, PCOS and thyroid context can reduce cycle evidence. PCOS and thyroid multipliers are engineering assumptions for invented scenarios. STRAW+10 cycle-based staging criteria do not apply to PCOS. [Original STRAW+10 executive summary](https://integration.sart.org/globalassets/_asrm/practice-guidance/practice-guidelines/pdf/executive-summary-of-the-straw.pdf)
- Maturity reaches L1 at 2 effective intervals, L2 at 3 and L3 at 6. L0 uses the fixed offset alone. L0 and L1 cap confidence at low. L2 caps it at medium. Confidence also uses the lesser cap from input quality and the simulated probability margin. A margin under 0.2 is low, and a margin under 0.5 is at most medium, where margin is twice the distance from 0.5. Declared hormones, unknown medication or mean cycle quality below 0.65 cap confidence at low. Confounder discounts, recall, unresolved gaps or quality below 0.8 cap it at medium. These are engineering display policies.
