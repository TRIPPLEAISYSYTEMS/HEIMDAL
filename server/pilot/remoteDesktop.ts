import { z } from 'zod';
import type { DevicePlatform } from './riskEngine.ts';

export type RemoteQualityPreset = 'eco' | 'balanced' | 'sharp';
export type RemoteControlMode = 'control' | 'view_only';
export type RemoteSessionState =
  | 'requesting'
  | 'awaiting_permission'
  | 'active'
  | 'stopped'
  | 'error';
export type RemoteSessionDirection =
  | 'pc_to_phone'
  | 'phone_to_pc'
  | 'pc_to_web'
  | 'phone_to_web'
  | 'peer';

export const REMOTE_QUALITY_PROFILES: Record<
  RemoteQualityPreset,
  { label: string; maxWidth: number; targetFps: number; jpegQuality: number }
> = {
  eco: { label: 'Eco', maxWidth: 854, targetFps: 4, jpegQuality: 52 },
  balanced: { label: 'Balanced', maxWidth: 1280, targetFps: 7, jpegQuality: 68 },
  sharp: { label: 'Sharp', maxWidth: 1600, targetFps: 10, jpegQuality: 80 },
};

export const ALLOWED_REMOTE_KEYS = [
  'esc',
  'tab',
  'enter',
  'backspace',
  'delete',
  'space',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'home',
  'end',
  'pageup',
  'pagedown',
  'ctrl+c',
  'ctrl+v',
  'ctrl+x',
  'ctrl+z',
  'ctrl+a',
  'ctrl+s',
  'alt+tab',
  'alt+f4',
  'win',
] as const;

export const ALLOWED_REMOTE_KEY_SET = new Set<string>(ALLOWED_REMOTE_KEYS);
export const ALLOWED_ANDROID_NAV = ['back', 'home', 'recents'] as const;

export const MAX_REMOTE_FRAME_BYTES = 524_288; // 512 KB base64 payload limit
export const MAX_REMOTE_INPUT_EVENTS_PER_SEC = 60;
export const REMOTE_IDLE_TIMEOUT_MS = 10 * 60 * 1000;

export const RemoteInputEventSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('move'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
  }),
  z.object({
    kind: z.literal('click'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    button: z.enum(['left', 'right', 'middle']).optional(),
  }),
  z.object({
    kind: z.literal('dblclick'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
  }),
  z.object({
    kind: z.literal('rightclick'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
  }),
  z.object({
    kind: z.literal('mousedown'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    button: z.enum(['left', 'right']).optional(),
  }),
  z.object({
    kind: z.literal('mouseup'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    button: z.enum(['left', 'right']).optional(),
  }),
  z.object({
    kind: z.literal('swipe'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    x2: z.number().finite().min(0).max(1),
    y2: z.number().finite().min(0).max(1),
    durationMs: z.number().finite().min(60).max(1500).optional(),
  }),
  z.object({
    kind: z.literal('scroll'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    deltaY: z.number().finite().min(-2000).max(2000),
  }),
  z.object({
    kind: z.literal('key'),
    key: z
      .string()
      .trim()
      .toLowerCase()
      .refine((v) => ALLOWED_REMOTE_KEY_SET.has(v), 'Unsupported key shortcut'),
  }),
  z.object({
    kind: z.literal('text'),
    text: z.string().min(1).max(300),
  }),
  z.object({
    kind: z.literal('nav'),
    action: z.enum(ALLOWED_ANDROID_NAV),
  }),
]);

export type RemoteInputEvent = z.infer<typeof RemoteInputEventSchema>;

export interface RemoteSessionPublic {
  sessionId: string;
  ownerUserId: string;
  hostDeviceId: string;
  hostName: string;
  hostPlatform: DevicePlatform | 'web';
  viewerDeviceId?: string;
  viewerLabel: string;
  direction: RemoteSessionDirection;
  mode: RemoteControlMode;
  quality: RemoteQualityPreset;
  state: RemoteSessionState;
  width?: number;
  height?: number;
  fps?: number;
  canControl: boolean;
  errorMessage?: string;
  startedAt: string;
  lastFrameAt?: string;
  stoppedAt?: string;
  stopReason?: string;
}

export function isValidRemoteFrameDataUrl(dataUrl: string): boolean {
  if (!dataUrl || dataUrl.length > MAX_REMOTE_FRAME_BYTES) return false;
  return (
    dataUrl.startsWith('data:image/jpeg;base64,') ||
    dataUrl.startsWith('data:image/webp;base64,') ||
    dataUrl.startsWith('data:image/png;base64,')
  );
}

export function inferRemoteDirection(
  hostPlatform: DevicePlatform | 'web',
  viewerPlatform: DevicePlatform | 'web'
): RemoteSessionDirection {
  if (hostPlatform === 'windows' && viewerPlatform === 'android') return 'pc_to_phone';
  if (hostPlatform === 'android' && viewerPlatform === 'windows') return 'phone_to_pc';
  if (hostPlatform === 'windows') return 'pc_to_web';
  if (hostPlatform === 'android') return 'phone_to_web';
  return 'peer';
}
