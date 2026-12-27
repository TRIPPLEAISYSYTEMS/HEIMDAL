import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { ThemeMode } from '../types/neuralTrack';

const CONSTELLATION_NODE_COUNT = 108;
const DISTANT_STAR_COUNT = 220;
const YELLOW_PARTICLE_COUNT = 90;
const MAX_NODE_CONNECTIONS = CONSTELLATION_NODE_COUNT * 14;
const BG_IMAGE_URL = `${import.meta.env.BASE_URL}assets/aistudio/image_1cd938f3.png`;

function readDocumentThemeMode(): ThemeMode {
  if (typeof document === 'undefined') return 'god';
  if (document.documentElement.classList.contains('god-mode')) return 'god';
  if (document.documentElement.classList.contains('dark')) return 'dark';
  return 'light';
}

export const ConstellationBackground: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const bgParallaxRef = useRef<HTMLDivElement>(null);
  const [themeMode, setThemeMode] = React.useState<ThemeMode>(readDocumentThemeMode);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => setThemeMode(readDocumentThemeMode());
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (themeMode !== 'god') return;
    const mount = containerRef.current;
    const bgEl = bgParallaxRef.current;
    if (!mount) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const targetPointerNdc = new THREE.Vector2(0, 0);
    const smoothPointerNdc = new THREE.Vector2(0, 0);
    const bgSwayNdc = new THREE.Vector2(0, 0);
    let pointerActive = false;
    let pulseEnergy = 0;

    const applyBgParallax = (nx: number, ny: number) => {
      if (!bgEl) return;
      if (prefersReducedMotion) {
        bgEl.style.transform = 'scale(1)';
        return;
      }
      const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const h = typeof window !== 'undefined' ? window.innerHeight : 720;
      const isMobileOrCoarse =
        w < 768 ||
        (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches);
      if (isMobileOrCoarse) {
        const tx = -nx * Math.min(14, w * 0.02);
        const ty = ny * Math.min(10, h * 0.018);
        bgEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(1.06)`;
        return;
      }
      const maxTx = Math.min(26, w * 0.032);
      const maxTy = Math.min(18, h * 0.032);
      const tx = -nx * maxTx;
      const ty = ny * maxTy;
      const ry = nx * 1.65;
      const rx = ny * 1.25;
      bgEl.style.transform = `perspective(1200px) translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) scale(1.1)`;
    };

    applyBgParallax(0, 0);

    const updatePointerFromClient = (clientX: number, clientY: number) => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      targetPointerNdc.x = THREE.MathUtils.clamp((clientX / w) * 2 - 1, -1, 1);
      targetPointerNdc.y = THREE.MathUtils.clamp(-(clientY / h) * 2 + 1, -1, 1);
      pointerActive = true;
    };

    const onPointerMove = (e: PointerEvent) => {
      updatePointerFromClient(e.clientX, e.clientY);
    };

    const onPointerDown = (e: PointerEvent) => {
      updatePointerFromClient(e.clientX, e.clientY);
      pulseEnergy = 1.0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        updatePointerFromClient(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        updatePointerFromClient(e.touches[0].clientX, e.touches[0].clientY);
        pulseEnergy = 1.0;
      }
    };

    const onPointerLeave = () => {
      pointerActive = false;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);

    const removePointerListeners = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('mouseleave', onPointerLeave);
    };

    const startParallaxOnlyFallback = () => {
      if (prefersReducedMotion) {
        return () => {
          removePointerListeners();
        };
      }
      let fallbackFrame = 0;
      let lastTime = performance.now();
      const startTime = lastTime;
      const step = (now: number) => {
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        const elapsed = (now - startTime) / 1000;
        const targetX = pointerActive ? targetPointerNdc.x : Math.sin(elapsed * 0.14) * 0.18;
        const targetY = pointerActive ? targetPointerNdc.y : Math.cos(elapsed * 0.11) * 0.14;
        bgSwayNdc.x = THREE.MathUtils.damp(bgSwayNdc.x, targetX, pointerActive ? 6.0 : 1.8, dt);
        bgSwayNdc.y = THREE.MathUtils.damp(bgSwayNdc.y, targetY, pointerActive ? 6.0 : 1.8, dt);
        applyBgParallax(bgSwayNdc.x, bgSwayNdc.y);
        fallbackFrame = requestAnimationFrame(step);
      };
      fallbackFrame = requestAnimationFrame(step);
      return () => {
        cancelAnimationFrame(fallbackFrame);
        removePointerListeners();
      };
    };

    const detectSoftwareGl = (): { supported: boolean; isSoftware: boolean } => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl =
          probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (!gl) return { supported: false, isSoftware: true };
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return {
          supported: true,
          isSoftware: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu),
        };
      } catch {
        return { supported: false, isSoftware: true };
      }
    };

    const { supported, isSoftware } = detectSoftwareGl();
    if (!supported) {
      return startParallaxOnlyFallback();
    }

    const width = window.innerWidth;
    const height = window.innerHeight;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(58, width / Math.max(1, height), 0.1, 200);
    camera.position.set(0, 0, 32);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftware,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return startParallaxOnlyFallback();
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoftware ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mount.appendChild(renderer.domElement);

    // Calculate visible frustum span at z = 0
    const getWorldBounds = () => {
      const vHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * camera.position.z;
      const hHalf = vHalf * camera.aspect;
      return { hHalf: hHalf * 1.12, vHalf: vHalf * 1.12 };
    };

    let bounds = getWorldBounds();

    // 1. Distant glowing flickering starfield (background depth)
    const distantPositions = new Float32Array(DISTANT_STAR_COUNT * 3);
    const distantSizes = new Float32Array(DISTANT_STAR_COUNT);
    const distantPhases = new Float32Array(DISTANT_STAR_COUNT);
    const distantSpeeds = new Float32Array(DISTANT_STAR_COUNT);
    const distantColors = new Float32Array(DISTANT_STAR_COUNT * 3);

    const palette = [
      new THREE.Color('#E8F3FF'),
      new THREE.Color('#7CC4FF'),
      new THREE.Color('#00E5FF'),
      new THREE.Color('#FFE4AD'),
      new THREE.Color('#9BB8FF'),
    ];

    for (let i = 0; i < DISTANT_STAR_COUNT; i++) {
      distantPositions[i * 3] = (Math.random() * 2 - 1) * bounds.hHalf * 1.35;
      distantPositions[i * 3 + 1] = (Math.random() * 2 - 1) * bounds.vHalf * 1.35;
      distantPositions[i * 3 + 2] = -6 - Math.random() * 26;

      distantSizes[i] = 4.5 + Math.random() * 11.5;
      distantPhases[i] = Math.random() * Math.PI * 2;
      distantSpeeds[i] = 0.9 + Math.random() * 2.8;

      const c = palette[Math.floor(Math.random() * palette.length)];
      distantColors[i * 3] = c.r;
      distantColors[i * 3 + 1] = c.g;
      distantColors[i * 3 + 2] = c.b;
    }

    const distantGeo = new THREE.BufferGeometry();
    distantGeo.setAttribute('position', new THREE.BufferAttribute(distantPositions, 3));
    distantGeo.setAttribute('aSize', new THREE.BufferAttribute(distantSizes, 1));
    distantGeo.setAttribute('aPhase', new THREE.BufferAttribute(distantPhases, 1));
    distantGeo.setAttribute('aSpeed', new THREE.BufferAttribute(distantSpeeds, 1));
    distantGeo.setAttribute('aColor', new THREE.BufferAttribute(distantColors, 3));

    const pointerWorld = new THREE.Vector3(9999, 9999, 0);

    const starVertexShader = `
      attribute float aSize;
      attribute float aPhase;
      attribute float aSpeed;
      attribute vec3 aColor;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform vec3 uPointer;
      uniform float uPointerActive;
      uniform float uBoostRadius;

      varying vec3 vColor;
      varying float vTwinkle;
      varying float vProximity;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float wave1 = sin(uTime * aSpeed + aPhase);
        float wave2 = cos(uTime * (aSpeed * 0.47) + aPhase * 1.9);
        float flicker = 0.55 + 0.45 * (0.65 * wave1 + 0.35 * wave2);

        float distToPointer = distance(position.xy, uPointer.xy);
        float prox = uPointerActive * (1.0 - smoothstep(0.0, uBoostRadius, distToPointer));

        vColor = aColor;
        vTwinkle = clamp(flicker + prox * 0.45, 0.2, 1.35);
        vProximity = prox;

        float dynamicSize = aSize * (0.85 + 0.32 * flicker + prox * 0.55);
        gl_PointSize = dynamicSize * uPixelRatio * (26.0 / max(1.0, -mvPosition.z));
        gl_Position = projectionMatrix * mvPosition;
      }
    `;

    const starFragmentShader = `
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vProximity;

      void main() {
        vec2 centered = gl_PointCoord - vec2(0.5);
        float dist = length(centered) * 2.0;
        if (dist > 1.0) discard;

        // Sharp star core + soft atmospheric halo + subtle cross flare
        float core = exp(-dist * dist * 16.0);
        float halo = exp(-dist * dist * 3.8) * 0.58;
        float crossX = exp(-abs(centered.y) * 22.0) * exp(-abs(centered.x) * 4.5) * 0.35;
        float crossY = exp(-abs(centered.x) * 22.0) * exp(-abs(centered.y) * 4.5) * 0.35;

        float intensity = (core + halo + (crossX + crossY) * (0.35 + vProximity * 0.8)) * vTwinkle;
        vec3 finalColor = mix(vColor, vec3(0.75, 0.96, 1.0), core * 0.6 + vProximity * 0.35);

        gl_FragColor = vec4(finalColor * intensity, clamp(intensity, 0.0, 1.0));
      }
    `;

    const distantMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: renderer.getPixelRatio() },
        uPointer: { value: pointerWorld },
        uPointerActive: { value: 0 },
        uBoostRadius: { value: 12.0 },
      },
      vertexShader: starVertexShader,
      fragmentShader: starFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const distantPoints = new THREE.Points(distantGeo, distantMat);
    scene.add(distantPoints);

    // 2. Interactive Constellation Nodes
    const nodePositions = new Float32Array(CONSTELLATION_NODE_COUNT * 3);
    const nodeVelocities = new Float32Array(CONSTELLATION_NODE_COUNT * 3);
    const nodeSizes = new Float32Array(CONSTELLATION_NODE_COUNT);
    const nodePhases = new Float32Array(CONSTELLATION_NODE_COUNT);
    const nodeSpeeds = new Float32Array(CONSTELLATION_NODE_COUNT);
    const nodeColors = new Float32Array(CONSTELLATION_NODE_COUNT * 3);

    for (let i = 0; i < CONSTELLATION_NODE_COUNT; i++) {
      nodePositions[i * 3] = (Math.random() * 2 - 1) * bounds.hHalf;
      nodePositions[i * 3 + 1] = (Math.random() * 2 - 1) * bounds.vHalf;
      nodePositions[i * 3 + 2] = (Math.random() * 2 - 1) * 5.0;

      nodeVelocities[i * 3] = (Math.random() - 0.5) * 0.65;
      nodeVelocities[i * 3 + 1] = (Math.random() - 0.5) * 0.55;
      nodeVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.18;

      const isAnchorStar = i % 7 === 0;
      nodeSizes[i] = isAnchorStar ? 20 + Math.random() * 10 : 10 + Math.random() * 9;
      nodePhases[i] = Math.random() * Math.PI * 2;
      nodeSpeeds[i] = 1.1 + Math.random() * 2.4;

      const c = isAnchorStar
        ? palette[i % 2 === 0 ? 2 : 3]
        : palette[Math.floor(Math.random() * 3)];
      nodeColors[i * 3] = c.r;
      nodeColors[i * 3 + 1] = c.g;
      nodeColors[i * 3 + 2] = c.b;
    }

    const nodeGeo = new THREE.BufferGeometry();
    const nodePosAttr = new THREE.BufferAttribute(nodePositions, 3);
    nodePosAttr.setUsage(THREE.DynamicDrawUsage);
    nodeGeo.setAttribute('position', nodePosAttr);
    nodeGeo.setAttribute('aSize', new THREE.BufferAttribute(nodeSizes, 1));
    nodeGeo.setAttribute('aPhase', new THREE.BufferAttribute(nodePhases, 1));
    nodeGeo.setAttribute('aSpeed', new THREE.BufferAttribute(nodeSpeeds, 1));
    nodeGeo.setAttribute('aColor', new THREE.BufferAttribute(nodeColors, 3));

    const nodeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: renderer.getPixelRatio() },
        uPointer: { value: pointerWorld },
        uPointerActive: { value: 0 },
        uBoostRadius: { value: 9.5 },
      },
      vertexShader: starVertexShader,
      fragmentShader: starFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const nodePoints = new THREE.Points(nodeGeo, nodeMat);
    scene.add(nodePoints);

    // 2b. Scattered Yellow Glowing & Flickering Moving Particles
    const yellowPositions = new Float32Array(YELLOW_PARTICLE_COUNT * 3);
    const yellowVelocities = new Float32Array(YELLOW_PARTICLE_COUNT * 3);
    const yellowSizes = new Float32Array(YELLOW_PARTICLE_COUNT);
    const yellowPhases = new Float32Array(YELLOW_PARTICLE_COUNT);
    const yellowSpeeds = new Float32Array(YELLOW_PARTICLE_COUNT);
    const yellowDriftFreqs = new Float32Array(YELLOW_PARTICLE_COUNT);
    const yellowColors = new Float32Array(YELLOW_PARTICLE_COUNT * 3);

    const yellowPalette = [
      new THREE.Color('#FFE45E'),
      new THREE.Color('#FFD026'),
      new THREE.Color('#FFF099'),
      new THREE.Color('#FFB703'),
      new THREE.Color('#FFEA75'),
    ];

    for (let i = 0; i < YELLOW_PARTICLE_COUNT; i++) {
      yellowPositions[i * 3] = (Math.random() * 2 - 1) * bounds.hHalf * 1.15;
      yellowPositions[i * 3 + 1] = (Math.random() * 2 - 1) * bounds.vHalf * 1.15;
      yellowPositions[i * 3 + 2] = -4.5 + Math.random() * 9.0;

      yellowVelocities[i * 3] = (Math.random() - 0.5) * 0.85;
      yellowVelocities[i * 3 + 1] = -0.2 + Math.random() * 0.78;
      yellowVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.24;

      const isBrightEmber = i % 5 === 0;
      yellowSizes[i] = isBrightEmber ? 20 + Math.random() * 11 : 10 + Math.random() * 10;
      yellowPhases[i] = Math.random() * Math.PI * 2;
      yellowSpeeds[i] = 1.6 + Math.random() * 3.6;
      yellowDriftFreqs[i] = 0.35 + Math.random() * 0.85;

      const yc = yellowPalette[Math.floor(Math.random() * yellowPalette.length)];
      yellowColors[i * 3] = yc.r;
      yellowColors[i * 3 + 1] = yc.g;
      yellowColors[i * 3 + 2] = yc.b;
    }

    const yellowGeo = new THREE.BufferGeometry();
    const yellowPosAttr = new THREE.BufferAttribute(yellowPositions, 3);
    yellowPosAttr.setUsage(THREE.DynamicDrawUsage);
    yellowGeo.setAttribute('position', yellowPosAttr);
    yellowGeo.setAttribute('aSize', new THREE.BufferAttribute(yellowSizes, 1));
    yellowGeo.setAttribute('aPhase', new THREE.BufferAttribute(yellowPhases, 1));
    yellowGeo.setAttribute('aSpeed', new THREE.BufferAttribute(yellowSpeeds, 1));
    yellowGeo.setAttribute('aColor', new THREE.BufferAttribute(yellowColors, 3));

    const yellowVertexShader = `
      attribute float aSize;
      attribute float aPhase;
      attribute float aSpeed;
      attribute vec3 aColor;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform vec3 uPointer;
      uniform float uPointerActive;
      uniform float uBoostRadius;

      varying vec3 vColor;
      varying float vFlicker;
      varying float vProximity;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float w1 = sin(uTime * aSpeed + aPhase);
        float w2 = cos(uTime * (aSpeed * 1.73) + aPhase * 2.3);
        float spark = pow(0.5 + 0.5 * sin(uTime * (aSpeed * 2.4) + aPhase * 3.1), 2.2);
        float flicker = clamp(0.42 + 0.38 * (0.6 * w1 + 0.4 * w2) + 0.35 * spark, 0.14, 1.35);

        float distToPointer = distance(position.xy, uPointer.xy);
        float prox = uPointerActive * (1.0 - smoothstep(0.0, uBoostRadius, distToPointer));

        vColor = aColor;
        vFlicker = clamp(flicker + prox * 0.45, 0.14, 1.45);
        vProximity = prox;

        float dynamicSize = aSize * (0.78 + 0.42 * flicker + prox * 0.55);
        gl_PointSize = dynamicSize * uPixelRatio * (26.0 / max(1.0, -mvPosition.z));
        gl_Position = projectionMatrix * mvPosition;
      }
    `;

    const yellowFragmentShader = `
      varying vec3 vColor;
      varying float vFlicker;
      varying float vProximity;

      void main() {
        vec2 centered = gl_PointCoord - vec2(0.5);
        float dist = length(centered) * 2.0;
        if (dist > 1.0) discard;

        float core = exp(-dist * dist * 14.0);
        float innerGlow = exp(-dist * dist * 4.5) * 0.72;
        float outerHalo = exp(-dist * dist * 1.9) * 0.32;

        float intensity = (core + innerGlow + outerHalo) * vFlicker;
        vec3 warmCore = vec3(1.0, 0.97, 0.74);
        vec3 finalColor = mix(vColor, warmCore, core * 0.72 + vProximity * 0.22);

        gl_FragColor = vec4(finalColor * intensity, clamp(intensity, 0.0, 1.0));
      }
    `;

    const yellowMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: renderer.getPixelRatio() },
        uPointer: { value: pointerWorld },
        uPointerActive: { value: 0 },
        uBoostRadius: { value: 10.5 },
      },
      vertexShader: yellowVertexShader,
      fragmentShader: yellowFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const yellowPoints = new THREE.Points(yellowGeo, yellowMat);
    scene.add(yellowPoints);

    // 3. Constellation Lines (Node-to-Node + Pointer-to-Node)
    const linePositions = new Float32Array(MAX_NODE_CONNECTIONS * 6);
    const lineColors = new Float32Array(MAX_NODE_CONNECTIONS * 6);

    const lineGeo = new THREE.BufferGeometry();
    const linePosAttr = new THREE.BufferAttribute(linePositions, 3);
    linePosAttr.setUsage(THREE.DynamicDrawUsage);
    const lineColAttr = new THREE.BufferAttribute(lineColors, 3);
    lineColAttr.setUsage(THREE.DynamicDrawUsage);

    lineGeo.setAttribute('position', linePosAttr);
    lineGeo.setAttribute('color', lineColAttr);
    lineGeo.setDrawRange(0, 0);

    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const constellationLines = new THREE.LineSegments(lineGeo, lineMat);
    constellationLines.frustumCulled = false;
    scene.add(constellationLines);

    // Pre-allocated math helpers for zero-GC animation loop
    const _ndcVec = new THREE.Vector3();
    const _dirVec = new THREE.Vector3();

    const onResize = () => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(isSoftware ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
      const pr = renderer.getPixelRatio();
      distantMat.uniforms.uPixelRatio.value = pr;
      nodeMat.uniforms.uPixelRatio.value = pr;
      yellowMat.uniforms.uPixelRatio.value = pr;
      bounds = getWorldBounds();
    };

    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    const updateSimulation = (delta: number, elapsed: number) => {
      const dt = Math.min(delta, 0.05);

      // Smooth pointer projection & subtle camera parallax
      if (pointerActive) {
        smoothPointerNdc.x = THREE.MathUtils.damp(smoothPointerNdc.x, targetPointerNdc.x, 7.5, dt);
        smoothPointerNdc.y = THREE.MathUtils.damp(smoothPointerNdc.y, targetPointerNdc.y, 7.5, dt);

        _ndcVec.set(smoothPointerNdc.x, smoothPointerNdc.y, 0.5).unproject(camera);
        _dirVec.copy(_ndcVec).sub(camera.position).normalize();
        const distToZero = -camera.position.z / _dirVec.z;
        pointerWorld.copy(camera.position).addScaledVector(_dirVec, distToZero);
      } else {
        smoothPointerNdc.x = THREE.MathUtils.damp(smoothPointerNdc.x, Math.sin(elapsed * 0.14) * 0.25, 1.5, dt);
        smoothPointerNdc.y = THREE.MathUtils.damp(smoothPointerNdc.y, Math.cos(elapsed * 0.11) * 0.18, 1.5, dt);
      }

      // Subtle starfield camera drift/parallax + room-look sway on background image
      camera.position.x = THREE.MathUtils.damp(camera.position.x, smoothPointerNdc.x * 1.4, 3.0, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, smoothPointerNdc.y * 1.0, 3.0, dt);
      camera.lookAt(0, 0, 0);

      const bgTargetX = pointerActive ? smoothPointerNdc.x : Math.sin(elapsed * 0.14) * 0.18;
      const bgTargetY = pointerActive ? smoothPointerNdc.y : Math.cos(elapsed * 0.11) * 0.14;
      bgSwayNdc.x = THREE.MathUtils.damp(bgSwayNdc.x, bgTargetX, pointerActive ? 6.0 : 1.8, dt);
      bgSwayNdc.y = THREE.MathUtils.damp(bgSwayNdc.y, bgTargetY, pointerActive ? 6.0 : 1.8, dt);
      applyBgParallax(bgSwayNdc.x, bgSwayNdc.y);

      pulseEnergy = Math.max(0, pulseEnergy - dt * 1.6);

      const pointerFloat = pointerActive ? 1.0 : 0.0;
      distantMat.uniforms.uTime.value = elapsed;
      distantMat.uniforms.uPointerActive.value = pointerFloat;
      nodeMat.uniforms.uTime.value = elapsed;
      nodeMat.uniforms.uPointerActive.value = pointerFloat;
      yellowMat.uniforms.uTime.value = elapsed;
      yellowMat.uniforms.uPointerActive.value = pointerFloat;

      // Move constellation nodes smoothly & apply gentle interactive ripple near pointer
      const maxX = bounds.hHalf;
      const maxY = bounds.vHalf;
      const attractRadiusSq = 64.0; // radius 8

      for (let i = 0; i < CONSTELLATION_NODE_COUNT; i++) {
        const idx = i * 3;
        let x = nodePositions[idx] + nodeVelocities[idx] * dt;
        let y = nodePositions[idx + 1] + nodeVelocities[idx + 1] * dt;
        let z = nodePositions[idx + 2] + nodeVelocities[idx + 2] * dt;

        if (pointerActive) {
          const dx = pointerWorld.x - x;
          const dy = pointerWorld.y - y;
          const dSq = dx * dx + dy * dy;
          if (dSq < attractRadiusSq && dSq > 0.08) {
            const dist = Math.sqrt(dSq);
            const force = ((1.0 - dist / 8.0) * (1.2 + pulseEnergy * 4.5)) * dt;
            // On click/tap pulse outward gently, on hover drift gently toward pointer constellation
            const sign = pulseEnergy > 0.2 ? -1.4 : 0.45;
            x += (dx / dist) * force * sign;
            y += (dy / dist) * force * sign;
          }
        }

        if (x > maxX) x = -maxX;
        else if (x < -maxX) x = maxX;
        if (y > maxY) y = -maxY;
        else if (y < -maxY) y = maxY;
        if (z > 5.0) z = -5.0;
        else if (z < -5.0) z = 5.0;

        nodePositions[idx] = x;
        nodePositions[idx + 1] = y;
        nodePositions[idx + 2] = z;
      }
      nodePosAttr.needsUpdate = true;

      // Build constellation line segments between nearby stars & pointer
      let segIdx = 0;
      const linkDist = window.innerWidth < 640 ? 6.8 : 7.6;
      const linkDistSq = linkDist * linkDist;

      for (let i = 0; i < CONSTELLATION_NODE_COUNT; i++) {
        const ix = nodePositions[i * 3];
        const iy = nodePositions[i * 3 + 1];
        const iz = nodePositions[i * 3 + 2];

        // Node-to-node constellation connections
        for (let j = i + 1; j < CONSTELLATION_NODE_COUNT; j++) {
          if (segIdx >= MAX_NODE_CONNECTIONS) break;

          const jx = nodePositions[j * 3];
          const jy = nodePositions[j * 3 + 1];
          const jz = nodePositions[j * 3 + 2];

          const dx = ix - jx;
          const dy = iy - jy;
          const dz = iz - jz;
          const dSq = dx * dx + dy * dy + dz * dz;

          if (dSq < linkDistSq) {
            const alpha = (1.0 - Math.sqrt(dSq) / linkDist) * 0.55;
            const vOffset = segIdx * 6;

            linePositions[vOffset] = ix;
            linePositions[vOffset + 1] = iy;
            linePositions[vOffset + 2] = iz;
            linePositions[vOffset + 3] = jx;
            linePositions[vOffset + 4] = jy;
            linePositions[vOffset + 5] = jz;

            // Midnight sapphire to electric cyan constellation filament
            const r = 0.12 * alpha;
            const g = 0.58 * alpha;
            const b = 0.96 * alpha;
            lineColors[vOffset] = r;
            lineColors[vOffset + 1] = g;
            lineColors[vOffset + 2] = b;
            lineColors[vOffset + 3] = r;
            lineColors[vOffset + 4] = g;
            lineColors[vOffset + 5] = b;

            segIdx++;
          }
        }

        // Interactive cursor / finger constellation rays
        if (pointerActive && segIdx < MAX_NODE_CONNECTIONS) {
          const pdx = ix - pointerWorld.x;
          const pdy = iy - pointerWorld.y;
          const pdSq = pdx * pdx + pdy * pdy;
          const pointerLinkDist = 9.0;
          if (pdSq < pointerLinkDist * pointerLinkDist) {
            const pAlpha = (1.0 - Math.sqrt(pdSq) / pointerLinkDist) * (0.85 + pulseEnergy * 0.35);
            const vOffset = segIdx * 6;

            linePositions[vOffset] = ix;
            linePositions[vOffset + 1] = iy;
            linePositions[vOffset + 2] = iz;
            linePositions[vOffset + 3] = pointerWorld.x;
            linePositions[vOffset + 4] = pointerWorld.y;
            linePositions[vOffset + 5] = 0.5;

            lineColors[vOffset] = 0.05 * pAlpha;
            lineColors[vOffset + 1] = 0.90 * pAlpha;
            lineColors[vOffset + 2] = 1.0 * pAlpha;
            lineColors[vOffset + 3] = 0.05 * pAlpha;
            lineColors[vOffset + 4] = 0.90 * pAlpha;
            lineColors[vOffset + 5] = 1.0 * pAlpha;

            segIdx++;
          }
        }
      }

      linePosAttr.needsUpdate = true;
      lineColAttr.needsUpdate = true;
      lineGeo.setDrawRange(0, segIdx * 2);

      // Move scattered yellow glowing/flickering particles organically
      const maxYellowX = maxX * 1.15;
      const maxYellowY = maxY * 1.15;
      for (let i = 0; i < YELLOW_PARTICLE_COUNT; i++) {
        const idx = i * 3;
        const phase = yellowPhases[i];
        const freq = yellowDriftFreqs[i];

        let x =
          yellowPositions[idx] +
          (yellowVelocities[idx] + Math.cos(elapsed * freq + phase) * 0.28) * dt;
        let y =
          yellowPositions[idx + 1] +
          (yellowVelocities[idx + 1] + Math.sin(elapsed * freq * 0.85 + phase) * 0.22) * dt;
        let z = yellowPositions[idx + 2] + yellowVelocities[idx + 2] * dt;

        if (pointerActive) {
          const dx = x - pointerWorld.x;
          const dy = y - pointerWorld.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < 49.0 && dSq > 0.05) {
            const dist = Math.sqrt(dSq);
            const swirlForce = (1.0 - dist / 7.0) * (0.7 + pulseEnergy * 3.8) * dt;
            x += (dx / dist) * swirlForce;
            y += (dy / dist) * swirlForce;
          }
        }

        if (x > maxYellowX) x = -maxYellowX;
        else if (x < -maxYellowX) x = maxYellowX;
        if (y > maxYellowY) y = -maxYellowY;
        else if (y < -maxYellowY) y = maxYellowY;
        if (z > 4.5) z = -4.5;
        else if (z < -4.5) z = 4.5;

        yellowPositions[idx] = x;
        yellowPositions[idx + 1] = y;
        yellowPositions[idx + 2] = z;
      }
      yellowPosAttr.needsUpdate = true;

      // Slowly rotate distant starfield for cosmic drift
      distantPoints.rotation.z = elapsed * 0.008;
    };

    if (prefersReducedMotion) {
      updateSimulation(0.016, 1.0);
      renderer.render(scene, camera);
    } else {
      const tick = () => {
        if (disposed) return;
        const delta = clock.getDelta();
        const elapsed = clock.getElapsedTime();
        updateSimulation(delta, elapsed);
        renderer.render(scene, camera);
        if (isSoftware) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
      };
      tick();
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      removePointerListeners();
      window.removeEventListener('resize', onResize);

      scene.remove(distantPoints, nodePoints, constellationLines, yellowPoints);
      distantGeo.dispose();
      distantMat.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
      yellowGeo.dispose();
      yellowMat.dispose();
      lineGeo.dispose();
      lineMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [themeMode]);

  if (themeMode === 'light') {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
        style={{
          background:
            'linear-gradient(135deg, #E5F1FF 0%, #F1F6FF 36%, #EEF2FF 68%, #E7FBF6 100%)',
        }}
      >
        <div
          className="heimdal-aura-orb heimdal-aura-orb-a -top-28 -left-24 w-[48vw] h-[48vw] max-w-[680px] max-h-[680px]"
          style={{
            background:
              'radial-gradient(circle, rgba(14, 165, 233, 0.30) 0%, rgba(56, 189, 248, 0.14) 45%, transparent 72%)',
          }}
        />
        <div
          className="heimdal-aura-orb heimdal-aura-orb-b -top-20 -right-28 w-[46vw] h-[46vw] max-w-[660px] max-h-[660px]"
          style={{
            background:
              'radial-gradient(circle, rgba(99, 102, 241, 0.25) 0%, rgba(167, 139, 250, 0.14) 46%, transparent 72%)',
          }}
        />
        <div
          className="heimdal-aura-orb heimdal-aura-orb-c -bottom-32 left-[8%] w-[44vw] h-[44vw] max-w-[620px] max-h-[620px]"
          style={{
            background:
              'radial-gradient(circle, rgba(16, 185, 129, 0.24) 0%, rgba(45, 212, 191, 0.12) 48%, transparent 72%)',
          }}
        />
        <div
          className="heimdal-aura-orb heimdal-aura-orb-d -bottom-24 -right-20 w-[42vw] h-[42vw] max-w-[580px] max-h-[580px]"
          style={{
            background:
              'radial-gradient(circle, rgba(244, 114, 182, 0.20) 0%, rgba(251, 191, 36, 0.12) 46%, transparent 72%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              'radial-gradient(rgba(3, 105, 161, 0.08) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
      </div>
    );
  }

  if (themeMode === 'dark') {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
        style={{
          background:
            'radial-gradient(ellipse at 18% 10%, #102552 0%, #071026 48%, #040715 100%)',
        }}
      >
        <div
          className="heimdal-aura-orb heimdal-aura-orb-a -top-28 -left-24 w-[50vw] h-[50vw] max-w-[720px] max-h-[720px]"
          style={{
            background:
              'radial-gradient(circle, rgba(34, 211, 238, 0.28) 0%, rgba(14, 165, 233, 0.13) 44%, transparent 72%)',
          }}
        />
        <div
          className="heimdal-aura-orb heimdal-aura-orb-b -top-24 -right-28 w-[50vw] h-[50vw] max-w-[720px] max-h-[720px]"
          style={{
            background:
              'radial-gradient(circle, rgba(139, 92, 246, 0.27) 0%, rgba(99, 102, 241, 0.13) 46%, transparent 72%)',
          }}
        />
        <div
          className="heimdal-aura-orb heimdal-aura-orb-c -bottom-32 left-[4%] w-[46vw] h-[46vw] max-w-[660px] max-h-[660px]"
          style={{
            background:
              'radial-gradient(circle, rgba(16, 185, 129, 0.22) 0%, rgba(6, 182, 212, 0.10) 48%, transparent 72%)',
          }}
        />
        <div
          className="heimdal-aura-orb heimdal-aura-orb-d -bottom-24 -right-20 w-[44vw] h-[44vw] max-w-[620px] max-h-[620px]"
          style={{
            background:
              'radial-gradient(circle, rgba(232, 121, 249, 0.20) 0%, rgba(251, 191, 36, 0.08) 46%, transparent 72%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-75"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 42%, rgba(56, 189, 248, 0.09), transparent 56%), radial-gradient(rgba(148, 163, 184, 0.07) 1px, transparent 1px)',
            backgroundSize: '100% 100%, 34px 34px',
          }}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
      style={{
        background:
          'radial-gradient(ellipse at 18% 12%, #0E235C 0%, #061233 44%, #030716 100%)',
        transform: 'translateZ(0)',
        WebkitTransform: 'translateZ(0)',
      }}
    >
      <div
        ref={bgParallaxRef}
        className="absolute inset-0 will-change-transform origin-center"
        style={{ transform: 'translate3d(0px, 0px, 0px) scale(1.06)' }}
      >
        <img
          src={BG_IMAGE_URL}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="w-full h-full object-cover object-center opacity-90 select-none"
        />
      </div>
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 45%, rgba(4, 10, 28, 0.04) 0%, rgba(4, 9, 24, 0.16) 68%, rgba(3, 7, 22, 0.34) 100%)',
        }}
      />
      <div
        className="absolute inset-0 opacity-90"
        style={{
          backgroundImage:
            'radial-gradient(circle at 18% 22%, rgba(0, 229, 255, 0.20), transparent 46%), radial-gradient(circle at 82% 76%, rgba(16, 185, 129, 0.15), transparent 46%), radial-gradient(circle at 52% 48%, rgba(139, 92, 246, 0.18), transparent 58%), radial-gradient(circle at 76% 18%, rgba(232, 121, 249, 0.10), transparent 44%)',
        }}
      />
      <div ref={containerRef} className="absolute inset-0" />
    </div>
  );
};
