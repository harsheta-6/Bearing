# Phase 3 evaluation: interface and hero flow

Prepared for owner evaluation on December 11, 2026. No staging, commits, pushes or publication were performed. Phase 4 has not started. This is an engineering checkpoint; it does not establish clinical validation.

## Start the evaluation app

From the repository root in PowerShell, with Python dependencies installed:

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m app --database tmp/phase3-review.db --port 8001
```

Open <http://127.0.0.1:8001>. Use invented records in this separate database. Stop with Ctrl+C. Reuse the same database to retain evaluation records. The agent's separate browser-QA database is `tmp/phase3-browser.db`; it contains only invented observations. Database files, dependencies and build outputs are ignored by Git.

## What to evaluate

1. **Welcome and example.** Choose **Explore the invented example**. Check the next step, L3 data meter, Berry triangle stage field, qualitative High confidence dial, and the three explanation disclosures. Open them using Enter as well as a pointer.
2. **Plan and evidence.** Open **This week**. The changing-cycles example has three food ideas, two movement ideas and one watch item. **Why this?** exposes rationale, cautions, evidence source and pending-review status. The cramps-specific movement item is excluded when cramps are absent. The reference's clinical examples have not been activated as rules.
3. **Medication and uncertainty.** Switch **Example profile** to **Changing cycles · Hormonal medication**. Confidence becomes Low while the recorded-cycle maturity remains L3. Other scenarios are fixed invented examples too; importing your data never changes one of these examples.
4. **Local setup.** Choose **My data** and create an invented profile through the consent and context steps. Leave the optional last start empty. The resulting local overview should show an empty L0 record and **No stage estimate**. No personal plan or clinical alerts are enabled. Under-13 and out-of-scope safeguards remain part of the existing backend and onboarding flow.
5. **CSV review.** Choose **Add data → Import CSV**. Try both a file and pasted CSV using the sample below. The unrecognized date header should expose mapping controls. Map **Date → Observed**, choose day-first under **CSV options**, and preview again. Notes are imported only if explicitly mapped.

   ```csv
   Observed,Note
   2026-01-01,Invented first start
   2026-01-01,Invented duplicate
   2026-03-01,Invented next start
   31/02/2026,Invalid date
   2099-01-01,Future date
   02/04/2026,Day-first example
   ```

   Expect six rows read, three accepted, one duplicate and two rejected. Some rejected candidates remain editable so you can repair or omit them; the malformed date has no valid candidate. Inspect row issues, omit the future date, then **Confirm and save**. The actual response saves three unique starts, even though more proposals were selected. Preview itself must not save timeline events.
6. **Timeline and gap.** Check the three saved starts. Expand the 59-day gap and save a missing start of February 1, 2026. The gap becomes two completed intervals of 31 and 28 days. Alternatively, use a separate sample to confirm there was no intervening start. Gap rules remain engineering settings pending review.
7. **Text and edits.** Preview `2026-11-20: period started; heavy flow; cramps 3/5`. Inspect the three proposals, edit a date or omit an observation, apply changes and confirm. Verify the saved values and source labels on the timeline. Heavy flow can itself derive a start, so moving only the explicit start can result in two distinct starts; the app preserves that actual backend result.
8. **Recall and recovery.** Preview September 3–9, 2026 under **Remembered date**. Check the midpoint and retained bounds. While that preview is open, add a different date in a second tab. Confirmation in the first tab should be blocked, with **Preview again** retaining the original input. Edits must be reapplied to the new preview. Confirm and inspect the saved recall bounds in the timeline.
9. **Resume and layout.** Reload and check that the active profile resumes. Inspect Overview, Profile, imports and Timeline on a narrow viewport, as well as the example and plan on desktop. Tab focus should be visible, native disclosures keyboard operable, and the peach page retained. Health records and import previews must not be stored in browser storage; only the profile UUID is retained.

## Implemented design and integration

- Shared tokens, geometric stage cues, flat surfaces, peach background and locally bundled Fraunces/Figtree follow the [canonical reference](design/bearing-design-guideline.html) and [implementation notes](design/implementation.md). Font licenses ship with the assets.
- Confidence wedges are qualitative, without probability ticks or calibrated numerical intervals. Ordinary abstention has a neutral dial. The needle settles once and CSS/JavaScript respect reduced motion.
- FastAPI serves the Vite build. `/api`, `/docs` and `/health` remain independent. Missing frontend builds show setup instructions while the API remains usable.
- CSV mapping errors now return structured, exact header names, including quoted headers containing commas. Import previews and confirmation use the existing API rather than a second client-side parser.
- Date inputs update on native input events; onboarding steps have separate form identity. This fixes the date-retention failure observed during browser QA.

## Actual verification

| Check | Result |
| --- | --- |
| `npm.cmd --prefix frontend run build` | Passed: TypeScript and production assets built |
| `.\.venv\Scripts\python.exe -m pytest` | 51 passed; one Starlette/AnyIO deprecation warning |
| `git diff --check` plus untracked-source whitespace scan | Passed; canonical supplied HTML preserved unchanged |
| Desktop browser, 1280 × 900 | Welcome/example/plan, evidence disclosures and scenario switching checked |
| Mobile browser, 390 × 844 and 360 × 800 | Example, onboarding, local capture/timeline/profile checked; measured no horizontal overflow on checked views |
| Keyboard and styles | Enter-operated disclosures, 3px focus outline, actual Fraunces/Figtree font families and `#FFE8D6` page background verified |
| Isolated local browser records | Onboarding, pasted CSV mapping, invalid/duplicate reports, omission/confirmation, text/date edits, missing-start gap correction, direct date, recall bounds, reload resume and concurrent stale-preview recovery passed |
| Browser console | No warnings/errors in the final checked local flow |
| API integration tests | Asset routing/fallback, API isolation and exact-header mapping with no preview writes passed |

The UI review also found a plan-relevance issue: a cramps-specific idea could fill a movement slot even without cramps. Symptom-triggered items now require an observed matching symptom; regression coverage checks both exclusion and inclusion. This is content selection behavior, not clinical validation.

## Limits for this checkpoint

- The browser file chooser stalled in the automation environment, so end-to-end **file-picker upload** remains an owner check. Pasted CSV passed browser QA, and encoded-file ingestion has backend test coverage.
- Browser checks used the available Chromium-based in-app browser, not physical phones, Safari or a screen reader. Reduced-motion code was reviewed; operating-system reduced-motion emulation was not exercised. This is not a full accessibility audit.
- Expiration recovery shares the handling checked through a concurrent timeline change; a real-time preview-expiration wait was not performed.
- Clinical rules, thresholds, stage estimates and plans for ordinary local profiles remain pending qualified review. Invented scenarios and evidence chips do not constitute that review.
- Profile editing/deletion, clinician brief PDF, check-ins, reminders, deployment and PWA/offline installation are outside this Phase 3 checkpoint.

Pause here for owner evaluation and any requested Phase 3 changes. The owner decides when to stage, commit and push.
