import type { AgentVoiceName } from '../agentProviders.ts';

export type VoicePresetId = 'tactical' | 'calm' | 'analyst' | 'energetic' | 'silent';

export interface HeimdalVoicePreset {
  id: VoicePresetId;
  label: string;
  tagline: string;
  voiceName: AgentVoiceName;
  speakingRate: number;
  autoSpeak: boolean;
  toneInstruction: string;
  sampleLine: string;
}

export interface LocalVoicePreferences {
  voicePreset: VoicePresetId;
  voiceName: AgentVoiceName;
  speakingRate: number;
  autoSpeak: boolean;
}

export const VOICE_PREFS_STORAGE_KEY = 'heimdal_voice_prefs_v1';
export const VOICE_PREFS_UPDATED_EVENT = 'heimdal:voice-prefs-updated';

export const HEIMDAL_VOICE_PRESETS: HeimdalVoicePreset[] = [
  {
    id: 'tactical',
    label: 'Tactical Brief',
    tagline: 'Crisp, fast 1–2 sentence status updates for rapid multitasking.',
    voiceName: 'Zephyr',
    speakingRate: 1.08,
    autoSpeak: true,
    toneInstruction: 'Speak in a crisp, tactical, zero-fluff tone (1–2 tight sentences).',
    sampleLine: 'Heimdal online. All systems nominal and your PC companion is standing by.',
  },
  {
    id: 'calm',
    label: 'Calm Assistant',
    tagline: 'Warm, steady, conversational pacing for deep focus sessions.',
    voiceName: 'Kore',
    speakingRate: 0.98,
    autoSpeak: true,
    toneInstruction: 'Speak warmly, calmly, and clearly without rushing.',
    sampleLine: 'Good to hear you. Ready whenever you want to review tasks or run something on your PC.',
  },
  {
    id: 'analyst',
    label: 'Deep Analyst',
    tagline: 'Measured, structured delivery suited for research and debugging.',
    voiceName: 'Charon',
    speakingRate: 0.94,
    autoSpeak: true,
    toneInstruction: 'Speak thoughtfully with structured, analytical clarity.',
    sampleLine: 'Here is the summary: routing latency is down, and two items need your approval before execution.',
  },
  {
    id: 'energetic',
    label: 'Energetic Direct',
    tagline: 'High-momentum, punchy updates for sprints and workouts.',
    voiceName: 'Puck',
    speakingRate: 1.14,
    autoSpeak: true,
    toneInstruction: 'Speak with upbeat momentum and direct action focus.',
    sampleLine: 'Locked in and ready to move! Tell me what task we are knocking out next.',
  },
  {
    id: 'silent',
    label: 'Silent Text-Only',
    tagline: 'Mute automatic spoken replies while keeping voice input active.',
    voiceName: 'Zephyr',
    speakingRate: 1.0,
    autoSpeak: false,
    toneInstruction: 'Keep responses concise and scannable in text format.',
    sampleLine: 'Text-only mode enabled. Spoken playback is muted until you preview or re-enable it.',
  },
];

export const DEFAULT_VOICE_PREFS: LocalVoicePreferences = {
  voicePreset: 'tactical',
  voiceName: 'Zephyr',
  speakingRate: 1.08,
  autoSpeak: true,
};

export function resolveVoicePreset(id?: string | null): HeimdalVoicePreset {
  return (
    HEIMDAL_VOICE_PRESETS.find((preset) => preset.id === id) ??
    HEIMDAL_VOICE_PRESETS[0]
  );
}

export function buildVoicePresetInstruction(id?: string | null): string {
  const preset = resolveVoicePreset(id);
  return preset.toneInstruction;
}

export function clampSpeakingRate(rate: unknown, fallback = 1.0): number {
  const n = Number(rate);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0.85, Math.min(1.25, n)) * 100) / 100;
}

export function loadLocalVoicePreferences(): LocalVoicePreferences {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_VOICE_PREFS };
  }
  try {
    const raw = window.localStorage.getItem(VOICE_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VOICE_PREFS };
    const parsed = JSON.parse(raw) as Partial<LocalVoicePreferences>;
    const preset = resolveVoicePreset(parsed.voicePreset);
    const validVoices = new Set<AgentVoiceName>(['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir']);
    return {
      voicePreset: preset.id,
      voiceName:
        parsed.voiceName && validVoices.has(parsed.voiceName)
          ? parsed.voiceName
          : preset.voiceName,
      speakingRate: clampSpeakingRate(parsed.speakingRate, preset.speakingRate),
      autoSpeak: typeof parsed.autoSpeak === 'boolean' ? parsed.autoSpeak : preset.autoSpeak,
    };
  } catch {
    return { ...DEFAULT_VOICE_PREFS };
  }
}

export function saveLocalVoicePreferences(prefs: LocalVoicePreferences): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(VOICE_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent(VOICE_PREFS_UPDATED_EVENT, { detail: prefs }));
  } catch {
    // Ignore storage quota failures
  }
}

export function speakWithBrowserFallback(text: string, speakingRate = 1.0): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = clampSpeakingRate(speakingRate, 1.0);
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}
