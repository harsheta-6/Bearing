# Evaluation methods and limitations

[Results and charts](evaluation.md) · [Synthetic model](model.md) · [Content audit](content-audit.md)

Run `.\.venv\Scripts\python.exe -m scripts.evaluate_demo` from the root to regenerate [the report](evaluation.md) and [SVG](evaluation.svg). The command uses the frozen model, configuration and synthetic generator. It checks the generator version, exact training and holdout IDs, band offsets and held-out log loss. No model refit or local database is involved.

The binary Brier score averages the squared difference between the estimated perimenopause probability and the invented 0/1 label. Lower is better. Age only uses the same fixed training-band offsets with all other effects removed. The reliability diagram compares each occupied bin’s mean probability with its observed label share. The dashed diagonal represents agreement.

- Complete records scored **0.2509** against **0.3207** for age alone. A constant 0.5 prediction scores **0.2500** on these binary labels. The full model narrowly missed that simple reference. At ages 50 and above, the model also performed worse than age alone.
- The lowest bin averaged 0.1314 while 3 of 7 cases had the positive label. This and the small, uneven bins argue against interpreting the scores as calibrated probabilities.
- The 40 holdout people have four positives and four negatives in each age band. The age offsets come from a different, deliberately uneven training composition. This disadvantages age alone. The comparison cannot establish population prevalence, clinical utility or fairness. The oldest generated age is bounded at 58. No real-world demographic coverage was evaluated.
- Each person has ten earlier starts plus a retained latest anchor. A seeded per-person permutation hides three, four or five earlier starts, keeping symptoms fixed and dropping gap resolutions whose endpoints disappeared. The same people and nested omissions are used across rows. These are single stress scenarios, without repeated sampling or confidence intervals. At 50% missing the score rose to 0.2801 and 20 of 40 cases had Low confidence.
- Fixed synthetic L0 cases may use the age offset alone at Low confidence. All 40 corresponding ordinary-path L0 checks withheld stage, alerts and plan. Hormonal contraception masked all cycle effects across all 40 invented histories. The age-28 PCOS case exercises one authored example only.

## Reproduction checks

The [setup and walkthrough](../README.md) were checked in an isolated Windows workspace using Python 3.13, Node.js 25.8 and a fresh virtual environment. Python dependency checks, the frontend build and all 82 tests passed. Starlette emitted one AnyIO deprecation warning. The macOS and Linux commands were not run.

The local server returned the built page, its assets, the 11-contract index, API documentation and a successful health check. The CSV walkthrough was checked through the API. The four input rows produced two accepted dates, one duplicate and one invalid date. Adding the missing start split the 59-day gap into 31- and 28-day intervals. PDF and JSON export both succeeded.

### CSV date parsing

The Windows frontend build and 94 tests passed, with one Starlette deprecation warning. Parser and preview tests cover named months, relative dates, inferred date order, approximate dates and repair suggestions. Missing years use the most recent matching date through the preview date. Two-digit years use the nearest century. Conflicting date orders still require a choice. Approximate and impossible dates remain review issues. Browser interaction and note fallback were outside this check.

### Typed dates and text notes

The Windows frontend build and 96 tests passed with one Starlette deprecation warning. Tests used isolated databases to check manual date choices, relative dates, date order, symptom severity, confirmation and read-only suggestions. Browser interactions were not tested. Single date supports remembered ranges. Text note flags approximate dates for separate entry and assumes day first when order is unclear.
