# Phase 5 evaluation guide

**Ready for engineering review. Qualified clinical acceptance is pending.** Use invented records only. [Evaluation tables and charts](evaluation.md) · [Content and source audit](phase-5-content.md) · [Open clinical decisions](clinical-review.md)

## Try the app

From the repository root in PowerShell, with the [development dependencies](../README.md) installed, stop any earlier server before rebuilding.

```powershell
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m app --database tmp/phase5-review.db --port 8005
```

Open [Bearing on port 8005](http://127.0.0.1:8005). For a completely fresh run use a new database filename and unused port. The browser remembers one active UUID per origin.

1. Open the invented example, inspect the changing-cycles explanation, then open This week. Switch to the adolescent and declared-PCOS examples. Check the change of stage, confidence, context and sources. Hormonal medication should cap confidence at Low. Unknown context should withhold an estimate.
2. Use My data to create a fictional profile. Leave the last start blank. Overview should show L0 and no stage estimate. Timeline should offer one first-date action. Add a date with an invented note and save a check-in. Reload and confirm the observations are still present.
3. Open Profile and download the JSON copy. Check the nickname, observations, provenance and preferences. Routine browsing should leave saved assessments empty on a new profile. A summary PDF intentionally omits notes. Neither download is encrypted.
4. Expand Delete local profile. Verify the named profile and disabled final button. Check the acknowledgement, then cancel. Reload to confirm the profile still exists. To test permanent removal, use only a throwaway record. After confirmation, the local profile and linked database rows should disappear. Previously downloaded files remain.
5. Try an out-of-scope fictional profile. Capture stays unavailable and Profile still offers both privacy actions. Stop the server with Ctrl+C.

## Read the results

Run `.\.venv\Scripts\python.exe -m scripts.evaluate_demo` from the root to regenerate [the report](evaluation.md) and [SVG](evaluation.svg). The command uses the frozen model, configuration and synthetic generator. It checks the generator version, exact training and holdout IDs, band offsets and held-out log loss. No model refit or local database is involved.

The binary Brier score averages the squared difference between the estimated perimenopause probability and the invented 0/1 label. Lower is better. Age only uses the same fixed training-band offsets with all other effects removed. The reliability diagram compares each occupied bin’s mean probability with its observed label share. The dashed diagonal represents agreement.

- Complete records scored **0.2509** against **0.3207** for age alone. A constant 0.5 prediction scores **0.2500** on these binary labels. The full model narrowly missed that simple reference. At ages 50 and above, the model also performed worse than age alone.
- The lowest bin averaged 0.1314 while 3 of 7 cases had the positive label. This and the small, uneven bins argue against interpreting the scores as calibrated probabilities.
- The 40 holdout people have four positives and four negatives in each age band. The age offsets come from a different, deliberately uneven training composition. This disadvantages age alone. The comparison cannot establish population prevalence, clinical utility or fairness. The oldest generated age is bounded at 58. No real-world demographic coverage was evaluated.
- Each person has ten earlier starts plus a retained latest anchor. A seeded per-person permutation hides three, four or five earlier starts, keeping symptoms fixed and dropping gap resolutions whose endpoints disappeared. The same people and nested omissions are used across rows. These are single stress scenarios, without repeated sampling or confidence intervals. At 50% missing the score rose to 0.2801 and 20 of 40 cases had Low confidence.
- Fixed synthetic L0 cases may use the age offset alone at Low confidence. All 40 corresponding ordinary-path L0 checks withheld stage, alerts and plan. Hormonal contraception masked all cycle effects across all 40 invented histories. The age-28 PCOS case exercises one authored example only.

## Verification performed

- `git diff --check` and a separate whitespace check of new files passed. The Git index was empty at handoff.

- Production frontend build passed. Python suite passed with 80 tests and one existing Starlette/AnyIO deprecation warning. Tests include all linked SQLite tables, confirmation rejection, other-profile isolation, preview cleanup, out-of-scope access, read-only overview, reproducible metrics and content checks.
- Fresh isolated database and Chromium-based browser checked changing cycles, weekly plan, teen and reproductive examples, hormonal confidence cap, nine-step onboarding and an empty local workspace. At 360 × 800 the empty timeline and privacy panel fit horizontally. The JSON action produced a browser download event. Keyboard acknowledgement enabled the final button. Cancellation and reload retained the test profile. No console errors or warnings appeared.
- Actual deletion and export contents were verified in temporary API tests. Browser QA stopped at cancellation. Native save locations, physical devices, screen readers, cross-tab races and forensic erasure were not tested. The [data lifecycle](architecture.md#phase-5-data-lifecycle) explains the local-only limits.

After the code cleanup, the production build and all 82 Python tests passed, including two new checks for suppressing period prompts with uncertain dates or unresolved gaps. A Node smoke test covered 40 example routes and profile URL encoding. The browser checks above are from the original Phase 5 review. The existing Starlette/AnyIO warning remains.

This checkpoint does not activate clinical rules or authorize Phase 6. The owner reviews, stages, commits and pushes independently.
