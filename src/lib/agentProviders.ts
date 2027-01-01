import type {
  AgentProviderId,
  ExternalAIShortcut,
  FreeTierStatus,
  RoutingMode,
  TaskProfile,
} from './ai/aiTypes.ts';

export type { AgentProviderId, FreeTierStatus, RoutingMode, TaskProfile };

export type AgentVoiceName = 'Zephyr' | 'Puck' | 'Charon' | 'Kore' | 'Fenrir';

export type AgentReasoningDepth = 'fast' | 'balanced' | 'deep';

export interface AgentProviderModelOption {
  id: string;
  label: string;
  tierHint: string;
  freeTierStatus?: FreeTierStatus;
  supportsStreaming?: boolean;
  supportsTools?: boolean;
  supportsVision?: boolean;
  contextWindow?: number;
}

export interface AgentProviderDefinition {
  id: AgentProviderId;
  name: string;
  envVar: string;
  secondaryEnvVar?: string;
  protocol: 'gemini' | 'openai-compatible' | 'anthropic' | 'cloudflare' | 'ollama';
  baseUrl?: string;
  description: string;
  docsUrl: string;
  freeTierPolicyUrl: string;
  dataUseNotice: string;
  freeTierSummary: FreeTierStatus;
  isLocal: boolean;
  supportsStreaming: boolean;
  supportsTools: boolean;
  supportsVoiceLive: boolean;
  supportsFiles: 'multimodal' | 'vision' | 'text';
  models: AgentProviderModelOption[];
}

export interface AgentProviderStatus extends AgentProviderDefinition {
  configured: boolean;
  enabled?: boolean;
  credentialStatus?: string;
  lastTestedAt?: string;
  lastLatencyMs?: number;
  lastError?: string;
}

export interface AgentSettings {
  provider: AgentProviderId;
  model: string;
  routingMode?: RoutingMode;
  taskProfile?: TaskProfile;
  allowPaidFallback?: boolean;
  agentName: string;
  customContext: string;
  standingInstructions: string;
  voiceName: AgentVoiceName;
  voicePreset?: 'tactical' | 'calm' | 'analyst' | 'energetic' | 'silent';
  speakingRate?: number;
  autoSpeak?: boolean;
  reasoningDepth: AgentReasoningDepth;
  apiBaseUrl?: string;
}

export const EXTERNAL_AI_SHORTCUTS: ExternalAIShortcut[] = [
  {
    id: 'chatgpt',
    name: 'ChatGPT Web',
    url: 'https://chatgpt.com/',
    description:
      'Opens your official ChatGPT consumer account in a new browser tab. External web experience only — not connected as a HEIMDAL API model.',
    categoryLabel: 'External account access',
  },
  {
    id: 'gemini-web',
    name: 'Gemini Web',
    url: 'https://gemini.google.com/',
    description:
      'Opens the consumer Google Gemini web app in a new tab. Separate from your server GEMINI_API_KEY integration.',
    categoryLabel: 'External account access',
  },
  {
    id: 'claude-web',
    name: 'Claude Web',
    url: 'https://claude.ai/',
    description:
      'Opens the consumer Claude web app in a new tab. Separate from Anthropic API billing.',
    categoryLabel: 'External account access',
  },
];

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
    name: 'Google Gemini API',
    envVar: 'GEMINI_API_KEY',
    protocol: 'gemini',
    description:
      'Google AI Studio Gemini models with native multimodal files, function calling, genuine streaming & Gemini Live voice.',
    docsUrl: 'https://ai.google.dev/gemini-api/docs',
    freeTierPolicyUrl: 'https://ai.google.dev/gemini-api/docs/pricing',
    dataUseNotice: 'AI Studio free tier prompts may be reviewed under Google API Free Tier terms unless on a paid billing project.',
    freeTierSummary: 'verified_free',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: true,
    supportsFiles: 'multimodal',
    models: [
      {
        id: 'gemini-4-hydrogen',
        label: 'Gemini 4 Hydrogen',
        tierHint: 'General & Deep Agent',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: true,
        contextWindow: 1000000,
      },
      {
        id: 'gemini-3.5-flash-lite',
        label: 'Gemini 3.5 Flash Lite',
        tierHint: 'Fast Tasks',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: true,
        contextWindow: 1000000,
      },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    envVar: 'OPENROUTER_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
    description:
      'Live-discovered `:free` models and multi-provider routing via OpenRouter catalogue.',
    docsUrl: 'https://openrouter.ai/docs/quickstart',
    freeTierPolicyUrl: 'https://openrouter.ai/models?max_price=0',
    dataUseNotice: 'Free-tier OpenRouter routes may log prompts with upstream free providers per route policy.',
    freeTierSummary: 'verified_free',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'vision',
    models: [
      {
        id: 'meta-llama/llama-3.3-70b-instruct:free',
        label: 'Llama 3.3 70B Instruct (:free)',
        tierHint: 'Verified Free',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
        contextWindow: 131072,
      },
      {
        id: 'google/gemma-3-27b-it:free',
        label: 'Gemma 3 27B IT (:free)',
        tierHint: 'Verified Free · Vision',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: false,
        supportsVision: true,
        contextWindow: 96000,
      },
      {
        id: 'qwen/qwen3-coder:free',
        label: 'Qwen3 Coder (:free)',
        tierHint: 'Verified Free · Coding',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
        contextWindow: 131072,
      },
    ],
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    envVar: 'GROQ_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
    description:
      'Ultra-low-latency LPU inference with documented free developer rate limits and live model discovery.',
    docsUrl: 'https://console.groq.com/docs/quickstart',
    freeTierPolicyUrl: 'https://console.groq.com/docs/rate-limits',
    dataUseNotice: 'Groq free plan enforces strict RPM/RPD/TPM rate limits returned via x-ratelimit headers.',
    freeTierSummary: 'verified_free',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: 'llama-3.3-70b-versatile',
        label: 'Llama 3.3 70B Versatile',
        tierHint: 'Free Tier · Tool Agent',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
        contextWindow: 131072,
      },
      {
        id: 'llama-3.1-8b-instant',
        label: 'Llama 3.1 8B Instant',
        tierHint: 'Free Tier · Instant',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
        contextWindow: 131072,
      },
      {
        id: 'qwen/qwen3-32b',
        label: 'Qwen 3 32B',
        tierHint: 'Free Tier · Reasoning',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
        contextWindow: 131072,
      },
    ],
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    envVar: 'CLOUDFLARE_API_TOKEN',
    secondaryEnvVar: 'CLOUDFLARE_ACCOUNT_ID',
    protocol: 'cloudflare',
    description:
      'Serverless edge inference on Cloudflare with 10,000 free daily neurons allocation.',
    docsUrl: 'https://developers.cloudflare.com/workers-ai/',
    freeTierPolicyUrl: 'https://developers.cloudflare.com/workers-ai/platform/pricing/',
    dataUseNotice: 'Workers AI Free Allocation grants 10,000 Neurons/day; subject to Cloudflare Privacy Policy.',
    freeTierSummary: 'verified_free',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: false,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        label: 'Llama 3.3 70B FP8 Fast (CF)',
        tierHint: 'Free 10k Neurons/Day',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: false,
        supportsVision: false,
        contextWindow: 24000,
      },
      {
        id: '@cf/meta/llama-3.1-8b-instruct',
        label: 'Llama 3.1 8B Instruct (CF)',
        tierHint: 'Free 10k Neurons/Day',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: false,
        supportsVision: false,
        contextWindow: 128000,
      },
    ],
  },
  {
    id: 'cerebras',
    name: 'Cerebras Inference',
    envVar: 'CEREBRAS_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.cerebras.ai/v1/chat/completions',
    description:
      'Wafer-scale high-speed inference with free API developer tier and /v1/models discovery.',
    docsUrl: 'https://inference-docs.cerebras.ai/quickstart',
    freeTierPolicyUrl: 'https://www.cerebras.ai/pricing',
    dataUseNotice: 'Cerebras Free Tier enforces daily token/request ceilings reported via response headers.',
    freeTierSummary: 'verified_free',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: 'llama-3.3-70b',
        label: 'Llama 3.3 70B (Cerebras)',
        tierHint: 'Free Tier · High Speed',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
        contextWindow: 128000,
      },
      {
        id: 'llama3.1-8b',
        label: 'Llama 3.1 8B (Cerebras)',
        tierHint: 'Free Tier · Ultra Fast',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
        contextWindow: 128000,
      },
    ],
  },
  {
    id: 'huggingface',
    name: 'Hugging Face Inference',
    envVar: 'HUGGINGFACE_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://router.huggingface.co/v1/chat/completions',
    description:
      'Open-weight models through the official Hugging Face Inference Providers router.',
    docsUrl: 'https://huggingface.co/docs/inference-providers/index',
    freeTierPolicyUrl: 'https://huggingface.co/docs/inference-providers/pricing',
    dataUseNotice: 'Free accounts receive small monthly inference credits; exceeding monthly credits returns 402/429.',
    freeTierSummary: 'free_limited',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: false,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: 'Qwen/Qwen2.5-72B-Instruct',
        label: 'Qwen 2.5 72B Instruct (HF)',
        tierHint: 'Monthly Free Credit',
        freeTierStatus: 'free_limited',
        supportsStreaming: true,
        supportsTools: false,
        supportsVision: false,
        contextWindow: 32768,
      },
      {
        id: 'meta-llama/Llama-3.1-8B-Instruct',
        label: 'Llama 3.1 8B Instruct (HF)',
        tierHint: 'Monthly Free Credit',
        freeTierStatus: 'free_limited',
        supportsStreaming: true,
        supportsTools: false,
        supportsVision: false,
        contextWindow: 128000,
      },
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama (Local / Private Tunnel)',
    envVar: 'OLLAMA_BASE_URL',
    protocol: 'ollama',
    description:
      'Private local or tunnelled Ollama server with /api/tags model discovery and zero cloud API cost.',
    docsUrl: 'https://github.com/ollama/ollama/blob/main/docs/api.md',
    freeTierPolicyUrl: 'https://ollama.com/',
    dataUseNotice: 'Runs locally on your configured host or private tunnel. Never expose Ollama publicly without auth.',
    freeTierSummary: 'verified_free',
    isLocal: true,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'vision',
    models: [
      {
        id: 'llama3.1:latest',
        label: 'Llama 3.1 (Local Ollama)',
        tierHint: 'Local $0',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
      {
        id: 'qwen2.5:14b',
        label: 'Qwen 2.5 14B (Local Ollama)',
        tierHint: 'Local $0',
        freeTierStatus: 'verified_free',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
    ],
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    envVar: 'NVIDIA_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://integrate.api.nvidia.com/v1/chat/completions',
    description: 'NVIDIA NIM endpoints (optional; free trial credits only unless funded).',
    docsUrl: 'https://build.nvidia.com/',
    freeTierPolicyUrl: 'https://docs.api.nvidia.com/nim/reference/llm-apis',
    dataUseNotice: 'Trial credit limited on free developer accounts; excluded from Auto Free once trial is unknown.',
    freeTierSummary: 'free_limited',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: 'nvidia/nemotron-3-ultra-550b-a55b',
        label: 'Nemotron 3 Ultra 550B (NIM)',
        tierHint: 'Flagship Reasoning',
        freeTierStatus: 'free_limited',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
      {
        id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        label: 'Nemotron 3.5 Lightning 30B (NIM)',
        tierHint: 'Fast Chat',
        freeTierStatus: 'free_limited',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
      {
        id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
        label: 'Nemotron 3 Nano Omni Reasoning (NIM)',
        tierHint: 'Reasoning',
        freeTierStatus: 'free_limited',
        supportsStreaming: true,
        supportsTools: false,
        supportsVision: false,
      },
      {
        id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
        label: 'Nemotron 3.5 Super VL 120B (NIM)',
        tierHint: 'Vision & Chat',
        freeTierStatus: 'free_limited',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: true,
      },
      {
        id: 'qwen/qwen4-35b-a3b',
        label: 'Qwen 4 35B (NIM)',
        tierHint: 'General & Coding',
        freeTierStatus: 'free_limited',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
      {
        id: 'moonshotai/kimi-k3.1-pro',
        label: 'Kimi K3.1 Pro (NIM)',
        tierHint: 'Pro Chat',
        freeTierStatus: 'free_limited',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
      {
        id: 'google/gemma-3-12b-it',
        label: 'Gemma 3 12B IT (NIM)',
        tierHint: 'Lightweight Vision',
        freeTierStatus: 'free_limited',
        supportsStreaming: true,
        supportsTools: false,
        supportsVision: true,
      },
    ],
  },
  {
    id: 'qwen',
    name: 'Alibaba Qwen (DashScope)',
    envVar: 'QWEN_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
    description: 'Optional DashScope integration (paid beyond starter quotas).',
    docsUrl: 'https://www.alibabacloud.com/help/en/model-studio/',
    freeTierPolicyUrl: 'https://www.alibabacloud.com/help/en/model-studio/billing-overview',
    dataUseNotice: 'Standard API calls are billed per token after starter quota.',
    freeTierSummary: 'paid',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'vision',
    models: [
      {
        id: 'qwen-plus',
        label: 'Qwen Plus',
        tierHint: 'Paid API',
        freeTierStatus: 'paid',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: true,
      },
      {
        id: 'qwen-turbo',
        label: 'Qwen Turbo',
        tierHint: 'Paid API',
        freeTierStatus: 'paid',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude API',
    envVar: 'ANTHROPIC_API_KEY',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1/messages',
    description: 'Optional paid Anthropic Claude API integration with native tool use.',
    docsUrl: 'https://docs.anthropic.com/',
    freeTierPolicyUrl: 'https://www.anthropic.com/pricing#anthropic-api',
    dataUseNotice: 'Anthropic API requires paid credits; excluded from Auto Free.',
    freeTierSummary: 'paid',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'vision',
    models: [
      {
        id: 'claude-sonnet-4-20250514',
        label: 'Claude Sonnet 4',
        tierHint: 'Paid API',
        freeTierStatus: 'paid',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: true,
      },
      {
        id: 'claude-3-5-haiku-latest',
        label: 'Claude 3.5 Haiku',
        tierHint: 'Paid API · Fast',
        freeTierStatus: 'paid',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: true,
      },
    ],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek API',
    envVar: 'DEEPSEEK_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.deepseek.com/v1/chat/completions',
    description: 'Optional paid DeepSeek V3 and R1 endpoints.',
    docsUrl: 'https://api-docs.deepseek.com/',
    freeTierPolicyUrl: 'https://api-docs.deepseek.com/quick_start/pricing',
    dataUseNotice: 'Requires DeepSeek API balance; excluded from Auto Free.',
    freeTierSummary: 'paid',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: 'deepseek-chat',
        label: 'DeepSeek Chat (V3)',
        tierHint: 'Paid API',
        freeTierStatus: 'paid',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
      {
        id: 'deepseek-reasoner',
        label: 'DeepSeek Reasoner (R1)',
        tierHint: 'Paid API · Reasoning',
        freeTierStatus: 'paid',
        supportsStreaming: true,
        supportsTools: false,
        supportsVision: false,
      },
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    envVar: 'MISTRAL_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.mistral.ai/v1/chat/completions',
    description: 'Mistral La Plateforme API (Experiment free tier requires verification; marked free_limited).',
    docsUrl: 'https://docs.mistral.ai/',
    freeTierPolicyUrl: 'https://mistral.ai/pricing#api-pricing',
    dataUseNotice: 'Mistral Experiment plan permits rate-limited free evaluation with data training opted in unless upgraded.',
    freeTierSummary: 'free_limited',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: 'mistral-small-latest',
        label: 'Mistral Small',
        tierHint: 'Experiment / Paid',
        freeTierStatus: 'free_limited',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
      {
        id: 'codestral-latest',
        label: 'Codestral',
        tierHint: 'Coding',
        freeTierStatus: 'unknown',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
    ],
  },
  {
    id: 'together',
    name: 'Together AI',
    envVar: 'TOGETHER_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.together.xyz/v1/chat/completions',
    description: 'Optional serverless open-weight inference (paid per token after trial credit).',
    docsUrl: 'https://docs.together.ai/',
    freeTierPolicyUrl: 'https://www.together.ai/pricing',
    dataUseNotice: 'Paid serverless API; excluded from Auto Free.',
    freeTierSummary: 'paid',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        label: 'Llama 3.3 70B Turbo',
        tierHint: 'Paid API',
        freeTierStatus: 'paid',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
    ],
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    envVar: 'XAI_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.x.ai/v1/chat/completions',
    description: 'Optional paid xAI Grok API.',
    docsUrl: 'https://docs.x.ai/',
    freeTierPolicyUrl: 'https://docs.x.ai/docs/models',
    dataUseNotice: 'Paid API; excluded from Auto Free.',
    freeTierSummary: 'paid',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: 'grok-3-mini',
        label: 'Grok 3 Mini',
        tierHint: 'Paid API',
        freeTierStatus: 'paid',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
    ],
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    envVar: 'FIREWORKS_API_KEY',
    protocol: 'openai-compatible',
    baseUrl: 'https://api.fireworks.ai/inference/v1/chat/completions',
    description: 'Optional Fireworks serverless inference.',
    docsUrl: 'https://docs.fireworks.ai/',
    freeTierPolicyUrl: 'https://fireworks.ai/pricing',
    dataUseNotice: 'Paid API beyond initial trial credit; excluded from Auto Free.',
    freeTierSummary: 'paid',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
        label: 'Llama 3.3 70B (FW)',
        tierHint: 'Paid API',
        freeTierStatus: 'paid',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
    ],
  },
  {
    id: 'custom',
    name: 'Custom OpenAI-Compatible Endpoint',
    envVar: 'CUSTOM_AI_BASE_URL',
    protocol: 'openai-compatible',
    description: 'User-configured OpenAI-compatible HTTP endpoint (CUSTOM_AI_BASE_URL).',
    docsUrl: 'https://platform.openai.com/docs/api-reference/chat',
    freeTierPolicyUrl: 'https://github.com/ollama/ollama',
    dataUseNotice: 'Pricing and privacy depend on the operator of your custom endpoint; classified Unknown by default.',
    freeTierSummary: 'unknown',
    isLocal: false,
    supportsStreaming: true,
    supportsTools: true,
    supportsVoiceLive: false,
    supportsFiles: 'text',
    models: [
      {
        id: 'custom-model',
        label: 'Custom Model',
        tierHint: 'Pricing Unknown',
        freeTierStatus: 'unknown',
        supportsStreaming: true,
        supportsTools: true,
        supportsVision: false,
      },
    ],
  },
];

export const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  provider: 'gemini',
  model: 'gemini-4-hydrogen',
  routingMode: 'auto_free',
  taskProfile: 'general',
  allowPaidFallback: false,
  agentName: 'Heimdal Operator',
  customContext: '',
  standingInstructions:
    'Always organize new client intakes with clear deliverables, concrete tasks, realistic deadlines, and accurate Effort Tier (Low Effort, Medium Effort, High Effort). Keep responses crisp and action-oriented.',
  voiceName: 'Zephyr',
  reasoningDepth: 'balanced',
  apiBaseUrl: '',
};

export const ACTIVE_PROVIDER_IDS: readonly AgentProviderId[] = ['nvidia'] as const;

export function isProviderActive(id: AgentProviderId | string): boolean {
  return (ACTIVE_PROVIDER_IDS as readonly string[]).includes(id);
}

export function getActiveAgentProviders(): AgentProviderDefinition[] {
  return AGENT_PROVIDERS.filter((p) => isProviderActive(p.id));
}

export function getComingSoonAgentProviders(): AgentProviderDefinition[] {
  return AGENT_PROVIDERS.filter((p) => !isProviderActive(p.id));
}

export function getProviderDefinition(id: AgentProviderId | string): AgentProviderDefinition {
  return AGENT_PROVIDERS.find((p) => p.id === id) ?? AGENT_PROVIDERS[0];
}

let runtimeAgentBaseUrl = '';

export function setRuntimeAgentBaseUrl(raw?: string): void {
  runtimeAgentBaseUrl = raw?.trim() || '';
}

export function normalizeAgentBaseUrl(raw?: string): string {
  const envBase =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_AGENT_API_BASE as string | undefined)
      : undefined;
  const candidate = (raw?.trim() || runtimeAgentBaseUrl || envBase?.trim() || '').replace(/\/+$/, '');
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
