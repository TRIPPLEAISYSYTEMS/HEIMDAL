import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  Circle,
  Eye,
  Keyboard,
  Laptop,
  Lock,
  Maximize2,
  Minimize2,
  MonitorUp,
  MousePointerClick,
  Plus,
  Send,
  ShieldAlert,
  Smartphone,
  Square,
  Touchpad,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePilot } from '../context/PilotContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useSectionNav } from '../context/SectionNavContext';
import {
  isHeimdalAndroidApp,
  isNativeAccessibilityEnabled,
  openNativeAccessibilitySettings,
  startNativeScreenMirror,
  stopNativeScreenMirror,
  supportsNativeScreenMirror,
  triggerNativeHaptic,
} from '../lib/androidBridge';
import {
  REMOTE_QUALITY_META,
  type RemoteInputPayload,
  type RemoteQualityPreset,
  type RemoteSessionInfo,
} from '../lib/pilot/remoteDesktopTypes';

const PC_SHORTCUTS: { label: string; key: string }[] = [
  { label: 'Esc', key: 'esc' },
  { label: 'Tab', key: 'tab' },
  { label: 'Enter', key: 'enter' },
  { label: 'Backspace', key: 'backspace' },
  { label: 'Ctrl+C', key: 'ctrl+c' },
  { label: 'Ctrl+V', key: 'ctrl+v' },
  { label: 'Ctrl+Z', key: 'ctrl+z' },
  { label: 'Alt+Tab', key: 'alt+tab' },
  { label: 'Win', key: 'win' },
];

function formatDuration(startedIso: string): string {
  const sec = Math.max(0, Math.floor((Date.now() - Date.parse(startedIso)) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const RemoteDesktopView: React.FC = () => {
  const { user, guestMode } = useAuth();
  const { pushToast } = useWorkspace();
  const {
    devices,
    wsConnected,
    startPairingFlow,
    remoteSessions,
    activeRemoteSessionId,
    setActiveRemoteSessionId,
    hostingRemoteSessionId,
    setHostingRemoteSessionId,
    remoteError,
    startRemoteSession,
    stopRemoteSession,
    updateRemoteQuality,
    updateRemoteMode,
    sendRemoteInput,
    sendRemoteFrame,
    subscribeRemoteFrames,
  } = usePilot();

  const isAuthenticated = Boolean(user) && !guestMode;
  const { subTabs } = useSectionNav();
  const isAndroid = isHeimdalAndroidApp();
  const hasNativeMirror = supportsNativeScreenMirror();

  const didMountScrollRef = useRef(false);
  useEffect(() => {
    if (!didMountScrollRef.current) {
      didMountScrollRef.current = true;
      return;
    }
    const idMap: Record<string, string> = {
      connect: 'rd-section-devices',
      share: 'rd-section-share',
      sessions: 'rd-section-sessions',
    };
    const el = document.getElementById(idMap[subTabs.remote]);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [subTabs.remote]);

  const [selectedQuality, setSelectedQuality] = useState<RemoteQualityPreset>('balanced');
  const [trackpadMode, setTrackpadMode] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [textDraft, setTextDraft] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [localMirrorActive, setLocalMirrorActive] = useState(false);
  const [mirrorStatusNote, setMirrorStatusNote] = useState<string | null>(null);
  const [accessibilityReady, setAccessibilityReady] = useState<boolean>(() =>
    isNativeAccessibilityEnabled()
  );

  // Live viewer refs (bypass React re-render per frame for smooth FPS)
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRectRef = useRef<{ x: number; y: number; w: number; h: number }>({
    x: 0,
    y: 0,
    w: 0,
    h: 0,
  });
  const cursorNormRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const pointerDownRef = useRef<{
    x: number;
    y: number;
    clientX: number;
    clientY: number;
    ts: number;
    lastTapTs: number;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const fpsCounterRef = useRef<{ frames: number; bytes: number; start: number }>({
    frames: 0,
    bytes: 0,
    start: Date.now(),
  });
  const [liveStats, setLiveStats] = useState<{ fps: number; kbps: number; res: string; elapsed: string }>({
    fps: 0,
    kbps: 0,
    res: '—',
    elapsed: '00:00',
  });
  const [ripple, setRipple] = useState<{ x: number; y: number; id: number } | null>(null);

  // Browser screen share refs (fallback when running on desktop/web without native Android capture)
  const displayStreamRef = useRef<MediaStream | null>(null);
  const captureTimerRef = useRef<number | null>(null);

  const activeSession: RemoteSessionInfo | null = useMemo(() => {
    if (activeRemoteSessionId) {
      return remoteSessions.find((s) => s.sessionId === activeRemoteSessionId) ?? null;
    }
    return null;
  }, [activeRemoteSessionId, remoteSessions]);

  const stopBrowserShare = useCallback(() => {
    if (captureTimerRef.current !== null) {
      window.clearInterval(captureTimerRef.current);
      captureTimerRef.current = null;
    }
    if (displayStreamRef.current) {
      for (const track of displayStreamRef.current.getTracks()) track.stop();
      displayStreamRef.current = null;
    }
    if (hasNativeMirror) {
      stopNativeScreenMirror();
    }
    setLocalMirrorActive(false);
    setMirrorStatusNote(null);
  }, [hasNativeMirror]);

  useEffect(() => {
    return () => {
      stopBrowserShare();
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, [stopBrowserShare]);

  // Listen for native Android mirror frames + state callbacks
  useEffect(() => {
    if (!isAndroid) return;
    window.__heimdalOnScreenFrame = (dataUrl: string) => {
      const sid = hostingRemoteSessionId ?? remoteSessions.find((s) => s.hostPlatform === 'android')?.sessionId;
      if (!sid) return;
      sendRemoteFrame(sid, dataUrl);
    };
    window.__heimdalOnScreenMirrorState = (state, reason) => {
      if (state === 'active') {
        setLocalMirrorActive(true);
        setMirrorStatusNote('Sharing this Android screen over Heimdal relay.');
      } else if (state === 'starting') {
        setMirrorStatusNote('Confirm Android screen capture prompt to start.');
      } else if (state === 'denied') {
        setLocalMirrorActive(false);
        setMirrorStatusNote(reason || 'Screen capture permission was denied.');
        if (hostingRemoteSessionId) void stopRemoteSession(hostingRemoteSessionId, 'permission_denied');
      } else {
        setLocalMirrorActive(false);
        setMirrorStatusNote(null);
        if (hostingRemoteSessionId) void stopRemoteSession(hostingRemoteSessionId, 'host_stopped');
      }
      setAccessibilityReady(isNativeAccessibilityEnabled());
    };
    return () => {
      delete window.__heimdalOnScreenFrame;
      delete window.__heimdalOnScreenMirrorState;
    };
  }, [hostingRemoteSessionId, isAndroid, remoteSessions, sendRemoteFrame, stopRemoteSession]);

  // Auto-open viewer when user starts a session targeting another host
  useEffect(() => {
    if (activeRemoteSessionId) return;
    const incoming = remoteSessions.find(
      (s) => s.sessionId !== hostingRemoteSessionId && s.state !== 'stopped'
    );
    if (incoming && incoming.hostDeviceId && !incoming.hostDeviceId.startsWith('web:local:')) {
      // Do not forcibly pull host into viewer mode while sharing
      if (!localMirrorActive) {
        setActiveRemoteSessionId(incoming.sessionId);
      }
    }
  }, [activeRemoteSessionId, hostingRemoteSessionId, localMirrorActive, remoteSessions, setActiveRemoteSessionId]);

  // Render incoming frames straight onto <canvas>
  useEffect(() => {
    if (!activeSession) return;
    const img = new Image();
    img.decoding = 'async';

    const drawFrame = (dataUrl: string, wHint?: number, hHint?: number) => {
      img.onload = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const parent = canvas.parentElement;
        if (!parent) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const boxW = parent.clientWidth;
        const boxH = parent.clientHeight;
        if (boxW <= 0 || boxH <= 0) return;

        if (canvas.width !== Math.round(boxW * dpr) || canvas.height !== Math.round(boxH * dpr)) {
          canvas.width = Math.round(boxW * dpr);
          canvas.height = Math.round(boxH * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#040814';
        ctx.fillRect(0, 0, boxW, boxH);

        const srcW = img.naturalWidth || wHint || 1280;
        const srcH = img.naturalHeight || hHint || 720;
        const scale = Math.min(boxW / srcW, boxH / srcH);
        const drawW = srcW * scale;
        const drawH = srcH * scale;
        const offsetX = (boxW - drawW) / 2;
        const offsetY = (boxH - drawH) / 2;

        frameRectRef.current = { x: offsetX, y: offsetY, w: drawW, h: drawH };
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

        // Draw remote cursor crosshair in Trackpad mode for small phone screens
        if (trackpadMode) {
          const cx = offsetX + cursorNormRef.current.x * drawW;
          const cy = offsetY + cursorNormRef.current.y * drawH;
          ctx.beginPath();
          ctx.arc(cx, cy, 8, 0, Math.PI * 2);
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = '#F8FAFC';
          ctx.fill();
        }
      };
      img.src = dataUrl;
    };

    const unsub = subscribeRemoteFrames((packet) => {
      if (packet.sessionId !== activeSession.sessionId) return;
      fpsCounterRef.current.frames += 1;
      fpsCounterRef.current.bytes += packet.dataUrl.length;
      drawFrame(packet.dataUrl, packet.width, packet.height);
    });

    const statsTimer = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.max(0.5, (now - fpsCounterRef.current.start) / 1000);
      const fps = Math.round((fpsCounterRef.current.frames / dt) * 10) / 10;
      const kbps = Math.round((fpsCounterRef.current.bytes * 0.75) / 1024 / dt);
      fpsCounterRef.current = { frames: 0, bytes: 0, start: now };
      const res =
        activeSession.width && activeSession.height
          ? `${activeSession.width}×${activeSession.height}`
          : 'Auto';
      setLiveStats({
        fps,
        kbps,
        res,
        elapsed: formatDuration(activeSession.startedAt),
      });
    }, 1000);

    return () => {
      unsub();
      window.clearInterval(statsTimer);
    };
  }, [activeSession, subscribeRemoteFrames, trackpadMode]);

  const toNormCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    const { x, y, w, h } = frameRectRef.current;
    if (w <= 0 || h <= 0) return null;
    const localX = clientX - bounds.left - x;
    const localY = clientY - bounds.top - y;
    const nx = Math.min(1, Math.max(0, localX / w));
    const ny = Math.min(1, Math.max(0, localY / h));
    return { x: Number(nx.toFixed(4)), y: Number(ny.toFixed(4)) };
  };

  const showRipple = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    const id = Date.now();
    setRipple({ x: clientX - bounds.left, y: clientY - bounds.top, id });
    window.setTimeout(() => {
      setRipple((cur) => (cur?.id === id ? null : cur));
    }, 280);
  };

  const emitInput = useCallback(
    (input: RemoteInputPayload) => {
      if (!activeSession || activeSession.mode !== 'control' || !activeSession.canControl) return;
      sendRemoteInput(activeSession.sessionId, input);
    },
    [activeSession, sendRemoteInput]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeSession || activeSession.mode !== 'control') return;
    const coords = toNormCoords(e.clientX, e.clientY);
    if (!coords) return;
    const prevTap = pointerDownRef.current?.lastTapTs ?? 0;
    pointerDownRef.current = {
      x: coords.x,
      y: coords.y,
      clientX: e.clientX,
      clientY: e.clientY,
      ts: Date.now(),
      lastTapTs: prevTap,
    };

    if (e.button === 2) {
      showRipple(e.clientX, e.clientY);
      emitInput({ kind: 'rightclick', x: coords.x, y: coords.y });
      return;
    }

    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      const target = trackpadMode ? cursorNormRef.current : coords;
      showRipple(e.clientX, e.clientY);
      triggerNativeHaptic('medium');
      emitInput({ kind: 'rightclick', x: target.x, y: target.y });
      pointerDownRef.current = null;
    }, 520);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeSession || activeSession.mode !== 'control') return;
    if (trackpadMode && pointerDownRef.current) {
      const dx = (e.clientX - pointerDownRef.current.clientX) / Math.max(180, frameRectRef.current.w);
      const dy = (e.clientY - pointerDownRef.current.clientY) / Math.max(180, frameRectRef.current.h);
      pointerDownRef.current.clientX = e.clientX;
      pointerDownRef.current.clientY = e.clientY;
      cursorNormRef.current = {
        x: Math.min(1, Math.max(0, cursorNormRef.current.x + dx * 1.4)),
        y: Math.min(1, Math.max(0, cursorNormRef.current.y + dy * 1.4)),
      };
      if (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002) {
        if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
        emitInput({ kind: 'move', x: cursorNormRef.current.x, y: cursorNormRef.current.y });
      }
      return;
    }
    if (pointerDownRef.current) {
      const moved =
        Math.hypot(e.clientX - pointerDownRef.current.clientX, e.clientY - pointerDownRef.current.clientY);
      if (moved > 10 && longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    const start = pointerDownRef.current;
    if (!start || !activeSession || activeSession.mode !== 'control') return;
    const endCoords = toNormCoords(e.clientX, e.clientY);
    if (!endCoords) return;

    const movedPx = Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY);
    const now = Date.now();
    const isDouble = now - start.lastTapTs < 320;
    pointerDownRef.current = { ...start, lastTapTs: now };

    if (trackpadMode) {
      if (movedPx < 8) {
        showRipple(e.clientX, e.clientY);
        emitInput({
          kind: isDouble ? 'dblclick' : 'click',
          x: cursorNormRef.current.x,
          y: cursorNormRef.current.y,
        });
      }
      return;
    }

    if (movedPx > 18) {
      emitInput({
        kind: 'swipe',
        x: start.x,
        y: start.y,
        x2: endCoords.x,
        y2: endCoords.y,
        durationMs: Math.min(800, Math.max(120, now - start.ts)),
      });
    } else {
      showRipple(e.clientX, e.clientY);
      emitInput({
        kind: isDouble ? 'dblclick' : 'click',
        x: endCoords.x,
        y: endCoords.y,
      });
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!activeSession || activeSession.mode !== 'control') return;
    const coords = toNormCoords(e.clientX, e.clientY) ?? cursorNormRef.current;
    emitInput({ kind: 'scroll', x: coords.x, y: coords.y, deltaY: Math.round(e.deltaY) });
  };

  const handleStartSelfShare = async () => {
    if (!isAuthenticated) {
      pushToast('Sign in first to share your screen through Heimdal relay.', 'warning');
      return;
    }
    const hostId = `web:local:${user?.uid ?? 'me'}`;
    startRemoteSession(hostId, {
      quality: selectedQuality,
      mode: 'view_only',
      viewerLabel: isAndroid ? 'Android Host' : 'Web Host',
    });

    if (hasNativeMirror) {
      const ok = startNativeScreenMirror(selectedQuality);
      if (ok) {
        setLocalMirrorActive(true);
        setMirrorStatusNote('Starting Android screen capture...');
      } else {
        setMirrorStatusNote('Could not launch Android screen capture prompt.');
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      pushToast('Screen sharing requires the Heimdal Android APK, Windows app, or a desktop browser.', 'warning');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: REMOTE_QUALITY_META[selectedQuality].targetFps },
        audio: false,
      });
      displayStreamRef.current = stream;
      setLocalMirrorActive(true);
      setMirrorStatusNote('Sharing this browser screen (view only).');

      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();

      const offscreen = document.createElement('canvas');
      const ctx = offscreen.getContext('2d');
      const profile = REMOTE_QUALITY_META[selectedQuality];
      const intervalMs = Math.max(120, Math.round(1000 / profile.targetFps));

      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        stopBrowserShare();
        void stopRemoteSession(hostingRemoteSessionId ?? undefined, 'browser_share_ended');
      });

      captureTimerRef.current = window.setInterval(() => {
        if (!ctx || video.videoWidth <= 0 || video.videoHeight <= 0) return;
        const scale = Math.min(1, profile.maxWidth / video.videoWidth);
        offscreen.width = Math.round(video.videoWidth * scale);
        offscreen.height = Math.round(video.videoHeight * scale);
        ctx.drawImage(video, 0, 0, offscreen.width, offscreen.height);
        const dataUrl = offscreen.toDataURL('image/jpeg', profile.jpegQuality);
        const currentSession = remoteSessions.find((s) => s.hostDeviceId === hostId);
        if (currentSession) {
          setHostingRemoteSessionId(currentSession.sessionId);
          sendRemoteFrame(
            currentSession.sessionId,
            dataUrl,
            offscreen.width,
            offscreen.height,
            profile.targetFps
          );
        }
      }, intervalMs);
    } catch {
      setLocalMirrorActive(false);
      setMirrorStatusNote('Screen sharing permission was cancelled.');
    }
  };

  const handleToggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Fullscreen unsupported on this WebView
    }
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = textDraft.trim();
    if (!cleaned || !activeSession) return;
    emitInput({ kind: 'text', text: cleaned });
    setTextDraft('');
    triggerNativeHaptic('light');
  };

  if (activeSession) {
    const isAndroidHost = activeSession.hostPlatform === 'android';
    return (
      <main
        ref={stageRef}
        className="flex-1 min-w-0 flex flex-col bg-[#040814] min-h-[calc(100dvh-56px)] lg:min-h-[calc(100vh-56px)]"
      >
        {/* Top live session toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-b border-outline-variant bg-surface-container-low/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setActiveRemoteSessionId(null)}
              className="min-h-[36px] px-2.5 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center gap-1 text-label-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Devices</span>
            </button>
            <div className="min-w-0">
              <h1 className="font-title text-title-sm text-on-surface truncate">
                {activeSession.hostName}
              </h1>
              <p className="text-[11px] font-mono text-on-surface-variant tabular-nums truncate">
                {activeSession.state === 'active' ? 'Live' : 'Connecting'} ·{' '}
                {activeSession.mode === 'control' && activeSession.canControl
                  ? 'Control'
                  : 'View only'}{' '}
                · {liveStats.res} · {liveStats.fps} FPS · {liveStats.kbps} KB/s · {liveStats.elapsed}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <div
              role="group"
              aria-label="Stream quality"
              className="inline-flex items-center p-0.5 rounded-lg bg-surface-container border border-outline-variant"
            >
              {(['eco', 'balanced', 'sharp'] as RemoteQualityPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => updateRemoteQuality(activeSession.sessionId, preset)}
                  className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-label whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    activeSession.quality === preset
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {REMOTE_QUALITY_META[preset].label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={!activeSession.canControl}
              onClick={() =>
                updateRemoteMode(
                  activeSession.sessionId,
                  activeSession.mode === 'control' ? 'view_only' : 'control'
                )
              }
              className={`min-h-[36px] px-3 rounded-lg inline-flex items-center gap-1.5 text-label-sm whitespace-nowrap shrink-0 cursor-pointer ${
                activeSession.mode === 'control' && activeSession.canControl
                  ? 'glass-btn-cyan text-primary'
                  : 'glass-btn text-on-surface-variant'
              }`}
            >
              {activeSession.mode === 'control' && activeSession.canControl ? (
                <MousePointerClick className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
              <span>{activeSession.mode === 'control' && activeSession.canControl ? 'Control' : 'View Only'}</span>
            </button>

            <button
              type="button"
              onClick={() => setTrackpadMode((p) => !p)}
              className={`min-h-[36px] px-3 rounded-lg inline-flex items-center gap-1.5 text-label-sm whitespace-nowrap shrink-0 cursor-pointer ${
                trackpadMode ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
              }`}
            >
              <Touchpad className="w-4 h-4" />
              <span className="hidden sm:inline">Trackpad</span>
            </button>

            <button
              type="button"
              onClick={() => setDockOpen((p) => !p)}
              className={`min-h-[36px] px-3 rounded-lg inline-flex items-center gap-1.5 text-label-sm whitespace-nowrap shrink-0 cursor-pointer ${
                dockOpen ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
              }`}
            >
              <Keyboard className="w-4 h-4" />
              <span className="hidden sm:inline">Keys</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="min-h-[36px] w-9 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                stopBrowserShare();
                void stopRemoteSession(activeSession.sessionId, 'user_disconnected');
              }}
              className="min-h-[36px] px-3.5 rounded-lg bg-error/90 hover:bg-error text-white font-label text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Disconnect</span>
            </button>
          </div>
        </div>

        {/* Accessibility helper when viewing Android phone without touch service enabled */}
        {isAndroidHost && !activeSession.canControl && (
          <div className="px-4 py-2 border-b border-outline-variant bg-surface-container text-[12px] text-on-surface-variant flex flex-wrap items-center justify-between gap-2">
            <span>
              Viewing phone in read-only mode. Enable <strong>Heimdal Remote Control</strong> in Android Accessibility settings on the phone to send taps, swipes, and Back/Home navigation.
            </span>
          </div>
        )}

        {/* Remote Screen Canvas */}
        <div className="relative flex-1 min-h-[360px] flex items-center justify-center overflow-hidden bg-[#040814]">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
            className="w-full h-full touch-none select-none cursor-crosshair block"
          />

          {activeSession.state !== 'active' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#040814]/85 px-6 text-center">
              <Laptop className="w-8 h-8 text-primary" />
              <h2 className="font-headline text-title-lg text-on-surface">
                {activeSession.state === 'awaiting_permission'
                  ? 'Waiting for screen-share permission on host'
                  : `Connecting to ${activeSession.hostName}`}
              </h2>
              <p className="text-body-sm text-on-surface-variant max-w-md">
                {activeSession.hostPlatform === 'windows'
                  ? 'Make sure the Heimdal Desktop app or Pilot daemon is running with screen capture enabled (`mss`, `pillow`, `pyautogui`).'
                  : 'Approve the Android screen capture prompt on your phone to start mirroring.'}
              </p>
              <button
                type="button"
                onClick={() => void stopRemoteSession(activeSession.sessionId, 'cancelled')}
                className="min-h-[40px] px-4 rounded-lg glass-btn text-on-surface text-label-sm cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {ripple && (
            <span
              key={ripple.id}
              aria-hidden="true"
              style={{ left: ripple.x, top: ripple.y }}
              className="pointer-events-none absolute w-7 h-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary/90 animate-ping"
            />
          )}
        </div>

        {/* Shortcut & Android Navigation Dock */}
        {dockOpen && (
          <div className="border-t border-outline-variant bg-surface-container-low px-3 sm:px-4 py-3 flex flex-col gap-2.5">
            <form onSubmit={handleSendText} className="flex items-center gap-2">
              <input
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                placeholder="Type text to send to remote device..."
                className="flex-1 min-h-[40px] glass-input rounded-lg px-3 text-body-sm text-on-surface focus:outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={!textDraft.trim() || activeSession.mode !== 'control'}
                className="min-h-[40px] px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
              <button
                type="button"
                onClick={() => setDockOpen(false)}
                aria-label="Close keyboard dock"
                className="min-h-[40px] w-10 rounded-lg glass-btn text-on-surface-variant inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </form>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {isAndroidHost ? (
                <>
                  <button
                    type="button"
                    onClick={() => emitInput({ kind: 'nav', action: 'back' })}
                    className="min-h-[38px] px-4 rounded-lg glass-btn text-on-surface text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => emitInput({ kind: 'nav', action: 'home' })}
                    className="min-h-[38px] px-4 rounded-lg glass-btn text-on-surface text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Circle className="w-3.5 h-3.5" />
                    <span>Home</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => emitInput({ kind: 'nav', action: 'recents' })}
                    className="min-h-[38px] px-4 rounded-lg glass-btn text-on-surface text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Recents</span>
                  </button>
                </>
              ) : (
                PC_SHORTCUTS.map((sc) => (
                  <button
                    key={sc.key}
                    type="button"
                    onClick={() => emitInput({ kind: 'key', key: sc.key })}
                    className="min-h-[36px] px-3 rounded-lg glass-btn text-on-surface text-label-sm font-mono whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {sc.label}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="flex-1 min-w-0 px-4 lg:px-gutter-xl py-6 flex flex-col gap-6 max-w-[1280px]">
      {/* Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-outline-variant pb-5">
        <div className="min-w-0">
          <h1 className="font-headline text-headline-lg text-on-surface tracking-tight text-balance">
            Remote Desktop
          </h1>
          <p className="text-body-sm text-on-surface-variant mt-1 max-w-2xl">
            Mirror and control your Windows PC from your phone, or operate your Android phone from your PC over Heimdal&apos;s encrypted relay.
          </p>
          <p className="text-[12px] font-mono text-on-surface-variant mt-2 tabular-nums">
            {wsConnected ? 'Relay connected' : 'Local mode · connect relay for live streaming'} · {devices.length} paired ·{' '}
            {remoteSessions.length} active {remoteSessions.length === 1 ? 'session' : 'sessions'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => void startPairingFlow()}
            className="min-h-[40px] px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Pair Device (QR)</span>
          </button>

          {remoteSessions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                stopBrowserShare();
                void stopRemoteSession(undefined, 'stop_all');
              }}
              className="min-h-[40px] px-4 rounded-lg bg-error/90 hover:bg-error text-white font-label text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>Stop All</span>
            </button>
          )}
        </div>
      </header>

      {!wsConnected && (
        <div className="glass-tint-slate rounded-xl px-4 py-3 text-body-sm text-on-surface-variant">
          Running local-first. Your workspace and QR device links work right away; live screen streaming activates automatically once the Heimdal relay backend is connected.
        </div>
      )}

      {(remoteError || mirrorStatusNote) && (
        <div className="glass-panel rounded-xl px-4 py-3 text-body-sm text-on-surface flex flex-wrap items-center justify-between gap-3">
          <span>{remoteError || mirrorStatusNote}</span>
          {localMirrorActive && (
            <button
              type="button"
              onClick={() => {
                stopBrowserShare();
                void stopRemoteSession(hostingRemoteSessionId ?? undefined, 'host_stopped');
              }}
              className="min-h-[34px] px-3 rounded-lg bg-error/90 text-white text-label-sm whitespace-nowrap cursor-pointer"
            >
              Stop Sharing
            </button>
          )}
        </div>
      )}

      {/* Default Stream Quality & This Device Hosting Card */}
      <section id="rd-section-share" className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch scroll-mt-28">
        <div className="lg:col-span-2 glass-panel rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-title text-title-md text-on-surface">
                Share This Device
              </h2>
              <p className="text-body-sm text-on-surface-variant mt-1 max-w-xl">
                {isAndroid
                  ? 'Broadcast this Android phone screen so your Windows PC or web browser can view and send taps, swipes, and navigation.'
                  : 'Share this browser window or desktop monitor so another paired Heimdal device can view it live.'}
              </p>
            </div>
            <MonitorUp className="w-5 h-5 text-primary shrink-0" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant">
            <div
              role="group"
              aria-label="Default stream quality"
              className="inline-flex items-center p-1 rounded-lg bg-surface-container border border-outline-variant"
            >
              {(['eco', 'balanced', 'sharp'] as RemoteQualityPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSelectedQuality(preset)}
                  className={`min-h-[32px] px-3 rounded-md text-label-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    selectedQuality === preset
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {REMOTE_QUALITY_META[preset].label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {isAndroid && !accessibilityReady && (
                <button
                  type="button"
                  onClick={() => openNativeAccessibilitySettings()}
                  className="min-h-[40px] px-3.5 rounded-lg glass-btn text-on-surface text-label-sm whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Enable Touch Control
                </button>
              )}
              {localMirrorActive ? (
                <button
                  type="button"
                  onClick={() => {
                    stopBrowserShare();
                    void stopRemoteSession(hostingRemoteSessionId ?? undefined, 'host_stopped');
                  }}
                  className="min-h-[40px] px-4 rounded-lg bg-error/90 hover:bg-error text-white font-label text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop Sharing</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartSelfShare()}
                  className="min-h-[40px] px-4 rounded-lg glass-btn-cyan text-primary font-label text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MonitorUp className="w-4 h-4" />
                  <span>Start Sharing</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="glass-panel rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <h2 className="font-title text-title-md text-on-surface">Safety & Trust</h2>
            <Lock className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          </div>
          <p className="text-body-sm text-on-surface-variant">
            Only trusted devices paired to your account can open a session. Input uses normalized coordinates and an explicit key allowlist—never shell injection.
          </p>
          <p className="text-[12px] font-mono text-on-surface-variant pt-2 border-t border-outline-variant">
            Preset: {REMOTE_QUALITY_META[selectedQuality].detail}
          </p>
        </div>
      </section>

      {/* Active Sessions */}
      {remoteSessions.length > 0 && (
        <section id="rd-section-sessions" className="flex flex-col gap-3 scroll-mt-28">
          <h2 className="font-title text-title-md text-on-surface">Active Sessions</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {remoteSessions.map((session) => (
              <div
                key={session.sessionId}
                className="glass-panel rounded-xl p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-title text-title-sm text-on-surface truncate">
                    {session.hostName}
                  </p>
                  <p className="text-[12px] font-mono text-on-surface-variant mt-0.5 tabular-nums">
                    {session.state} · {session.mode === 'control' ? 'Control' : 'View only'} ·{' '}
                    {REMOTE_QUALITY_META[session.quality].label}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveRemoteSessionId(session.sessionId)}
                    className="min-h-[36px] px-3 rounded-lg glass-btn-cyan text-primary text-label-sm whitespace-nowrap cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => void stopRemoteSession(session.sessionId, 'user_stopped')}
                    className="min-h-[36px] px-3 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface text-label-sm whitespace-nowrap cursor-pointer"
                  >
                    Stop
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Paired Devices Grid */}
      <section id="rd-section-devices" className="flex flex-col gap-3 scroll-mt-28">
        <h2 className="font-title text-title-md text-on-surface">Paired Devices</h2>
        {!isAuthenticated ? (
          <div className="glass-panel rounded-xl p-6 text-center flex flex-col items-center gap-2">
            <p className="font-title text-title-sm text-on-surface">
              Sign in to connect your PC and phone
            </p>
            <p className="text-body-sm text-on-surface-variant max-w-md">
              Remote Desktop relays encrypted screen frames between paired devices signed into your Heimdal account.
            </p>
          </div>
        ) : devices.length === 0 ? (
          <div className="glass-panel rounded-xl p-6 text-center flex flex-col items-center gap-3">
            <p className="font-title text-title-sm text-on-surface">No paired devices yet</p>
            <p className="text-body-sm text-on-surface-variant max-w-md">
              Pair your Windows PC companion or Android APK to mirror and control either screen from here.
            </p>
            <button
              type="button"
              onClick={() => void startPairingFlow()}
              className="min-h-[40px] px-4 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Pair First Device (QR)</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {devices.map((dev) => {
              const Icon = dev.platform === 'android' ? Smartphone : Laptop;
              const canControl = dev.capabilities.remoteControl !== false;
              return (
                <div
                  key={dev.deviceId}
                  className="glass-panel rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-title text-title-sm text-on-surface truncate">
                        {dev.name}
                      </h3>
                      <p className="text-[12px] text-on-surface-variant mt-1">
                        {dev.platform === 'android' ? 'Android Phone' : 'Windows PC'} ·{' '}
                        {dev.online ? 'Online' : 'Offline'} ·{' '}
                        {canControl ? 'Control ready' : 'View only'}
                      </p>
                    </div>
                    <Icon className="w-5 h-5 text-on-surface-variant shrink-0" />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-outline-variant">
                    <span className="text-[11px] font-mono text-on-surface-variant tabular-nums">
                      v{dev.appVersion}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!dev.online}
                        onClick={() =>
                          startRemoteSession(dev.deviceId, {
                            quality: selectedQuality,
                            mode: 'view_only',
                          })
                        }
                        className="min-h-[36px] px-3 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface text-label-sm whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        View
                      </button>
                      <button
                        type="button"
                        disabled={!dev.online}
                        onClick={() =>
                          startRemoteSession(dev.deviceId, {
                            quality: selectedQuality,
                            mode: canControl ? 'control' : 'view_only',
                          })
                        }
                        className="min-h-[36px] px-3.5 rounded-lg glass-btn-primary text-on-primary font-label text-label-sm whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {canControl ? 'Control' : 'Connect'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
};
