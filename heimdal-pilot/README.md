# Heimdal Desktop & Pilot (Windows PC Companion)

Native Windows 10/11 companion app and local Pilot daemon for **Heimdal**, merging the unified Heimdal workspace, the neural particle **Orb Mode**, the **`"Hey Heimdal"`** wake word, optional **Voice ID**, **Ollama** offline fallback, and an outbound authenticated WebSocket bridge.

## Option 1 — Native Windows Desktop App (Recommended)

Accompanies the Android APK with zero duplicated UI — embeds the unified Heimdal workspace inside Microsoft Edge WebView2 while running the local Pilot daemon in the background (with optional system tray icon).

1. Install **Python 3.11–3.13** (and optionally **`uv`** from `https://docs.astral.sh/uv/`).
2. Install native desktop dependencies:
   ```powershell
   cd heimdal-pilot
   pip install -e ".[native,heimdal-desktop,voice]"
   ```
3. Double-click **`Start Heimdal Desktop.cmd`** (or pass `--orb` to launch directly into full-screen Orb Mode, and `--pair HEIM-XXXXXX` on first run to pair with your account).

### Building a Standalone `Heimdal.exe`

```powershell
cd heimdal-pilot
pip install -e ".[native]" pyinstaller
pyinstaller HeimdalDesktop.spec --clean --noconfirm
```

The repository also includes **`.github/workflows/build-windows-app.yml`** to build and upload `Heimdal-v1.0.0-windows.zip` automatically on GitHub Actions alongside the Android APK.

## Option 2 — Headless Background Daemon Only

1. Open Heimdal in your browser or Android APK, go to **Heimdal AI → Devices**, click **Pair Windows PC**, and copy the `HEIM-XXXXXX` code.
2. Double-click **`Start Heimdal.cmd`** (or run `python -m heimdal_pilot.daemon --server http://localhost:3000 --pair HEIM-XXXXXX`).

## Safety & Emergency Stop

- Safe actions (opening allowlisted apps, safe `http://`/`https://` URLs, system info, battery, reading the screen) execute immediately.
- Risky actions (shell/PowerShell commands, deleting files, sending messages/emails, locking/restarting/shutting down) pause for explicit approval (60s auto-deny).
- Click **Stop Pilot** in the app or Orb Mode — or choose **Emergency Stop Pilot** from the system tray — at any time.
