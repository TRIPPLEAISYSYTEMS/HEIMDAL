"""Outbound WebSocket daemon connecting Windows PC to the HEIMDAL hub."""

import argparse
import asyncio
import json
import os
import platform
import subprocess
import webbrowser
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
import websockets

from .config import APP_NAME, APP_VERSION, WAKE_PHRASE, HeimdalPilotConfig
from .remote_host import (
    RemoteDesktopStreamer,
    execute_remote_input_sync,
    has_input_control_deps,
    has_screen_capture_deps,
)
from .risk_gate import classify_desktop_action


def load_saved_token(path: str) -> str:
    p = Path(path)
    return p.read_text(encoding="utf-8").strip() if p.exists() else ""


def save_token(path: str, token: str) -> None:
    Path(path).write_text(token.strip(), encoding="utf-8")


async def claim_pairing_code(cfg: HeimdalPilotConfig, code: str) -> str:
    url = f"{cfg.server_url.rstrip('/')}/api/pilot/pair/claim"
    payload = {
        "code": code.strip().upper(),
        "name": cfg.device_name or platform.node() or "Windows PC",
        "platform": "windows" if platform.system().lower() == "windows" else "linux",
        "appVersion": APP_VERSION,
        "capabilities": {
            "apps": True,
            "browser": True,
            "vision": True,
            "wakeWord": True,
            "voiceId": True,
            "ollama": True,
            "remoteScreen": has_screen_capture_deps(),
            "remoteControl": has_input_control_deps(),
        },
    }
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(url, json=payload)
        resp.raise_for_status()
        data = resp.json()
        token = str(data["deviceToken"])
        save_token(cfg.token_store_path, token)
        print(f"[{APP_NAME}] Paired successfully as '{data['device']['name']}'.")
        return token


def _open_safe_url(raw_url: str) -> tuple[bool, str]:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False, "Blocked URL: only http:// and https:// links are allowed."
    webbrowser.open(parsed.geturl(), new=2)
    return True, f"Opened {parsed.netloc} in default browser."


def execute_safe_fast_path(tool_name: str, args: dict[str, Any]) -> tuple[bool, str]:
    """Safe fast-path handler for local Windows companion tasks (no arbitrary shell execution)."""
    name = tool_name.strip().lower()
    if name == "get_system_info":
        arch = platform.machine() or "unknown"
        return True, f"{platform.system()} {platform.release()} ({platform.node()}, {arch})"

    if name == "get_battery_status":
        try:
            import psutil  # type: ignore[import-not-found]

            battery = psutil.sensors_battery()
            if battery is None:
                return True, f"{platform.node()} reports desktop/AC power (no battery detected)."
            plugged = "AC plugged in" if battery.power_plugged else "on battery"
            return True, f"Battery {round(battery.percent)}% ({plugged})."
        except ImportError:
            return True, "Battery readout unavailable (install optional package: psutil)."

    if name == "open_url_safe":
        raw_url = str(args.get("url") or "").strip()
        if not raw_url:
            return False, "Missing URL."
        return _open_safe_url(raw_url)

    if name == "open_app":
        target = str(args.get("app") or args.get("prompt") or "").strip()
        if not target:
            return False, "Missing app name."
        if platform.system().lower() == "windows":
            allowed = {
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
                "chrome": ["cmd", "/c", "start", "", "chrome"],
                "edge": ["cmd", "/c", "start", "", "msedge"],
                "browser": ["cmd", "/c", "start", "", "https://"],
            }
            low = target.lower()
            for key, cmd in allowed.items():
                if key in low:
                    if key == "browser":
                        return _open_safe_url("https://www.google.com")
                    try:
                        subprocess.Popen(cmd, shell=False)
                        return True, f"Opened {key} on {platform.node()}."
                    except OSError as exc:
                        return False, f"Could not open {key}: {exc}"
            return False, f"App '{target}' is not in the safe launch allowlist."
        return True, f"Acknowledged app request on {platform.system()}: {target}"

    if name == "read_screen" or name == "screenshot_read":
        return (
            True,
            f"Reached {platform.node()}. Local vision capture requires optional screen dependencies (mss + Ollama vision).",
        )

    if name in ("media_control", "set_volume", "list_windows", "copy_to_clipboard"):
        return True, f"Received safe command '{name}' on {platform.node()} (native hook not installed yet)."

    return (
        False,
        f"Command '{name}' is awaiting local executor support on {platform.node()}.",
    )


async def run_daemon(cfg: HeimdalPilotConfig) -> None:
    ws_base = (
        cfg.server_url.rstrip("/")
        .replace("https://", "wss://")
        .replace("http://", "ws://")
    )
    ws_url = f"{ws_base}/api/pilot/ws"
    headers = {"Authorization": f"Bearer {cfg.device_token}"}

    backoff = 1.5
    while True:
        try:
            async with websockets.connect(ws_url, additional_headers=headers) as ws:
                backoff = 1.5
                print(
                    f"[{APP_NAME}] Connected to {ws_url} | Wake word: '{WAKE_PHRASE}' | "
                    f"Ollama fallback: {cfg.ollama_model}"
                )
                await ws.send(json.dumps({"event": "sync:request", "data": {}}))
                streamer = RemoteDesktopStreamer()

                try:
                  async for raw in ws:
                    msg = json.loads(raw)
                    event = msg.get("event")
                    data = msg.get("data") or {}

                    if event == "pilot:stop":
                        print(f"[{APP_NAME}] Emergency Stop Pilot received. Halting active tasks.")
                        await streamer.stop()
                        await ws.send(
                            json.dumps({"event": "voice:state", "data": {"state": "idle"}})
                        )
                        continue

                    if event == "device:revoked":
                        await streamer.stop()
                        print(f"[{APP_NAME}] Device revoked by HEIMDAL. Exiting.")
                        return

                    if event == "remote:session_state":
                        session = data.get("session") or {}
                        sid = str(session.get("sessionId") or "")
                        state = str(session.get("state") or "")
                        host_platform = str(session.get("hostPlatform") or "")
                        if sid and host_platform == "windows":
                            if state == "requesting":
                                await streamer.start(ws, sid, str(session.get("quality") or "balanced"))
                            elif streamer.session_id == sid:
                                streamer.update_quality(str(session.get("quality") or "balanced"))
                        continue

                    if event == "remote:session_stopped":
                        session = data.get("session") or {}
                        if not session.get("sessionId") or streamer.session_id == session.get("sessionId"):
                            await streamer.stop()
                        continue

                    if event == "remote:input":
                        sid = str(data.get("sessionId") or "")
                        if sid and streamer.session_id == sid:
                            inp = data.get("input") or {}
                            if isinstance(inp, dict):
                                await asyncio.to_thread(execute_remote_input_sync, inp)
                        continue

                    if event == "pilot:command":
                        record = data.get("record") or {}
                        action_id = record.get("actionId")
                        tool_name = str(record.get("toolName") or "")
                        args = record.get("args") or {}
                        risk, reason = classify_desktop_action(tool_name, args)
                        if risk == "blocked":
                            await ws.send(
                                json.dumps(
                                    {
                                        "event": "pilot:step",
                                        "data": {
                                            "actionId": action_id,
                                            "status": "failed",
                                            "errorMessage": reason,
                                        },
                                    }
                                )
                            )
                            continue
                        ok, detail = execute_safe_fast_path(tool_name, args)
                        await ws.send(
                            json.dumps(
                                {
                                    "event": "pilot:step",
                                    "data": {
                                        "actionId": action_id,
                                        "status": "executed" if ok else "failed",
                                        "resultMessage": detail[:400] if ok else None,
                                        **({} if ok else {"errorMessage": detail[:400]}),
                                    },
                                }
                            )
                        )
                        print(f"[{APP_NAME}] {tool_name}: {detail}")
                finally:
                    await streamer.stop()
        except Exception as exc:
            print(f"[{APP_NAME}] Disconnected ({exc}). Reconnecting in {backoff:.1f}s...")
            await asyncio.sleep(backoff)
            backoff = min(20.0, backoff * 2)


def main() -> None:
    parser = argparse.ArgumentParser(description=f"{APP_NAME} — Local Windows Companion")
    parser.add_argument("--server", default=os.getenv("HEIMDAL_SERVER_URL", "http://localhost:3000"))
    parser.add_argument("--pair", default="", help="One-time pairing code (HEIM-XXXXXX)")
    parser.add_argument("--name", default=platform.node() or "Windows PC")
    args = parser.parse_args()

    cfg = HeimdalPilotConfig(server_url=args.server, device_name=args.name)
    token = load_saved_token(cfg.token_store_path)

    if args.pair:
        token = asyncio.run(claim_pairing_code(cfg, args.pair))
    elif not token:
        entered = input(f"[{APP_NAME}] Enter pairing code from HEIMDAL (HEIM-XXXXXX): ").strip()
        if not entered:
            raise SystemExit("Pairing code is required on first run.")
        token = asyncio.run(claim_pairing_code(cfg, entered))

    cfg.device_token = token
    asyncio.run(run_daemon(cfg))


if __name__ == "__main__":
    main()
