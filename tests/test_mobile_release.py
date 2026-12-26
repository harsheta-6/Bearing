import pytest

from scripts.check_mobile_manifest import verify_manifest


def test_release_manifest_gate_rejects_network_and_unsafe_flags():
    manifest = """
    <manifest xmlns:android="http://schemas.android.com/apk/res/android">
      <application android:allowBackup="false" android:usesCleartextTraffic="false" />
    </manifest>
    """
    verify_manifest(manifest)
    for permission in ["INTERNET", "ACCESS_NETWORK_STATE", "READ_MEDIA_IMAGES"]:
        with pytest.raises(ValueError, match="Forbidden release permissions"):
            verify_manifest(manifest.replace("<application", f'<uses-permission-sdk-23 android:name="android.permission.{permission}" /><application'))
    for attribute, error in [("allowBackup", "backup"), ("usesCleartextTraffic", "Cleartext")]:
        with pytest.raises(ValueError, match=error):
            verify_manifest(manifest.replace(f'{attribute}="false"', f'{attribute}="true"'))
    with pytest.raises(ValueError, match="non-debuggable"):
        verify_manifest(manifest.replace("<application", '<application android:debuggable="true"'))
