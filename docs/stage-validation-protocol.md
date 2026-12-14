# Stage model validation

## Retrospective diagnostic

Run `python -m scripts.audit_stage_prerequisites` from the repository root. The command reads the frozen model and reproduces its 40 synthetic holdout histories. It writes a JSON report in `tmp` with the model digest, AUC, calibration bins, Brier scores, and a paired percentile bootstrap interval for model minus age-prior Brier. The bootstrap resamples people within the existing evaluation sample and treats both predictions for each person as a pair.

On the existing holdout the Brier scores were 0.2509 for Bearing, 0.3207 for the age prior, and 0.2500 for a constant 50% prediction. The paired difference interval was −0.1123 to −0.0293. AUC was 0.6525 and five-bin calibration error was 0.1729. At 50% missing earlier starts, two of 40 cases used only the prior and all 40 still supplied synthetic estimates. A prior-only estimate is a prediction, so it cannot be counted as abstention. These are retrospective results from a small, balanced synthetic sample.

## Protocol for statistical and clinical review

1. Define the intended outcome and observation window with the reviewing clinician. Specify the target population, labels, reference standard, and exclusions before selecting data.
2. Obtain authorized longitudinal observations with cycle dates, independently assigned stage, medication and relevant context. Keep all records for the same person within one split. Freeze the dataset version, subject split, model, baselines, and evaluation code before measuring holdout performance.
3. Agree on calibration and abstention limits, subgroup minimums, and acceptable coverage with a statistician before opening the holdout. Assess Brier against an independently fitted age prior and a prevalence-only baseline. Require a paired interval entirely below zero for improvement over age alone. Report AUC, reliability and abstention rates together with uncertainty. Evaluate ages 38–52 separately.
4. Prespecify the expected behavior for hormonal medication, declared PCOS, approximate starts and each missing-date level. Count abstention separately from low confidence or prior-only estimates. Audit outcomes and coverage by age and relevant context.
5. Record the statistical decision and the clinician's approval of the exact wording and eligibility rules for the evaluated model digest. The clinical review register lists the additional approvals for plans and alerts.

The protocol is a draft. The numeric calibration, coverage and abstention limits and the independent holdout are awaiting agreement. The retrospective figures cannot substitute for that evaluation.

## Data leads

- SWAN documents de-identified longitudinal public-use files. Verify linkage, calendar coverage, stage labels, missingness, and the applicable terms for the specific release before using it. [SWAN data access](https://www.swanstudy.org/swan-research/data-access/) · [SWAN access process](https://www.swanstudy.org/swan-research/data-access/process/)
- NHANES reproductive-health questionnaire data can inform a survey-weighted analysis of reported menstrual status. The twelve-month period and reason questions do not provide a longitudinal series of confirmed starts. Review available variables and access for the chosen cycle before fitting a prior. [CDC reproductive health codebook](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/RHQ_L.htm)
