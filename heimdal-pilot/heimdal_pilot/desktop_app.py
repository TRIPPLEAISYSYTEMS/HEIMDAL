"""Native Windows Desktop Companion App for HEIMDAL.

Embeds the unified HEIMDAL web workspace inside Microsoft Edge WebView2 (via pywebview)
while running the local Heimdal Pilot outbound WebSocket daemon in a background thread.
Accompanies the Android APK with zero duplicated UI code.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import platform
import sys
import threading
import webbrowser
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

if __package__ in (None, ""):
    _pkg_root = str(Path(__file__).resolve().parent.parent)
    if _pkg_root not in sys.path:
        sys.path.insert(0, _pkg_root)

from heimdal_pilot.config import APP_NAME, APP_VERSION, HeimdalPilotConfig
from heimdal_pilot.daemon import claim_pairing_code, load_saved_token, run_daemon

DEFAULT_DESKTOP_URL = os.getenv(
    "HEIMDAL_APP_URL",
    "https://trippleaisysytems.github.io/HEIMDAL/",
)
DEFAULT_SERVER_URL = os.getenv("HEIMDAL_SERVER_URL", "http://localhost:3000")


def _is_safe_http_url(raw_url: str) -> bool:
    try:
        parsed = urlparse(raw_url.strip())
        return parsed.scheme in ("http", "https") and bool(parsed.netloc)
    except Exception:
        return False


class _DaemonController:
    """Manages the local Heimdal Pilot WebSocket daemon on a background thread."""

    def __init__(self, cfg: HeimdalPilotConfig) -> None:
        self.cfg = cfg
        self.connected = False
        self.stop_requested = False
        self._thread: threading.Thread | None = None
        self._lock = threading.Lock()

    def is_paired(self) -> bool:
        return bool(self.cfg.device_token or load_saved_token(self.cfg.token_store_path))

    def start(self) -> None:
        with self._lock:
            token = load_saved_token(self.cfg.token_store_path) or self.cfg.device_token
            if not token:
                return
            self.cfg.device_token = token
            if self._thread and self._thread.is_alive():
                return
            self.stop_requested = False

            def _runner() -> None:
                self.connected = True
                try:
                    asyncio.run(run_daemon(self.cfg))
                finally:
                    self.connected = False

            self._thread = threading.Thread(
                target=_runner,
                name="heimdal-pilot-daemon",
                daemon=True,
            )
            self._thread.start()

    def pair_and_start(self, code: str) -> tuple[bool, str]:
        clean = code.strip()
        if not clean:
            return False, "Pairing code is required."
        try:
            token = asyncio.run(claim_pairing_code(self.cfg, clean))
            self.cfg.device_token = token
            self.start()
            return True, ""
        except Exception as exc:
            return False, str(exc)[:240]

    def emergency_stop(self) -> None:
        self.stop_requested = True


class HeimdalDesktopApi:
    """JS-to-Python bridge exposed on window.pywebview.api / window.HeimdalDesktop."""

    def __init__(self, daemon: _DaemonController) -> None:
        self._daemon = daemon
        self._window: Any = None
        self._orb_mode = False

    def attach_window(self, window: Any) -> None:
        self._window = window

    def getPlatform(self) -> str:
        return "windows" if platform.system().lower() == "windows" else platform.system().lower()

    def getAppVersion(self) -> str:
        return APP_VERSION

    def getDaemonStatus(self) -> dict[str, Any]:
        return {
            "paired": self._daemon.is_paired(),
            "connected": self._daemon.connected,
            "deviceName": self._daemon.cfg.device_name,
        }

    def pairWithCode(self, code: str) -> dict[str, Any]:
        ok, err = self._daemon.pair_and_start(str(code))
        return {"ok": ok, **({"error": err} if err else {})}

    def setOrbMode(self, enabled: bool) -> None:
        self._orb_mode = bool(enabled)
        if self._window is not None:
            try:
                self._window.on_top = self._orb_mode
            except Exception:
                pass

    def emergencyStop(self) -> None:
        self._daemon.emergency_stop()

    def openExternalUrl(self, url: str) -> bool:
        if not _is_safe_http_url(str(url)):
            return False
        webbrowser.open(str(url).strip(), new=2)
        return True


def _inject_bridge_shim(window: Any, api: HeimdalDesktopApi, open_orb_on_start: bool) -> None:
    """Expose window.HeimdalDesktop matching src/lib/desktopBridge.ts."""
    script = """
    (function() {
      if (window.HeimdalDesktop) return;
      window.HeimdalDesktop = {
        getPlatform: function() { return 'windows'; },
        getAppVersion: function() { return %s; },
        getDaemonStatus: function() {
          return window.pywebview && window.pywebview.api
            ? window.pywebview.api.getDaemonStatus()
            : Promise.resolve({ paired: false, connected: false });
        },
        pairWithCode: function(code) {
          return window.pywebview && window.pywebview.api
            ? window.pywebview.api.pairWithCode(code)
            : Promise.resolve({ ok: false, error: 'Bridge unavailable' });
        },
        setOrbMode: function(enabled) {
          if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.setOrbMode(Boolean(enabled));
          }
        },
        emergencyStop: function() {
          if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.emergencyStop();
          }
        },
        openExternalUrl: function(url) {
          if (window.pywebview && window.pywebview.api) {
            window.pywebview.api.openExternalUrl(url);
          }
        }
      };
      %s
    })();
    """ % (
        repr(APP_VERSION),
        (
            "setTimeout(function(){var b=document.querySelector('button[aria-label*=\"Enter Heimdal Orb Mode\"]'); if(b) b.click();}, 900);"
            if open_orb_on_start
            else ""
        ),
    )
    try:
        window.evaluate_js(script)
    except Exception:
        pass


def _start_tray_if_available(window: Any, api: HeimdalDesktopApi) -> None:
    """Optional Windows system tray icon (requires pystray + pillow)."""
    try:
        import pystray  # type: ignore[import-not-found]
        from PIL import Image, ImageDraw  # type: ignore[import-not-found]
    except ImportError:
        return

    img = Image.new("RGBA", (64, 64), (5, 9, 20, 255))
    draw = ImageDraw.Draw(img)
    draw.ellipse((10, 10, 54, 54), outline=(34, 211, 238, 255), width=4)
    draw.ellipse((24, 24, 40, 40), fill=(165, 243, 252, 255))

    def _show(_icon: Any, _item: Any) -> None:
        try:
            window.show()
            window.restore()
        except Exception:
            pass

    def _toggle_orb(_icon: Any, _item: Any) -> None:
        _show(_icon, _item)
        try:
            window.evaluate_js(
                "var b=document.querySelector('button[aria-label*=\"Heimdal Orb Mode\"]'); if(b) b.click();"
            )
        except Exception:
            pass

    def _stop_pilot(_icon: Any, _item: Any) -> None:
        api.emergencyStop()

    def _quit(icon: Any, _item: Any) -> None:
        icon.stop()
        try:
            window.destroy()
        except Exception:
            pass

    menu = pystray.Menu(
        pystray.MenuItem("Open Heimdal", _show, default=True),
        pystray.MenuItem("Toggle Orb Mode", _toggle_orb),
        pystray.MenuItem("Emergency Stop Pilot", _stop_pilot),
        pystray.Menu.SEPARATOR,
        pystray.MenuItem("Quit", _quit),
    )
    tray = pystray.Icon("heimdal-desktop", img, f"{APP_NAME} Desktop", menu)
    threading.Thread(target=tray.run, name="heimdal-tray", daemon=True).start()


def main() -> None:
    parser = argparse.ArgumentParser(description=f"{APP_NAME} — Native Windows Desktop App")
    parser.add_argument("--url", default=DEFAULT_DESKTOP_URL, help="Heimdal web app URL")
    parser.add_argument("--server", default=DEFAULT_SERVER_URL, help="Heimdal Pilot API server URL")
    parser.add_argument("--pair", default="", help="Optional one-time pairing code (HEIM-XXXXXX)")
    parser.add_argument("--name", default=platform.node() or "Windows PC")
    parser.add_argument("--orb", action="store_true", help="Launch directly into Heimdal Orb Mode")
    args = parser.parse_args()

    if not _is_safe_http_url(args.url):
        raise SystemExit("Refusing to load non-HTTP(S) URL in Heimdal Desktop.")

    try:
        import webview  # type: ignore[import-not-found]
    except ImportError:
        raise SystemExit(
            "pywebview is required for Heimdal Desktop. Install with:\n"
            "  pip install -e \".[native]\""
        )

    cfg = HeimdalPilotConfig(server_url=args.server, device_name=args.name)
    daemon = _DaemonController(cfg)
    if args.pair:
        ok, err = daemon.pair_and_start(args.pair)
        if not ok:
            print(f"[{APP_NAME}] Pairing failed: {err}")
    elif daemon.is_paired():
        daemon.start()

    api = HeimdalDesktopApi(daemon)
    window = webview.create_window(
        title="Heimdal — Personal Intelligence OS",
        url=args.url,
        js_api=api,
        width=1400,
        height=860,
        min_size=(960, 640),
        background_color="#050914",
        text_select=True,
    )
    api.attach_window(window)

    def _on_loaded() -> None:
        _inject_bridge_shim(window, api, args.orb)

    window.events.loaded += _on_loaded
    _start_tray_if_available(window, api)
    webview.start(debug=False)


if __name__ == "__main__":
    main()
