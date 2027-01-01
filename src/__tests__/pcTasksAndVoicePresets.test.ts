import { describe, expect, it, vi, afterEach } from 'vitest';
import { classifyPilotAction } from '../../server/pilot/riskEngine.ts';
import { PilotHub } from '../../server/pilot/pilotHub.ts';
import { runByokTurnStream } from '../../server/agentService.ts';
import { DEFAULT_AGENT_SETTINGS } from '../lib/agentProviders.ts';
import { PC_ACTIONS_CATALOG, PC_ACTION_CATEGORIES } from '../lib/pilot/pcActions.ts';
import {
  buildVoicePresetInstruction,
  clampSpeakingRate,
  HEIMDAL_VOICE_PRESETS,
  resolveVoicePreset,
} from '../lib/voice/voicePresets.ts';

describe('PC Tasks Catalogue, Risk Engine & Pilot Hub', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes typed PC actions across all five OpenUltron-style categories', () => {
    const categories = new Set(PC_ACTIONS_CATALOG.map((a) => a.category));
    for (const cat of PC_ACTION_CATEGORIES) {
      expect(categories.has(cat.id)).toBe(true);
    }
    expect(PC_ACTIONS_CATALOG.length).toBeGreaterThanOrEqual(25);
  });

  it('auto-allows safe PC tasks and gates risky ones behind approval', () => {
    for (const safeTool of [
      'open_app',
      'list_windows',
      'set_volume',
      'media_control',
      'read_clipboard',
      'read_screen',
      'inspect_ui',
      'mouse_click',
      'type_text',
      'list_files',
      'search_files',
      'read_file',
      'create_file',
      'browser_open',
      'browser_read_page',
      'browser_fill',
    ]) {
      expect(classifyPilotAction('desktop', safeTool, {}).riskLevel).toBe('safe');
    }

    for (const riskyTool of [
      'run_powershell',
      'run_shell',
      'delete_file',
      'move_file',
      'organize_files',
      'submit_form',
      'kill_process',
      'lock_pc',
      'restart_pc',
      'shutdown_pc',
    ]) {
      expect(classifyPilotAction('desktop', riskyTool, { command: 'git status' }).riskLevel).toBe(
        'confirm'
      );
    }
  });

  it('permanently blocks destructive disk, firewall-disable, and credential commands', () => {
    for (const bad of [
      'format c:',
      'rm -rf /',
      'reg delete HKLM\\Software\\Test',
      'netsh advfirewall set allprofiles state off',
      'Set-MpPreference -DisableRealtimeMonitoring $true',
      'mimikatz sekurlsa::logonpasswords',
    ]) {
      expect(classifyPilotAction('desktop', 'run_powershell', { command: bad }).riskLevel).toBe(
        'blocked'
      );
    }
  });

  it('stores extended output messages and screenshot thumbnails on PilotHub desktop actions', () => {
    const hub = new PilotHub();
    const submitted = hub.submitAction({
      ownerUserId: 'user-pc',
      domain: 'desktop',
      toolName: 'read_screen',
      summary: 'Capture PC screen',
      args: { quality: 'eco' },
      source: 'web',
    });
    const longOutput = 'A'.repeat(1600);
    const fakeThumb = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const updated = hub.markActionStatus(
      'user-pc',
      submitted.record.actionId,
      'executed',
      undefined,
      longOutput,
      fakeThumb
    );
    expect(updated).not.toBeNull();
    expect(updated?.resultMessage?.length).toBe(1600);
    expect(updated?.screenshotThumbRef).toBe(fakeThumb);
  });

  it('enables tool calling on actionable BYOK turns and returns parsed create_task toolCalls', async () => {
    let sentBody: Record<string, unknown> = {};
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      sentBody = JSON.parse(String(init?.body ?? '{}'));
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Logging your task now.',
                tool_calls: [
                  {
                    id: 'call_1',
                    function: {
                      name: 'create_task',
                      arguments: JSON.stringify({ title: 'Call client', tag: 'Admin', duration: '15m' }),
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 120, completion_tokens: 24 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const res = await runByokTurnStream(
      {
        provider: 'nvidia',
        model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        routingMode: 'auto_free',
        taskProfile: 'fast',
        agentId: 'executive',
        agentConfig: DEFAULT_AGENT_SETTINGS,
        workspaceContext: { tasks: [] },
        messages: [{ id: 'm1', role: 'user', text: 'Log a task to call client' }],
      },
      { apiKey: 'nvapi-test-tool-key' }
    );

    expect(Array.isArray(sentBody.tools)).toBe(true);
    expect((sentBody.tools as unknown[]).length).toBeGreaterThan(5);
    expect(res.toolCalls).toHaveLength(1);
    expect(res.toolCalls[0].name).toBe('create_task');
    expect(res.toolCalls[0].args.title).toBe('Call client');
  });
});

describe('Heimdal Voice Presets', () => {
  it('defines five distinct presets with valid voices, clamped rates, and tone instructions', () => {
    expect(HEIMDAL_VOICE_PRESETS.map((p) => p.id)).toEqual([
      'tactical',
      'calm',
      'analyst',
      'energetic',
      'silent',
    ]);
    expect(resolveVoicePreset('calm').voiceName).toBe('Kore');
    expect(resolveVoicePreset('silent').autoSpeak).toBe(false);
    expect(resolveVoicePreset('unknown-id').id).toBe('tactical');
    expect(clampSpeakingRate(0.2)).toBe(0.85);
    expect(clampSpeakingRate(2.0)).toBe(1.25);
    expect(clampSpeakingRate(1.073)).toBe(1.07);
    expect(buildVoicePresetInstruction('analyst')).toMatch(/analytical/i);
  });
});
