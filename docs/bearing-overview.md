# Bearing app overview

Bearing is a local period and symptom tracker with a web app and a native mobile app. You create a profile, record observations, and review them over time. Bearing uses dates, symptoms, and declared context to select source-linked education from a curated library. New profiles start empty. Use fictional data while the vault, clinical content, and release workflows are under review.

## What you can do today

| Task | Web | Mobile |
| --- | --- | --- |
| Create a profile | Set up a local profile in the browser. | Create an encrypted vault, then complete a skippable onboarding flow. Birth month and year are required, and the day is optional. |
| Record observations | **Add log** accepts period starts, flow, symptoms, check-ins, notes, and CSV imports. | **Today** accepts period starts, recalled date ranges, flow, check-ins, notes, and pasted CSV. |
| Review and correct records | **Saved logs** shows the timeline, cycle history, gap review, and entry editing. | **History** groups observations by day. One pencil opens the day editor. A clock shows corrections where available. |
| Explore education | **This week** offers Food, Movement, What to watch, and Myths, with sources and match explanations where available. | The same four topics use the on-device matcher. Optional questions can refine food, declared PCOS, or contraceptive context. |
| Track measurements | The current Body workflow is mobile. | **Profile → Body** keeps dated height, weight, and waist records. Eligible adults see BMI once height and weight are saved. |
| Export or transfer data | Export profile JSON, download a PDF, or back up an encrypted workspace when using vault mode. | Share a PDF or a passphrase-protected backup. Import a compatible web JSON export, then explicitly activate the staged profile. |

There is a separate fictional sample viewer for the web app. It is an evaluation tool. Its data does not populate a new profile or change when you add your own logs.

## How a log becomes a suggestion

1. **Enter an observation.** You can select structured fields, paste CSV, or write a note such as `10th December 2026: I felt tired`.
2. **Review the proposed entries.** The note parser identifies supported date formats and symptom phrases. You can correct dates, skip proposals, and review imports before saving. A note typed directly on a period-start form can remain attached text.
3. **Save and review.** History retains recorded values and dates. Some cycle boundaries can be inferred from flow and are marked as inferred. Uncertain dates or unresolved gaps limit comparisons. An unlogged date remains unknown.
4. **Open This week.** Recent observations and supported patterns can raise the relevance of selected reading. For example, heavy flow and tiredness can surface iron-related education. **Why this?** can show the contributing dates. The match gives a reason to display the material. It does not establish iron deficiency or the cause of fatigue.

The matcher uses recent observations in a 28-day window, selected patterns across up to three comparable completed cycles, and some comparisons within 183 days. The source-linked graph includes 75 education entries covering topics such as heavy flow, period pain, irregular periods, declared PCOS, sleep, fatigue, mood, contraception, and selected midlife concerns. A diary-based match has additional timing and data-quality requirements. Sparse records can yield general reading or no relevant match. Sources and claim metadata are tracked, and clinical sign-off is still pending. [Evidence review guide](wave1-review.md)

## Mobile workflows in more detail

### Onboarding and profile

The full adult path has up to 12 steps, including a welcome and an editable review. You can skip optional sections or jump to review after providing a birth date. Skipped answers stay unset. The app can use a confirmed last period start, diet, declared PCOS, contraception, and eligible measurements in features that already support them. Other context, such as medicines, allergies, language, region, and reminder preferences, is stored locally for future use. The interface is in English and reminders are inactive.

Mobile onboarding accepts fictional profiles from age 10. When only a month is supplied, age checks use the last possible day of the month. Under-10 profiles cannot complete setup. Ages 10–12 and profiles marked **Not yet** for periods see first-period education and raw logs, with cycle summaries, body numbers, and planner previews hidden. Legacy age-band-only profiles retain their logs and can enter a birth date to resume age-based reading. Public distribution to under-13s still requires dedicated privacy, clinical, and store review.

### Logging, History, and undo

- Equivalent saves compare normalized values and skip duplicate writes. Compatible same-day check-in ratings can combine.
- A conflict asks which entry to keep. CSV imports show an outcome summary, wait for conflict choices before writing, and offer **Undo all**.
- **History** shows one card per date. The day editor can apply several changes or removals in a single save. Undo restores the prior entries. PDF sharing is separate from the encrypted backup.
- Supported unfinished form fields and the onboarding draft are saved in the encrypted vault. Note and CSV drafts reopen as source text for review.

### Body and educational previews

**Body** stores measurements separately from display settings. Eligible adults see BMI by default after saving height and weight. A prior opt-out is preserved. The WHO adult reference or Asian population action points change the scale and band while preserving the calculation. Age, pregnancy, postpartum, breastfeeding, and eating-support safeguards hide body numbers when applicable. The Asian action points are a population reference. The user chooses the reference and Bearing does not infer it from identity.

The food and movement planners are **fictional previews** for eligible adults. They can demonstrate recipe swaps, a shopping list, meal ingredient exclusions, and movement options. Unknown or declared safety contexts can pause a preview. These demonstrations do not provide personalized prescriptions or drug-specific interaction checks. Measurements do not drive clinical plans, calorie targets, or exercise prescriptions.

## Architecture and data handling

```mermaid
flowchart LR
    Web["Web · React and Vite"] --> API["Local FastAPI service"]
    API --> Python["Python validation, history and matching"]
    Python --> WebData[("Local SQLite or optional vault")]
    Mobile["Mobile · Expo and React Native"] --> Core["TypeScript validation, history and matching"]
    Mobile --> PhoneData[("Encrypted SQLCipher vault")]
    Catalog["Curated education and claim ledger"] --> Python
    Catalog --> Core
```

| Area | Current behavior |
| --- | --- |
| Web storage | The default local CLI uses unencrypted SQLite. A separate, optional passphrase-protected vault can be opened explicitly. Browser storage may remember the active profile ID. |
| Mobile storage | The device vault uses SQLCipher, secure key storage, a passphrase, and optional biometrics on supported devices. Passphrase derivation runs through a native background module. |
| Mobile locking | The workspace is covered when inactive. The default background lock delay is two seconds and can be changed. **Profile → Privacy and security** also provides manual lock, passphrase change, backup, restore, and local vault erase. |
| Offline and network | Mobile logging and matching do not require the web server or internet. A development client uses local Metro. Source links open separately in the system browser. Signed-build network behavior still needs direct verification. |
| Exports | PDF and web profile JSON are plaintext. Mobile backups are encrypted and use a separate passphrase. Sharing hands a file to the selected destination. Erasing the local vault does not remove previously exported copies. |
| Portability | Mobile can stage and activate compatible web profile exports. The platforms do not synchronize automatically. |

The app uses a deterministic note parser and a catalog matcher. It runs without an LLM or cloud inference service. The parser handles supported phrases and dates, and long or ambiguous notes may need manual correction. [Architecture notes](architecture.md) · [Mobile threat model](mobile-threat-model.md) · [Parser evaluation](local-personalization.md)

## What Bearing does not do

- Diagnose conditions, determine whether a symptom is safe, screen emergencies, or supply medication or dosing advice.
- Predict or assign a clinical cycle stage for ordinary profiles, provide fertility or contraception guidance, or infer a condition such as PCOS from patterns.
- Generate individualized clinical meal or movement plans, check named-drug interactions, verify cross-contact, or compute validated nutrient targets.
- Cover every women’s health topic or reliably extract every observation from free text. Source relevance depends on the catalog and the information you record.
- Provide comprehensive pregnancy, postpartum, or pediatric health guidance. Existing context gates can pause or narrow features.
- Send reminders, localize the interface across languages, sync devices, or run a cloud account service.
- Claim clinical validation, independent security approval, or store readiness.

## Verification and what remains

Recorded checks passed the mobile TypeScript check, 45 mobile tests, and the Android bundle export. Earlier core checks passed 236 tests, including fictional evidence, specificity, and safety cases. These are automated results. Native end-to-end vault creation, biometric timing, accessibility, and behavior in airplane mode still need device checks. A signed APK or iOS archive, the final store disclosures, independent security and clinical reviews, and participant testing are separate outstanding steps. [Mobile device checks](mobile-testing.md) · [Store review checklist](mobile-store-review.md)

## What you need to run it

- **Web:** Python and Node.js. Build the frontend, run the FastAPI service, and open the local address in a browser. [Setup commands](#web-setup-from-the-repository-root)
- **Mobile:** Node.js and a native development build. On Windows, use the Android SDK, a JDK, and an emulator or a USB-debugging-enabled phone. The iOS build requires macOS and Xcode. Use the native development client for vault and screen protection features. [Mobile setup commands](../mobile/README.md#local-development)

### Web setup from the repository root

Use Python 3.11 or later and Node.js 22.13 or later. On Windows PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m app
```

On macOS and Linux, use `python3` to create the environment, `.venv/bin/python` to run its commands, and `npm` in place of `npm.cmd`. Open [the local workspace](http://127.0.0.1:8000/). On subsequent launches, repeat the last command. See the [web vault guide](vault-and-demo.md) for encrypted storage and the separate fictional sample viewer.
