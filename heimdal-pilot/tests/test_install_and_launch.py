"""Install, import, PyInstaller-spec, and launch tests for Heimdal Desktop."""

from __future__ import annotations

import importlib
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


class HeimdalDesktopInstallAndLaunchTests(unittest.TestCase):
    def test_all_package_modules_import(self) -> None:
        for mod in (
            "heimdal_pilot",
            "heimdal_pilot.config",
            "heimdal_pilot.risk_gate",
            "heimdal_pilot.remote_host",
            "heimdal_pilot.pc_executor",
        ):
            with self.subTest(module=mod):
                importlib.import_module(mod)

        for mod in (
            "heimdal_pilot.daemon",
            "heimdal_pilot.desktop_app",
        ):
            with self.subTest(module=mod):
                try:
                    importlib.import_module(mod)
                except ModuleNotFoundError as exc:
                    if exc.name in ("httpx", "websockets"):
                        self.skipTest(
                            f"Runtime dependency '{exc.name}' not installed in test env"
                        )
                    raise

    def test_no_relative_imports_remain_in_package(self) -> None:
        pkg_dir = ROOT / "heimdal_pilot"
        for py_file in pkg_dir.glob("*.py"):
            content = py_file.read_text(encoding="utf-8")
            for idx, line in enumerate(content.splitlines(), start=1):
                stripped = line.lstrip()
                self.assertFalse(
                    stripped.startswith("from ."),
                    f"Relative import found in {py_file.name}:{idx}: {line}",
                )

    def test_pyproject_restricts_package_discovery_for_flat_layout(self) -> None:
        pyproject_text = (ROOT / "pyproject.toml").read_text(encoding="utf-8")
        self.assertIn("[build-system]", pyproject_text)
        self.assertIn("[tool.setuptools.packages.find]", pyproject_text)
        self.assertIn('include = ["heimdal_pilot*"]', pyproject_text)

    def test_pyinstaller_spec_uses_wrapper_and_includes_all_modules(self) -> None:
        spec_text = (ROOT / "HeimdalDesktop.spec").read_text(encoding="utf-8")
        self.assertIn("'launch_desktop.py'", spec_text)
        self.assertNotIn("'heimdal_pilot/desktop_app.py'", spec_text)
        for hidden in (
            "heimdal_pilot.desktop_app",
            "heimdal_pilot.daemon",
            "heimdal_pilot.config",
            "heimdal_pilot.risk_gate",
            "heimdal_pilot.remote_host",
            "heimdal_pilot.pc_executor",
        ):
            self.assertIn(hidden, spec_text)

    def test_desktop_entrypoint_help_launches_without_import_error(self) -> None:
        for cmd in (
            [sys.executable, str(ROOT / "launch_desktop.py"), "--help"],
            [sys.executable, str(ROOT / "heimdal_pilot" / "desktop_app.py"), "--help"],
            [sys.executable, "-m", "heimdal_pilot.desktop_app", "--help"],
            [sys.executable, str(ROOT / "heimdal_pilot" / "daemon.py"), "--help"],
            [sys.executable, "-m", "heimdal_pilot.daemon", "--help"],
        ):
            with self.subTest(cmd=" ".join(cmd)):
                proc = subprocess.run(
                    cmd,
                    cwd=str(ROOT),
                    capture_output=True,
                    text=True,
                    timeout=15,
                )
                combined = proc.stdout + proc.stderr
                if "No module named 'httpx'" in combined or "No module named 'websockets'" in combined:
                    self.skipTest(f"Optional runtime dependency not installed in test env: {combined.strip()}")
                self.assertEqual(proc.returncode, 0, f"Command failed: {combined}")
                self.assertNotIn("attempted relative import", combined)

    def test_pc_executor_safety_and_file_confinement(self) -> None:
        from heimdal_pilot.pc_executor import execute_pc_task, resolve_confined_path
        from heimdal_pilot.risk_gate import classify_desktop_action

        self.assertEqual(classify_desktop_action("run_powershell", {"command": "format c:"})[0], "blocked")
        self.assertEqual(classify_desktop_action("run_shell", {"command": "rm -rf /"})[0], "blocked")
        self.assertEqual(classify_desktop_action("run_shell", {"command": "rm -rf /tmp/test"})[0], "confirm")
        self.assertEqual(classify_desktop_action("list_files", {"folder": "Downloads"})[0], "safe")

        ok_escape, _ = resolve_confined_path("Documents", "../../etc/passwd")
        self.assertFalse(ok_escape)

        denied = execute_pc_task("run_powershell", {"command": "echo hi"}, record_status="auto_executed")
        self.assertFalse(denied.ok)

        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            created = execute_pc_task(
                "create_file",
                {"folder": "Documents", "path": "notes/check.txt", "content": "ok"},
                base_folder_override=base,
            )
            self.assertTrue(created.ok)
            read = execute_pc_task(
                "read_file",
                {"folder": "Documents", "path": "notes/check.txt"},
                base_folder_override=base,
            )
            self.assertTrue(read.ok)
            self.assertEqual(read.message, "ok")


if __name__ == "__main__":
    unittest.main()
