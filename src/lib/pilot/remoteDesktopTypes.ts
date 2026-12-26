import type { DevicePlatform } from './platformRiskClient';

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

export interface RemoteSessionInfo {
  sessionId: string;
  ownerUserId?: string;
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

export interface RemoteFramePacket {
  sessionId: string;
  dataUrl: string;
  width?: number;
  height?: number;
  ts?: number;
}

export type RemoteInputPayload =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'click'; x: number; y: number; button?: 'left' | 'right' | 'middle' }
  | { kind: 'dblclick'; x: number; y: number }
  | { kind: 'rightclick'; x: number; y: number }
  | { kind: 'mousedown'; x: number; y: number; button?: 'left' | 'right' }
  | { kind: 'mouseup'; x: number; y: number; button?: 'left' | 'right' }
  | { kind: 'swipe'; x: number; y: number; x2: number; y2: number; durationMs?: number }
  | { kind: 'scroll'; x: number; y: number; deltaY: number }
  | { kind: 'key'; key: string }
  | { kind: 'text'; text: string }
  | { kind: 'nav'; action: 'back' | 'home' | 'recents' };

export const REMOTE_QUALITY_META: Record<
  RemoteQualityPreset,
  { label: string; detail: string; maxWidth: number; targetFps: number; jpegQuality: number }
> = {
  eco: { label: 'Eco', detail: '480p · 4 FPS', maxWidth: 854, targetFps: 4, jpegQuality: 0.52 },
  balanced: {
    label: 'Balanced',
    detail: '720p · 7 FPS',
    maxWidth: 1280,
    targetFps: 7,
    jpegQuality: 0.68,
  },
  sharp: {
    label: 'Sharp',
    detail: '1080p · 10 FPS',
    maxWidth: 1600,
    targetFps: 10,
    jpegQuality: 0.8,
  },
};
