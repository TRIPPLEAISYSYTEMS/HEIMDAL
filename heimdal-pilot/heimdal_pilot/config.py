"""Configuration defaults for Heimdal Pilot (rebranded from OpenUltron)."""

from dataclasses import dataclass

APP_NAME = "Heimdal Pilot"
APP_VERSION = "1.0.0"
WAKE_PHRASE = "Hey Heimdal"
PAIRING_URI_SCHEME = "heimdal://pair"
EMERGENCY_STOP_HOTKEY = "Ctrl+Alt+Shift+S"

# HEIMDAL visual identity tokens for the floating Windows orb overlay
ORB_COLORS = {
    "idle": "#22D3EE",
    "listening": "#22D3EE",
    "thinking": "#A5B4FC",
    "speaking": "#34D399",
    "pilot_active": "#22D3EE",
    "awaiting_approval": "#FBBF24",
    "error": "#FCA5A5",
}


@dataclass
class HeimdalPilotConfig:
    server_url: str = "http://localhost:3000"
    device_name: str = "Windows PC"
    device_token: str = ""
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen3.5:2b"
    safety_policy: str = "confirm_risky"
    wake_word_enabled: bool = True
    voice_id_enabled: bool = False
    voice_id_store_path: str = ".heimdal_voice_print.json"
    token_store_path: str = ".heimdal_device_token"
