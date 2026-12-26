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
  layer: number; // 0 = dense inner core, 1 = full shell, 2 = outer corona, 3 = equatorial ribbon
  colorSlot: number; // 0..4 multi-spectral palette slot
}

type RGB = [number, number, number];

interface OrbPalette {
  colors: [RGB, RGB, RGB, RGB, RGB]; // core highlight + 4 vivid spectrum stops
  ringA: RGB;
  ringB: RGB;
  speedMult: number;
  pulseAmp: number;
}

const STATE_PALETTES: Record<OrbVoiceState, OrbPalette> = {
  idle: {
    colors: [
      [224, 250, 255], // ice cyan highlight
      [0, 229, 255],   // electric cyan
      [59, 130, 246],  // cobalt sapphire
      [168, 85, 247],  // cosmic violet
      [253, 224, 71],  // warm gold spark
    ],
    ringA: [34, 211, 238],
    ringB: [168, 85, 247],
    speedMult: 1.05,
    pulseAmp: 0.05,
  },
  listening: {
    colors: [
      [236, 255, 250],
      [0, 245, 255],   // neon aqua
      [16, 185, 129],  // vivid emerald
      [56, 189, 248],  // sky electric
      [192, 132, 252], // soft lilac spark
    ],
    ringA: [0, 245, 255],
    ringB: [52, 211, 153],
    speedMult: 1.75,
    pulseAmp: 0.1,
  },
  thinking: {
    colors: [
      [238, 242, 255],
      [129, 140, 248], // indigo
      [192, 132, 252], // violet
      [236, 72, 153],  // magenta-rose flare
      [34, 211, 238],  // cyan spark
    ],
    ringA: [168, 85, 247],
    ringB: [34, 211, 238],
    speedMult: 2.35,
    pulseAmp: 0.08,
  },
  speaking: {
    colors: [
      [220, 252, 231],
      [52, 211, 153],  // emerald
      [0, 229, 255],   // cyan
      [250, 204, 21],  // golden harmonic
      [96, 165, 250],  // sapphire
    ],
    ringA: [52, 211, 153],
    ringB: [250, 204, 21],
    speedMult: 1.9,
    pulseAmp: 0.14,
  },
  pilot_active: {
    colors: [
      [254, 249, 195],
      [56, 189, 248],  // bright cyan
      [251, 191, 36],  // amber gold
      [139, 92, 246],  // royal violet
      [52, 211, 153],  // emerald spark
    ],
    ringA: [251, 191, 36],
    ringB: [56, 189, 248],
    speedMult: 2.15,
    pulseAmp: 0.09,
  },
  awaiting_approval: {
    colors: [
      [254, 243, 199],
      [251, 191, 36],  // amber
      [249, 115, 22],  // warm orange
      [244, 63, 94],   // rose alert
      [253, 224, 71],  // bright gold
    ],
    ringA: [251, 191, 36],
    ringB: [244, 63, 94],
    speedMult: 1.45,
    pulseAmp: 0.11,
  },
};

function createLayeredSphereNodes(variant: 'button' | 'stage'): SphereNode[] {
  const nodes: SphereNode[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  const shellCount = variant === 'stage' ? 320 : 64;
  const coreCount = variant === 'stage' ? 110 : 20;
  const coronaCount = variant === 'stage' ? 90 : 12;
  const ribbonCount = variant === 'stage' ? 60 : 0;

  // 1. Main lush Fibonacci shell
  for (let i = 0; i < shellCount; i++) {
    const t = i / Math.max(1, shellCount - 1);
    const y = 1 - t * 2;
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const jitter = 0.93 + ((i * 37) % 100) / 700;

    nodes.push({
      bx: Math.cos(theta) * radiusAtY * jitter,
      by: y * jitter,
      bz: Math.sin(theta) * radiusAtY * jitter,
      phase: (i * 0.67) % (Math.PI * 2),
      speed: 0.85 + ((i * 23) % 100) / 65,
      weight: 0.95 + ((i * 11) % 10) * 0.04,
      layer: 1,
      colorSlot: (i % 4) + 1,
    });
  }

  // 2. Dense glowing inner core
  for (let i = 0; i < coreCount; i++) {
    const t = i / Math.max(1, coreCount - 1);
    const y = 1 - t * 2;
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * (i + 17) * 1.13;
    const rScale = 0.28 + ((i * 29) % 100) / 210;

    nodes.push({
      bx: Math.cos(theta) * radiusAtY * rScale,
      by: y * rScale,
      bz: Math.sin(theta) * radiusAtY * rScale,
      phase: (i * 1.11) % (Math.PI * 2),
      speed: 1.1 + ((i * 13) % 100) / 60,
      weight: 1.25,
      layer: 0,
      colorSlot: i % 3 === 0 ? 0 : (i % 4) + 1,
    });
  }

  // 3. Drifting outer corona halo particles
  for (let i = 0; i < coronaCount; i++) {
    const t = i / Math.max(1, coronaCount - 1);
    const y = 1 - t * 2;
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * (i + 53) * 0.97;
    const rScale = 1.14 + ((i * 41) % 100) / 380;

    nodes.push({
      bx: Math.cos(theta) * radiusAtY * rScale,
      by: y * rScale,
      bz: Math.sin(theta) * radiusAtY * rScale,
      phase: (i * 0.91) % (Math.PI * 2),
      speed: 0.65 + ((i * 17) % 100) / 80,
      weight: 0.72,
      layer: 2,
      colorSlot: (i % 4) + 1,
    });
  }

  // 4. Equatorial swirling energy ribbon (stage only)
  for (let i = 0; i < ribbonCount; i++) {
    const angle = (i / ribbonCount) * Math.PI * 2;
    const bandY = Math.sin(angle * 3) * 0.14;
    const bandR = 1.24 + Math.cos(angle * 4) * 0.08;
    nodes.push({
      bx: Math.cos(angle) * bandR,
      by: bandY,
      bz: Math.sin(angle) * bandR,
      phase: angle,
      speed: 1.35 + (i % 5) * 0.1,
      weight: 0.9,
      layer: 3,
      colorSlot: (i % 4) + 1,
    });
  }

  return nodes;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColor(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function rgba(c: RGB, a: number): string {
  return `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${Math.max(
    0,
    Math.min(1, a)
  ).toFixed(3)})`;
}

/**
 * Full, multi-spectral 3D-projected Neural Particle Orb (high-DPI Canvas 2D).
 * Zero extra WebGL context so it runs at 60 FPS alongside ConstellationBackground.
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

    const nodes = createLayeredSphereNodes(variant);
    const nodeCount = nodes.length;
    const projected: {
      x: number;
      y: number;
      z: number;
      alpha: number;
      r: number;
      layer: number;
      colorSlot: number;
    }[] = new Array(nodeCount);

    const init = STATE_PALETTES[stateRef.current];
    let currentColors: [RGB, RGB, RGB, RGB, RGB] = init.colors.map((c) => [...c] as RGB) as [
      RGB,
      RGB,
      RGB,
      RGB,
      RGB
    ];
    let currentRingA: RGB = [...init.ringA] as RGB;
    let currentRingB: RGB = [...init.ringB] as RGB;
    let currentSpeed = init.speedMult;
    let currentPulseAmp = init.pulseAmp;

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
      if (variant === 'stage') pointerRef.current.pulse = 1;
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
      color: RGB,
      coreColor: RGB,
      alpha: number,
      lineWidth: number
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);

      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, angleOffset, angleOffset + Math.PI * 1.5);
      ctx.strokeStyle = rgba(color, alpha);
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, angleOffset + Math.PI * 1.62, angleOffset + Math.PI * 1.92);
      ctx.strokeStyle = rgba(color, alpha * 0.5);
      ctx.lineWidth = lineWidth * 0.75;
      ctx.stroke();

      // Orbiting bright energy bead along ring
      const bx = Math.cos(angleOffset) * rx;
      const by = Math.sin(angleOffset) * ry;
      const beadSize = variant === 'stage' ? 3.8 : 2.1;
      const beadGrad = ctx.createRadialGradient(bx, by, 0, bx, by, beadSize * 3.2);
      beadGrad.addColorStop(0, rgba(coreColor, 0.95));
      beadGrad.addColorStop(0.4, rgba(color, 0.65));
      beadGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.arc(bx, by, beadSize * 3.2, 0, Math.PI * 2);
      ctx.fillStyle = beadGrad;
      ctx.fill();

      ctx.restore();
    };

    const renderFrame = (dt: number) => {
      const target = STATE_PALETTES[stateRef.current];
      const blend = Math.min(1, dt * 4.5);
      currentColors = currentColors.map((c, idx) =>
        lerpColor(c, target.colors[idx], blend)
      ) as [RGB, RGB, RGB, RGB, RGB];
      currentRingA = lerpColor(currentRingA, target.ringA, blend);
      currentRingB = lerpColor(currentRingB, target.ringB, blend);
      currentSpeed = lerp(currentSpeed, target.speedMult, blend);
      currentPulseAmp = lerp(currentPulseAmp, target.pulseAmp, blend);

      simTime += dt * currentSpeed;
      pointerRef.current.pulse = Math.max(0, pointerRef.current.pulse - dt * 1.7);

      const cx = size / 2;
      const cy = size / 2;
      const baseRadius = variant === 'stage' ? size * 0.31 : size * 0.35;
      const light = isLightTheme();

      ctx.clearRect(0, 0, size, size);
      ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';

      const breathe =
        1 + Math.sin(simTime * 1.55) * currentPulseAmp + pointerRef.current.pulse * 0.08;

      // Multi-layered colorful nebula aura behind sphere
      const outerBloom = ctx.createRadialGradient(
        cx,
        cy,
        baseRadius * 0.1,
        cx,
        cy,
        baseRadius * 1.75 * breathe
      );
      outerBloom.addColorStop(0, rgba(currentColors[0], light ? 0.38 : 0.56));
      outerBloom.addColorStop(0.24, rgba(currentColors[1], light ? 0.24 : 0.36));
      outerBloom.addColorStop(0.48, rgba(currentColors[3], light ? 0.14 : 0.22));
      outerBloom.addColorStop(0.74, rgba(currentColors[2], light ? 0.06 : 0.1));
      outerBloom.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.75 * breathe, 0, Math.PI * 2);
      ctx.fillStyle = outerBloom;
      ctx.fill();

      // Secondary offset chromatic bloom for rich depth
      if (variant === 'stage') {
        const shiftX = Math.cos(simTime * 0.5) * baseRadius * 0.22;
        const shiftY = Math.sin(simTime * 0.42) * baseRadius * 0.18;
        const accentBloom = ctx.createRadialGradient(
          cx + shiftX,
          cy + shiftY,
          0,
          cx + shiftX,
          cy + shiftY,
          baseRadius * 0.95
        );
        accentBloom.addColorStop(0, rgba(currentColors[4], light ? 0.12 : 0.2));
        accentBloom.addColorStop(0.5, rgba(currentColors[3], light ? 0.06 : 0.11));
        accentBloom.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.beginPath();
        ctx.arc(cx + shiftX, cy + shiftY, baseRadius * 0.95, 0, Math.PI * 2);
        ctx.fillStyle = accentBloom;
        ctx.fill();
      }

      // Luminous gyroscope orbital rings
      const ringAlpha = light ? 0.52 : 0.68;
      drawRing(
        cx,
        cy,
        baseRadius * 1.24 * breathe,
        baseRadius * 0.39 * breathe,
        simTime * 0.16 + pointerRef.current.x * 0.24,
        simTime * 0.58,
        currentRingA,
        currentColors[0],
        ringAlpha * 0.92,
        variant === 'stage' ? 1.85 : 1.25
      );
      drawRing(
        cx,
        cy,
        baseRadius * 1.12 * breathe,
        baseRadius * 0.34 * breathe,
        -0.78 + Math.sin(simTime * 0.2) * 0.35 + pointerRef.current.y * 0.2,
        -simTime * 0.48 + 1.4,
        currentRingB,
        currentColors[0],
        ringAlpha * 0.82,
        variant === 'stage' ? 1.5 : 1.05
      );
      if (variant === 'stage') {
        drawRing(
          cx,
          cy,
          baseRadius * 1.38 * breathe,
          baseRadius * 0.54 * breathe,
          0.95 - simTime * 0.11,
          simTime * 0.32 + 2.6,
          currentColors[4],
          currentColors[0],
          ringAlpha * 0.48,
          1.15
        );
      }

      // 3D rotation
      const rotY = simTime * 0.36 + pointerRef.current.x * 0.48;
      const rotX = 0.26 + Math.sin(simTime * 0.24) * 0.18 + pointerRef.current.y * 0.36;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const fov = variant === 'stage' ? 3.2 : 2.8;

      for (let i = 0; i < nodeCount; i++) {
        const n = nodes[i];
        const wave =
          Math.sin(simTime * n.speed * 1.7 + n.phase + n.by * 3.1) * currentPulseAmp +
          Math.cos(simTime * 1.25 + n.bx * 2.5) * (currentPulseAmp * 0.55);
        const radial = baseRadius * (1 + wave + pointerRef.current.pulse * 0.11 * n.weight);

        let lx = n.bx * radial;
        let ly = n.by * radial;
        let lz = n.bz * radial;

        // Extra swirl on equatorial ribbon
        if (n.layer === 3) {
          const spin = simTime * 0.45;
          const rx = lx * Math.cos(spin) - lz * Math.sin(spin);
          const rz = lx * Math.sin(spin) + lz * Math.cos(spin);
          lx = rx;
          lz = rz;
        }

        const x1 = lx * cosY - lz * sinY;
        const z1 = lx * sinY + lz * cosY;
        const y2 = ly * cosX - z1 * sinX;
        const z2 = ly * sinX + z1 * cosX;

        const normZ = z2 / Math.max(1, baseRadius);
        const scale = fov / Math.max(1.15, fov - normZ * 0.85);

        const sx = cx + x1 * scale;
        const sy = cy + y2 * scale;
        const depthAlpha = Math.max(0.2, Math.min(1, (normZ + 1.2) * 0.56));
        const dotBase =
          variant === 'stage'
            ? n.layer === 0
              ? 2.4
              : n.layer === 3
              ? 3.1
              : 2.85
            : 1.95;
        const dotRadius = dotBase * scale * (0.78 + 0.34 * depthAlpha);

        projected[i] = {
          x: sx,
          y: sy,
          z: normZ,
          alpha: depthAlpha,
          r: dotRadius,
          layer: n.layer,
          colorSlot: n.colorSlot,
        };
      }

      // Rich glowing neural filament web (stage mode)
      if (variant === 'stage') {
        const linkDist = baseRadius * 0.3;
        const linkDistSq = linkDist * linkDist;
        ctx.lineWidth = 0.85;
        for (let i = 0; i < nodeCount; i++) {
          const a = projected[i];
          if (a.z < -0.35 || a.layer === 2) continue;
          let links = 0;
          for (let j = i + 1; j < nodeCount && links < 4; j++) {
            const b = projected[j];
            if (b.z < -0.35 || b.layer === 2) continue;
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const dSq = dx * dx + dy * dy;
            if (dSq < linkDistSq) {
              const alpha =
                (1 - Math.sqrt(dSq) / linkDist) *
                Math.min(a.alpha, b.alpha) *
                (light ? 0.34 : 0.42);
              const lineCol = currentColors[a.colorSlot];
              ctx.strokeStyle = rgba(lineCol, alpha);
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
              links += 1;
            }
          }
        }
      }

      // Depth-sorted multi-spectral glowing particles
      const order = Array.from({ length: nodeCount }, (_, idx) => idx).sort(
        (a, b) => projected[a].z - projected[b].z
      );

      for (const idx of order) {
        const p = projected[idx];
        const col = currentColors[p.colorSlot];
        const twinkle = 0.8 + 0.28 * Math.sin(simTime * 3.1 + nodes[idx].phase);
        const alpha = p.alpha * twinkle * (light ? 0.88 : 1.0);

        // Luminous halo behind every bright particle
        if (p.z > -0.15 || variant === 'button') {
          const haloR = p.r * (variant === 'stage' ? 3.0 : 2.3);
          const haloGrad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, haloR);
          haloGrad.addColorStop(0, rgba(col, alpha * (light ? 0.32 : 0.48)));
          haloGrad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.beginPath();
          ctx.arc(p.x, p.y, haloR, 0, Math.PI * 2);
          ctx.fillStyle = haloGrad;
          ctx.fill();
        }

        // Crisp glowing dot core
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = rgba(lerpColor(col, currentColors[0], Math.max(0, p.z) * 0.42), alpha);
        ctx.fill();
      }

      // Radiant singularity nucleus
      const nucleusRadius = baseRadius * (variant === 'stage' ? 0.26 : 0.3) * breathe;
      const nucleusGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, nucleusRadius);
      nucleusGrad.addColorStop(0, `rgba(255, 255, 255, ${light ? 0.82 : 0.96})`);
      nucleusGrad.addColorStop(0.38, rgba(currentColors[0], light ? 0.52 : 0.72));
      nucleusGrad.addColorStop(0.7, rgba(currentColors[1], light ? 0.24 : 0.34));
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
