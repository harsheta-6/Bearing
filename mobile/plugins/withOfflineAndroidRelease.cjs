const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

module.exports = function withOfflineAndroidRelease(config) {
  return withDangerousMod(config, ["android", (mod) => {
    const directory = join(mod.modRequest.platformProjectRoot, "app", "src", "release");
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "AndroidManifest.xml"), `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">
    <uses-permission android:name="android.permission.INTERNET" tools:node="remove" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" tools:node="remove" />
    <application android:usesCleartextTraffic="false" tools:replace="android:usesCleartextTraffic" />
</manifest>
`);
    return mod;
  }]);
};
