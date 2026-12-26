import { resolveCanonicalRouteInput, type PilotActionRecord, type PilotDomain } from './platformRiskClient';

export interface ParsedPilotCommand {
  domain: PilotDomain;
  toolName: string;
  summary: string;
  args: Record<string, unknown>;
  deviceId?: string;
  source: PilotActionRecord['source'];
}

const WINDOWS_APP_KEYWORDS =
  /\b(vscode|vs\s+code|visual\s+studio|notepad|calculator|calc|file\s+explorer|explorer|windows\s+terminal|terminal|chrome|msedge|edge|browser|spotify|discord|word|excel|powerpoint|outlook)\b/i;

const DESKTOP_INTENT_PATTERNS = [
  /\b(lock\s+pc|lock\s+screen|lock\s+computer|lock\s+windows)\b/i,
  /\b(restart|reboot|shutdown|shut\s+down|power\s+off)\b/i,
  /\b(powershell|cmd\.exe|run\s+shell|terminal\s+command|execute\s+script)\b/i,
  /\b(battery|charge\s+level|power\s+status)\b/i,
  /\b(pc\s+status|system\s+info|sysinfo|uptime|cpu|ram|memory\s+usage)\b/i,
  /\b(read\s+screen|my\s+screen|pc\s+screen|screenshot|what'?s\s+on\s+my\s+pc|active\s+window)\b/i,
  /\b(volume|mute|unmute|pause\s+media|play\s+media|next\s+track|previous\s+track|skip\s+song)\b/i,
  /\b(list\s+windows|open\s+windows|running\s+apps)\b/i,
  /\b(delete\s+file|remove\s+file|send\s+email|send\s+message|whatsapp|telegram)\b/i,
  /\b(on\s+(my\s+)?(pc|computer|desktop|laptop|windows))\b/i,
];

const PLATFORM_INTENT_PATTERNS = [
  /\b(light\s+mode|dark\s+mode|god\s+mode)\b/i,
  /\b(pause\s+focus|unlock\s+focus|lock\s+focus|enable\s+focus|focus\s+lock)\b/i,
  /\b(kes|ksh|expense|income|budget|invoice)\b/i,
  /\b(delete\s+task|add\s+task|create\s+task|note|reminder|habit|workout|study|course|venture|client)\b/i,
];

/**
 * Automatically determines whether a natural-language instruction belongs to
 * the Heimdal Workspace ("platform") or the paired Windows PC ("desktop").
 */
export function inferCommandDomain(
  rawText: string,
  fallbackDomain: PilotDomain = 'platform'
): PilotDomain {
  const text = rawText.trim();
  const low = text.toLowerCase();
  if (!text) return fallbackDomain;

  // Explicit URL opening targets the PC browser when phrased with open/go to/browse
  if (/^(open|go\s+to|browse)\s+https?:\/\//i.test(text)) {
    return 'desktop';
  }

  // Explicit PC-only intents
  if (DESKTOP_INTENT_PATTERNS.some((re) => re.test(text))) {
    return 'desktop';
  }

  // "open/go to <platform module>" routes to Heimdal Workspace
  if (low.startsWith('go to ') || low.startsWith('open ')) {
    const target = low.replace(/^(go to|open)\s+/, '').trim();
    if (WINDOWS_APP_KEYWORDS.test(target)) {
      return 'desktop';
    }
    if (resolveCanonicalRouteInput(target)) {
      return 'platform';
    }
    if (low.startsWith('open ') && !target.includes('note') && !target.includes('task')) {
      return 'desktop';
    }
  }

  if (low.startsWith('copy ') || low.startsWith('run ') || low.startsWith('launch ')) {
    return 'desktop';
  }

  if (PLATFORM_INTENT_PATTERNS.some((re) => re.test(text))) {
    return 'platform';
  }

  return fallbackDomain;
}

/**
 * Single unified entry point that merges Workspace + PC instructions seamlessly
 * without requiring the user to toggle between separate modes.
 */
export function parseUnifiedCommand(
  rawText: string,
  options?: {
    source?: PilotActionRecord['source'];
    windowsDeviceId?: string;
    fallbackDomain?: PilotDomain;
  }
): ParsedPilotCommand {
  const domain = inferCommandDomain(rawText, options?.fallbackDomain ?? 'platform');
  return parsePilotCommand(rawText, domain, options);
}

export function parsePilotCommand(
  rawText: string,
  targetDomain: PilotDomain,
  options?: {
    source?: PilotActionRecord['source'];
    windowsDeviceId?: string;
  }
): ParsedPilotCommand {
  const text = rawText.trim();
  const low = text.toLowerCase();
  const source = options?.source ?? 'voice';

  if (targetDomain === 'platform') {
    if (low.includes('light mode')) {
      return {
        domain: 'platform',
        toolName: 'update_workspace_preferences',
        summary: 'Switch HEIMDAL theme to light mode',
        args: { theme: 'light' },
        source,
      };
    }
    if (low.includes('dark mode')) {
      return {
        domain: 'platform',
        toolName: 'update_workspace_preferences',
        summary: 'Switch HEIMDAL theme to dark mode',
        args: { theme: 'dark' },
        source,
      };
    }
    if (low.includes('god mode')) {
      return {
        domain: 'platform',
        toolName: 'update_workspace_preferences',
        summary: 'Switch HEIMDAL theme to God Mode',
        args: { theme: 'god' },
        source,
      };
    }
    if (low.includes('pause focus') || low.includes('unlock focus')) {
      return {
        domain: 'platform',
        toolName: 'update_workspace_preferences',
        summary: 'Pause Focus Lock',
        args: { focusLockActive: false },
        source,
      };
    }
    if (low.includes('lock focus') || low.includes('enable focus')) {
      return {
        domain: 'platform',
        toolName: 'update_workspace_preferences',
        summary: 'Enable Focus Lock',
        args: { focusLockActive: true },
        source,
      };
    }
    if (low.startsWith('go to ') || low.startsWith('open ')) {
      const target = low.replace(/^(go to|open)\s+/, '').trim();
      const route = resolveCanonicalRouteInput(target);
      if (route) {
        return {
          domain: 'platform',
          toolName: 'navigate_to_domain',
          summary: `Navigate to ${route}`,
          args: { route },
          source,
        };
      }
      return {
        domain: 'platform',
        toolName: 'create_note',
        summary: `Capture note: "${text}"`,
        args: { title: text.slice(0, 60), content: text },
        source,
      };
    }
    if (low.startsWith('delete ')) {
      const title = text.replace(/^delete\s+/i, '').trim();
      return {
        domain: 'platform',
        toolName: 'delete_workspace_record',
        summary: `Delete task "${title}"`,
        args: { recordType: 'task', matchTitle: title },
        source,
      };
    }
    if (low.startsWith('log ') && low.includes('kes')) {
      const amountMatch = text.match(/([\d,]+(?:\.\d+)?)/);
      const amount = amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : 0;
      return {
        domain: 'platform',
        toolName: 'manage_finance_transaction',
        summary: `Log KES ${(amount || 1000).toLocaleString()} transaction`,
        args: {
          action: 'log',
          type: low.includes('income') || low.includes('paid') ? 'income' : 'expense',
          description: text,
          amountKes: amount || 1000,
          category: 'Operations',
        },
        source,
      };
    }
    return {
      domain: 'platform',
      toolName: 'create_task',
      summary: `Create priority task: "${text}"`,
      args: { title: text, tag: 'Deep Focus', duration: '30m' },
      source,
    };
  }

  // Desktop command routing mapped directly to server DESKTOP_SAFE_TOOLS / DESKTOP_CONFIRM_TOOLS
  const urlMatch = text.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch && (low.startsWith('open ') || low.startsWith('go to ') || low.startsWith('browse '))) {
    try {
      const parsedUrl = new URL(urlMatch[0]);
      if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
        return {
          domain: 'desktop',
          deviceId: options?.windowsDeviceId,
          toolName: 'open_url_safe',
          summary: `Open ${parsedUrl.hostname} on PC`,
          args: { url: parsedUrl.toString(), prompt: text },
          source,
        };
      }
    } catch {
      // Fall through to normal app/confirm handling
    }
  }

  if (/\b(lock\s+pc|lock\s+screen|lock\s+computer|lock\s+windows)\b/.test(low)) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'lock_pc',
      summary: text,
      args: { prompt: text },
      source,
    };
  }
  if (/\b(restart|reboot)\b/.test(low)) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'restart_pc',
      summary: text,
      args: { prompt: text },
      source,
    };
  }
  if (/\b(shutdown|shut\s+down|power\s+off)\b/.test(low)) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'shutdown_pc',
      summary: text,
      args: { prompt: text },
      source,
    };
  }
  if (/\b(powershell|cmd\.exe|run\s+shell|terminal\s+command|execute\s+script)\b/.test(low) || low.startsWith('run ')) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: low.includes('powershell') ? 'run_powershell' : 'run_shell',
      summary: text,
      args: { prompt: text },
      source,
    };
  }
  if (/\b(delete|remove\s+file|erase)\b/.test(low)) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'delete_file',
      summary: text,
      args: { prompt: text },
      source,
    };
  }
  if (/\b(send\s+email|email\s+)\b/.test(low)) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'send_email',
      summary: text,
      args: { prompt: text },
      source,
    };
  }
  if (/\b(send\s+message|whatsapp|telegram|slack|send\s+)\b/.test(low)) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'send_message',
      summary: text,
      args: { prompt: text },
      source,
    };
  }
  if (/\b(battery|charge\s+level|power\s+status)\b/.test(low)) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'get_battery_status',
      summary: text || 'Check Windows PC battery',
      args: { prompt: text },
      source,
    };
  }
  if (/\b(pc\s+status|system\s+info|sysinfo|uptime|cpu|ram|memory\s+usage)\b/.test(low)) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'get_system_info',
      summary: text || 'Get Windows PC system info',
      args: { prompt: text },
      source,
    };
  }
  if (/\b(screen|screenshot|what'?s\s+on\s+my\s+pc|active\s+window)\b/.test(low)) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'read_screen',
      summary: text || 'Read Windows PC screen',
      args: { prompt: text },
      source,
    };
  }
  if (/\b(volume|mute|unmute)\b/.test(low)) {
    const levelMatch = low.match(/\b(\d{1,3})\b/);
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'set_volume',
      summary: text,
      args: {
        prompt: text,
        ...(levelMatch ? { level: Math.min(100, Math.max(0, Number(levelMatch[1]))) } : {}),
      },
      source,
    };
  }
  if (/\b(pause|play|resume|next\s+track|previous\s+track|skip\s+song|media)\b/.test(low)) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'media_control',
      summary: text,
      args: { prompt: text },
      source,
    };
  }
  if (/\b(list\s+windows|open\s+windows|running\s+apps)\b/.test(low)) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'list_windows',
      summary: text,
      args: { prompt: text },
      source,
    };
  }
  if (low.startsWith('copy ')) {
    return {
      domain: 'desktop',
      deviceId: options?.windowsDeviceId,
      toolName: 'copy_to_clipboard',
      summary: text,
      args: { text: text.replace(/^copy\s+/i, '').trim(), prompt: text },
      source,
    };
  }

  return {
    domain: 'desktop',
    deviceId: options?.windowsDeviceId,
    toolName: 'open_app',
    summary: text,
    args: { app: text.replace(/^(open|launch|start)\s+/i, '').trim(), prompt: text },
    source,
  };
}
