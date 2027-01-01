import type { DomainRoute } from '../../types/neuralTrack';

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
  sensitivity: number;
  ollamaModel: string;
  preferLocalFallback: boolean;
  voicePreset?: 'tactical' | 'calm' | 'analyst' | 'energetic' | 'silent';
  voiceName?: string;
  speakingRate?: number;
  autoSpeak?: boolean;
}

export interface PairedDevice {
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

export interface PairingSession {
  code: string;
  qrUri: string;
  qrSvgDataUrl: string;
  expiresAt: string;
  claimedByDeviceId?: string;
}

export interface PilotActionRecord {
  actionId: string;
  sessionId: string;
  ownerUserId?: string;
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

export interface UndoSnapshot {
  actionId: string;
  label: string;
  routeTarget?: DomainRoute;
  createdAt: string;
  revert: () => void;
}

export const ALL_CANONICAL_ROUTES: readonly DomainRoute[] = [
  'command-center',
  'intelligence',
  'productivity',
  'ventures',
  'clients',
  'finance',
  'learning',
  'wellness',
  'knowledge',
  'automations',
  'pilot',
  'remote',
  'analytics',
  'settings',
  'school',
  'waitlist',
  'history',
  'calendar-tasks',
  'agent',
];

export const SAFETY_POLICY_LABELS: Record<
  SafetyPolicy,
  { label: string; description: string }
> = {
  confirm_risky: {
    label: 'Confirm risky actions',
    description:
      'Auto-run safe actions (open apps, read screen, tasks, theme/focus). Pause for approval on destructive, financial, webhook, or external actions.',
  },
  confirm_all: {
    label: 'Confirm every action',
    description:
      'Pause every PC and in-platform mutation for explicit approval unless allowed for the current session.',
  },
  read_only: {
    label: 'Read-only until unlocked',
    description:
      'Require manual approval before executing any change on your Windows PC or inside HEIMDAL.',
  },
};

export const OLLAMA_FALLBACK_MODELS = [
  { id: 'qwen3.5:2b', label: 'Qwen 3.5 2B (Default Offline + Vision)' },
  { id: 'qwen2.5-coder:7b', label: 'Qwen 2.5 Coder 7B (Local Code & Tooling)' },
  { id: 'llama3.2-vision:11b', label: 'Llama 3.2 Vision 11B (Screen Reading)' },
  { id: 'gemma3:4b', label: 'Gemma 3 4B (Balanced Local Fallback)' },
];

export function resolveCanonicalRouteInput(raw: string): DomainRoute | null {
  const cleaned = raw.trim().toLowerCase().replace(/^\/+/, '');
  if ((ALL_CANONICAL_ROUTES as readonly string[]).includes(cleaned)) {
    return cleaned as DomainRoute;
  }
  const aliases: Record<string, DomainRoute> = {
    home: 'command-center',
    dashboard: 'command-center',
    overview: 'command-center',
    ai: 'intelligence',
    chat: 'intelligence',
    hub: 'intelligence',
    calendar: 'productivity',
    tasks: 'productivity',
    ideas: 'ventures',
    crm: 'clients',
    money: 'finance',
    budget: 'finance',
    study: 'learning',
    courses: 'learning',
    fitness: 'wellness',
    gym: 'wellness',
    notes: 'knowledge',
    inbox: 'knowledge',
    capture: 'knowledge',
    workflows: 'automations',
    devices: 'pilot',
    voice: 'pilot',
    orb: 'pilot',
    mirror: 'remote',
    screen: 'remote',
    'remote-desktop': 'remote',
    trophies: 'analytics',
    achievements: 'analytics',
    preferences: 'settings',
  };
  return aliases[cleaned] ?? null;
}

export function buildDiffFromObjects(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): DiffField[] {
  const format = (val: unknown): string => {
    if (val === undefined || val === null || val === '') return '(empty)';
    if (typeof val === 'boolean') return val ? 'Enabled' : 'Disabled';
    if (typeof val === 'number') return String(val);
    if (typeof val === 'string') return val.slice(0, 140);
    try {
      return JSON.stringify(val).slice(0, 160);
    } catch {
      return String(val).slice(0, 160);
    }
  };
  const out: DiffField[] = [];
  for (const key of Array.from(new Set([...Object.keys(before), ...Object.keys(after)]))) {
    const b = format(before[key]);
    const a = format(after[key]);
    if (b !== a) out.push({ field: key, before: b, after: a });
  }
  return out;
}

export function classifyClientActionFallback(
  domain: PilotDomain,
  toolName: string,
  args: Record<string, unknown> = {}
): { riskLevel: RiskLevel; riskReason: string } {
  const name = toolName.trim().toLowerCase();
  if (
    /format[_-]?disk|wipe[_-]?drive|steal[_-]?cred|disable[_-]?security|keylog/i.test(name)
  ) {
    return {
      riskLevel: 'blocked',
      riskReason: `Action "${name}" is permanently blocked by Heimdal safety guardrails.`,
    };
  }
  if (domain === 'desktop') {
    const confirmDesktop = new Set([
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
      'shutdown_pc',
      'restart_pc',
      'lock_pc',
      'install_software',
      'uninstall_software',
      'kill_process',
    ]);
    const safeDesktop = new Set([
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
    if (confirmDesktop.has(name) || !safeDesktop.has(name)) {
      return {
        riskLevel: 'confirm',
        riskReason: 'Desktop control action requires explicit confirmation.',
      };
    }
    return { riskLevel: 'safe', riskReason: 'Routine local inspection or app/media control.' };
  }

  if (
    name === 'delete_workspace_record' ||
    name === 'delete_custom_module' ||
    name === 'delete_custom_tool' ||
    name === 'bulk_update_records' ||
    name === 'revoke_device'
  ) {
    return {
      riskLevel: 'confirm',
      riskReason: 'Deleting records or changing security state requires approval.',
    };
  }
  if (name === 'manage_finance_transaction') {
    const amt = Number(args.amountKes ?? args.amount ?? 0);
    if (String(args.action || '').toLowerCase() === 'delete' || Math.abs(amt) >= 50_000) {
      return {
        riskLevel: 'confirm',
        riskReason: 'Deletions and high-value KES entries (>= 50,000) require confirmation.',
      };
    }
  }
  if (name === 'manage_automation_workflow') {
    const act = String(args.action || '').toLowerCase();
    if (act === 'delete' || act === 'trigger') {
      return {
        riskLevel: 'confirm',
        riskReason: 'Deleting or triggering outbound automations requires confirmation.',
      };
    }
  }
  if (name === 'manage_knowledge_capture') {
    const act = String(args.action || '').toLowerCase();
    if (act === 'delete_note' || act === 'delete_capture') {
      return {
        riskLevel: 'confirm',
        riskReason: 'Deleting knowledge items requires confirmation.',
      };
    }
  }
  if (
    name === 'update_workspace_preferences' &&
    (args.aiPermissionLevel !== undefined || args.pilotSafetyPolicy !== undefined)
  ) {
    return {
      riskLevel: 'confirm',
      riskReason: 'Changing AI permissions or Pilot safety policy requires approval.',
    };
  }
  return { riskLevel: 'safe', riskReason: 'Routine in-platform update (reversible via Undo).' };
}
