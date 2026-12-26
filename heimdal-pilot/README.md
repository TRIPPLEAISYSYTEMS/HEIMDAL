# Heimdal Pilot (Windows PC Companion)

Local voice assistant and Pilot Mode daemon for **HEIMDAL**, running on Windows 10/11 with the **`"Hey Heimdal"`** wake word, optional local **Voice ID**, cyan/amber floating orb styling, **Ollama** offline fallback, and an outbound authenticated WebSocket bridge to your HEIMDAL hub.

## Quick Start (Windows 10/11)

1. Install **Python 3.11–3.13** and **`uv`** (`https://docs.astral.sh/uv/`).
2. *(Optional offline & vision fallback)* Install **Ollama** and pull the default local model:
   ```powershell
   ollama pull qwen3.5:2b
   ```
3. Sync dependencies:
   ```powershell
   cd heimdal-pilot
   uv sync --extra heimdal-desktop --extra voice --extra browser
   ```
4. Open HEIMDAL in your browser, go to **Pilot & Devices**, click **Pair Windows PC**, and copy the `HEIM-XXXXXX` code.
5. Double-click **`Start Heimdal.cmd`** (or run `python -m heimdal_pilot.daemon --server http://localhost:3000 --pair HEIM-XXXXXX`).

## Safety & Emergency Stop

- Safe actions (opening apps, reading the screen, volume/media) execute immediately.
- Risky actions (sending messages/emails, deleting files, shell commands, purchases, shutdown) pause for explicit confirmation in the orb HUD, HEIMDAL Web UI, or Android companion (60s auto-deny).
- Press **`Ctrl+Alt+Shift+S`** at any time for an instant Emergency Stop Pilot.
