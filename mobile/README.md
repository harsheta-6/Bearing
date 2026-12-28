# Bearing mobile

The Expo app runs the [TypeScript core](../packages/bearing-core/) on the device. You can run it without the Python service. Use fictional data until clinical and security reviews are complete.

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

### iOS

On a Mac with Xcode and Node.js 22.13+, run these commands from the repository root.

```sh
npm ci
npm run ios --workspace bearing-mobile
```

## Automated checks

```sh
npm run check --workspace bearing-mobile
npm test --workspace bearing-mobile
npm run check --workspace bearing-core
npm test --workspace bearing-core
```

The suites cover parsing, saved records, education matching, and backup handling. Follow the [device checklist](../docs/mobile-testing.md) for vault creation, locking, accessibility, and offline use. See the [threat model](../docs/mobile-threat-model.md) for storage and export risks.

## Python reference fixtures

With the Python environment installed, run `.\.venv\Scripts\python.exe -m scripts.export_mobile_fixtures --check` from the repository root in PowerShell. This checks the bundled education catalog and reference cases used to compare the TypeScript and Python implementations. Omit `--check` only when regenerating those files intentionally.
