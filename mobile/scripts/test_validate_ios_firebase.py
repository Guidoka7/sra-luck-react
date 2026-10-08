"""Testes independentes de Firebase, Xcode, APNs e de chaves reais."""
import plistlib
import tempfile
import unittest
from pathlib import Path

from validate_ios_firebase import validate_plist, FirebaseIOSConfigError

GOOD = {
    "BUNDLE_ID": "br.com.sraluck.app",
    "PROJECT_ID": "sra-luck",
    "GCM_SENDER_ID": "855798939920",
    "GOOGLE_APP_ID": "1:855798939920:ios:EXEMPLO_TESTE",
    "API_KEY": "EXEMPLO_PUBLICO_TESTE",
    "IS_GCM_ENABLED": True,
}

class TestFirebaseIOSConfig(unittest.TestCase):
    def verify(self, values):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "GoogleService-Info.plist"
            path.write_bytes(plistlib.dumps(values))
            return validate_plist(path)

    def test_expected_firebase_ios_registration(self):
        self.assertEqual(self.verify(GOOD)["BUNDLE_ID"], "br.com.sraluck.app")

    def test_rejects_mismatched_iphone123_registration(self):
        with self.assertRaisesRegex(FirebaseIOSConfigError, "BUNDLE_ID incompatível"):
            self.verify({**GOOD, "BUNDLE_ID": "iphone123"})

    def test_rejects_wrong_project(self):
        with self.assertRaisesRegex(FirebaseIOSConfigError, "outro projeto"):
            self.verify({**GOOD, "PROJECT_ID": "outro-projeto"})

    def test_rejects_android_app_id(self):
        with self.assertRaisesRegex(FirebaseIOSConfigError, "GOOGLE_APP_ID"):
            self.verify({**GOOD, "GOOGLE_APP_ID": "1:855798939920:android:exemplo"})

    def test_rejects_disabled_cloud_messaging(self):
        with self.assertRaisesRegex(FirebaseIOSConfigError, "desativado"):
            self.verify({**GOOD, "IS_GCM_ENABLED": False})

    def test_rejects_corrupt_plist(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "GoogleService-Info.plist"
            path.write_text("not-a-plist", encoding="utf-8")
            with self.assertRaises(FirebaseIOSConfigError):
                validate_plist(path)

if __name__ == "__main__":
    unittest.main()
