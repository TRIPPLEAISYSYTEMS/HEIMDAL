import React, { useEffect, useRef } from 'react';
import type { OrbVoiceState } from '../../context/PilotContext';

interface HeimdalParticleOrbProps {
  state: OrbVoiceState;
  size: number;
  variant?: 'button' | 'stage';
  className?: string;
}

interface SphereNode {
  bx: number;
  by: number;
  bz: number;
  phase: number;
  speed: number;
  weight: number;
  layer: number; // 0 = inner core, 1 = shell lattice, 2 = outer halo
}

interface OrbPalette {
  core: [number, number, number];
  primary: [number, number, number];
  secondary: [number, number, number];
  ring: [number, number, number];
  speedMult: number;
  pulseAmp: number;
}

const STATE_PALETTES: Record<OrbVoiceState, OrbPalette> = {
  idle: {
    core: [165, 243, 252],
    primary: [34, 211, 238],
    secondary: [59, 130, 246],
    ring: [96, 165, 250],
    speedMult: 1.0,
    pulseAmp: 0.04,
  },
  listening: {
    core: [224, 255, 250],
    primary: [0, 229, 255],
    secondary: [52, 211, 153],
    ring: [34, 211, 238],
    speedMult: 1.65,
    pulseAmp: 0.09,
  },
  thinking: {
    core: [224, 231, 255],
    primary: [129, 140, 248],
    secondary: [34, 211, 238],
    ring: [165, 180, 252],
    speedMult: 2.35,
    pulseAmp: 0.07,
  },
  speaking: {
    core: [209, 250, 229],
    primary: [52, 211, 153],
    secondary: [34, 211, 238],
    ring: [110, 231, 183],
    speedMult: 1.85,
    pulseAmp: 0.13,
  },
  pilot_active: {
    core: [254, 249, 195],
    primary: [56, 189, 248],
    secondary: [251, 191, 36],
    ring: [125, 211, 252],
    speedMult: 2.1,
    pulseAmp: 0.08,
  },
  awaiting_approval: {
    core: [254, 243, 199],
    primary: [251, 191, 36],
    secondary: [249, 115, 22],
    ring: [252, 211, 77],
    speedMult: 1.4,
    pulseAmp: 0.11,
  },
};

function createFibonacciSphereNodes(count: number, variant: 'button' | 'stage'): SphereNode[] {
  const nodes: SphereNode[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const y = 1 - t * 2;
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;

    const isInner = i % 5 === 0;
    const isOuter = variant === 'stage' && i % 7 === 0;
    const layer = isOuter ? 2 : isInner ? 0 : 1;
    const rScale = layer === 0 ? 0.42 + (i % 3) * 0.08 : layer === 2 ? 1.18 + (i % 4) * 0.07 : 1.0;

    nodes.push({
      bx: Math.cos(theta) * radiusAtY * rScale,
      by: y * rScale,
      bz: Math.sin(theta) * radiusAtY * rScale,
      phase: (i * 0.73) % (Math.PI * 2),
      speed: 0.8 + ((i * 19) % 100) / 70,
      weight: layer === 2 ? 0.65 : layer === 0 ? 1.25 : 0.95,
      layer,
    });
  }

  return nodes;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColor(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/**
 * High-DPI 3D-projected Neural Particle Orb (canvas 2D, zero extra WebGL context).
 * Inspired by floating neural orb HUDs: layered Fibonacci sphere particles,
 * dynamic orbital rings, harmonic audio-style pulse, and filament links.
 */
export const HeimdalParticleOrb: React.FC<HeimdalParticleOrbProps> = ({
  state,
  size,
  variant = 'stage',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<OrbVoiceState>(state);
  const pointerRef = useRef({ x: 0, y: 0, pulse: 0 });

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const isLightTheme = () =>
      typeof document !== 'undefined' &&
      !document.documentElement.classList.contains('dark') &&
      !document.documentElement.classList.contains('god-mode');

    const nodeCount = variant === 'stage' ? 260 : 58;
    const nodes = createFibonacciSphereNodes(nodeCount, variant);
    const projected: { x: number; y: number; z: number; alpha: number; r: number; layer: number }[] =
      new Array(nodeCount);

    let currentCore = [...STATE_PALETTES[stateRef.current].core] as [number, number, number];
    let currentPrimary = [...STATE_PALETTES[stateRef.current].primary] as [number, number, number];
    let currentSecondary = [...STATE_PALETTES[stateRef.current].secondary] as [number, number, number];
    let currentRing = [...STATE_PALETTES[stateRef.current].ring] as [number, number, number];
    let currentSpeed = STATE_PALETTES[stateRef.current].speedMult;
    let currentPulseAmp = STATE_PALETTES[stateRef.current].pulseAmp;

    let simTime = 0;
    let lastTs = performance.now();
    let rafId = 0;
    let active = true;

    const onPointerMove = (e: PointerEvent) => {
      if (variant !== 'stage') return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      pointerRef.current.x = Math.max(-1, Math.min(1, nx));
      pointerRef.current.y = Math.max(-1, Math.min(1, ny));
    };

    const onPointerDown = () => {
      if (variant === 'stage') {
        pointerRef.current.pulse = 1;
      }
    };

    if (variant === 'stage') {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerdown', onPointerDown, { passive: true });
    }

    const drawRing = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      tilt: number,
      angleOffset: number,
      color: [number, number, number],
      alpha: number,
      lineWidth: number
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, angleOffset, angleOffset + Math.PI * 1.48);
      ctx.strokeStyle = `rgba(${Math.round(color[0])}, ${Math.round(color[1])}, ${Math.round(
        color[2]
      )}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Secondary ghost arc for orbital balance
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, angleOffset + Math.PI * 1.62, angleOffset + Math.PI * 1.9);
      ctx.strokeStyle = `rgba(${Math.round(color[0])}, ${Math.round(color[1])}, ${Math.round(
        color[2]
      )}, ${(alpha * 0.45).toFixed(3)})`;
      ctx.lineWidth = lineWidth * 0.7;
      ctx.stroke();
      ctx.restore();
    };

    const renderFrame = (dt: number) => {
      const target = STATE_PALETTES[stateRef.current];
      const blend = Math.min(1, dt * 4.5);
      currentCore = lerpColor(currentCore, target.core, blend);
      currentPrimary = lerpColor(currentPrimary, target.primary, blend);
      currentSecondary = lerpColor(currentSecondary, target.secondary, blend);
      currentRing = lerpColor(currentRing, target.ring, blend);
      currentSpeed = lerp(currentSpeed, target.speedMult, blend);
      currentPulseAmp = lerp(currentPulseAmp, target.pulseAmp, blend);

      simTime += dt * currentSpeed;
      pointerRef.current.pulse = Math.max(0, pointerRef.current.pulse - dt * 1.8);

      const cx = size / 2;
      const cy = size / 2;
      const baseRadius = variant === 'stage' ? size * 0.30 : size * 0.34;
      const light = isLightTheme();

      ctx.clearRect(0, 0, size, size);
      ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';

      // Soft inner core bloom
      const breathe = 1 + Math.sin(simTime * 1.6) * currentPulseAmp + pointerRef.current.pulse * 0.08;
      const coreGrad = ctx.createRadialGradient(
        cx,
        cy,
        0,
        cx,
        cy,
        baseRadius * (variant === 'stage' ? 1.58 : 1.45) * breathe
      );
      coreGrad.addColorStop(
        0,
        `rgba(${Math.round(currentCore[0])}, ${Math.round(currentCore[1])}, ${Math.round(
          currentCore[2]
        )}, ${light ? 0.34 : 0.44})`
      );
      coreGrad.addColorStop(
        0.32,
        `rgba(${Math.round(currentPrimary[0])}, ${Math.round(currentPrimary[1])}, ${Math.round(
          currentPrimary[2]
        )}, ${light ? 0.16 : 0.22})`
      );
      coreGrad.addColorStop(
        0.65,
        `rgba(${Math.round(currentSecondary[0])}, ${Math.round(currentSecondary[1])}, ${Math.round(
          currentSecondary[2]
        )}, ${light ? 0.05 : 0.07})`
      );
      coreGrad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.65 * breathe, 0, Math.PI * 2);
      ctx.fillStyle = coreGrad;
      ctx.fill();

      // Orbital gyroscope rings
      const ringAlphaBase = light ? 0.45 : 0.52;
      drawRing(
        cx,
        cy,
        baseRadius * 1.18 * breathe,
        baseRadius * 0.38 * breathe,
        simTime * 0.18 + pointerRef.current.x * 0.25,
        simTime * 0.55,
        currentRing,
        ringAlphaBase * (variant === 'stage' ? 0.85 : 0.9),
        variant === 'stage' ? 1.5 : 1.1
      );
      drawRing(
        cx,
        cy,
        baseRadius * 1.06 * breathe,
        baseRadius * 0.32 * breathe,
        -0.75 + Math.sin(simTime * 0.22) * 0.35 + pointerRef.current.y * 0.2,
        -simTime * 0.42 + 1.2,
        currentPrimary,
        ringAlphaBase * 0.72,
        variant === 'stage' ? 1.15 : 0.9
      );
      if (variant === 'stage') {
        drawRing(
          cx,
          cy,
          baseRadius * 1.32 * breathe,
          baseRadius * 0.56 * breathe,
          0.95 - simTime * 0.12,
          simTime * 0.28 + 2.4,
          currentSecondary,
          ringAlphaBase * 0.42,
          0.95
        );
      }

      // Compute 3D sphere rotation
      const rotY = simTime * 0.38 + pointerRef.current.x * 0.45;
      const rotX = 0.28 + Math.sin(simTime * 0.24) * 0.18 + pointerRef.current.y * 0.35;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const fov = variant === 'stage' ? 3.2 : 2.8;

      for (let i = 0; i < nodeCount; i++) {
        const n = nodes[i];
        const wave =
          Math.sin(simTime * n.speed * 1.7 + n.phase + n.by * 3.1) * currentPulseAmp +
          Math.cos(simTime * 1.2 + n.bx * 2.4) * (currentPulseAmp * 0.5);
        const radial = baseRadius * (1 + wave + pointerRef.current.pulse * 0.1 * n.weight);

        const lx = n.bx * radial;
        const ly = n.by * radial;
        const lz = n.bz * radial;

        // Rotate Y then X
        const x1 = lx * cosY - lz * sinY;
        const z1 = lx * sinY + lz * cosY;
        const y2 = ly * cosX - z1 * sinX;
        const z2 = ly * sinX + z1 * cosX;

        const normZ = z2 / Math.max(1, baseRadius);
        const scale = fov / Math.max(1.2, fov - normZ * 0.85);

        const sx = cx + x1 * scale;
        const sy = cy + y2 * scale;
        const depthAlpha = Math.max(0.14, Math.min(1, (normZ + 1.15) * 0.52));
        const dotRadius =
          (variant === 'stage' ? (n.layer === 0 ? 1.85 : 2.25) : 1.55) *
          scale *
          (0.75 + 0.25 * depthAlpha);

        projected[i] = { x: sx, y: sy, z: normZ, alpha: depthAlpha, r: dotRadius, layer: n.layer };
      }

      // Neural filament connections (stage only for crispness & high FPS)
      if (variant === 'stage') {
        const linkDist = baseRadius * 0.34;
        const linkDistSq = linkDist * linkDist;
        ctx.lineWidth = 0.7;
        for (let i = 0; i < nodeCount; i++) {
          const a = projected[i];
          if (a.z < -0.25 || a.layer === 2) continue;
          let links = 0;
          for (let j = i + 1; j < nodeCount && links < 4; j++) {
            const b = projected[j];
            if (b.z < -0.25 || b.layer === 2) continue;
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const dSq = dx * dx + dy * dy;
            if (dSq < linkDistSq) {
              const alpha =
                (1 - Math.sqrt(dSq) / linkDist) *
                Math.min(a.alpha, b.alpha) *
                (light ? 0.3 : 0.34);
              ctx.strokeStyle = `rgba(${Math.round(currentPrimary[0])}, ${Math.round(
                currentPrimary[1]
              )}, ${Math.round(currentPrimary[2])}, ${alpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
              links += 1;
            }
          }
        }
      }

      // Draw depth-sorted particles (back to front)
      const order = Array.from({ length: nodeCount }, (_, idx) => idx).sort(
        (a, b) => projected[a].z - projected[b].z
      );

      for (const idx of order) {
        const p = projected[idx];
        const useSecondary = p.layer === 2 || idx % 3 === 0;
        const col = p.layer === 0 ? currentCore : useSecondary ? currentSecondary : currentPrimary;
        const twinkle = 0.78 + 0.22 * Math.sin(simTime * 2.8 + nodes[idx].phase);
        const alpha = p.alpha * twinkle * (light ? 0.82 : 0.96);

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${Math.round(col[0])}, ${Math.round(col[1])}, ${Math.round(
          col[2]
        )}, ${alpha.toFixed(3)})`;
        ctx.fill();

        // Subtle glowing halo on brightest foreground nodes
        if (p.z > 0.35 && (variant === 'stage' || idx % 4 === 0)) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 2.4, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${Math.round(currentCore[0])}, ${Math.round(
            currentCore[1]
          )}, ${Math.round(currentCore[2])}, ${(alpha * (light ? 0.14 : 0.2)).toFixed(3)})`;
          ctx.fill();
        }
      }

      // Inner bright singularity core
      const nucleusRadius = baseRadius * (variant === 'stage' ? 0.16 : 0.22) * breathe;
      const nucleusGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, nucleusRadius);
      nucleusGrad.addColorStop(0, `rgba(255, 255, 255, ${light ? 0.7 : 0.92})`);
      nucleusGrad.addColorStop(
        0.5,
        `rgba(${Math.round(currentCore[0])}, ${Math.round(currentCore[1])}, ${Math.round(
          currentCore[2]
        )}, ${light ? 0.35 : 0.55})`
      );
      nucleusGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.arc(cx, cy, nucleusRadius, 0, Math.PI * 2);
      ctx.fillStyle = nucleusGrad;
      ctx.fill();

      ctx.globalCompositeOperation = 'source-over';
    };

    if (prefersReducedMotion) {
      renderFrame(0.016);
    } else {
      const tick = (now: number) => {
        if (!active) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;
        renderFrame(dt);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      if (variant === 'stage') {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerdown', onPointerDown);
      }
    };
  }, [size, variant]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className={`block pointer-events-none select-none ${className}`}
      aria-hidden="true"
    />
  );
};
