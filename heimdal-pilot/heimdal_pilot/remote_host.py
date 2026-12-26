"""Windows/Desktop screen capture and allowlisted remote input handler for Heimdal Remote Desktop."""

import asyncio
import base64
import io
import json
import time
from typing import Any

QUALITY_PROFILES: dict[str, tuple[int, int, int]] = {
    # preset -> (max_width, target_fps, jpeg_quality)
    "eco": (854, 4, 52),
    "balanced": (1280, 7, 68),
    "sharp": (1600, 10, 80),
}

ALLOWED_KEY_COMBOS: dict[str, list[str]] = {
    "esc": ["esc"],
    "tab": ["tab"],
    "enter": ["enter"],
    "backspace": ["backspace"],
    "delete": ["delete"],
    "space": ["space"],
    "arrowup": ["up"],
    "arrowdown": ["down"],
    "arrowleft": ["left"],
    "arrowright": ["right"],
    "home": ["home"],
    "end": ["end"],
    "pageup": ["pageup"],
    "pagedown": ["pagedown"],
    "ctrl+c": ["ctrl", "c"],
    "ctrl+v": ["ctrl", "v"],
    "ctrl+x": ["ctrl", "x"],
    "ctrl+z": ["ctrl", "z"],
    "ctrl+a": ["ctrl", "a"],
    "ctrl+s": ["ctrl", "s"],
    "alt+tab": ["alt", "tab"],
    "alt+f4": ["alt", "f4"],
    "win": ["win"],
}


def has_screen_capture_deps() -> bool:
    try:
        import mss  # noqa: F401 # type: ignore[import-not-found]
        from PIL import Image  # noqa: F401 # type: ignore[import-not-found]
        return True
    except ImportError:
        return False


def has_input_control_deps() -> bool:
    try:
        import pyautogui  # noqa: F401 # type: ignore[import-not-found]
        return True
    except ImportError:
        return False


def capture_screen_frame_sync(quality: str) -> tuple[str, int, int] | None:
    """Capture the primary monitor as a scaled JPEG data URL."""
    try:
        import mss  # type: ignore[import-not-found]
        from PIL import Image  # type: ignore[import-not-found]
    except ImportError:
        return None

    max_w, _fps, jpeg_q = QUALITY_PROFILES.get(quality, QUALITY_PROFILES["balanced"])
    with mss.mss() as sct:
        monitor = sct.monitors[1] if len(sct.monitors) > 1 else sct.monitors[0]
        raw = sct.grab(monitor)
        img = Image.frombytes("RGB", raw.size, raw.bgra, "raw", "BGRX")
        if img.width > max_w:
            ratio = max_w / float(img.width)
            new_h = max(1, int(img.height * ratio))
            img = img.resize((max_w, new_h), Image.Resampling.BILINEAR)
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=jpeg_q, optimize=True)
        payload = buf.getvalue()
        if len(payload) > 360_000:
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=max(40, jpeg_q - 18), optimize=True)
            payload = buf.getvalue()
        b64 = base64.b64encode(payload).decode("ascii")
        return f"data:image/jpeg;base64,{b64}", img.width, img.height


def execute_remote_input_sync(input_data: dict[str, Any]) -> bool:
    """Execute a validated, normalized remote input event safely."""
    try:
        import pyautogui  # type: ignore[import-not-found]
    except ImportError:
        return False

    pyautogui.FAILSAFE = True
    screen_w, screen_h = pyautogui.size()
    kind = str(input_data.get("kind") or "").lower()

    def _px(nx_key: str, ny_key: str) -> tuple[int, int]:
        nx = max(0.0, min(1.0, float(input_data.get(nx_key, 0.5))))
        ny = max(0.0, min(1.0, float(input_data.get(ny_key, 0.5))))
        return int(nx * max(1, screen_w - 1)), int(ny * max(1, screen_h - 1))

    try:
        if kind == "move":
            x, y = _px("x", "y")
            pyautogui.moveTo(x, y, duration=0)
            return True
        if kind == "click":
            x, y = _px("x", "y")
            button = str(input_data.get("button") or "left")
            if button not in ("left", "right", "middle"):
                button = "left"
            pyautogui.click(x, y, button=button)
            return True
        if kind == "dblclick":
            x, y = _px("x", "y")
            pyautogui.doubleClick(x, y)
            return True
        if kind == "rightclick":
            x, y = _px("x", "y")
            pyautogui.rightClick(x, y)
            return True
        if kind == "mousedown":
            x, y = _px("x", "y")
            pyautogui.mouseDown(x, y, button="right" if input_data.get("button") == "right" else "left")
            return True
        if kind == "mouseup":
            x, y = _px("x", "y")
            pyautogui.mouseUp(x, y, button="right" if input_data.get("button") == "right" else "left")
            return True
        if kind == "swipe":
            x1, y1 = _px("x", "y")
            x2, y2 = _px("x2", "y2")
            dur = max(0.08, min(1.0, float(input_data.get("durationMs", 250)) / 1000.0))
            pyautogui.moveTo(x1, y1, duration=0)
            pyautogui.dragTo(x2, y2, duration=dur, button="left")
            return True
        if kind == "scroll":
            x, y = _px("x", "y")
            delta_y = max(-2000.0, min(2000.0, float(input_data.get("deltaY", 0))))
            steps = int(-delta_y / 40.0) if delta_y else 0
            if steps != 0:
                pyautogui.scroll(steps, x=x, y=y)
            return True
        if kind == "key":
            raw_key = str(input_data.get("key") or "").strip().lower()
            combo = ALLOWED_KEY_COMBOS.get(raw_key)
            if not combo:
                return False
            if len(combo) == 1:
                pyautogui.press(combo[0])
            else:
                pyautogui.hotkey(*combo)
            return True
        if kind == "text":
            text = str(input_data.get("text") or "")[:300]
            if not text:
                return False
            pyautogui.write(text, interval=0.01)
            return True
        return False
    except Exception:
        return False


class RemoteDesktopStreamer:
    """Async frame streamer tied to a single active Heimdal Remote Desktop session."""

    def __init__(self) -> None:
        self.session_id: str | None = None
        self.quality: str = "balanced"
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()

    async def start(self, ws: Any, session_id: str, quality: str = "balanced") -> None:
        await self.stop()
        self.session_id = session_id
        self.quality = quality if quality in QUALITY_PROFILES else "balanced"
        self._stop_event.clear()

        can_capture = has_screen_capture_deps()
        can_control = has_input_control_deps()

        if not can_capture:
            await ws.send(
                json.dumps(
                    {
                        "event": "remote:session_state",
                        "data": {
                            "sessionId": session_id,
                            "state": "error",
                            "canControl": False,
                            "errorMessage": (
                                "Screen capture extras missing on PC. Install: "
                                "pip install 'heimdal-pilot[heimdal-desktop]'"
                            ),
                        },
                    }
                )
            )
            return

        await ws.send(
            json.dumps(
                {
                    "event": "remote:session_state",
                    "data": {
                        "sessionId": session_id,
                        "state": "active",
                        "canControl": can_control,
                    },
                }
            )
        )

        self._task = asyncio.create_task(self._loop(ws, session_id))

    async def _loop(self, ws: Any, session_id: str) -> None:
        try:
            while not self._stop_event.is_set() and self.session_id == session_id:
                _max_w, target_fps, _q = QUALITY_PROFILES.get(self.quality, QUALITY_PROFILES["balanced"])
                interval = 1.0 / max(1, target_fps)
                t0 = time.monotonic()

                frame = await asyncio.to_thread(capture_screen_frame_sync, self.quality)
                if frame is not None and not self._stop_event.is_set():
                    data_url, w, h = frame
                    await ws.send(
                        json.dumps(
                            {
                                "event": "remote:frame",
                                "data": {
                                    "sessionId": session_id,
                                    "dataUrl": data_url,
                                    "width": w,
                                    "height": h,
                                    "fps": target_fps,
                                },
                            }
                        )
                    )

                elapsed = time.monotonic() - t0
                wait_s = max(0.03, interval - elapsed)
                try:
                    await asyncio.wait_for(self._stop_event.wait(), timeout=wait_s)
                except asyncio.TimeoutError:
                    pass
        except asyncio.CancelledError:
            pass
        except Exception:
            pass

    def update_quality(self, quality: str) -> None:
        if quality in QUALITY_PROFILES:
            self.quality = quality

    async def stop(self) -> None:
        self._stop_event.set()
        self.session_id = None
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):
                pass
            self._task = None
