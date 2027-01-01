"""Local mirrored safety gate so offline Heimdal Pilot enforces the same risk policy."""

import re

BLOCKED_PATTERNS = [
    re.compile(r"format[_-]?disk", re.I),
    re.compile(r"wipe[_-]?drive", re.I),
    re.compile(r"steal[_-]?cred", re.I),
    re.compile(r"dump[_-]?password", re.I),
    re.compile(r"disable[_-]?security", re.I),
    re.compile(r"disable[_-]?firewall", re.I),
    re.compile(r"keylog", re.I),
    re.compile(r"registry[_-]?wipe", re.I),
]

BLOCKED_COMMAND_PATTERNS = [
    re.compile(r"\bformat\s+[a-z]:", re.I),
    re.compile(r"\brm\s+-[a-z]*rf\s+(\/(?:\*|\s|$)|~(?:\s|$|\/\*)|\*|\.\.(?:\s|$))", re.I),
    re.compile(r"\bdel\s+\/f\s+\/s\s+\/q\s+[a-z]:\\", re.I),
    re.compile(r"\brmdir\s+\/s\s+\/q\s+[a-z]:\\", re.I),
    re.compile(r"\breg\s+delete\s+hklm", re.I),
    re.compile(r"\bnetsh\s+advfirewall\s+set\s+allprofiles\s+state\s+off", re.I),
    re.compile(r"\bmimikatz\b", re.I),
    re.compile(r"\bset-mppreference\s+-disablerealtimemonitoring\s+\$true", re.I),
    re.compile(r"\bremove-item\b.*-recurse.*-force\s+['\"]?[a-z]:\\(?:\s|$|['\"])", re.I),
]

SAFE_DESKTOP_TOOLS = {
    "open_app",
    "focus_window",
    "list_windows",
    "media_control",
    "set_volume",
    "read_screen",
    "inspect_ui",
    "screenshot_read",
    "mouse_move",
    "mouse_click",
    "type_text",
    "press_key_combo",
    "scroll_screen",
    "list_files",
    "search_files",
    "read_file",
    "create_file",
    "browser_open",
    "browser_read_page",
    "browser_click",
    "browser_fill",
    "get_battery_status",
    "get_system_info",
    "copy_to_clipboard",
    "read_clipboard",
    "open_url_safe",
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
    "organize_files",
    "run_shell",
    "run_powershell",
    "execute_script",
    "purchase",
    "checkout",
    "transfer_money",
    "shutdown_pc",
    "restart_pc",
    "lock_pc",
    "install_software",
    "uninstall_software",
    "kill_process",
}


def classify_desktop_action(tool_name: str, args: dict | None = None) -> tuple[str, str]:
    normalized = (tool_name or "").strip().lower()
    if any(p.search(normalized) for p in BLOCKED_PATTERNS):
        return ("blocked", f"Action '{normalized}' is permanently blocked by Heimdal guardrails.")

    if isinstance(args, dict):
        cmd_text = str(args.get("command") or args.get("script") or "")
        if cmd_text and any(p.search(cmd_text) for p in BLOCKED_COMMAND_PATTERNS):
            return (
                "blocked",
                "Destructive disk, security-disable, or credential command is permanently blocked by Heimdal guardrails.",
            )

    if normalized in CONFIRM_DESKTOP_TOOLS:
        return ("confirm", f"Action '{normalized}' requires explicit human approval.")
    if normalized in SAFE_DESKTOP_TOOLS:
        return ("safe", "Routine local inspection or app/media control.")
    return ("confirm", f"Unclassified desktop action '{normalized}' requires confirmation.")
