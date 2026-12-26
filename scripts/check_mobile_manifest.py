"""Check Android release XML from apkanalyzer manifest print."""

import argparse
from pathlib import Path
import xml.etree.ElementTree as ET

ANDROID = "{http://schemas.android.com/apk/res/android}"
FORBIDDEN = {
    "INTERNET", "ACCESS_NETWORK_STATE", "READ_EXTERNAL_STORAGE", "WRITE_EXTERNAL_STORAGE",
    "READ_MEDIA_IMAGES", "READ_MEDIA_VIDEO", "CAMERA", "RECORD_AUDIO", "ACCESS_FINE_LOCATION",
    "ACCESS_COARSE_LOCATION", "READ_CONTACTS",
}


def verify_manifest(xml: str):
    root = ET.fromstring(xml)
    if root.tag != "manifest":
        raise ValueError("Expected a merged Android manifest.")
    permissions = {
        element.get(ANDROID + "name")
        for element in root
        if element.tag.startswith("uses-permission")
    }
    denied = permissions & {"android.permission." + name for name in FORBIDDEN}
    if denied:
        raise ValueError("Forbidden release permissions: " + ", ".join(sorted(denied)))
    app = root.find("application")
    if app is None or app.get(ANDROID + "allowBackup") != "false":
        raise ValueError("Release backup must be disabled.")
    if app.get(ANDROID + "usesCleartextTraffic") != "false":
        raise ValueError("Cleartext traffic must be disabled.")
    if app.get(ANDROID + "debuggable", "false") != "false":
        raise ValueError("The release must be non-debuggable.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    verify_manifest(args.manifest.read_text(encoding="utf-8-sig"))
    print("Android release manifest passed permission, backup, and debug checks.")
