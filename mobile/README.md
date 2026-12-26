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

## Evaluate the vault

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

The app bundles the 66-card graph and seven myth claims. CI checks the versioned ledger and compares the mobile artifacts with the Python exporter. Checks cover claim fingerprints and source references. Live link availability and clinical validity require separate review.

## Python reference fixtures

```powershell
.\.venv\Scripts\python.exe -m scripts.export_mobile_fixtures --check
npm.cmd run check --workspace bearing-core
npm.cmd test --workspace bearing-core
```

Run the exporter without `--check` to regenerate the fixtures and the bundled education catalog. The Node suite runs the Python inputs through TypeScript and compares the results with the checked-in expectations.

The suite covers 8 date cases, 21 extraction cases, 5 full note proposals, 2 cycle cases, and 4 education cases. It also checks saved-event correction behavior. Python still covers API, database, and vault behavior. The fixture suite establishes parity for the cases it exercises. CSV import, transactional storage, and native screen integration are outside this core port.

## Verification

Both TypeScript checks, 46 core tests, 12 mobile tests, and 271 Python tests passed. The ledger and Python reference artifact checks passed. Expo exported Android and iOS bundles. Earlier Android prebuild verification produced the SQLCipher setting, OS backup setting, and release permission overlay. The built APK manifest and native device behavior remain unverified.
