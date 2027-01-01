"""Modular OpenUltron-style local PC task executor for Heimdal Pilot."""

from __future__ import annotations

import ipaddress
import os
import platform
import re
import shutil
import subprocess
import threading
import webbrowser
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from heimdal_pilot.remote_host import (
    ALLOWED_KEY_COMBOS,
    capture_screen_frame_sync,
    execute_remote_input_sync,
    has_input_control_deps,
    has_screen_capture_deps,
)
from heimdal_pilot.risk_gate import classify_desktop_action

MAX_OUTPUT_CHARS = 2400
MAX_READ_FILE_BYTES = 128_000
MAX_SHELL_TIMEOUT_SEC = 30

ALLOWED_USER_FOLDER_NAMES = ("Desktop", "Documents", "Downloads", "Pictures")

SAFE_APP_LAUNCH_MAP: dict[str, list[str]] = {
    "notepad": ["notepad.exe"],
    "calculator": ["calc.exe"],
    "calc": ["calc.exe"],
    "explorer": ["explorer.exe"],
    "file explorer": ["explorer.exe"],
    "vscode": ["code"],
    "vs code": ["code"],
    "code": ["code"],
    "terminal": ["wt.exe"],
    "windows terminal": ["wt.exe"],
    "powershell": ["powershell.exe"],
    "chrome": ["cmd", "/c", "start", "", "chrome"],
    "edge": ["cmd", "/c", "start", "", "msedge"],
    "spotify": ["cmd", "/c", "start", "", "spotify:"],
    "settings": ["cmd", "/c", "start", "", "ms-settings:"],
    "task manager": ["taskmgr.exe"],
}

ORGANIZE_BUCKETS: dict[str, set[str]] = {
    "Images": {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp"},
    "Documents": {".pdf", ".doc", ".docx", ".txt", ".md", ".csv", ".xlsx", ".pptx"},
    "Audio": {".mp3", ".wav", ".flac", ".m4a", ".ogg"},
    "Video": {".mp4", ".mkv", ".mov", ".avi", ".webm"},
    "Archives": {".zip", ".rar", ".7z", ".tar", ".gz"},
    "Code": {".py", ".ts", ".tsx", ".js", ".json", ".html", ".css", ".yml", ".yaml"},
    "Installers": {".exe", ".msi", ".msix", ".dmg"},
}


@dataclass
class TaskExecutionResult:
    ok: bool
    message: str
    screenshot_data_url: str | None = None


_active_procs_lock = threading.Lock()
_active_procs: set[subprocess.Popen[str]] = set()
_browser_state: dict[str, Any] = {"playwright": None, "browser": None, "page": None}


def abort_active_tasks() -> int:
    """Terminate any running subprocesses spawned by Heimdal Pilot."""
    stopped = 0
    with _active_procs_lock:
        for proc in list(_active_procs):
            try:
                proc.terminate()
                stopped += 1
            except OSError:
                pass
        _active_procs.clear()
    return stopped


def has_ui_automation_deps() -> bool:
    try:
        import pywinauto  # noqa: F401 # type: ignore[import-not-found]
        return True
    except ImportError:
        return False


def has_browser_automation_deps() -> bool:
    try:
        import playwright  # noqa: F401 # type: ignore[import-not-found]
        return True
    except ImportError:
        return False


def detect_pc_capabilities() -> dict[str, bool]:
    return {
        "apps": True,
        "browser": True,
        "vision": has_screen_capture_deps(),
        "wakeWord": True,
        "voiceId": True,
        "ollama": True,
        "remoteScreen": has_screen_capture_deps(),
        "remoteControl": has_input_control_deps(),
        "files": True,
        "shell": True,
        "uiAutomation": has_ui_automation_deps(),
    }


def _validate_public_http_url(raw_url: str) -> tuple[bool, str]:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False, "Blocked URL: only http:// and https:// links are allowed."
    host = (parsed.hostname or "").strip().lower()
    if not host:
        return False, "Blocked URL: missing hostname."
    if host in ("localhost", "127.0.0.1", "::1", "0.0.0.0"):
        return False, "Blocked URL: loopback addresses are not permitted."
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_link_local or ip.is_loopback or ip.is_multicast or ip.is_reserved:
            return False, "Blocked URL: internal or metadata IP addresses are not permitted."
    except ValueError:
        pass
    return True, parsed.geturl()


def resolve_confined_path(
    folder: str,
    rel_path: str = "",
    base_override: Path | None = None,
) -> tuple[bool, Path | str]:
    """Confine file access strictly inside allowed user folders using resolved path containment."""
    folder_clean = (folder or "Documents").strip()
    if base_override is not None:
        base_dir = base_override.resolve()
    else:
        matched = next((n for n in ALLOWED_USER_FOLDER_NAMES if n.lower() == folder_clean.lower()), None)
        if not matched:
            return False, f"Folder '{folder_clean}' is outside allowed folders ({', '.join(ALLOWED_USER_FOLDER_NAMES)})."
        base_dir = (Path.home() / matched).resolve()

    raw_rel = (rel_path or "").strip()
    if raw_rel.startswith("/") or raw_rel.startswith("\\") or re.match(r"^[a-zA-Z]:", raw_rel):
        return False, "Absolute paths are blocked; pass a relative path inside the selected user folder."

    target = (base_dir / raw_rel).resolve() if raw_rel else base_dir
    if target != base_dir and base_dir not in target.parents:
        return False, "Blocked path traversal attempt outside allowed user folder."
    return True, target


def _handle_files(tool_name: str, args: dict[str, Any], base_override: Path | None = None) -> TaskExecutionResult:
    folder = str(args.get("folder") or "Documents")

    if tool_name == "list_files":
        ok, resolved = resolve_confined_path(folder, str(args.get("subpath") or ""), base_override)
        if not ok or not isinstance(resolved, Path):
            return TaskExecutionResult(False, str(resolved))
        if not resolved.exists() or not resolved.is_dir():
            return TaskExecutionResult(False, f"Folder not found: {resolved.name}")
        entries = sorted(resolved.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))[:60]
        if not entries:
            return TaskExecutionResult(True, f"{resolved.name}/ is empty.")
        lines = [f"{'[DIR] ' if p.is_dir() else ''}{p.name}" for p in entries]
        return TaskExecutionResult(True, f"{resolved.name}/ ({len(entries)} shown):\n" + "\n".join(lines))

    if tool_name == "search_files":
        query = str(args.get("query") or "").strip().lower()
        if not query:
            return TaskExecutionResult(False, "Missing search query.")
        ok, resolved = resolve_confined_path(folder, "", base_override)
        if not ok or not isinstance(resolved, Path):
            return TaskExecutionResult(False, str(resolved))
        if not resolved.exists():
            return TaskExecutionResult(False, f"Folder not found: {resolved.name}")
        matches: list[str] = []
        for root, dirs, files in os.walk(resolved):
            dirs[:] = [d for d in dirs if not d.startswith(".")][:30]
            for f in files:
                if query in f.lower():
                    rel = Path(root, f).resolve().relative_to(resolved)
                    matches.append(str(rel))
                    if len(matches) >= 40:
                        break
            if len(matches) >= 40:
                break
        if not matches:
            return TaskExecutionResult(True, f"No files matching '{query}' in {resolved.name}/.")
        return TaskExecutionResult(True, f"Found {len(matches)} match(es) in {resolved.name}/:\n" + "\n".join(matches))

    if tool_name == "read_file":
        rel = str(args.get("path") or "").strip()
        if not rel:
            return TaskExecutionResult(False, "Missing relative file path.")
        ok, resolved = resolve_confined_path(folder, rel, base_override)
        if not ok or not isinstance(resolved, Path):
            return TaskExecutionResult(False, str(resolved))
        if not resolved.exists() or not resolved.is_file():
            return TaskExecutionResult(False, f"File not found: {rel}")
        raw = resolved.read_bytes()[:MAX_READ_FILE_BYTES]
        text = raw.decode("utf-8", errors="replace")
        return TaskExecutionResult(True, text[:MAX_OUTPUT_CHARS])

    if tool_name == "create_file":
        rel = str(args.get("path") or "").strip()
        content = str(args.get("content") or "")
        if not rel:
            return TaskExecutionResult(False, "Missing relative file path.")
        ok, resolved = resolve_confined_path(folder, rel, base_override)
        if not ok or not isinstance(resolved, Path):
            return TaskExecutionResult(False, str(resolved))
        if resolved.exists():
            return TaskExecutionResult(False, f"Refused overwrite: '{rel}' already exists. Use overwrite_file with approval.")
        resolved.parent.mkdir(parents=True, exist_ok=True)
        resolved.write_text(content, encoding="utf-8")
        return TaskExecutionResult(True, f"Created {resolved.name} ({len(content)} chars).")

    if tool_name == "overwrite_file":
        rel = str(args.get("path") or "").strip()
        content = str(args.get("content") or "")
        ok, resolved = resolve_confined_path(folder, rel, base_override)
        if not ok or not isinstance(resolved, Path):
            return TaskExecutionResult(False, str(resolved))
        resolved.parent.mkdir(parents=True, exist_ok=True)
        resolved.write_text(content, encoding="utf-8")
        return TaskExecutionResult(True, f"Updated {resolved.name} ({len(content)} chars).")

    if tool_name == "move_file":
        src_rel = str(args.get("sourcePath") or "").strip()
        dst_rel = str(args.get("targetPath") or "").strip()
        if not src_rel or not dst_rel:
            return TaskExecutionResult(False, "Missing sourcePath or targetPath.")
        ok1, src = resolve_confined_path(folder, src_rel, base_override)
        ok2, dst = resolve_confined_path(folder, dst_rel, base_override)
        if not ok1 or not isinstance(src, Path):
            return TaskExecutionResult(False, str(src))
        if not ok2 or not isinstance(dst, Path):
            return TaskExecutionResult(False, str(dst))
        if not src.exists():
            return TaskExecutionResult(False, f"Source not found: {src_rel}")
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(src), str(dst))
        return TaskExecutionResult(True, f"Moved '{src_rel}' -> '{dst_rel}'.")

    if tool_name == "delete_file":
        rel = str(args.get("path") or "").strip()
        if not rel:
            return TaskExecutionResult(False, "Missing relative file path.")
        ok, resolved = resolve_confined_path(folder, rel, base_override)
        if not ok or not isinstance(resolved, Path):
            return TaskExecutionResult(False, str(resolved))
        if not resolved.exists() or not resolved.is_file():
            return TaskExecutionResult(False, f"File not found: {rel}")
        resolved.unlink()
        return TaskExecutionResult(True, f"Deleted file '{rel}'.")

    if tool_name == "organize_files":
        ok, resolved = resolve_confined_path(folder, "", base_override)
        if not ok or not isinstance(resolved, Path):
            return TaskExecutionResult(False, str(resolved))
        if not resolved.exists() or not resolved.is_dir():
            return TaskExecutionResult(False, f"Folder not found: {resolved.name}")
        moved = 0
        for item in resolved.iterdir():
            if not item.is_file() or item.name.startswith("."):
                continue
            ext = item.suffix.lower()
            bucket = next((name for name, exts in ORGANIZE_BUCKETS.items() if ext in exts), None)
            if not bucket:
                continue
            dest_dir = resolved / bucket
            dest_dir.mkdir(exist_ok=True)
            dest = dest_dir / item.name
            if not dest.exists():
                shutil.move(str(item), str(dest))
                moved += 1
        return TaskExecutionResult(True, f"Organized {moved} file(s) into typed subfolders inside {resolved.name}/.")

    return TaskExecutionResult(False, f"Unsupported file tool: {tool_name}")


def _handle_shell(tool_name: str, args: dict[str, Any]) -> TaskExecutionResult:
    command = str(args.get("command") or args.get("script") or "").strip()
    if not command:
        return TaskExecutionResult(False, "Missing command.")
    try:
        timeout_sec = max(1, min(MAX_SHELL_TIMEOUT_SEC, int(args.get("timeoutSec") or 15)))
    except (TypeError, ValueError):
        timeout_sec = 15

    if tool_name == "run_powershell" and platform.system().lower() == "windows":
        cmd = ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", command]
    elif platform.system().lower() == "windows":
        cmd = ["cmd.exe", "/c", command]
    else:
        cmd = ["/bin/sh", "-c", command]

    try:
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            shell=False,
        )
        with _active_procs_lock:
            _active_procs.add(proc)
        try:
            stdout, stderr = proc.communicate(timeout=timeout_sec)
        finally:
            with _active_procs_lock:
                _active_procs.discard(proc)
        combined = "\n".join(part.strip() for part in (stdout, stderr) if part and part.strip())
        if not combined:
            combined = f"Command exited with code {proc.returncode}."
        return TaskExecutionResult(proc.returncode == 0, combined[:MAX_OUTPUT_CHARS])
    except subprocess.TimeoutExpired:
        proc.kill()
        return TaskExecutionResult(False, f"Command timed out after {timeout_sec}s.")
    except OSError as exc:
        return TaskExecutionResult(False, f"Failed to execute command: {exc}")


def _handle_vision_and_gui(tool_name: str, args: dict[str, Any]) -> TaskExecutionResult:
    if tool_name in ("read_screen", "screenshot_read"):
        quality = str(args.get("quality") or "eco")
        frame = capture_screen_frame_sync(quality)
        if not frame:
            return TaskExecutionResult(
                True,
                f"Reached {platform.node()}. Install optional screen deps (mss + pillow) for live screenshot previews.",
            )
        data_url, w, h = frame
        active_title = _get_active_window_title()
        return TaskExecutionResult(
            True,
            f"Captured {w}x{h} screen preview on {platform.node()} (active window: {active_title}).",
            screenshot_data_url=data_url,
        )

    if tool_name == "inspect_ui":
        max_items = max(5, min(80, int(args.get("maxItems") or 40)))
        if platform.system().lower() != "windows":
            return TaskExecutionResult(True, f"UI Automation tree inspection runs on Windows 10/11 (current OS: {platform.system()}).")
        try:
            from pywinauto import Desktop  # type: ignore[import-not-found]

            win = Desktop(backend="uia").top_window()
            items: list[str] = [f"Window: {win.window_text()}"]
            for ctrl in win.descendants()[:max_items]:
                name = (ctrl.window_text() or "").strip()
                ctype = ctrl.friendly_class_name()
                if name:
                    items.append(f"- [{ctype}] {name[:80]}")
            return TaskExecutionResult(True, "\n".join(items)[:MAX_OUTPUT_CHARS])
        except ImportError:
            return TaskExecutionResult(True, f"Active window: {_get_active_window_title()}. Install optional package 'pywinauto' for full UI control trees.")
        except Exception as exc:
            return TaskExecutionResult(False, f"UI inspection failed: {exc}")

    if tool_name == "mouse_move":
        ok = execute_remote_input_sync({"kind": "move", "x": args.get("x", 0.5), "y": args.get("y", 0.5)})
        return TaskExecutionResult(ok, "Moved cursor." if ok else "Input control unavailable (install pyautogui).")

    if tool_name == "mouse_click":
        btn = str(args.get("button") or "left").lower()
        kind = "dblclick" if btn == "double" else "click"
        ok = execute_remote_input_sync({"kind": kind, "x": args.get("x", 0.5), "y": args.get("y", 0.5), "button": "left" if btn == "double" else btn})
        return TaskExecutionResult(ok, f"Clicked ({args.get('x', 0.5)}, {args.get('y', 0.5)})." if ok else "Input control unavailable (install pyautogui).")

    if tool_name == "type_text":
        text = str(args.get("text") or "")[:400]
        if not text:
            return TaskExecutionResult(False, "Missing text to type.")
        ok = execute_remote_input_sync({"kind": "text", "text": text})
        return TaskExecutionResult(ok, f"Typed {len(text)} character(s)." if ok else "Input control unavailable (install pyautogui).")

    if tool_name == "press_key_combo":
        combo = str(args.get("combo") or "enter").lower()
        if combo not in ALLOWED_KEY_COMBOS:
            return TaskExecutionResult(False, f"Key combo '{combo}' is not in the allowlist.")
        ok = execute_remote_input_sync({"kind": "key", "combo": combo})
        return TaskExecutionResult(ok, f"Pressed '{combo}'." if ok else "Input control unavailable (install pyautogui).")

    if tool_name == "scroll_screen":
        direction = str(args.get("direction") or "down").lower()
        steps = max(1, min(20, int(args.get("amount") or 5)))
        dy = -steps * 120 if direction == "down" else steps * 120
        ok = execute_remote_input_sync({"kind": "scroll", "dy": dy})
        return TaskExecutionResult(ok, f"Scrolled {direction}." if ok else "Input control unavailable (install pyautogui).")

    return TaskExecutionResult(False, f"Unsupported vision/GUI tool: {tool_name}")


def _get_active_window_title() -> str:
    if platform.system().lower() == "windows":
        try:
            import ctypes

            hwnd = ctypes.windll.user32.GetForegroundWindow()
            length = ctypes.windll.user32.GetWindowTextLengthW(hwnd)
            buf = ctypes.create_unicode_buffer(length + 1)
            ctypes.windll.user32.GetWindowTextW(hwnd, buf, length + 1)
            return buf.value or "Unknown Window"
        except Exception:
            pass
    return "Desktop"


def _handle_apps_windows_media(tool_name: str, args: dict[str, Any]) -> TaskExecutionResult:
    if tool_name == "get_system_info":
        arch = platform.machine() or "unknown"
        extra = ""
        try:
            import psutil  # type: ignore[import-not-found]

            mem = psutil.virtual_memory()
            disk = shutil.disk_usage(Path.home().anchor or "/")
            extra = (
                f" | CPU {psutil.cpu_percent(interval=0.1):.0f}% | "
                f"RAM {mem.percent:.0f}% used | Disk free {round(disk.free / (1024**3))} GB"
            )
        except ImportError:
            pass
        return TaskExecutionResult(True, f"{platform.system()} {platform.release()} ({platform.node()}, {arch}){extra}")

    if tool_name == "get_battery_status":
        try:
            import psutil  # type: ignore[import-not-found]

            battery = psutil.sensors_battery()
            if battery is None:
                return TaskExecutionResult(True, f"{platform.node()} reports AC / desktop power (no battery detected).")
            plugged = "AC plugged in" if battery.power_plugged else "on battery"
            return TaskExecutionResult(True, f"Battery {round(battery.percent)}% ({plugged}).")
        except ImportError:
            return TaskExecutionResult(True, "Battery readout unavailable (install optional package: psutil).")

    if tool_name == "open_app":
        target = str(args.get("app") or args.get("prompt") or "").strip()
        if not target:
            return TaskExecutionResult(False, "Missing app name.")
        if platform.system().lower() == "windows":
            low = target.lower()
            for key, cmd in SAFE_APP_LAUNCH_MAP.items():
                if key in low:
                    try:
                        subprocess.Popen(cmd, shell=False)
                        return TaskExecutionResult(True, f"Opened {key} on {platform.node()}.")
                    except OSError as exc:
                        return TaskExecutionResult(False, f"Could not open {key}: {exc}")
            return TaskExecutionResult(False, f"App '{target}' is not in the safe launch allowlist.")
        return TaskExecutionResult(True, f"Acknowledged app request '{target}' on {platform.system()}.")

    if tool_name == "list_windows":
        if platform.system().lower() != "windows":
            return TaskExecutionResult(True, f"Window enumeration requires Windows (current OS: {platform.system()}).")
        try:
            import ctypes

            titles: list[str] = []
            EnumWindows = ctypes.windll.user32.EnumWindows
            EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
            IsWindowVisible = ctypes.windll.user32.IsWindowVisible
            GetWindowTextLengthW = ctypes.windll.user32.GetWindowTextLengthW
            GetWindowTextW = ctypes.windll.user32.GetWindowTextW

            def _cb(hwnd: int, _lparam: int) -> bool:
                if IsWindowVisible(hwnd):
                    length = GetWindowTextLengthW(hwnd)
                    if length > 0:
                        buf = ctypes.create_unicode_buffer(length + 1)
                        GetWindowTextW(hwnd, buf, length + 1)
                        title = buf.value.strip()
                        if title:
                            titles.append(title)
                return True

            EnumWindows(EnumWindowsProc(_cb), 0)
            return TaskExecutionResult(True, "Open windows:\n" + "\n".join(titles[:40]) if titles else "No visible windows found.")
        except Exception as exc:
            return TaskExecutionResult(False, f"Could not list windows: {exc}")

    if tool_name == "focus_window":
        query = str(args.get("title") or "").strip().lower()
        if not query:
            return TaskExecutionResult(False, "Missing window title match.")
        if platform.system().lower() != "windows":
            return TaskExecutionResult(True, f"Focus window '{query}' acknowledged on {platform.system()}.")
        try:
            from pywinauto import Desktop  # type: ignore[import-not-found]

            for win in Desktop(backend="uia").windows():
                title = (win.window_text() or "").strip()
                if query in title.lower():
                    win.set_focus()
                    return TaskExecutionResult(True, f"Focused '{title}'.")
            return TaskExecutionResult(False, f"No open window matched '{query}'.")
        except ImportError:
            return TaskExecutionResult(False, "Window focusing requires optional package 'pywinauto'.")
        except Exception as exc:
            return TaskExecutionResult(False, f"Could not focus window: {exc}")

    if tool_name == "copy_to_clipboard":
        text = str(args.get("text") or "")
        if platform.system().lower() == "windows":
            proc = subprocess.Popen(["clip.exe"], stdin=subprocess.PIPE, shell=False)
            proc.communicate(input=text.encode("utf-16le"), timeout=5)
            return TaskExecutionResult(True, f"Copied {len(text)} character(s) to clipboard.")
        return TaskExecutionResult(True, f"Clipboard copy acknowledged ({len(text)} chars).")

    if tool_name == "read_clipboard":
        if platform.system().lower() == "windows":
            try:
                out = subprocess.check_output(
                    ["powershell.exe", "-NoProfile", "-Command", "Get-Clipboard"],
                    text=True,
                    timeout=5,
                )
                return TaskExecutionResult(True, (out or "(clipboard empty)")[:MAX_OUTPUT_CHARS])
            except Exception as exc:
                return TaskExecutionResult(False, f"Could not read clipboard: {exc}")
        return TaskExecutionResult(True, "Clipboard read requires Windows companion host.")

    if tool_name == "media_control":
        cmd = str(args.get("command") or "play_pause").lower()
        key_map = {
            "play_pause": "playpause",
            "next": "nexttrack",
            "previous": "prevtrack",
            "stop": "stop",
        }
        try:
            import pyautogui  # type: ignore[import-not-found]

            pyautogui.press(key_map.get(cmd, "playpause"))
            return TaskExecutionResult(True, f"Sent media command '{cmd}'.")
        except ImportError:
            return TaskExecutionResult(False, "Media control requires optional package 'pyautogui'.")

    if tool_name == "set_volume":
        try:
            import pyautogui  # type: ignore[import-not-found]

            if args.get("mute"):
                pyautogui.press("volumemute")
                return TaskExecutionResult(True, "Toggled system mute.")
            level = max(0, min(100, int(args.get("level") if args.get("level") is not None else 50)))
            if platform.system().lower() == "windows":
                try:
                    from ctypes import cast, POINTER
                    from comtypes import CLSCTX_ALL  # type: ignore[import-not-found]
                    from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume  # type: ignore[import-not-found]

                    devices = AudioUtilities.GetSpeakers()
                    interface = devices.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
                    volume = cast(interface, POINTER(IAudioEndpointVolume))
                    volume.SetMasterVolumeLevelScalar(level / 100.0, None)
                    return TaskExecutionResult(True, f"Set system volume to {level}%.")
                except ImportError:
                    pass
            return TaskExecutionResult(True, f"Volume target {level}% acknowledged (install optional 'pycaw' for exact percentage).")
        except ImportError:
            return TaskExecutionResult(False, "Volume control requires optional package 'pyautogui' or 'pycaw'.")

    if tool_name == "lock_pc" and platform.system().lower() == "windows":
        subprocess.Popen(["rundll32.exe", "user32.dll,LockWorkStation"], shell=False)
        return TaskExecutionResult(True, "Locked Windows workstation.")

    if tool_name == "restart_pc" and platform.system().lower() == "windows":
        subprocess.Popen(["shutdown", "/r", "/t", "10"], shell=False)
        return TaskExecutionResult(True, "Restart scheduled in 10 seconds.")

    if tool_name == "shutdown_pc" and platform.system().lower() == "windows":
        subprocess.Popen(["shutdown", "/s", "/t", "10"], shell=False)
        return TaskExecutionResult(True, "Shutdown scheduled in 10 seconds.")

    if tool_name == "kill_process":
        name = str(args.get("name") or "").strip()
        if not name or not re.match(r"^[a-zA-Z0-9._-]{1,64}$", name):
            return TaskExecutionResult(False, "Invalid process name.")
        if platform.system().lower() == "windows":
            proc = subprocess.run(["taskkill", "/IM", name, "/F"], capture_output=True, text=True, shell=False, timeout=10)
            msg = (proc.stdout or proc.stderr or f"Exit {proc.returncode}").strip()
            return TaskExecutionResult(proc.returncode == 0, msg[:MAX_OUTPUT_CHARS])
        return TaskExecutionResult(True, f"Close process '{name}' acknowledged on {platform.system()}.")

    return TaskExecutionResult(False, f"Unsupported app/system tool: {tool_name}")


def _handle_browser(tool_name: str, args: dict[str, Any]) -> TaskExecutionResult:
    raw_url = str(args.get("url") or "").strip()

    if tool_name == "open_url_safe":
        ok, clean = _validate_public_http_url(raw_url)
        if not ok:
            return TaskExecutionResult(False, clean)
        webbrowser.open(clean, new=2)
        return TaskExecutionResult(True, f"Opened {urlparse(clean).netloc} in default browser.")

    if tool_name == "browser_open":
        ok, clean = _validate_public_http_url(raw_url)
        if not ok:
            return TaskExecutionResult(False, clean)
        try:
            page = _ensure_playwright_page()
            page.goto(clean, wait_until="domcontentloaded", timeout=15_000)
            return TaskExecutionResult(True, f"Navigated to {page.title() or clean}.")
        except ImportError:
            webbrowser.open(clean, new=2)
            return TaskExecutionResult(True, f"Opened {urlparse(clean).netloc} in default browser (install 'playwright' for full DOM automation).")
        except Exception as exc:
            return TaskExecutionResult(False, f"Browser navigation failed: {exc}")

    if tool_name == "browser_read_page":
        if raw_url:
            ok, clean = _validate_public_http_url(raw_url)
            if not ok:
                return TaskExecutionResult(False, clean)
        else:
            clean = ""
        try:
            page = _ensure_playwright_page()
            if clean:
                page.goto(clean, wait_until="domcontentloaded", timeout=15_000)
            text = page.inner_text("body")
            return TaskExecutionResult(True, (text or "(empty page)")[:MAX_OUTPUT_CHARS])
        except ImportError:
            if not clean:
                return TaskExecutionResult(False, "Provide a URL or install optional package 'playwright' to read the active tab.")
            try:
                import httpx

                resp = httpx.get(clean, timeout=10.0, follow_redirects=False)
                stripped = re.sub(r"<[^>]+>", " ", resp.text)
                collapsed = re.sub(r"\s+", " ", stripped).strip()
                return TaskExecutionResult(True, collapsed[:MAX_OUTPUT_CHARS])
            except Exception as exc:
                return TaskExecutionResult(False, f"Could not fetch webpage text: {exc}")
        except Exception as exc:
            return TaskExecutionResult(False, f"Could not read page: {exc}")

    if tool_name == "browser_click":
        selector = str(args.get("selector") or "").strip()
        if not selector:
            return TaskExecutionResult(False, "Missing selector.")
        try:
            page = _ensure_playwright_page()
            page.locator(selector).first.click(timeout=8_000)
            return TaskExecutionResult(True, f"Clicked '{selector}'.")
        except ImportError:
            return TaskExecutionResult(False, "Browser click requires optional package 'playwright'.")
        except Exception as exc:
            return TaskExecutionResult(False, f"Could not click '{selector}': {exc}")

    if tool_name == "browser_fill":
        selector = str(args.get("selector") or "").strip()
        value = str(args.get("value") or "")
        if not selector:
            return TaskExecutionResult(False, "Missing field selector.")
        try:
            page = _ensure_playwright_page()
            page.locator(selector).first.fill(value, timeout=8_000)
            return TaskExecutionResult(True, f"Filled '{selector}'.")
        except ImportError:
            return TaskExecutionResult(False, "Browser fill requires optional package 'playwright'.")
        except Exception as exc:
            return TaskExecutionResult(False, f"Could not fill '{selector}': {exc}")

    if tool_name == "submit_form":
        selector = str(args.get("selector") or 'button[type="submit"], input[type="submit"]').strip()
        try:
            page = _ensure_playwright_page()
            page.locator(selector).first.click(timeout=8_000)
            return TaskExecutionResult(True, f"Submitted form via '{selector}'.")
        except ImportError:
            return TaskExecutionResult(False, "Form submission requires optional package 'playwright'.")
        except Exception as exc:
            return TaskExecutionResult(False, f"Could not submit form: {exc}")

    return TaskExecutionResult(False, f"Unsupported browser tool: {tool_name}")


def _ensure_playwright_page() -> Any:
    if _browser_state["page"] is not None:
        return _browser_state["page"]
    from playwright.sync_api import sync_playwright  # type: ignore[import-not-found]

    pw = sync_playwright().start()
    browser = pw.chromium.launch(headless=False)
    page = browser.new_page()
    _browser_state["playwright"] = pw
    _browser_state["browser"] = browser
    _browser_state["page"] = page
    return page


def execute_pc_task(
    tool_name: str,
    args: dict[str, Any] | None = None,
    *,
    record_status: str = "auto_executed",
    base_folder_override: Path | None = None,
) -> TaskExecutionResult:
    """Enforce local risk gate and dispatch typed PC task to its modular executor."""
    safe_args = args if isinstance(args, dict) else {}
    name = (tool_name or "").strip().lower()
    risk, reason = classify_desktop_action(name, safe_args)

    if risk == "blocked":
        return TaskExecutionResult(False, reason)

    if risk == "confirm" and record_status != "approved":
        return TaskExecutionResult(
            False,
            f"Refused unapproved risky action '{name}'. Explicit human approval is required.",
        )

    if name in ("list_files", "search_files", "read_file", "create_file", "overwrite_file", "move_file", "delete_file", "organize_files"):
        return _handle_files(name, safe_args, base_folder_override)

    if name in ("run_shell", "run_powershell", "execute_script"):
        return _handle_shell(name, safe_args)

    if name in ("read_screen", "screenshot_read", "inspect_ui", "mouse_move", "mouse_click", "type_text", "press_key_combo", "scroll_screen"):
        return _handle_vision_and_gui(name, safe_args)

    if name in ("open_url_safe", "browser_open", "browser_read_page", "browser_click", "browser_fill", "submit_form"):
        return _handle_browser(name, safe_args)

    return _handle_apps_windows_media(name, safe_args)
