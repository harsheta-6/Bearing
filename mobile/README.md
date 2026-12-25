# Bearing mobile

The Expo development-build scaffold lives in `mobile/`. The TypeScript core lives in `packages/bearing-core/` and runs without a backend. The Python app remains the reference for fixture outputs. The core uses the UUID library to reproduce Python cycle identifiers.

The preview uses Bearing’s peach palette and bundled fonts. It supports an encrypted vault and a fictional test record. Profile setup and health logging are separate milestones.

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
2. Save the fictional test record. Lock the vault, unlock it again, and check the record count. Try enabling biometrics on a device with enrollment. Background the app or leave the vault idle for two minutes to check auto-lock.
3. Enter a separate backup passphrase and share the encrypted backup to a local location. Choose the file again and restore it. Confirm replacement, then try **Undo last restore** to check the retained rollback copy.
4. To stage a fictional web profile, choose a Bearing JSON export and confirm the import. The vault stores it as an encrypted import record. The mobile logging UI does not yet read imported profiles.

SQLCipher encrypts the local database. The vault wraps its random database key with the passphrase using scrypt and AES-GCM. The biometric option keeps a separate authenticated copy of the key in the device key store. Backups have a separate passphrase and include the current logical records. Use fictional data pending independent security review. Device authentication, app-switcher shielding, file picker behavior, and SQLCipher behavior require verification on actual devices. [Expo SQLCipher](https://docs.expo.dev/versions/v56.0.0/sdk/sqlite/#sqlcipher) · [Expo SecureStore](https://docs.expo.dev/versions/v56.0.0/sdk/securestore/)

Run `npm.cmd test --workspace bearing-mobile` for portable vault tests. They cover encryption, wrong passphrases, tamper rejection, file validation, and transactional restore with rollback.

## Python reference fixtures

```powershell
.\.venv\Scripts\python.exe -m scripts.export_mobile_fixtures --check
npm.cmd run check --workspace bearing-core
npm.cmd test --workspace bearing-core
```

Run the exporter without `--check` to regenerate the fixtures and the bundled education catalog. The Node suite runs the Python inputs through TypeScript and compares the results with the checked-in expectations.

The suite covers 8 date cases, 21 extraction cases, 5 full note proposals, 2 cycle cases, and 4 education cases. It also checks saved-event correction behavior. Python still covers API, database, and vault behavior. The fixture suite establishes parity for the cases it exercises. CSV import, transactional storage, and native screen integration are outside this core port.

## Verification

The mobile TypeScript check, 44 core tests, and five portable vault tests passed. Expo exported Android and iOS bundles. Android prebuild generated the SQLCipher setting, disabled OS backup, and produced the release permission overlay. The built APK manifest and native device behavior remain unverified.
