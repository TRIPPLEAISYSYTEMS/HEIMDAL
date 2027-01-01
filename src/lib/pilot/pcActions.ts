export type PcActionCategory = 'apps' | 'vision' | 'files' | 'shell' | 'browser';

export type PcActionFieldType = 'text' | 'textarea' | 'number' | 'select' | 'boolean';

export interface PcActionFieldDef {
  name: string;
  label: string;
  type: PcActionFieldType;
  placeholder?: string;
  required?: boolean;
  defaultValue?: string | number | boolean;
  options?: { value: string; label: string }[];
}

export interface PcActionDefinition {
  toolName: string;
  label: string;
  category: PcActionCategory;
  riskLevel: 'safe' | 'confirm';
  description: string;
  capabilityKey?: 'apps' | 'browser' | 'vision' | 'files' | 'shell' | 'uiAutomation' | 'remoteControl';
  fields: PcActionFieldDef[];
  quickSummary: (args: Record<string, unknown>) => string;
}

export const PC_ACTION_CATEGORIES: {
  id: PcActionCategory;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'apps',
    label: 'Apps, Windows & Media',
    shortLabel: 'Apps & Media',
    description: 'Launch apps, switch windows, control volume/media, clipboard, and PC power.',
  },
  {
    id: 'vision',
    label: 'Screen Vision & GUI Control',
    shortLabel: 'Vision & GUI',
    description: 'Capture screenshots, inspect UI elements, and drive mouse or keyboard input.',
  },
  {
    id: 'files',
    label: 'Files & Folders',
    shortLabel: 'Files',
    description: 'List, search, read, create, and organize files inside allowed user folders.',
  },
  {
    id: 'shell',
    label: 'Shell & PowerShell',
    shortLabel: 'Shell',
    description: 'Run terminal commands and scripts — always gated by explicit approval.',
  },
  {
    id: 'browser',
    label: 'Browser Automation',
    shortLabel: 'Browser',
    description: 'Open URLs, read page text, click elements, and fill or submit forms.',
  },
];

export const PC_ACTIONS_CATALOG: PcActionDefinition[] = [
  // Apps, windows, media, clipboard, system
  {
    toolName: 'open_app',
    label: 'Open App',
    category: 'apps',
    riskLevel: 'safe',
    description: 'Launch an allowlisted Windows application (VS Code, Chrome, Terminal, Notepad, etc.).',
    capabilityKey: 'apps',
    fields: [
      {
        name: 'app',
        label: 'App Name',
        type: 'text',
        placeholder: 'VS Code, Chrome, Terminal, Notepad, Calculator...',
        required: true,
      },
    ],
    quickSummary: (a) => `Open app: ${String(a.app ?? 'app')}`,
  },
  {
    toolName: 'list_windows',
    label: 'List Open Windows',
    category: 'apps',
    riskLevel: 'safe',
    description: 'Return titles of visible desktop windows.',
    capabilityKey: 'apps',
    fields: [],
    quickSummary: () => 'List open desktop windows',
  },
  {
    toolName: 'focus_window',
    label: 'Focus Window',
    category: 'apps',
    riskLevel: 'safe',
    description: 'Bring an open window matching the title to the front.',
    capabilityKey: 'apps',
    fields: [
      { name: 'title', label: 'Window Title Match', type: 'text', placeholder: 'Visual Studio Code', required: true },
    ],
    quickSummary: (a) => `Focus window matching "${String(a.title ?? '')}"`,
  },
  {
    toolName: 'set_volume',
    label: 'Set Volume',
    category: 'apps',
    riskLevel: 'safe',
    description: 'Set system volume level (0–100) or toggle mute.',
    capabilityKey: 'apps',
    fields: [
      { name: 'level', label: 'Volume (0-100)', type: 'number', defaultValue: 50, placeholder: '50' },
      { name: 'mute', label: 'Mute Audio', type: 'boolean', defaultValue: false },
    ],
    quickSummary: (a) => (a.mute ? 'Toggle system mute' : `Set volume to ${String(a.level ?? 50)}%`),
  },
  {
    toolName: 'media_control',
    label: 'Media Control',
    category: 'apps',
    riskLevel: 'safe',
    description: 'Control system playback (play/pause, next, previous, stop).',
    capabilityKey: 'apps',
    fields: [
      {
        name: 'command',
        label: 'Media Action',
        type: 'select',
        defaultValue: 'play_pause',
        options: [
          { value: 'play_pause', label: 'Play / Pause' },
          { value: 'next', label: 'Next Track' },
          { value: 'previous', label: 'Previous Track' },
          { value: 'stop', label: 'Stop' },
        ],
      },
    ],
    quickSummary: (a) => `Media: ${String(a.command ?? 'play_pause').replace('_', ' ')}`,
  },
  {
    toolName: 'copy_to_clipboard',
    label: 'Copy to Clipboard',
    category: 'apps',
    riskLevel: 'safe',
    description: 'Place text onto the Windows clipboard.',
    capabilityKey: 'apps',
    fields: [{ name: 'text', label: 'Text', type: 'textarea', placeholder: 'Text to copy...', required: true }],
    quickSummary: () => 'Copy text to PC clipboard',
  },
  {
    toolName: 'read_clipboard',
    label: 'Read Clipboard',
    category: 'apps',
    riskLevel: 'safe',
    description: 'Inspect current plain text stored on the PC clipboard.',
    capabilityKey: 'apps',
    fields: [],
    quickSummary: () => 'Read text from PC clipboard',
  },
  {
    toolName: 'get_system_info',
    label: 'System Status',
    category: 'apps',
    riskLevel: 'safe',
    description: 'Read OS version, CPU, RAM, and disk status summary.',
    capabilityKey: 'apps',
    fields: [],
    quickSummary: () => 'Read PC system status',
  },
  {
    toolName: 'get_battery_status',
    label: 'Battery Status',
    category: 'apps',
    riskLevel: 'safe',
    description: 'Check laptop battery percentage and AC charging state.',
    capabilityKey: 'apps',
    fields: [],
    quickSummary: () => 'Read PC battery status',
  },
  {
    toolName: 'kill_process',
    label: 'Close Process',
    category: 'apps',
    riskLevel: 'confirm',
    description: 'Terminate a running process by name (requires approval).',
    capabilityKey: 'apps',
    fields: [{ name: 'name', label: 'Process Name', type: 'text', placeholder: 'notepad.exe', required: true }],
    quickSummary: (a) => `Stop process "${String(a.name ?? '')}"`,
  },
  {
    toolName: 'lock_pc',
    label: 'Lock PC',
    category: 'apps',
    riskLevel: 'confirm',
    description: 'Lock the Windows desktop session (requires approval).',
    capabilityKey: 'apps',
    fields: [],
    quickSummary: () => 'Lock Windows desktop session',
  },
  {
    toolName: 'restart_pc',
    label: 'Restart PC',
    category: 'apps',
    riskLevel: 'confirm',
    description: 'Restart the PC after confirmation.',
    capabilityKey: 'apps',
    fields: [],
    quickSummary: () => 'Restart Windows PC',
  },
  {
    toolName: 'shutdown_pc',
    label: 'Shutdown PC',
    category: 'apps',
    riskLevel: 'confirm',
    description: 'Shut down the PC after confirmation.',
    capabilityKey: 'apps',
    fields: [],
    quickSummary: () => 'Shut down Windows PC',
  },

  // Screen vision & GUI automation
  {
    toolName: 'read_screen',
    label: 'Read Screen (Screenshot)',
    category: 'vision',
    riskLevel: 'safe',
    description: 'Capture a compressed screenshot preview and active window title.',
    capabilityKey: 'vision',
    fields: [
      {
        name: 'quality',
        label: 'Preview Quality',
        type: 'select',
        defaultValue: 'eco',
        options: [
          { value: 'eco', label: 'Fast (Eco)' },
          { value: 'balanced', label: 'Balanced' },
          { value: 'sharp', label: 'Sharp' },
        ],
      },
    ],
    quickSummary: () => 'Capture and read current PC screen',
  },
  {
    toolName: 'inspect_ui',
    label: 'Inspect UI Controls',
    category: 'vision',
    riskLevel: 'safe',
    description: 'Read visible buttons, inputs, and labels from the active window.',
    capabilityKey: 'uiAutomation',
    fields: [{ name: 'maxItems', label: 'Max Controls', type: 'number', defaultValue: 40 }],
    quickSummary: () => 'Inspect active window UI controls',
  },
  {
    toolName: 'mouse_click',
    label: 'Click Screen Position',
    category: 'vision',
    riskLevel: 'safe',
    description: 'Click at normalized screen coordinates (0.0–1.0).',
    capabilityKey: 'remoteControl',
    fields: [
      { name: 'x', label: 'X (0.0 - 1.0)', type: 'number', defaultValue: 0.5, required: true },
      { name: 'y', label: 'Y (0.0 - 1.0)', type: 'number', defaultValue: 0.5, required: true },
      {
        name: 'button',
        label: 'Button',
        type: 'select',
        defaultValue: 'left',
        options: [
          { value: 'left', label: 'Left Click' },
          { value: 'right', label: 'Right Click' },
          { value: 'double', label: 'Double Click' },
        ],
      },
    ],
    quickSummary: (a) => `Click (${String(a.x ?? 0.5)}, ${String(a.y ?? 0.5)})`,
  },
  {
    toolName: 'type_text',
    label: 'Type Text',
    category: 'vision',
    riskLevel: 'safe',
    description: 'Type plain text into the currently focused field (cursor failsafe active).',
    capabilityKey: 'remoteControl',
    fields: [{ name: 'text', label: 'Text to Type', type: 'textarea', placeholder: 'Hello from Heimdal', required: true }],
    quickSummary: (a) => `Type text (${String(a.text ?? '').length} chars)`,
  },
  {
    toolName: 'press_key_combo',
    label: 'Press Shortcut',
    category: 'vision',
    riskLevel: 'safe',
    description: 'Send an allowlisted keyboard shortcut to the active window.',
    capabilityKey: 'remoteControl',
    fields: [
      {
        name: 'combo',
        label: 'Key Combo',
        type: 'select',
        defaultValue: 'enter',
        options: [
          { value: 'enter', label: 'Enter' },
          { value: 'esc', label: 'Escape' },
          { value: 'tab', label: 'Tab' },
          { value: 'space', label: 'Space' },
          { value: 'ctrl+c', label: 'Ctrl + C' },
          { value: 'ctrl+v', label: 'Ctrl + V' },
          { value: 'ctrl+s', label: 'Ctrl + S' },
          { value: 'ctrl+a', label: 'Ctrl + A' },
          { value: 'ctrl+z', label: 'Ctrl + Z' },
          { value: 'alt+tab', label: 'Alt + Tab' },
        ],
      },
    ],
    quickSummary: (a) => `Press ${String(a.combo ?? 'enter')}`,
  },
  {
    toolName: 'scroll_screen',
    label: 'Scroll Screen',
    category: 'vision',
    riskLevel: 'safe',
    description: 'Scroll vertically on the active window.',
    capabilityKey: 'remoteControl',
    fields: [
      {
        name: 'direction',
        label: 'Direction',
        type: 'select',
        defaultValue: 'down',
        options: [
          { value: 'down', label: 'Down' },
          { value: 'up', label: 'Up' },
        ],
      },
      { name: 'amount', label: 'Steps', type: 'number', defaultValue: 5 },
    ],
    quickSummary: (a) => `Scroll ${String(a.direction ?? 'down')}`,
  },

  // Files & folders (confined to user workspace folders)
  {
    toolName: 'list_files',
    label: 'List Folder Contents',
    category: 'files',
    riskLevel: 'safe',
    description: 'List files inside Desktop, Documents, Downloads, or Pictures.',
    capabilityKey: 'files',
    fields: [
      {
        name: 'folder',
        label: 'User Folder',
        type: 'select',
        defaultValue: 'Downloads',
        options: [
          { value: 'Downloads', label: 'Downloads' },
          { value: 'Documents', label: 'Documents' },
          { value: 'Desktop', label: 'Desktop' },
          { value: 'Pictures', label: 'Pictures' },
        ],
      },
      { name: 'subpath', label: 'Optional Subfolder', type: 'text', placeholder: 'Invoices' },
    ],
    quickSummary: (a) => `List files in ${String(a.folder ?? 'Downloads')}`,
  },
  {
    toolName: 'search_files',
    label: 'Search Files',
    category: 'files',
    riskLevel: 'safe',
    description: 'Find matching filenames across safe user folders.',
    capabilityKey: 'files',
    fields: [
      { name: 'query', label: 'Filename Match', type: 'text', placeholder: 'invoice', required: true },
      {
        name: 'folder',
        label: 'Base Folder',
        type: 'select',
        defaultValue: 'Documents',
        options: [
          { value: 'Documents', label: 'Documents' },
          { value: 'Downloads', label: 'Downloads' },
          { value: 'Desktop', label: 'Desktop' },
          { value: 'Pictures', label: 'Pictures' },
        ],
      },
    ],
    quickSummary: (a) => `Search "${String(a.query ?? '')}" in ${String(a.folder ?? 'Documents')}`,
  },
  {
    toolName: 'read_file',
    label: 'Read Text File',
    category: 'files',
    riskLevel: 'safe',
    description: 'Read a text/markdown/code file (preview capped safely) inside user folders.',
    capabilityKey: 'files',
    fields: [
      {
        name: 'folder',
        label: 'Base Folder',
        type: 'select',
        defaultValue: 'Documents',
        options: [
          { value: 'Documents', label: 'Documents' },
          { value: 'Downloads', label: 'Downloads' },
          { value: 'Desktop', label: 'Desktop' },
        ],
      },
      { name: 'path', label: 'Relative File Path', type: 'text', placeholder: 'notes/todo.txt', required: true },
    ],
    quickSummary: (a) => `Read file ${String(a.folder ?? 'Documents')}/${String(a.path ?? '')}`,
  },
  {
    toolName: 'create_file',
    label: 'Create New File',
    category: 'files',
    riskLevel: 'safe',
    description: 'Create a new file (refuses to overwrite existing files).',
    capabilityKey: 'files',
    fields: [
      {
        name: 'folder',
        label: 'Base Folder',
        type: 'select',
        defaultValue: 'Documents',
        options: [
          { value: 'Documents', label: 'Documents' },
          { value: 'Downloads', label: 'Downloads' },
          { value: 'Desktop', label: 'Desktop' },
        ],
      },
      { name: 'path', label: 'Relative File Path', type: 'text', placeholder: 'Heimdal/summary.md', required: true },
      { name: 'content', label: 'Content', type: 'textarea', placeholder: '# Notes\n...', required: true },
    ],
    quickSummary: (a) => `Create ${String(a.folder ?? 'Documents')}/${String(a.path ?? '')}`,
  },
  {
    toolName: 'organize_files',
    label: 'Organize Folder by Type',
    category: 'files',
    riskLevel: 'confirm',
    description: 'Group loose files into subfolders (Images, Documents, Archives, etc.). Requires approval.',
    capabilityKey: 'files',
    fields: [
      {
        name: 'folder',
        label: 'Folder to Organize',
        type: 'select',
        defaultValue: 'Downloads',
        options: [
          { value: 'Downloads', label: 'Downloads' },
          { value: 'Desktop', label: 'Desktop' },
          { value: 'Documents', label: 'Documents' },
        ],
      },
    ],
    quickSummary: (a) => `Organize ${String(a.folder ?? 'Downloads')} into subfolders`,
  },
  {
    toolName: 'move_file',
    label: 'Move / Rename File',
    category: 'files',
    riskLevel: 'confirm',
    description: 'Move or rename a file inside allowed user folders (requires approval).',
    capabilityKey: 'files',
    fields: [
      {
        name: 'folder',
        label: 'Base Folder',
        type: 'select',
        defaultValue: 'Downloads',
        options: [
          { value: 'Downloads', label: 'Downloads' },
          { value: 'Documents', label: 'Documents' },
          { value: 'Desktop', label: 'Desktop' },
        ],
      },
      { name: 'sourcePath', label: 'Source Relative Path', type: 'text', required: true },
      { name: 'targetPath', label: 'Target Relative Path', type: 'text', required: true },
    ],
    quickSummary: (a) => `Move ${String(a.sourcePath ?? '')} → ${String(a.targetPath ?? '')}`,
  },
  {
    toolName: 'delete_file',
    label: 'Delete File',
    category: 'files',
    riskLevel: 'confirm',
    description: 'Move a file inside allowed user folders to delete queue (always requires approval).',
    capabilityKey: 'files',
    fields: [
      {
        name: 'folder',
        label: 'Base Folder',
        type: 'select',
        defaultValue: 'Downloads',
        options: [
          { value: 'Downloads', label: 'Downloads' },
          { value: 'Documents', label: 'Documents' },
          { value: 'Desktop', label: 'Desktop' },
        ],
      },
      { name: 'path', label: 'Relative File Path', type: 'text', required: true },
    ],
    quickSummary: (a) => `Delete ${String(a.folder ?? 'Downloads')}/${String(a.path ?? '')}`,
  },

  // Shell & PowerShell (approval-gated)
  {
    toolName: 'run_powershell',
    label: 'Run PowerShell',
    category: 'shell',
    riskLevel: 'confirm',
    description: 'Execute a PowerShell command with timeout & output cap after explicit approval.',
    capabilityKey: 'shell',
    fields: [
      { name: 'command', label: 'PowerShell Command', type: 'textarea', placeholder: 'Get-Process | Select-Object -First 5', required: true },
      { name: 'timeoutSec', label: 'Timeout (sec, max 30)', type: 'number', defaultValue: 15 },
    ],
    quickSummary: (a) => `PowerShell: ${String(a.command ?? '').slice(0, 80)}`,
  },
  {
    toolName: 'run_shell',
    label: 'Run Shell Command',
    category: 'shell',
    riskLevel: 'confirm',
    description: 'Execute a shell command with timeout & output cap after explicit approval.',
    capabilityKey: 'shell',
    fields: [
      { name: 'command', label: 'Shell Command', type: 'textarea', placeholder: 'git status', required: true },
      { name: 'timeoutSec', label: 'Timeout (sec, max 30)', type: 'number', defaultValue: 15 },
    ],
    quickSummary: (a) => `Shell: ${String(a.command ?? '').slice(0, 80)}`,
  },

  // Browser automation
  {
    toolName: 'open_url_safe',
    label: 'Open Safe URL',
    category: 'browser',
    riskLevel: 'safe',
    description: 'Open an http:// or https:// website in your default browser.',
    capabilityKey: 'browser',
    fields: [{ name: 'url', label: 'URL', type: 'text', placeholder: 'https://github.com', required: true }],
    quickSummary: (a) => `Open URL: ${String(a.url ?? '')}`,
  },
  {
    toolName: 'browser_open',
    label: 'Browser Navigate (Automation)',
    category: 'browser',
    riskLevel: 'safe',
    description: 'Open a URL in the automation browser session and return its title.',
    capabilityKey: 'browser',
    fields: [{ name: 'url', label: 'URL', type: 'text', placeholder: 'https://example.com', required: true }],
    quickSummary: (a) => `Navigate browser to ${String(a.url ?? '')}`,
  },
  {
    toolName: 'browser_read_page',
    label: 'Read Page Text',
    category: 'browser',
    riskLevel: 'safe',
    description: 'Extract readable text summary from a public http/https webpage.',
    capabilityKey: 'browser',
    fields: [{ name: 'url', label: 'Optional URL', type: 'text', placeholder: 'Leave blank for current tab' }],
    quickSummary: (a) => (a.url ? `Read webpage ${String(a.url)}` : 'Read active browser page'),
  },
  {
    toolName: 'browser_click',
    label: 'Click Page Element',
    category: 'browser',
    riskLevel: 'safe',
    description: 'Click a visible button or link inside the automation browser.',
    capabilityKey: 'browser',
    fields: [
      { name: 'selector', label: 'CSS Selector or Text', type: 'text', placeholder: 'button:has-text("Next")', required: true },
    ],
    quickSummary: (a) => `Click element "${String(a.selector ?? '')}"`,
  },
  {
    toolName: 'browser_fill',
    label: 'Fill Form Field',
    category: 'browser',
    riskLevel: 'safe',
    description: 'Fill a text field on the active automation page (does not submit).',
    capabilityKey: 'browser',
    fields: [
      { name: 'selector', label: 'Field Selector', type: 'text', placeholder: 'input[name="q"]', required: true },
      { name: 'value', label: 'Text Value', type: 'text', placeholder: 'Search query', required: true },
    ],
    quickSummary: (a) => `Fill "${String(a.selector ?? '')}"`,
  },
  {
    toolName: 'submit_form',
    label: 'Submit Web Form',
    category: 'browser',
    riskLevel: 'confirm',
    description: 'Submit the active web form (always requires explicit human approval).',
    capabilityKey: 'browser',
    fields: [
      { name: 'selector', label: 'Submit Button Selector', type: 'text', placeholder: 'button[type="submit"]' },
    ],
    quickSummary: () => 'Submit active browser form',
  },
];

export const PC_ACTION_BY_NAME = new Map<string, PcActionDefinition>(
  PC_ACTIONS_CATALOG.map((item) => [item.toolName, item])
);
