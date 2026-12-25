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

### Interactive imports and gap review

The Windows frontend production build, 101 automated tests and `git diff --check` passed. Starlette issued one AnyIO deprecation warning. The import tests use temporary databases and a fixed date.

- The mixed paste test sends 20 lines in one request and saves the results in one confirmation. It checks duplicate merging, impossible dates, swapping, recalled bounds, relative dates, undated lengths, the month picker payload, symptoms and notes. Undo retracts all 19 new observations without changing previous records.
- CSV tests cover Day/Bleeding/Tags, a semicolon file with Spanish headers, manual mapping, empty mappings, malformed rows and date choices. Date order evidence in the file takes priority over the regional default.
- The three-gap test saves an unknown answer, confirms a gap without a missing start and supplies a missing date in another interval. Reloading excludes the unknown interval. A later start splits it into new intervals.
- In the in-app browser with an isolated SQLite database, a fictional profile saved two clear dates automatically. Undo restored the input. A mixed paste displayed repair choices and a date swap. After swapping and saving, choosing Not sure removed the 59-day question. Reloading retained the exclusion and timeline search found the Diwali note.

Browser checks covered text entry. CSV mapping, the later single-date note fallback and the Undo and edit shortcut were not exercised in the browser. Physical phones, other browser engines and usability sessions remain untested. Parsing uses English date and symptom patterns. An undated duration and symptom description proposes today for review. Bare cycle lengths stay grouped as structured note data and do not generate dates. Existing upload size and row limits apply. The cycle strip has its own evaluation scope.

### Cycle strip

The Windows production build, eight Node chart tests (`npm.cmd --prefix frontend test`), 101 Python tests and `git diff --check` passed. Starlette issued one AnyIO deprecation warning.

Four starts supply three completed lengths and an open marker. Automated checks cover that distinction, the three-cycle minimum, shared six-cycle comparison range, age-band endpoints, gaps, approximate dates and separate example snapshots. The spread calculation compares the population standard deviation of the latest six confirmed cycles with the six before them. A longer or shorter latest cycle takes priority over the general spread message.

In an isolated fictional profile, adding four dates updated the strip on the save screen. Returning to the overview showed confirmed lengths of 28, 29, 30 and 41 days, an open start, a previously dismissed unknown gap and two approximate intervals. At a 390 × 844 browser viewport the newest bars were visible and the 41-day bar was marked longer than the previous 28–30 days. The accessibility tree listed dates, lengths and uncertainties in chronological order. The invented example displayed its own history.

The age bands are illustrative and await clinical review. The five-second test with new participants, physical-device testing and spoken screen-reader testing remain outstanding.

### Educational reading and weekly examples

The Windows production build, 104 Python tests, eight existing frontend tests and whitespace check passed. Starlette emitted one AnyIO deprecation warning. The library tests exercise source requirements, hidden drafts, reviewer metadata, teen and dietary exclusions, the 28-day window, PCOS and cramp coverage, sleep and stress topics, missed periods with training, and heavy flow with tiredness while local plans remain empty.

The in-app browser used an isolated SQLite profile. Opening the seed cycling question showed its research link. Selecting the missed-period context replaced the reading list with a single clinician discussion item. The changing-cycles example displayed three food ideas, two movement ideas and one watch item. All six explanations opened and included sources, check dates and pending notices. The final PCOS ranking adjustment was verified by an automated test.

Reading filters are transient. A logging gap alone cannot establish a missed period. Topic selection uses structured records and explicit input, without interpreting arbitrary notes. No specialist approval, real-world clinical evaluation, physical-phone test or independent evidence grading was performed. See the [content audit](content-audit.md) for source limitations.

### Weekly page compatibility

The production build and all nine frontend tests passed. The weekly page regression test renders older cards without myth or source-check metadata, and a mixed response that includes both card formats. FastAPI served the rebuilt assets and returned six current weekly cards in a test with an isolated database. This check used a render test and the API. The user's browser session was not tested.

### Plain-language review

The Windows production build, nine frontend tests, 104 Python tests and whitespace check passed. Reminder coverage verifies that a saved three-card preference cannot issue a second reminder during the same week, including when a period logging window opens. The older weekly and monthly URLs open the same Catch up form. Date review and optional observations can be saved together.

The five-second acceptance test still requires five new participants. Show each participant the overview with fictional dates, the Add data screen and the sample’s This week screen for five seconds each. Hide each screen and ask what it told them and what they would do next. Record both answers without prompting.

### Sample cleanup and optional setup

The production build, frontend tests and Python tests cover the updated sample routes and age-only profile API. Optional context fields left blank have no saved declaration. Profile completion preserves existing declarations and deduplicates the last period start. Setup still asks for date of birth for age safeguards and explicit consent for local storage. Browser usability sessions remain outstanding.

The clinical review CSV contains pending review material and blank decision fields. Reviewer assignment and qualified review are outstanding. The package does not change clinical availability.

### Vault, demo and multilingual date checks

The automated suite exercised a fictional profile through vault setup, login, manual and idle locking, retry delay, encrypted export and restore, corruption rejection and profile access after restore. Sample mode served the invented inference, reports and fixed-choice feedback while rejecting profile requests and creating no SQLite database. Synthetic text import tests covered Spanish and French month names. Localized month names and ayer/hier are supported, while symptom sentences still primarily use English patterns.

Browser layout, physical devices, spoken screen readers and the five-second sessions with five participants remain unverified. The deployment configuration has not been run on a Docker host with public DNS and HTTPS. Model data and statistical review are tracked in the [validation protocol](stage-validation-protocol.md).

### Fictional meal and movement preview

The sample API exposes 42 plant-based recipe templates, seven selected meals, and deduplicated swaps. Tests check the adolescent iron focus, midlife bone and muscle focus, soy exclusion, shopping quantities, and rejection of unsupported scenarios. Frontend swaps recompute the shopping list from the currently displayed meals. Browser interaction with recipe and swap controls remains unverified.

The portions are authored recipe examples. The [NIH iron fact sheet](https://ods.od.nih.gov/factsheets/Iron-HealthProfessional/), [NIH calcium fact sheet](https://ods.od.nih.gov/factsheets/calcium-HealthProfessional/), [NHS Eatwell Guide](https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/the-eatwell-guide/) and [WHO activity guidance](https://www.who.int/publications/i/item/9789240015128/) provide background. They do not validate the specific recipes or exercise progression. Ingredient-level composition, regional food-table mapping, shopping conversions, comprehensive dietary and allergy filters, and individualized targets still need validation and qualified review. The spreadsheet includes the recipe and movement wording for review.

Spanish and French text previews cover a small set of exact observation phrases alongside localized dates. This was exercised with synthetic inputs. Representative examples from speakers are still needed to extend and validate coverage.

### Profile-first suggestions

A fresh-profile API regression imported four dates and verified completed lengths of 28, 29 and 31 days. Dates alone produced no symptom-matched suggestions in that profile. Adding cramps surfaced the Cochrane movement review and NHS heat guidance. Adding heavy flow and tiredness surfaced the NIH iron fact sheet and NHS heavy-period guidance. A poor-sleep check-in surfaced CDC sleep guidance. This API test covers returned suggestions and citations. Form interaction, navigation and source-link clicks require browser verification.

The standard and vault interfaces open profile setup or the active workspace. The sample-only server retains its separate entry point. Tests run two different fictional local profiles through the reading endpoint. Heavy flow with tiredness selects iron material and includes a matching reason. A cramps check-in in the other profile selects movement material without inheriting the first profile’s result. Source and review labels remain visible in the shared card component. Browser interaction for the local suggestion workflow remains unverified.

### Evidence details and matching

The local reading endpoint pairs recent structured observations with authored content from the library. Eight entries include a source type, source section, finding and limitation. The check-in regression verifies that unrelated pain alone does not match period-pain education and that a same-day bleeding observation can supply menstrual context. It also checks the data behind the rendered movement and iron cards, including the recorded days and the low-certainty finding. Source wording, match criteria and applicability await qualified review.

The production build and automated checks were run. Browser interaction for the new evidence sections remains unverified.

### Separate workspace screens

An API regression covers ordinal dates, colloquial tiredness, negated text, and correction of a saved period start. It checks that a separate start inferred from flow retains its own provenance. Browser interaction with the saved-entry editor remains unverified.

Add log contains period and note entry plus symptom and flow entry. Saved logs contains the cycle strip, gap review, searchable observations, and the PDF. This week contains the educational suggestions. Existing overview and timeline links reach Saved logs. Browser layout verification remains outstanding.

## Education matching and privacy checks

The weekly reading view keeps Food, Movement, What to watch and Myths visible as tabs. The frontend render test checks that all four tabs render during loading and that only one is initially selected. Live browser layout and keyboard interaction remain unverified.

- The education regression suite exercises 150 fictional combinations of five ages, three diets and ten scenarios. Separate API fixtures verify historical date traces, saved and skipped preferences, and isolation between profiles.
- The note benchmark exercises 21 fictional notes. All represented extraction fields returned an F1 of 1.0 on this fixture. Negation passed 5 of 5, missing fields 3 of 3, and ambiguous dates 1 of 1. This small corpus can catch regressions. It cannot establish language coverage or a model promotion decision.
- The vault test covers locked access, wrong passphrase, idle expiry, ciphertext tampering, authenticated backup and offline restore. An API test blocks socket connections while creating a fictional profile, previewing and confirming a text import, and fetching local reading. The app also serves a same-origin browser connection policy.
- The evidence check verifies that the source registry and 66 card fingerprints agree with the educational catalog. It does not attest to live link availability or independently verify individual claims.
- A 144-row review package was generated locally. It remains pending clinician and dietitian review. There was no independent security review, human participant study, target-device or assistive technology verification, local model comparison, or browser verification to date.
