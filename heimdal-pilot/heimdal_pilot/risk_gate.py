"""Local mirrored safety gate so offline Heimdal Pilot enforces the same risk policy."""

import re

BLOCKED_PATTERNS = [
    re.compile(r"format[_-]?disk", re.I),
    re.compile(r"wipe[_-]?drive", re.I),
    re.compile(r"steal[_-]?cred", re.I),
    re.compile(r"disable[_-]?security", re.I),
    re.compile(r"keylog", re.I),
]

SAFE_DESKTOP_TOOLS = {
    "open_app",
    "focus_window",
    "list_windows",
    "media_control",
    "set_volume",
    "read_screen",
    "inspect_ui",
    "get_battery_status",
    "get_system_info",
    "copy_to_clipboard",
    "timer_set",
}

CONFIRM_DESKTOP_TOOLS = {
    "send_message",
    "send_email",
    "post_online",
    "submit_form",
    "delete_file",
    "move_file",
    "overwrite_file",
    "run_shell",
    "run_powershell",
    "execute_script",
    "purchase",
    "checkout",
    "shutdown_pc",
    "restart_pc",
    "lock_pc",
    "kill_process",
}


def classify_desktop_action(tool_name: str, args: dict | None = None) -> tuple[str, str]:
    normalized = (tool_name or "").strip().lower()
    if any(p.search(normalized) for p in BLOCKED_PATTERNS):
        return ("blocked", f"Action '{normalized}' is permanently blocked by Heimdal guardrails.")
    if normalized in CONFIRM_DESKTOP_TOOLS:
        return ("confirm", f"Action '{normalized}' requires explicit human approval.")
    if normalized in SAFE_DESKTOP_TOOLS:
        return ("safe", "Routine local inspection or app/media control.")
    return ("confirm", f"Unclassified desktop action '{normalized}' requires confirmation.")
