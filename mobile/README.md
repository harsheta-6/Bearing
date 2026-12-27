# Bearing mobile

The Expo development-build scaffold lives in `mobile/`. The TypeScript core lives in `packages/bearing-core/` and runs without a backend. The Python app remains the reference for fixture outputs. The core uses the UUID library to reproduce Python cycle identifiers.

The preview uses Bearing’s peach palette and bundled fonts. Onboarding, logging, history, and optional body measurements use the local encrypted vault. Use fictional records for evaluation.

## Local development

From the repository root, with Node.js 22.13 or later installed:

```powershell
npm.cmd ci
npm.cmd run check --workspace bearing-mobile
$env:EXPO_NO_TELEMETRY = "1"
$env:EXPO_OFFLINE = "1"
npm.cmd run android --workspace bearing-mobile
```

Android development requires the Android SDK, JDK, and an emulator or connected device. For iOS, use the `ios` workspace script on a Mac with Xcode. The development client connects to local Metro. The Android release manifest overlay removes the Internet permission. Release enforcement still needs verification against a built APK.

If Expo cannot find your SDK, set `ANDROID_HOME` to the SDK Location shown in Android Studio’s SDK Manager. In PowerShell, the default location is:

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:Path = "$env:ANDROID_HOME\platform-tools;$env:Path"
adb devices
```

If the list is empty, start an emulator in Device Manager or authorize USB debugging on your phone. Once the native client is installed, restart Metro with `npm.cmd run start --workspace bearing-mobile` and press `a` to open Bearing. If Android Studio’s embedded view appears black, try the standalone emulator window. The app enables native screen capture protection.

## Evaluate the vault

Development builds print `[Bearing vault timing]` lines for initial vault status, key derivation and wrapping, secure-store access, database open, schema creation, first encrypted read, and workspace load. Create a vault on a clean test device with fictional data, then lock and unlock it three times to compare the totals. Biometric timing includes time spent responding to the system prompt. The timing lines contain operation names and elapsed milliseconds only.

Before the native integration, three Windows Node runs measured 577–684 ms for key derivation, 583–614 ms for wrapping, and 625–685 ms for unwrapping. Three Windows JDK runs using the Android dependency measured 1,023 ms on the first invocation and 607 and 722 ms afterward. All three Java runs matched the reference Unicode key. These desktop timings measure individual crypto steps. Full Android and iOS vault totals, biometric latency, and cold launch still require device measurements.

1. Rebuild the development client so it includes the native key derivation module, SQLCipher, and SecureStore. Create a fictional vault passphrase with at least 12 characters.
2. Create a fictional profile and save an observation in Today. Lock the vault, unlock again, and verify the entry in History. Try enabling biometrics on an enrolled device.
3. Enter a separate backup passphrase and share the encrypted backup to a local location. Choose the file again and restore it. Confirm replacement, then try **Undo last restore** to check the retained rollback copy.
4. To use a fictional web profile in an empty mobile workspace, open **Profile → Privacy and security**, choose a Bearing JSON export, import it, and select **Activate staged web profile**. The mobile timeline reads the transferred observations, corrections, and gap answers. Web-only reports and assessments stay in the encrypted staged export.
5. Under **Profile → Privacy and security**, change the vault passphrase. Lock, confirm the old passphrase is rejected, wait for the retry delay, then unlock with the new passphrase. Existing backups still use their original backup passphrases.

SQLCipher encrypts the local database. The vault wraps its random database key with the passphrase using scrypt and AES-GCM. The local Expo module dispatches scrypt to a background queue using Bouncy Castle on Android and CryptoSwift on iOS. It retains the original parameters and envelope format for existing vaults and backups. The biometric option keeps a separate authenticated copy of the key in the device key store. Backups have a separate passphrase and include the current logical records. Use fictional data pending independent security review. [OWASP scrypt guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [Expo SQLCipher](https://docs.expo.dev/versions/v56.0.0/sdk/sqlite/#sqlcipher) · [Expo SecureStore](https://docs.expo.dev/versions/v56.0.0/sdk/securestore/)

Run `npm.cmd test --workspace bearing-mobile` for portable vault tests. They cover encryption, wrong passphrases, tamper rejection, file validation, and transactional restore with rollback.

### Check background locking and drafts

1. In **Profile → Privacy and security**, leave **Lock after leaving Bearing** set to **2 seconds**. Start a fictional check-in or type part of a note without saving it.
2. Return after about one second in another app. The vault should stay open and the draft should still be visible. Repeat after about three seconds, then unlock and verify the fields come back.
3. On an enrolled device, test biometric unlock and open the file picker or share sheet. Verify that the privacy cover hides the workspace and the system prompt itself does not trigger a lock. Leave Bearing foregrounded for more than two minutes to verify it stays open.
4. Check **Profile → Privacy and security → Lock now** and try a different background delay. Draft fields are written to the encrypted vault and included in encrypted backups. Backup passphrase fields are cleared on lock. A note or CSV draft reopens as source text for review.

## Evaluate onboarding and logging

1. Open **Today** and accept the local-use introduction. Enter a fictional birth month and year (`YYYY-MM`) or include the day (`YYYY-MM-DD`). Choose **Skip the rest** to review and create a profile with just that date. If the day is missing, age checks use the last possible day in that month. Legacy profiles with only an age range can keep using their logs and enter a birth date in **Profile** to resume age-based reading.
2. Save two period starts more than 45 days apart. In **History**, review the gap and use the pencil on one date to edit its period start. The timeline should use the correction while the vault retains its history.
3. In **Today → Write a note**, enter `10th December 2026: I felt tired` using a date on or before your device's current date. Review the proposed observation, edit or skip entries as needed, and save. **Paste CSV** supports ISO dates and the headers listed in the screen. It previews the batch before writing it.
4. On an eligible adult profile, open **Profile → Body**. Add optional height, weight, or waist measurements and try editing an entry. Display units and visibility controls live under **Profile → Body display settings**.
5. Use **History → Share PDF summary** to check a locally generated summary. The PDF omits free-text notes and body measurements and uses an unencrypted file for explicit sharing. [Expo Print](https://docs.expo.dev/versions/v56.0.0/sdk/print/)

Device QA still needs to verify the lock and unlock flow, file handling, PDF sharing, accessibility, and unit-entry ergonomics on Android and iOS.

For the age checks, try a birth date one day short of the tenth birthday and then a birth date exactly ten years before today. Ages 10–12 and profiles marked **Not yet** under periods see general first-period education and raw logs. Cycle summaries, body metrics, and planner previews stay hidden in this branch. Bearing’s copy awaits clinical review. [NHS first-period guidance](https://www.nhs.uk/conditions/periods/starting-periods/)

### Verify the onboarding flow

1. On a clean fictional vault, try the birth-date-only path. Check that skipped sections show **Not provided** on review. Leave a draft mid-flow, lock, then unlock and check that the step and answers return.
2. Use a second fictional adult profile to try the full flow. Enter a last period start, a diet, and a contraceptive method. Edit a section from **Review your profile** before finishing, then verify the start in **History** and the saved reading preferences under **This week**.
3. Try a younger profile, **Not yet** for periods, and the adult measurement-hiding option. Verify that the Body step is skipped where applicable. Adult body measurements that pass the existing safeguards are saved with today’s date.

Language, region, reminder preferences, and optional context such as medication categories, food restrictions, and movement limits are stored locally. The interface remains in English, reminders are inactive, and these answers do not activate clinical plans or medication checks. Completion time, keyboard behavior, and screen-reader announcements still need device evaluation.

### Verify Body and BMI

1. On a fictional adult profile, open **Profile → Body** and save 165 cm and 62 kg. The BMI card should show 22.8 kg/m². Edit the record or save a newer weight and check that the BMI updates. Switch units in Profile and check that the readings are converted without changing the saved values.
2. Switch from the WHO adult reference to Asian population action points. The BMI value should stay the same. The band and scale use the chosen source, with neutral labels. A previously saved BMI opt-out still applies and can be changed in Profile. [WHO adult reference](https://www.who.int/data/nutrition/nlis/info/malnutrition-in-women) · [WHO expert consultation](https://pubmed.ncbi.nlm.nih.gov/14726171/)
3. Try **Hide body measurements** in Profile, then use fictional adolescent, pregnancy, breastfeeding, and eating-support contexts. Check that Body shows no measurement values or BMI in those cases. A very low BMI paired with an explicit missed-period observation also hides measurements and planner previews. This is a display safeguard. Clinical rules and metric-driven plans remain gated. [NHS eating disorder support](https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/behaviours/eating-disorders/overview/)

### Verify save outcomes

1. Save medium flow for a fictional date, then save medium flow again for that date. The second confirmation should say the entry is already present, and History should contain one flow entry.
2. Try heavy flow on the same date. Choose **Keep existing** to leave medium flow in place, or **Use new entry** to update it. **Undo** restores the previous value. The undo action is available until you leave the screen or start another operation.
3. Save an energy rating, then save a sleep rating for the same day. The ratings should combine in one check-in. A repeat of either rating should leave it unchanged.
4. Import CSV containing one new observation and one existing observation. Expand **Details** to verify the counts, then tap **Undo all** and check that the original entry remains. If a row conflicts, the batch waits for your choice before saving. **Cancel save** leaves the preview available for editing.

### Verify day cards

1. For a fictional date, save a period start, flow, and symptom. In **History**, check that all three appear on one card with a weekday and one pencil. Searching for any one of those observations should keep the whole card visible.
2. Open the pencil, change flow and symptom severity, and mark the period start for removal. Use **Save day** once. The clock on the card opens the correction history. Use **Undo all** to restore the previous entries.
3. On the emulator, check that TalkBack reads the date in the pencil and clock labels and that both controls are easy to reach at larger text sizes.

## Evaluate This week

1. On a fictional adult profile, save a recent check-in with heavy flow and tiredness. Open **This week → Food** and expand **Why this?** on the iron reading. Check the recorded date, strength label, review status, and source.
2. Save a recent cramps entry. Compare **Movement** and **What to watch**, then check **Myths** for source-linked explanations associated with available reading.
3. Skip the food question, leave the screen, then return. The question should stay dismissed. Use **Reading preferences** to set or change a diet. For an adult with matching irregular-cycle observations, a separate optional question lets the reader declare an existing PCOS diagnosis.
4. A source link opens the system browser with a fixed public URL. Reading, matching, and preference changes work offline.

The app bundles the 75-card graph and seven myth claims. CI checks the versioned ledger and compares the mobile artifacts and review worksheet with their Python exporters. Wave 1 includes pre-period diary reading and separate hormonal contraception and copper IUD cards. Clinical review remains pending. [Review guide](../docs/wave1-review.md)

For a quick fictional coverage check, save a recent flow entry, then compare **Hormonal method** and **Copper IUD** under **Reading preferences**. The TypeScript fixtures exercise the longer diary pattern with rated observations recorded on the day they occurred.

## Evaluate the planner previews

1. In **This week → Food**, open the **Fictional preview**. Change the example diet, swap one meal, then check that its ingredients are reflected in the shopping list. The seed catalog has 14 authored recipes. The sample week contains one example meal per day.
2. Open **Try example checks**. Select Soy to exclude tofu-based recipes from the week and the swaps. Selecting an unknown or other allergy pauses the meal preview. Ingredient tags cover the nine major allergens used in U.S. labeling. Preparation and cross-contact require separate verification. [FDA allergen guidance](https://www.fda.gov/food/buy-store-serve-safe-food/food-allergies-what-you-need-know)
3. Mark medication as declared or unknown. Both planners pause and show a review message. This is a review gate. Checking named drug interactions requires separately reviewed rules and data. [FDA medication guidance](https://www.fda.gov/drugs/resources-drugs/drug-interactions-what-you-should-know)
4. In **This week → Movement**, open the sample. Compare a chair with an outdoor route and compare the two activity levels. Mark readiness as unknown or report a concern to check that the preview pauses. The schedule is authored test content. [WHO background guidance](https://www.who.int/publications/i/item/9789240015128/)

The planners are gated for ordinary profiles. The preview is restricted to adult accounts without a declared supportive or other out-of-scope context. Preview choices are fictional and stay in the open screen. Serving amounts support recipe and shopping-list arithmetic. Nutrient calculations, broader recipe coverage, and drug-specific checks still need validated data and qualified review.

## Python reference fixtures

```powershell
.\.venv\Scripts\python.exe -m scripts.export_mobile_fixtures --check
npm.cmd run check --workspace bearing-core
npm.cmd test --workspace bearing-core
```

Run the exporter without `--check` to regenerate the fixtures and the bundled education catalog. The Node suite runs the Python inputs through TypeScript and compares the results with the checked-in expectations.

The suite covers 8 date cases, 21 extraction cases, 5 full note proposals, 2 cycle cases, and 4 education cases. It also checks saved-event correction behavior. Python still covers API, database, and vault behavior. The fixture suite establishes parity for the cases it exercises. CSV import, transactional storage, and native screen integration are outside this core port.

## Verification

At 320 dp with system text set to 200%, check that **Today**, **History**, **This week**, and **Profile** fit on one row. Verify selected tab announcements and open **Profile → Privacy and security**. The tab labels cap their font scaling at 1.2×. Page content follows the device text size.

The core suite includes 180 Wave 1 vignettes plus specificity and safety cases. The mobile suite covers contrast, accessibility semantics, offline matching, and vault backup behavior. It also opens a legacy vault envelope with an independent scrypt implementation. The Android native key derivation module compiled, and Expo resolved the iOS module. An iOS build still needs verification on a Mac. The signed APK manifest, screen-reader behavior, and airplane-mode workflows still require device testing.

Build a fresh native development client before evaluation so it includes the screen protection module. Use fictional records and follow the device checklist in the [store review packet](../docs/mobile-store-review.md). The [privacy policy draft](../docs/mobile-privacy-policy.md) and [threat model](../docs/mobile-threat-model.md) describe local storage, user-directed exports, and open review items.
