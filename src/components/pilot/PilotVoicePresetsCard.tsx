import React, { useEffect, useState } from 'react';
import { Check, Volume2, VolumeX } from 'lucide-react';
import { usePilot } from '../../context/PilotContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  AGENT_VOICE_OPTIONS,
  DEFAULT_AGENT_SETTINGS,
  resolveAgentApiUrl,
  type AgentVoiceName,
} from '../../lib/agentProviders';
import { getAgentAuthHeaders } from '../../lib/ai/aiApiClient';
import {
  clampSpeakingRate,
  HEIMDAL_VOICE_PRESETS,
  loadLocalVoicePreferences,
  resolveVoicePreset,
  saveLocalVoicePreferences,
  speakWithBrowserFallback,
  VOICE_PREFS_UPDATED_EVENT,
  type LocalVoicePreferences,
  type VoicePresetId,
} from '../../lib/voice/voicePresets';

export const PilotVoicePresetsCard: React.FC = () => {
  const { devices, updateDevice } = usePilot();
  const { state, updateSettings } = useWorkspace();
  const primaryWindows =
    devices.find((d) => d.platform === 'windows') ?? devices[0] ?? null;

  const [prefs, setPrefs] = useState<LocalVoicePreferences>(() => {
    const local = loadLocalVoicePreferences();
    const savedAgent = state.settings.agent;
    if (savedAgent?.voicePreset) {
      const preset = resolveVoicePreset(savedAgent.voicePreset);
      return {
        voicePreset: preset.id,
        voiceName: savedAgent.voiceName ?? preset.voiceName,
        speakingRate: clampSpeakingRate(savedAgent.speakingRate, preset.speakingRate),
        autoSpeak:
          typeof savedAgent.autoSpeak === 'boolean'
            ? savedAgent.autoSpeak
            : preset.autoSpeak,
      };
    }
    return local;
  });
  const [previewing, setPreviewing] = useState(false);
  const [previewNote, setPreviewNote] = useState<string | null>(null);

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<LocalVoicePreferences>).detail;
      if (detail) setPrefs(detail);
    };
    window.addEventListener(VOICE_PREFS_UPDATED_EVENT, handler);
    return () => window.removeEventListener(VOICE_PREFS_UPDATED_EVENT, handler);
  }, []);

  const persistPrefs = (next: LocalVoicePreferences) => {
    const normalized: LocalVoicePreferences = {
      ...next,
      speakingRate: clampSpeakingRate(next.speakingRate, 1.0),
    };
    setPrefs(normalized);
    saveLocalVoicePreferences(normalized);

    const baseAgent = state.settings.agent ?? DEFAULT_AGENT_SETTINGS;
    updateSettings({
      agent: {
        ...baseAgent,
        voicePreset: normalized.voicePreset,
        voiceName: normalized.voiceName,
        speakingRate: normalized.speakingRate,
        autoSpeak: normalized.autoSpeak,
      },
    });

    if (primaryWindows) {
      void updateDevice(primaryWindows.deviceId, {
        voiceSettings: {
          voicePreset: normalized.voicePreset,
          voiceName: normalized.voiceName,
          speakingRate: normalized.speakingRate,
          autoSpeak: normalized.autoSpeak,
        },
      });
    }
  };

  const applyPreset = (presetId: VoicePresetId) => {
    const preset = resolveVoicePreset(presetId);
    persistPrefs({
      voicePreset: preset.id,
      voiceName: preset.voiceName,
      speakingRate: preset.speakingRate,
      autoSpeak: preset.autoSpeak,
    });
    setPreviewNote(`Applied "${preset.label}" preset.`);
  };

  const handlePreviewVoice = async () => {
    if (previewing) return;
    const preset = resolveVoicePreset(prefs.voicePreset);
    setPreviewing(true);
    setPreviewNote(null);
    try {
      const headers = await getAgentAuthHeaders();
      const resp = await fetch(resolveAgentApiUrl('/api/ai/tts'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: preset.sampleLine,
          voiceName: prefs.voiceName,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { audioBase64?: string; mimeType?: string };
        if (json.audioBase64) {
          const mime = json.mimeType || 'audio/wav';
          const audio = new Audio(`data:${mime};base64,${json.audioBase64}`);
          audio.playbackRate = clampSpeakingRate(prefs.speakingRate, 1.0);
          await audio.play();
          setPreviewNote(`Played ${prefs.voiceName} at ${prefs.speakingRate.toFixed(2)}×.`);
          return;
        }
      }
      const spoke = speakWithBrowserFallback(preset.sampleLine, prefs.speakingRate);
      setPreviewNote(
        spoke
          ? `Playing local browser preview (${prefs.speakingRate.toFixed(2)}×).`
          : 'Audio preview unavailable on this device.'
      );
    } catch {
      const spoke = speakWithBrowserFallback(preset.sampleLine, prefs.speakingRate);
      setPreviewNote(
        spoke
          ? `Playing offline browser preview (${prefs.speakingRate.toFixed(2)}×).`
          : 'Audio preview unavailable offline.'
      );
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <section className="glass-panel rounded-2xl p-6 flex flex-col gap-5 max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-headline text-lg font-semibold text-on-surface">
            Heimdal Voice Presets
          </h2>
          <p className="text-body-sm text-on-surface-variant mt-1 max-w-2xl">
            Pick a one-click voice personality and cadence. Your choice applies to Heimdal AI, Voice HUD, and syncs to your paired Windows PC companion.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handlePreviewVoice()}
          disabled={previewing}
          className="min-h-[38px] px-3.5 rounded-lg glass-btn-primary text-on-primary text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          {prefs.autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          <span>{previewing ? 'Playing...' : 'Preview Voice'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {HEIMDAL_VOICE_PRESETS.map((preset) => {
          const active = prefs.voicePreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              aria-pressed={active}
              className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer flex flex-col gap-1.5 ${
                active
                  ? 'border-primary bg-primary/10'
                  : 'border-outline-variant bg-surface-container/50 hover:bg-surface-container'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-on-surface">
                  {preset.label}
                </span>
                {active && <Check className="w-4 h-4 text-primary shrink-0" />}
              </div>
              <p className="text-[11px] text-on-surface-variant leading-snug">
                {preset.tagline}
              </p>
              <p className="text-[10px] font-mono text-on-surface-variant mt-auto pt-1 tabular-nums">
                {preset.voiceName} · {preset.speakingRate.toFixed(2)}× ·{' '}
                {preset.autoSpeak ? 'Auto-speak' : 'Muted'}
              </p>
            </button>
          );
        })}
      </div>

      <div className="pt-4 border-t border-outline-variant grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-on-surface-variant">Voice Character</span>
          <select
            value={prefs.voiceName}
            onChange={(e) =>
              persistPrefs({ ...prefs, voiceName: e.target.value as AgentVoiceName })
            }
            className="min-h-[38px] glass-input rounded-lg px-3 text-xs text-on-surface focus:border-primary focus:outline-none"
          >
            {AGENT_VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label} — {v.character}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-on-surface-variant flex items-center justify-between">
            <span>Speaking Speed</span>
            <span className="font-mono tabular-nums text-on-surface">
              {prefs.speakingRate.toFixed(2)}×
            </span>
          </span>
          <input
            type="range"
            min={0.85}
            max={1.25}
            step={0.01}
            value={prefs.speakingRate}
            onChange={(e) =>
              persistPrefs({ ...prefs, speakingRate: Number(e.target.value) })
            }
            className="w-full accent-primary cursor-pointer"
          />
        </label>

        <div className="flex items-center justify-between rounded-lg border border-outline-variant px-3 min-h-[38px] bg-surface-container/40">
          <span className="text-xs font-medium text-on-surface">Auto-speak replies</span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.autoSpeak}
            onClick={() => persistPrefs({ ...prefs, autoSpeak: !prefs.autoSpeak })}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
              prefs.autoSpeak
                ? 'bg-primary text-on-primary'
                : 'bg-surface-container-highest text-on-surface-variant'
            }`}
          >
            {prefs.autoSpeak ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      {previewNote && (
        <p className="text-xs text-on-surface-variant">{previewNote}</p>
      )}
    </section>
  );
};
