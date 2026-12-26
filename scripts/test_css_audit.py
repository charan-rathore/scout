"""Run with python3 scripts/test_css_audit.py."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


class AuditTest(unittest.TestCase):
    def run_audit(self, pattern):
        return subprocess.run(
            [sys.executable, str(Path(__file__).with_name("css-audit.py")), pattern],
            capture_output=True, text=True,
        )

    def test_missing_files_do_not_look_like_a_clean_audit(self):
        with tempfile.TemporaryDirectory() as folder:
            result = self.run_audit(str(Path(folder) / "*.css"))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("No CSS files", result.stderr)
        self.assertEqual(result.stdout, "")

    def test_unique_sizes_and_radii(self):
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "one.css").write_text(
                "a {font-size: 12px; border-radius: 4px;}\n"
                "b {font-size: 12px; border-radius: 8px;}", encoding="utf-8"
            )
            result = self.run_audit(str(Path(folder) / "*.css"))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertRegex(result.stdout, r"font sizes \(unique\)\s+1\b")
        self.assertRegex(result.stdout, r"radii \(unique\)\s+2\b")


if __name__ == "__main__":
    unittest.main()
