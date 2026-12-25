# Bearing mobile

The Expo development-build scaffold lives in `mobile/`. The TypeScript core lives in `packages/bearing-core/` and runs without a backend. The Python app remains the reference for fixture outputs. The core uses the UUID library to reproduce Python cycle identifiers.

The preview uses Bearing’s peach palette and bundled Figtree and Fraunces fonts. It accepts no records. Secure storage, profile setup, and wiring the mobile screens to the core are separate milestones.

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

## Python reference fixtures

```powershell
.\.venv\Scripts\python.exe -m scripts.export_mobile_fixtures --check
npm.cmd run check --workspace bearing-core
npm.cmd test --workspace bearing-core
```

Run the exporter without `--check` to regenerate the fixtures and the bundled education catalog. The Node suite runs the Python inputs through TypeScript and compares the results with the checked-in expectations.

The suite covers 8 date cases, 21 extraction cases, 5 full note proposals, 2 cycle cases, and 4 education cases. It also checks saved-event correction behavior. Python still covers API, database, and vault behavior. The fixture suite establishes parity for the cases it exercises. CSV import, transactional storage, and native screen integration are outside this core port.

## Verification

The core and mobile TypeScript checks pass, along with 44 core tests. An Android Metro smoke bundle imports and exercises the shared core. Native installation and the merged Android release manifest remain unverified.
