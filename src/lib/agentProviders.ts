export type AgentProviderId =
  | 'gemini'
  | 'nvidia'
  | 'qwen'
  | 'openai'
  | 'anthropic'
  | 'groq'
  | 'deepseek'
  | 'mistral'
  | 'openrouter'
  | 'together'
  | 'xai'
  | 'fireworks'
  | 'custom';

export type AgentVoiceName = 'Zephyr' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir';

export type AgentReasoningDepth = 'fast' | 'balanced' | 'deep';

export interface AgentProviderModelOption {
  id: string;
  label: string;
  tierHint: string;
}

export interface AgentProviderDefinition {
  id: AgentProviderId;
  name: string;
  envVar: string;
  protocol: 'gemini' | 'openai-compatible' | 'anthropic';
  baseUrl?: string;
  description: string;
  supportsTools: boolean;
  supportsVoiceLive: boolean;
  supportsFiles: 'multimodal' | 'vision' | 'text';
  models: AgentProviderModelOption[];
}

export interface AgentProviderStatus extends AgentProviderDefinition {
  configured: boolean;
}

export interface AgentSettings {
  provider: AgentProviderId;
  model: string;
  agentName: string;
  customContext: string;
  standingInstructions: string;
  voiceName: AgentVoiceName;
  reasoningDepth: AgentReasoningDepth;
  apiBaseUrl?: string;
}

export const AGENT_VOICE_OPTIONS: { id: AgentVoiceName; label: string; character: string }[] = [
  { id: 'Zephyr', label: 'Zephyr', character: 'Crisp & Focused' },
  { id: 'Kore', label: 'Kore', character: 'Calm & Clear' },
  { id: 'Puck', label: 'Puck', character: 'Energetic & Direct' },
  { id: 'Charon', label: 'Charon', character: 'Deep & Analytical' },
  { id: 'Fenrir', label: 'Fenrir', character: 'Bold & Grounded' },
];

export const AGENT_PROVIDERS: AgentProviderDefinition[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    envVar: 'GEMINI_API_KEY',
    protocol: 'gemini',
    description: 'Native Gemini 4 models, multimodal files, function calling & Gemini 4 Live voice.',
    supportsTools: true,
    supportsVoiceLive: true,
    supportsFiles: 'multimodal',
    models: [
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', tierHint: 'General & Deep Agent' },
      { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', tierHint: 'Fast Tasks' },
    ],
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    envVar: 'NVIDIA_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://integrate.api.nvidia.com/v1/chat/completions',
    description: 'NVIDIA NIM endpoints for Nemotron, Llama 3.3, Qwen & DeepSeek inference.',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      { id: 'meta/llama-3.3-70b-instruct', label: 'Llama 3.3 70B Instruct', tierHint: 'Tool Agent' },
      {
        id: 'nvidia/llama-3.1-nemotron-70b-instruct',
        label: 'Nemotron 70B Instruct',
        tierHint: 'Balanced',
      },
      { id: 'qwen/qwen2.5-72b-instruct', label: 'Qwen 2.5 72B (NIM)', tierHint: 'Structured' },
      { id: 'deepseek-ai/deepseek-r1', label: 'DeepSeek R1 (NIM)', tierHint: 'Reasoning' },
    ],
  },
  {
    id: 'qwen',
    name: 'Alibaba Qwen (DashScope)',
    envVar: 'QWEN_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
    description: 'Qwen flagship models via DashScope OpenAI-compatible API.',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'vision',
    models: [
      { id: 'qwen-max', label: 'Qwen Max', tierHint: 'Flagship' },
      { id: 'qwen-plus', label: 'Qwen Plus', tierHint: 'Balanced' },
      { id: 'qwen-turbo', label: 'Qwen Turbo', tierHint: 'Fast' },
      { id: 'qwen2.5-72b-instruct', label: 'Qwen 2.5 72B Instruct', tierHint: 'Open Weights' },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    envVar: 'OPENAI_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1/chat/completions',
    description: 'GPT-4.1, GPT-4o & o3-mini with full structured tool calling.',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'vision',
    models: [
      { id: 'gpt-4.1', label: 'GPT-4.1', tierHint: 'Flagship' },
      { id: 'gpt-4o', label: 'GPT-4o', tierHint: 'Multimodal' },
      { id: 'o3-mini', label: 'o3-mini', tierHint: 'Reasoning' },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    envVar: 'ANTHROPIC_API_KEY',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1/messages',
    description: 'Claude Sonnet & Haiku models with native tool use.',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'vision',
    models: [
      { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4', tierHint: 'Flagship' },
      { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet', tierHint: 'Reasoning' },
      { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku', tierHint: 'Fast' },
    ],
  },
  {
    id: 'groq',
    name: 'Groq LPU',
    envVar: 'GROQ_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
    description: 'Ultra-low-latency Llama & Qwen inference on Groq LPUs.',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile', tierHint: 'Fast' },
      { id: 'qwen-qwq-32b', label: 'Qwen QwQ 32B', tierHint: 'Reasoning' },
      { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant', tierHint: 'Instant' },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    envVar: 'DEEPSEEK_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com/v1/chat/completions',
    description: 'DeepSeek V3 Chat and R1 Reasoner endpoints.',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek Chat (V3)', tierHint: 'General' },
      { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner (R1)', tierHint: 'Deep Reasoning' },
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    envVar: 'MISTRAL_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.mistral.ai/v1/chat/completions',
    description: 'Mistral Large, Medium & Codestral tool-calling models.',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      { id: 'mistral-large-latest', label: 'Mistral Large', tierHint: 'Flagship' },
      { id: 'mistral-medium-latest', label: 'Mistral Medium', tierHint: 'Balanced' },
      { id: 'codestral-latest', label: 'Codestral', tierHint: 'Technical' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    envVar: 'OPENROUTER_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
    description: 'Unified routing across 100+ frontier & open-weight models.',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'vision',
    models: [
      { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro (OR)', tierHint: 'Frontier' },
      { id: 'anthropic/claude-sonnet-4', label: 'Claude Sonnet 4 (OR)', tierHint: 'Agentic' },
      { id: 'qwen/qwen-2.5-72b-instruct', label: 'Qwen 2.5 72B (OR)', tierHint: 'Open' },
      {
        id: 'nvidia/llama-3.1-nemotron-70b-instruct',
        label: 'Nemotron 70B (OR)',
        tierHint: 'NVIDIA',
      },
    ],
  },
  {
    id: 'together',
    name: 'Together AI',
    envVar: 'TOGETHER_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.together.xyz/v1/chat/completions',
    description: 'High-speed serverless open-weight inference for Qwen, Llama & DeepSeek.',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      { id: 'Qwen/Qwen2.5-72B-Instruct-Turbo', label: 'Qwen 2.5 72B Turbo', tierHint: 'Fast' },
      {
        id: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        label: 'Llama 3.3 70B Turbo',
        tierHint: 'General',
      },
      { id: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek V3', tierHint: 'Reasoning' },
    ],
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    envVar: 'XAI_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.x.ai/v1/chat/completions',
    description: 'xAI Grok 3 and Grok 3 Mini with function calling.',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      { id: 'grok-3', label: 'Grok 3', tierHint: 'Flagship' },
      { id: 'grok-3-mini', label: 'Grok 3 Mini', tierHint: 'Fast' },
    ],
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    envVar: 'FIREWORKS_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.fireworks.ai/inference/v1/chat/completions',
    description: 'Low-latency production inference for Llama and Qwen models.',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
        label: 'Llama 3.3 70B (FW)',
        tierHint: 'General',
      },
      {
        id: 'accounts/fireworks/models/qwen2p5-72b-instruct',
        label: 'Qwen 2.5 72B (FW)',
        tierHint: 'Structured',
      },
    ],
  },
  {
    id: 'custom',
    name: 'Custom / Ollama Endpoint',
    envVar: 'CUSTOM_AI_BASE_URL',
    protocol: 'openai-compatible',
    description: 'User-configured OpenAI-compatible or local Ollama server (CUSTOM_AI_BASE_URL / OLLAMA_BASE_URL).',
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      { id: 'llama3.1', label: 'Llama 3.1 (Custom / Ollama)', tierHint: 'Local / Custom' },
      { id: 'qwen2.5:14b', label: 'Qwen 2.5 14B (Ollama)', tierHint: 'Local / Custom' },
      { id: 'mistral', label: 'Mistral (Ollama)', tierHint: 'Local / Custom' },
    ],
  },
];

export const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  provider: 'nvidia',
  model: 'meta/llama-3.3-70b-instruct',
  agentName: 'Heimdal Operator',
  customContext: '',
  standingInstructions:
    'Always organize new client intakes with clear deliverables, concrete tasks, realistic deadlines, and accurate Effort Tier (Low Effort, Medium Effort, High Effort). Keep responses crisp and action-oriented.',
  voiceName: 'Zephyr',
  reasoningDepth: 'balanced',
  apiBaseUrl: '',
};

export function getProviderDefinition(id: AgentProviderId): AgentProviderDefinition {
  return AGENT_PROVIDERS.find((p) => p.id === id) ?? AGENT_PROVIDERS[0];
}

export function normalizeAgentBaseUrl(raw?: string): string {
  const envBase =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_AGENT_API_BASE as string | undefined)
      : undefined;
  const candidate = (raw?.trim() || envBase?.trim() || '').replace(/\/+$/, '');
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
    }
  } catch {
    return '';
  }
  return '';
}

export function resolveAgentApiUrl(path: string, apiBaseUrl?: string): string {
  const base = normalizeAgentBaseUrl(apiBaseUrl);
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${cleanPath}` : cleanPath;
}

export function resolveAgentWsUrl(path: string, apiBaseUrl?: string): string {
  const base = normalizeAgentBaseUrl(apiBaseUrl);
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (base) {
    return `${base.replace(/^http/, 'ws')}${cleanPath}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${cleanPath}`;
}
