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

In a three-run Windows Node baseline, key derivation took 577–684 ms, wrapping took 583–614 ms, and unwrapping took 625–685 ms. The measurements exercise the existing envelope code. Native vault totals, biometric latency, and cold launch still require device measurements.

1. Rebuild the development client so it includes SQLCipher and SecureStore. Create a vault passphrase with at least 12 characters.
2. Create a fictional profile and save an observation in Today. Lock the vault, unlock again, and verify the entry in History. Try enabling biometrics on an enrolled device. Background the app or leave the vault idle for two minutes to check auto-lock.
3. Enter a separate backup passphrase and share the encrypted backup to a local location. Choose the file again and restore it. Confirm replacement, then try **Undo last restore** to check the retained rollback copy.
4. To use a fictional web profile in an empty mobile workspace, choose a Bearing JSON export in Vault, import it, and select **Activate staged web profile**. The mobile timeline reads the transferred observations, corrections, and gap answers. Web-only reports and assessments stay in the encrypted staged export.

SQLCipher encrypts the local database. The vault wraps its random database key with the passphrase using scrypt and AES-GCM. The biometric option keeps a separate authenticated copy of the key in the device key store. Backups have a separate passphrase and include the current logical records. Use fictional data pending independent security review. Device authentication, app-switcher shielding, file picker behavior, and SQLCipher behavior require verification on actual devices. [Expo SQLCipher](https://docs.expo.dev/versions/v56.0.0/sdk/sqlite/#sqlcipher) · [Expo SecureStore](https://docs.expo.dev/versions/v56.0.0/sdk/securestore/)

Run `npm.cmd test --workspace bearing-mobile` for portable vault tests. They cover encryption, wrong passphrases, tamper rejection, file validation, and transactional restore with rollback.

## Evaluate onboarding and logging

1. Under **Today**, choose an age range or enter a birth date. Skip the other fields and create the profile.
2. Save two period starts more than 45 days apart. In **History**, review the gap and try editing a saved start. The timeline should use the correction while the vault retains its history.
3. In **Today → Write a note**, enter `10th December 2026: I felt tired` using a date on or before your device's current date. Review the proposed observation, edit or skip entries as needed, and save. **Paste CSV** supports ISO dates and the headers listed in the screen. It previews the batch before writing it.
4. On an adult profile, open **Profile → Body measurements**. Add optional height, weight, or waist measurements, switch units, and try editing an entry. BMI requires explicit opt-in. Body metrics are hidden on adolescent profiles and with declared pregnancy, breastfeeding, or restriction contexts. BMI bands and metric-driven recommendations await review.
5. Use **History → Share PDF summary** to check a locally generated summary. The PDF omits free-text notes and body measurements and uses an unencrypted file for explicit sharing. [Expo Print](https://docs.expo.dev/versions/v56.0.0/sdk/print/)

Device QA still needs to verify the lock and unlock flow, file handling, PDF sharing, accessibility, and unit-entry ergonomics on Android and iOS.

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

Both TypeScript checks, 236 core tests, and 16 mobile tests passed. The core suite includes 180 Wave 1 vignettes plus specificity and safety cases. The mobile tests cover contrast, accessibility semantics, offline matching, and vault backup behavior. Android prebuild generated the release network restrictions and enabled SQLCipher. The signed APK manifest, screen-reader behavior, and airplane-mode workflows still require device testing.

Build a fresh native development client before evaluation so it includes the screen protection module. Use fictional records and follow the device checklist in the [store review packet](../docs/mobile-store-review.md). The [privacy policy draft](../docs/mobile-privacy-policy.md) and [threat model](../docs/mobile-threat-model.md) describe local storage, user-directed exports, and open review items.
