# Phase 4 evaluation: personas and decision outputs

Engineering checkpoint prepared December 11, 2026. Pause for owner evaluation here. Nothing was staged, committed, pushed or published. No new agents were assigned. Phase 5 has not started.

## Start with an isolated evaluation database

From the repository root in PowerShell:

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m app --database tmp/phase4-review.db --port 8001
```

Open <http://127.0.0.1:8001>. Use invented details. Stop with Ctrl+C. This checkpoint adds ReportLab for PDF generation and pypdf for test inspection. Licensed print fonts are bundled; ordinary setup needs no font-conversion tools or external font requests.

The agent's interactive QA used `tmp/phase4-browser.db` with an invented teen profile. A browser UUID left from another database may show **That local profile is unavailable**; create a profile in the selected evaluation database. Database files and build outputs are ignored by Git. Actual local records in `data/local/` were not used for QA.

## Evaluate the three stories

1. Select **Adolescent record** from the example switcher. Check the Sun circle, Low confidence, recalled-date explanation, trusted-adult line, sourced demonstration prompt and age-appropriate plan. The explanation explicitly avoids iron-deficiency classification or normal-range claims. Open **Sources and review status** using Enter.
2. Select **Irregular cycles · Declared PCOS**. Check the Lagoon square, actual Medium-confidence result, pain observation and record-summary action. PCOS is declared, never detected by this interface. The explanation disclaims PCOS/endometriosis detection.
3. Select **Changing cycles**. Check the Berry triangle, existing stage explanation and illustrative weekly plan. Its stage comes from the same engine as the other two examples.
4. Expand **Fast-forward an invented record**. Switch between the first start, first few intervals and full record. Observe the as-of date, interval count, explanations and confidence. Plan links and PDF links must preserve the selected checkpoint. This is an invented record progression, not an upload or prediction of a person's future.
5. Select **Simulated urgent cue**. A dedicated interrupt replaces the stage and plan. Clicking **This week** must leave the interrupt visible. Select **Bleeding after periods stopped** to inspect the existing sourced demonstration prompt and supportive scope state. These remain fixed, pending-review simulations.

## Evaluate local check-ins

1. Create a local profile using invented details. A birth date in 2011 exercises the teen language and trusted-adult line. The local overview must continue to show **No stage estimate**, with personal plans and clinical alerts disabled.
2. Open **Check-in**. Weekly topics select questions, not a life stage. Teen profiles start with school/everyday-life topics; adult profiles start with general topics. Leave everything unanswered and save: expect a useful validation error and no writes.
3. Choose an energy rating and one symptom severity. Save, then inspect Timeline: the check-in and symptom are separate observations with actual same-day/late provenance. Weekly observations belong to the chosen date; no symptom-days are invented for the rest of the week.
4. Open **Quick check-in**, select a different date and record sleep or cramps. Confirm the saved date and rating in Timeline. Explicit flow selections can derive a start, as described beside that field.
5. Open **Monthly review**. Review saved dates, then select **I've looked through my saved dates** and save. This can be done on the same day as a weekly check-in. A second new monthly record on that date is rejected; a retry of the original request is idempotent.
6. For inline gap review, import two invented starts on January 1 and March 1, 2026. In **Monthly review**, expand the 59-day gap and save February 1 as a missing start, or confirm no intervening start. The gap controls use the existing resolution API. Saving the monthly date-review checkbox alone does not resolve a gap.
7. Existing symptom/flow observations are not overwritten. A conflict rejects the entire new check-in with an explanation, preserving the form. One same-date check-in is supported per cadence. A successful response lost in transit can be safely retried with the same request UUID.

## Evaluate optional prompts

1. In Check-in, enable **Show optional logging prompts**, choose a weekly day and cap of one, then save preferences. Prompts are off by default.
2. Return to Overview. An eligible optional card may appear, prioritizing a period logging window, then monthly review, then weekly check-in. Dismiss it and reload: that card must stay dismissed, and the weekly cap prevents a replacement beyond the limit.
3. Preferences and delivery receipts persist in SQLite. Browser storage still contains only the active profile UUID. Turning prompts off hides them. No push messages, background notifications, email, OS permissions or external automations are created.
4. The backend checks a descriptive period logging window only with at least three exact resolved intervals, an exact latest start, no unresolved gaps, known non-hormonal medication and declared in-scope status. Its dates are the observed interval minimum/maximum added to the latest start. It is not a clinical/fertility forecast. Unsupported histories fall back to calendar check-in prompts.

## Evaluate PDF summaries

Use **Download summary (PDF)** on each example and the local overview. Expect one peach A4 page with embedded Fraunces/Figtree, a clear invented/local banner, nickname and age, date range, source-quality line, latest eight interval chart, up to five symptom-day rows, declared context, five conversation questions and limitations.

Local PDFs summarize current active records without saving an inference or report file. They contain no inferred stage, plan or activated clinical alert. Invented PDFs use the selected checkpoint and carry pending-review labels. Free-text notes, full birth date and internal profile UUID are omitted. Browser downloads are files under the owner's control; they are not a server-side export archive.

The one-page layout deliberately summarizes long histories. Earlier intervals and additional symptom labels remain in the app; labels over 30 characters are shortened with an ellipsis. Unlogged symptom days are unknown. Recalled dates remain uncertain; unresolved intervals are dashed. Latin print-font subsets do not cover every writing system: unsupported nickname glyphs produce an explicit omission note, with the original nickname retained in the app.

## Actual checks

| Check | Result |
| --- | --- |
| Production TypeScript/Vite build | Passed after final interface changes; a Windows file lock was resolved by stopping the QA server and building after tests finished |
| Full backend suite | 69 passed after cadence fix; one existing Starlette/AnyIO deprecation warning |
| Phase 4 regression checks | 18 passed after cadence fix |
| PDF structure/content | Local and closed-demo PDFs are single-page, isolated by profile, pending-review labelled and non-cached; local download creates no inference result |
| PDF visual inspection | Initial five samples plus five final re-renders inspected: three personas, urgent simulation, empty/long local records, escaped markup, 60-character nickname and long custom symptom/context labels; no clipping or overlap observed |
| Desktop browser | Invented checkpoints, reproductive pathway, PDF action and urgent interrupt checked at 1280 × 900 |
| Mobile browser | Teen onboarding, weekly/quick/monthly check-ins, prompt settings/dismissal, saved provenance and inline gap correction checked at 390 × 844 and 360 × 800; no measured horizontal overflow |
| Browser behavior | Empty check-in validation, weekly/monthly same-day save, preference persistence, prompt dismissal after reload, keyboard disclosures and correct PDF endpoint links passed |
| Console | No warning/error entries in the final checked flow |
| Git/whitespace | `git diff --check` and untracked-source trailing-whitespace scan passed; index empty; no Git staging/commit/push |

The Phase 4 tests cover invalid check-in rollback, retry receipts, duplicate conflicts, scope enforcement, shared weekly prompt cap/replay/dismissal/week reset, descriptive-window eligibility, three-persona checkpoint isolation and PDF content/structure. Tests use temporary databases. They do not provide clinical validation.

## Acceptance dependency and remaining limits

The engineering outputs are ready for evaluation. The blueprint also requests clinically correct norm flags, iron-risk and diagnostic-pattern pathways, reviewed escalation levels, and a real red-flag detector in check-ins. Those require qualified review that has not been provided. The app does **not** activate these on ordinary profiles, invent thresholds, classify anemia/PCOS/endometriosis, display an all-clear state or manufacture sign-off. Existing pending clinical config remains inactive. The four-level alert contract is retained, but only the already-defined fixed synthetic candidates are exercised.

The prompt window is a descriptive engineering aid, not a validated predictor; no clinical prediction accuracy is claimed. Browser testing used the available Chromium-based in-app browser, not Safari, physical phones or a screen reader. OS-level reduced-motion emulation and real background notification delivery were not tested; background delivery is outside this implementation. Backend responses and rendered PDFs were verified; native save-dialog behavior may vary by browser.

Privacy export/delete, clinical review and broader robustness remain Phase 5 work. Phase 4 does not authorize publication or Phase 5 implementation. Review this checkpoint and request changes or the next phase when ready.
