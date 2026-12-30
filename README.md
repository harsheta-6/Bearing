# Bearing

An offline period and symptom tracker for Android and iOS, built with React Native and Expo. Records stay in an encrypted SQLCipher vault on your phone. Logging and matching work without an account, server, analytics, or cloud AI.

> **Prototype · Use fictional data only.** Clinical and independent security reviews are pending. Bearing cannot diagnose conditions, screen for emergencies, or advise on medication.

## From a check-in to a reading

| Screen | What you can do |
| --- | --- |
| **Today** | Log bleeding, symptoms, or a check-in. Review dates and entries extracted from notes or pasted CSV before saving. |
| **History** | Edit a day, undo an import, or share a PDF summary. |
| **This week** | Browse Food, Movement, What to watch, and Myths. Open **Why this?** to see which dates and observations prompted a match. |
| **Profile** | Manage optional body measurements, BMI visibility, biometrics, and encrypted backups. |

On-device rules match saved observations to 75 source-linked readings. Unlogged days stay unknown. Meal and movement plans are fictional previews. Source links open in your browser, and exported PDFs are unencrypted.

## Try Bearing in a browser

[**Watch the CSV import walkthrough** (45 seconds, MP4)](docs/csv-walkthrough/Bearing-CSV.mp4) to see how Bearing displays `moderate` as **Medium**, flags an invalid date, and previews both rows after the correction. [Follow along with the sample CSV files and annotated screenshots](docs/csv-walkthrough/README.md).

Install [Node.js 22.13+](https://nodejs.org/), then run these commands in a terminal. If you already have the repository, run just the last command from its root.

```sh
git clone https://github.com/harsheta-6/Bearing.git
cd Bearing
npm run web
```

The browser opens automatically. On Windows, use `npm.cmd run web` if PowerShell blocks npm scripts. Enter a fictional birth month and year, choose **Skip the rest**, then **Create profile**. Save a period start and check **History**. Open **This week** to explore the reading and fictional planner previews.

The preview keeps records in memory until you reload or close the tab. Stop the server with Ctrl+C. For saved profiles use the [local web workspace](docs/bearing-overview.md#web-setup-from-the-repository-root) or the native app. The two browser modes keep separate records.

## Install the native app

Use Node.js 22.13+ and a native development build. Expo Go lacks the required vault modules.

```sh
npm ci
npm run android --workspace bearing-mobile
```

Android requires JDK 17, Android SDK 36, and a running emulator or connected device. On macOS with Xcode, use `npm run ios --workspace bearing-mobile` for iOS.

[Mobile setup and tests](mobile/README.md) · [Web setup](docs/bearing-overview.md#web-setup-from-the-repository-root) · [Architecture](docs/architecture.md) · [Evidence review](docs/wave1-review.md) · [Release checklist](docs/mobile-store-review.md)
