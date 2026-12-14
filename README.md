# Bearing

Bearing brings period dates, symptom notes and check-ins together on one timeline. It shows which dates came from a file, which were recalled and where a missing entry could change the picture. You can take a one-page PDF summary into a healthcare conversation.

**Use invented data only.** This local prototype has no authentication or encryption. Bearing is for education and record keeping. It is not a medical device and does not diagnose, recommend medication or screen for emergencies.

[Run locally](#run-locally) · [Explore the examples](#explore-the-examples) · [Try a CSV import](#try-a-csv-import) · [Evaluation](#evaluation)

## Run locally

Install Python 3.11 or newer, Node.js 22.12 or newer with npm, and Git. The first install needs internet access. The examples, model and fonts are included in the repository. No API key or separate database server is required.

If you already have the repository, open the **Bearing** folder in VS Code and choose **Terminal → New Terminal**. Run the commands from the directory containing `pyproject.toml`. For a new checkout, start with these two commands.

```sh
git clone https://github.com/harsheta-6/Bearing.git
cd Bearing
```

### Windows PowerShell

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m app
```

### macOS and Linux

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -e ".[dev]"
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python -m app
```

Open [Bearing](http://127.0.0.1:8000/) in a browser. Keep the terminal open while using the app. Press **Ctrl+C** to stop it. On subsequent visits, run just the last command for your system.

## Set up a local profile

Enter a fictional birth date and consent to local storage. Choose **Skip** for any optional question or **Skip the rest** to open the workspace. The default nickname is **Me**. Use **Complete your profile** if you later want to add missing details.

## Explore the examples

Choose **Try a sample** on the welcome screen. You can try all three stories without creating a profile.

| Example profile | What to try | Sample import for a separate local profile |
| --- | --- | --- |
| Changing cycles | Open **Why this result?** and look for changes in cycle lengths on the strip. | [Mixed dates and missing starts](data/synthetic/perimenopause/noisy_starts_missing_30pct.csv) |
| Adolescent record | Check how remembered starts appear as dashed bars and where the trusted-adult suggestion appears. | [Symptoms and sleep](data/synthetic/adolescent/wide_symptoms.csv) |
| Irregular cycles · Declared PCOS | Review the declared condition and download the one-page summary. | [Daily flow](data/synthetic/reproductive/daily_flow.csv) |


The examples use fixed, invented histories. Imports only change the local profile. Local profiles show the timeline and cycle strip, while stage estimates, personal plans and clinical alerts remain disabled pending qualified review.

## Explore the health library

Use fictional data. On **Overview → More → Catch up**, record heavy flow and tiredness for today. Return to **Overview → More → Food, movement and wellbeing**. Open **Why this?** on the iron pairing entry to read the explanation, cautions, check date and sources. Browse by topic or choose a food preference. Filters last only for this visit.

The local library matches educational reading to recent structured logs and declared context without estimating a stage. In **Try a sample → This week**, an eligible example has three food ideas, two movement ideas and one thing to watch. Related myth checks link to the evidence. The sample also shows seven meal ideas with household portions, swaps, an updated shopping list, and movement examples. Select **Exclude soy ingredients** to filter the recipes. Clinical and dietitian review is pending.

## Read the cycle strip

On an empty fictional profile, choose **Add your last few periods** and paste these dates on separate lines.

```text
2026-01-01
2026-01-29
2026-02-27
2026-04-09
```

Choose **Add to timeline**. The strip shows 28, 29 and 41 days followed by **Open** for the April start. Bearing compares 41 days with the prior 28–29 days. The open cycle has no known length until another start is recorded.

Dashed bars show gaps or approximate intervals. The usual range uses up to six previous confirmed cycles. The shaded age band is illustrative and awaits clinical review.

## Try a CSV import

1. Choose **Create my local profile** or **My data**. Use a fictional nickname, a birth date of 1 January 1998, **I have periods** and **None of these apply** for pregnancy and postpartum. Leave the optional last start blank.
2. Choose **Add data → Import CSV → Paste CSV**. Paste these four rows with the header.

   ```csv
   date
   2026-01-01
   2026-01-01
   2026-02-31
   2026-03-01
   ```

3. Select **Preview import**. On an empty timeline, the duplicate merges. You should see two period starts and a note for the impossible date. Leave the note unchanged for this walkthrough.
4. Choose **Confirm and save** and use the gap card on the save screen. Under **Yes, a period**, enter 1 February 2026 as the missing start. Select **Save missing start**. The 59-day gap becomes two intervals of 31 and 28 days.
5. Return to **Overview** to download the PDF, or open **Profile** to export the full history as JSON.

To try a larger file, choose **Upload a file** and select one of the samples above from your checkout. For the mixed-date file, set **CSV options → Date order → Day first**. The [sample data guide](data/synthetic/README.md) explains the file formats and deliberate errors.

## Type or paste a note

In **Add data → Text note**, try the following fictional entries.

```text
3 March: period started; heavy flow; cramps 3/5
mid April
around Diwali
28, 29, 31, 26
```

Choose **Review first** to edit the readings. **Add to timeline** saves clear dates immediately and shows **Undo** for ten seconds. Uncertain entries open for review first. A date by itself means a period start. Lengths without dates stay in a separate note and never create starts. Open **Overview → More → Saved dates and notes** and search for “Diwali” to find the original text.

**Not sure** and **Skip** leave an interval out of calculations and dismiss the question for that date pair. Adding a missing start changes the intervals. Undo removes new entries from the active timeline. The full JSON export retains their history and undo markers.

## Privacy and storage

An opt-in encrypted workspace and a sample-only server are available for fictional testing. See [vault setup, backup and demo deployment](docs/vault-and-demo.md).

FastAPI listens on `127.0.0.1` and stores confirmed records in `data/local/bearing.db`. The app saves only the active profile ID in browser storage. Clearing browser data removes that link but leaves the database record intact.

**Profile → Delete local profile** removes the selected profile and its linked records after confirmation. Downloads and backups remain. The PDF omits free-text notes and birth date. The JSON export includes both and cannot be restored through the app.

## Evaluation

On 40 held-out synthetic adult records, the model scored **0.2509** on the Brier score, compared with **0.3207** for age alone and **0.2500** for a constant 50% prediction. Lower scores are better. Hiding half the earlier start dates raised the model score to **0.2801**.

The small, deliberately balanced sample limits what these results can tell us. The model tracks uncertainty internally. Clinical calibration and validation remain open.

[Charts and scores](docs/evaluation.md) · [Methods and limits](docs/evaluation-methods.md) · [Model details](docs/model.md) · [Data sources](docs/data-sources.md) · [Content audit](docs/content-audit.md) · [Clinical review register](docs/clinical-review.md)

## Development

FastAPI serves the built React interface and the API together. With the backend on port 8000, run `npm.cmd --prefix frontend run dev` in a second PowerShell terminal for live frontend updates. Open the URL Vite prints. On macOS or Linux use `npm` instead of `npm.cmd`.

| Task | Windows PowerShell |
| --- | --- |
| Test the cycle strip (Node.js 22.6+) | `npm.cmd --prefix frontend test` |
| Run tests with temporary databases | `.\.venv\Scripts\python.exe -m pytest` |
| Reproduce the synthetic evaluation | `.\.venv\Scripts\python.exe -m scripts.evaluate_demo` |
| Start with a separate database and port | `.\.venv\Scripts\python.exe -m app --database tmp/demo.db --port 8010` |
| Rebuild the interface | `npm.cmd --prefix frontend run build` |

If you see **Interface setup**, stop the server, build the frontend and restart the app. On Windows, let tests finish before rebuilding to avoid locked files. If port 8000 is busy, use the separate database command and open [port 8010](http://127.0.0.1:8010/).

[Architecture](docs/architecture.md) · [API contracts](docs/contracts.md) · [Design system](docs/design/implementation.md) · [Scope](docs/scope.md) · [Local API explorer](http://127.0.0.1:8000/docs) · [Health check](http://127.0.0.1:8000/health)
