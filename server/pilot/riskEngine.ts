export type PilotDomain = 'desktop' | 'platform';
export type RiskLevel = 'safe' | 'confirm' | 'blocked';
export type SafetyPolicy = 'confirm_risky' | 'confirm_all' | 'read_only';
export type DevicePlatform = 'windows' | 'android' | 'macos' | 'linux';
export type PilotActionStatus =
  | 'auto_executed'
  | 'pending_approval'
  | 'approved'
  | 'denied'
  | 'expired'
  | 'failed'
  | 'executed'
  | 'undone';

export interface DiffField {
  field: string;
  before: string;
  after: string;
}

export interface DeviceCapabilities {
  apps: boolean;
  browser: boolean;
  vision: boolean;
  wakeWord: boolean;
  voiceId: boolean;
  ollama: boolean;
  remoteScreen?: boolean;
  remoteControl?: boolean;
  files?: boolean;
  shell?: boolean;
  uiAutomation?: boolean;
}

export interface VoiceSettings {
  wakeWordEnabled: boolean;
  wakePhrase: string;
  activationMode: 'always_listen' | 'push_to_talk';
  voiceIdEnabled: boolean;
  voiceIdEnrolled: boolean;
  sensitivity: number; // 0.1 - 1.0
  ollamaModel: string;
  preferLocalFallback: boolean;
  voicePreset?: 'tactical' | 'calm' | 'analyst' | 'energetic' | 'silent';
  voiceName?: string;
  speakingRate?: number;
  autoSpeak?: boolean;
}

export interface PairedDevicePublic {
  deviceId: string;
  ownerUserId: string;
  name: string;
  platform: DevicePlatform;
  capabilities: DeviceCapabilities;
  online: boolean;
  lastSeenAt: string;
  pairedAt: string;
  safetyPolicy: SafetyPolicy;
  voiceSettings: VoiceSettings;
  appVersion: string;
}

export interface PairingSessionPublic {
  code: string;
  qrUri: string;
  qrSvgDataUrl: string;
  expiresAt: string;
  claimedByDeviceId?: string;
}

export interface PilotActionRecord {
  actionId: string;
  sessionId: string;
  ownerUserId: string;
  deviceId?: string;
  source: 'voice' | 'web' | 'android' | 'windows' | 'agent';
  domain: PilotDomain;
  toolName: string;
  summary: string;
  riskLevel: RiskLevel;
  riskReason: string;
  args: Record<string, unknown>;
  diffPreview?: DiffField[];
  screenshotThumbRef?: string;
  status: PilotActionStatus;
  reversible?: boolean;
  decidedBy?: string;
  createdAt: string;
  expiresAt?: string;
  resolvedAt?: string;
  resultMessage?: string;
  errorMessage?: string;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  wakeWordEnabled: true,
  wakePhrase: 'Hey Heimdal',
  activationMode: 'always_listen',
  voiceIdEnabled: false,
  voiceIdEnrolled: false,
  sensitivity: 0.6,
  ollamaModel: 'qwen3.5:2b',
  preferLocalFallback: true,
  voicePreset: 'tactical',
  voiceName: 'Zephyr',
  speakingRate: 1.08,
  autoSpeak: true,
};

export const DEFAULT_CAPABILITIES: DeviceCapabilities = {
  apps: true,
  browser: true,
  vision: true,
  wakeWord: true,
  voiceId: true,
  ollama: false,
  remoteScreen: true,
  remoteControl: true,
  files: true,
  shell: true,
  uiAutomation: true,
};

export const HIGH_VALUE_FINANCE_KES_THRESHOLD = 50_000;

const BLOCKED_TOOL_PATTERNS = [
  /format[_-]?disk/i,
  /wipe[_-]?drive/i,
  /steal[_-]?cred/i,
  /dump[_-]?password/i,
  /disable[_-]?security/i,
  /disable[_-]?firewall/i,
  /keylog/i,
  /registry[_-]?wipe/i,
];

const BLOCKED_COMMAND_PATTERNS = [
  /\bformat\s+[a-z]:/i,
  /\brm\s+-[a-z]*rf\s+(\/(?:\*|\s|$)|~(?:\s|$|\/\*)|\*|\.\.(?:\s|$))/i,
  /\bdel\s+\/f\s+\/s\s+\/q\s+[a-z]:\\/i,
  /\brmdir\s+\/s\s+\/q\s+[a-z]:\\/i,
  /\breg\s+delete\s+hklm/i,
  /\bnetsh\s+advfirewall\s+set\s+allprofiles\s+state\s+off/i,
  /\bmimikatz\b/i,
  /\bset-mppreference\s+-disablerealtimemonitoring\s+\$true/i,
  /\bremove-item\b.*-recurse.*-force\s+['"]?[a-z]:\\(?:\s|$|['"])/i,
];

const DESKTOP_SAFE_TOOLS = new Set([
  'open_app',
  'focus_window',
  'list_windows',
  'media_control',
  'set_volume',
  'read_screen',
  'inspect_ui',
  'screenshot_read',
  'mouse_move',
  'mouse_click',
  'type_text',
  'press_key_combo',
  'scroll_screen',
  'list_files',
  'search_files',
  'read_file',
  'create_file',
  'browser_open',
  'browser_read_page',
  'browser_click',
  'browser_fill',
  'get_battery_status',
  'get_system_info',
  'copy_to_clipboard',
  'read_clipboard',
  'open_url_safe',
  'timer_set',
]);

const DESKTOP_CONFIRM_TOOLS = new Set([
  'send_message',
  'send_email',
  'post_online',
  'submit_form',
  'delete_file',
  'move_file',
  'overwrite_file',
  'organize_files',
  'run_shell',
  'run_powershell',
  'execute_script',
  'purchase',
  'checkout',
  'transfer_money',
  'shutdown_pc',
  'restart_pc',
  'lock_pc',
  'install_software',
  'uninstall_software',
  'kill_process',
]);

const PLATFORM_SAFE_TOOLS = new Set([
  'navigate_to_domain',
  'search_projects',
  'search_calendar',
  'search_knowledge',
  'retrieve_document',
  'retrieve_financial_summary',
  'retrieve_workout_history',
  'generate_report',
  'create_client_project',
  'update_client_project',
  'add_client_deliverable_or_task',
  'manage_scope_creep',
  'create_venture',
  'manage_venture_task',
  'log_shipped_release',
  'manage_school_work',
  'manage_focus_priority_task',
  'manage_waitlist_idea',
  'manage_wellness',
  'log_milestone_trophy',
  'create_task',
  'update_task',
  'complete_task',
  'create_project',
  'update_project',
  'create_client',
  'update_client',
  'create_lead',
  'update_lead_stage',
  'schedule_event',
  'create_note',
  'create_reminder',
  'create_opportunity',
  'generate_study_material',
  'design_custom_module',
  'add_custom_module_record',
  'register_custom_tool',
  'update_workspace_preferences',
  'manage_knowledge_capture',
]);

const PLATFORM_CONFIRM_TOOLS = new Set([
  'delete_workspace_record',
  'bulk_update_records',
  'delete_custom_module',
  'delete_custom_tool',
  'update_module_schema',
  'revoke_device',
  'trigger_outbound_webhook',
  'send_external_notification',
]);

const RISKY_SHELL_KEYWORDS = [
  /\brm\s+-rf\b/i,
  /\bdel\s+\/[fsq]/i,
  /\bremove-item\b.*-recurse/i,
  /\bformat\s+[a-z]:/i,
  /\bshutdown\b/i,
  /\brestart-computer\b/i,
  /\breg\s+delete\b/i,
  /\bcurl\b.*\|\s*(sh|bash|iex|powershell)/i,
];

export interface RiskClassification {
  riskLevel: RiskLevel;
  riskReason: string;
}

export function classifyPilotAction(
  domain: PilotDomain,
  toolName: string,
  args: Record<string, unknown> = {}
): RiskClassification {
  const normalized = toolName.trim().toLowerCase();

  if (BLOCKED_TOOL_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return {
      riskLevel: 'blocked',
      riskReason: `Action "${normalized}" is permanently blocked by Heimdal safety guardrails.`,
    };
  }

  if (domain === 'desktop') {
    const commandText =
      typeof args.command === 'string'
        ? args.command
        : typeof args.script === 'string'
        ? args.script
        : '';
    if (commandText && BLOCKED_COMMAND_PATTERNS.some((re) => re.test(commandText))) {
      return {
        riskLevel: 'blocked',
        riskReason: 'Destructive disk, security-disable, or credential command is permanently blocked by Heimdal guardrails.',
      };
    }
    if (commandText && RISKY_SHELL_KEYWORDS.some((re) => re.test(commandText))) {
      return {
        riskLevel: 'confirm',
        riskReason: 'Destructive or system-level shell command requires explicit confirmation.',
      };
    }

    if (DESKTOP_CONFIRM_TOOLS.has(normalized)) {
      return {
        riskLevel: 'confirm',
        riskReason: `Desktop action "${normalized}" can modify files, communicate externally, or alter PC state.`,
      };
    }

    if (DESKTOP_SAFE_TOOLS.has(normalized)) {
      return {
        riskLevel: 'safe',
        riskReason: 'Routine local inspection or app/media control.',
      };
    }

    // Unknown desktop actions default to confirm for fail-safe protection
    return {
      riskLevel: 'confirm',
      riskReason: `Unclassified desktop action "${normalized}" requires confirmation.`,
    };
  }

  // Platform domain risk checks
  if (PLATFORM_CONFIRM_TOOLS.has(normalized)) {
    return {
      riskLevel: 'confirm',
      riskReason: `Platform action "${normalized}" deletes records, changes structure, or triggers external side effects.`,
    };
  }

  if (normalized === 'manage_finance_transaction') {
    const action = typeof args.action === 'string' ? args.action.toLowerCase() : 'log';
    const rawAmount = Number(args.amountKes ?? args.amount ?? 0);
    if (action === 'delete') {
      return {
        riskLevel: 'confirm',
        riskReason: 'Deleting a finance transaction requires confirmation.',
      };
    }
    if (Number.isFinite(rawAmount) && Math.abs(rawAmount) >= HIGH_VALUE_FINANCE_KES_THRESHOLD) {
      return {
        riskLevel: 'confirm',
        riskReason: `Finance entry (${rawAmount.toLocaleString()} KES) meets the high-value confirmation threshold.`,
      };
    }
    return {
      riskLevel: 'safe',
      riskReason: 'Routine finance entry (reversible via Undo).',
    };
  }

  if (normalized === 'manage_automation_workflow') {
    const action = typeof args.action === 'string' ? args.action.toLowerCase() : '';
    if (action === 'delete' || action === 'trigger') {
      return {
        riskLevel: 'confirm',
        riskReason:
          action === 'delete'
            ? 'Deleting an automation workflow requires confirmation.'
            : 'Manually triggering an outbound automation/webhook requires confirmation.',
      };
    }
    return {
      riskLevel: 'safe',
      riskReason: 'Creating or toggling workflow drafts is safe and reversible.',
    };
  }

  if (normalized === 'update_workspace_preferences') {
    if (args.aiPermissionLevel !== undefined || args.pilotSafetyPolicy !== undefined) {
      return {
        riskLevel: 'confirm',
        riskReason: 'Changing AI permissions or Pilot safety policy requires explicit approval.',
      };
    }
    return {
      riskLevel: 'safe',
      riskReason: 'Routine UI preference or Focus Lock update (reversible via Undo).',
    };
  }

  if (normalized === 'manage_pilot_device') {
    const action = typeof args.action === 'string' ? args.action.toLowerCase() : '';
    if (action === 'revoke_device' || action === 'update_policy') {
      return {
        riskLevel: 'confirm',
        riskReason: 'Changing device trust or safety policy requires explicit confirmation.',
      };
    }
    return {
      riskLevel: 'safe',
      riskReason: 'Safe device status or emergency stop command.',
    };
  }

  if (normalized === 'manage_knowledge_capture') {
    const action = typeof args.action === 'string' ? args.action.toLowerCase() : '';
    if (action === 'delete_note' || action === 'delete_capture') {
      return {
        riskLevel: 'confirm',
        riskReason: 'Deleting knowledge notes or captures requires confirmation.',
      };
    }
    return {
      riskLevel: 'safe',
      riskReason: 'Routine note or inbox capture update.',
    };
  }

  if (PLATFORM_SAFE_TOOLS.has(normalized)) {
    return {
      riskLevel: 'safe',
      riskReason: 'Routine in-platform read, navigation, or reversible edit.',
    };
  }

  return {
    riskLevel: 'confirm',
    riskReason: `Unclassified platform action "${normalized}" requires confirmation.`,
  };
}

export function shouldRequireApproval(
  riskLevel: RiskLevel,
  safetyPolicy: SafetyPolicy,
  sessionApprovedTools: Set<string>,
  toolName: string
): boolean {
  if (riskLevel === 'blocked') return true;
  if (safetyPolicy === 'read_only') return true;
  if (safetyPolicy === 'confirm_all') {
    return !sessionApprovedTools.has(toolName.trim().toLowerCase());
  }
  // confirm_risky (default)
  if (riskLevel === 'confirm') {
    return !sessionApprovedTools.has(toolName.trim().toLowerCase());
  }
  return false;
}

function formatDiffValue(val: unknown): string {
  if (val === undefined || val === null || val === '') return '(empty)';
  if (typeof val === 'boolean') return val ? 'Enabled' : 'Disabled';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') return val.slice(0, 160);
  try {
    return JSON.stringify(val).slice(0, 180);
  } catch {
    return String(val).slice(0, 160);
  }
}

export function computeFieldDiff(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): DiffField[] {
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
  const diffs: DiffField[] = [];
  for (const key of keys) {
    const prev = formatDiffValue(before[key]);
    const next = formatDiffValue(after[key]);
    if (prev !== next) {
      diffs.push({ field: key, before: prev, after: next });
    }
  }
  return diffs.slice(0, 24);
}
