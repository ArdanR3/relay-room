"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import type { ModuleId, RelayMetricsSnapshot } from "@/lib/types";
import {
  lerpNumber,
  smoothstep01,
  type ScrollChoreographyState,
  type StudioTheme,
  type VisualPacket,
} from "./scrollChoreography";
import { StudioDiorama3D } from "./StudioDiorama3D";
import { TrafficParticles3D } from "./TrafficParticles3D";
import { VortexPackets3D } from "./VortexPackets3D";

export interface StudioSceneCanvasProps {
  theme: StudioTheme;
  metrics: RelayMetricsSnapshot | null;
  packets: VisualPacket[];
  hoveredModule: ModuleId | null;
  selectedModule: ModuleId | null;
  targetChoreographyRef: React.MutableRefObject<ScrollChoreographyState>;
  onHoverModule: (id: ModuleId | null, clientX?: number, clientY?: number) => void;
  onSelectModule: (id: ModuleId) => void;
}

const LIGHT_BG = new THREE.Color("#F4F4F6");
const OBSIDIAN_BG = new THREE.Color("#0A0A0C");
const LIGHT_KEY_COLOR = new THREE.Color("#FFFDF8");
const OBSIDIAN_KEY_COLOR = new THREE.Color("#DCE6FF");

class WebGLErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div
          data-testid="scene-fallback-schematic"
          className="flex h-full w-full items-center justify-center bg-[var(--studio-bg)]"
        />
      );
    }
    return this.props.children;
  }
}

function ChoreographedStudioRig({
  theme,
  metrics,
  packets,
  hoveredModule,
  selectedModule,
  targetChoreographyRef,
  onHoverModule,
  onSelectModule,
  shadowMapSize,
}: StudioSceneCanvasProps & { shadowMapSize: number }) {
  const propsShadowSize = shadowMapSize;
  const { camera, scene, size } = useThree();
  const smoothedRef = useRef<ScrollChoreographyState>({
    ...targetChoreographyRef.current,
  });

  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);

  const bgColor = useMemo(() => new THREE.Color("#F4F4F6"), []);
  const lookTarget = useMemo(() => new THREE.Vector3(0, 0.72, 0), []);
  const desiredCamPos = useMemo(() => new THREE.Vector3(12.5, 9.2, 12.8), []);
  const desiredLook = useMemo(() => new THREE.Vector3(0, 0.85, 0), []);

  useFrame((_state, delta) => {
    const dt = Math.min(delta, 0.05);
    const tgt = targetChoreographyRef.current;
    const sm = smoothedRef.current;

    // Snap rapidly on programmatic / instant large scroll jumps (e.g. menu jump or back-to-top)
    // while preserving silky exponential damping during manual wheel scrolling
    const jumpDelta = Math.abs(tgt.globalProgress - sm.globalProgress);
    const rate = jumpDelta > 0.22 ? 26.0 : 10.5;
    const k = 1 - Math.exp(-dt * rate);

    sm.globalProgress = lerpNumber(sm.globalProgress, tgt.globalProgress, k);
    sm.explosion = lerpNumber(sm.explosion, tgt.explosion, k);
    sm.act2 = lerpNumber(sm.act2, tgt.act2, k);
    sm.act3 = lerpNumber(sm.act3, tgt.act3, k);
    sm.act4 = lerpNumber(sm.act4, tgt.act4, k);
    sm.act5 = lerpNumber(sm.act5, tgt.act5, k);
    sm.act6 = lerpNumber(sm.act6, tgt.act6, k);
    sm.pointerX = lerpNumber(sm.pointerX, tgt.pointerX, 1 - Math.exp(-dt * 5.5));
    sm.pointerY = lerpNumber(sm.pointerY, tgt.pointerY, 1 - Math.exp(-dt * 5.5));

    const effectiveObsTarget =
      theme === "obsidian" ? 1 : smoothstep01(tgt.obsidianBlend);
    const obsRate = Math.abs(effectiveObsTarget - sm.obsidianBlend) > 0.35 ? 28.0 : 14.0;
    sm.obsidianBlend = lerpNumber(
      sm.obsidianBlend,
      effectiveObsTarget,
      1 - Math.exp(-dt * obsRate)
    );
    sm.activeAct = tgt.activeAct;

    // Compute mobile portrait pullback first so fog scales cleanly with camera distance (zero haze on 390px!)
    const aspect = size.width / Math.max(1, size.height);
    const mobilePullback =
      aspect < 1
        ? lerpNumber(1.88, 1.0, smoothstep01((aspect - 0.42) / 0.58))
        : 1.0;

    // 1. Background & fog interpolation (#F4F4F6 <-> #0A0A0C)
    bgColor.copy(LIGHT_BG).lerp(OBSIDIAN_BG, sm.obsidianBlend);
    if (!scene.background || !(scene.background instanceof THREE.Color)) {
      scene.background = bgColor.clone();
    } else {
      scene.background.copy(bgColor);
    }
    if (scene.fog && scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(bgColor);
      scene.fog.near = lerpNumber(28, 22, sm.obsidianBlend) * mobilePullback;
      scene.fog.far = lerpNumber(60, 48, sm.obsidianBlend) * mobilePullback;
    }

    // 2. Studio lighting blend
    const miniFocus = smoothstep01(sm.act5 / 0.2) * (1 - smoothstep01(sm.act6 / 0.32));
    if (keyLightRef.current) {
      keyLightRef.current.color
        .copy(LIGHT_KEY_COLOR)
        .lerp(OBSIDIAN_KEY_COLOR, sm.obsidianBlend * 0.7);
      keyLightRef.current.intensity = lerpNumber(
        2.75,
        lerpNumber(1.6, 2.35, miniFocus),
        sm.obsidianBlend
      );
    }
    if (rimLightRef.current) {
      rimLightRef.current.intensity = lerpNumber(1.18, 1.78, sm.obsidianBlend);
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.intensity = lerpNumber(
        1.15,
        lerpNumber(0.45, 0.76, miniFocus),
        sm.obsidianBlend
      );
    }

    // 3. Camera choreography + portrait mobile pullback so 390x844 fits the full cutaway room

    const exp = smoothstep01(sm.explosion);
    const a5 = smoothstep01(sm.act5 / 0.2);
    const a6 = smoothstep01(sm.act6 / 0.32);

    // Act 1 Hero vantage: generous top/bottom margin around room apexes for clean Swiss framing
    let cx = 12.5 * mobilePullback;
    let cy = 9.2 * mobilePullback;
    let cz = 12.8 * mobilePullback;
    let lx = 0.0;
    let ly = 0.85;
    let lz = 0.0;

    // Act 2-4 Exploded studio vantage
    cx = lerpNumber(cx, 12.8 * mobilePullback, exp * (1 - a5));
    cy = lerpNumber(cy, 6.2 * mobilePullback, exp * (1 - a5));
    cz = lerpNumber(cz, 13.0 * mobilePullback, exp * (1 - a5));
    ly = lerpNumber(ly, 0.55, exp * (1 - a5));

    // Act 5 Pinned miniature vortex vantage (centers the lowered miniature gracefully)
    if (a5 > 0.001) {
      const a5CamDist =
        lerpNumber(11.4, 10.2, smoothstep01((sm.act5 - 0.44) / 0.4)) *
        mobilePullback;
      cx = lerpNumber(cx, a5CamDist * 0.72, a5);
      cy = lerpNumber(cy, 5.2 * mobilePullback, a5);
      cz = lerpNumber(cz, a5CamDist * 0.84, a5);
      ly = lerpNumber(ly, 0.15, a5);
    }

    // Act 6 Obsidian zero-gravity constellation vantage
    if (a6 > 0.001) {
      cx = lerpNumber(cx, 0.0, a6);
      cy = lerpNumber(cy, 0.6, a6);
      cz = lerpNumber(cz, 14.0 * mobilePullback, a6);
      lx = lerpNumber(lx, 0, a6);
      ly = lerpNumber(ly, 0.1, a6);
      lz = lerpNumber(lz, -1.6, a6);
    }

    // Subtle pointer parallax
    cx += sm.pointerX * 0.45;
    cy += -sm.pointerY * 0.3;

    desiredCamPos.set(cx, cy, cz);
    desiredLook.set(lx, ly, lz);

    const camRate = jumpDelta > 0.22 ? 24.0 : 8.5;
    camera.position.lerp(desiredCamPos, 1 - Math.exp(-dt * camRate));
    lookTarget.lerp(desiredLook, 1 - Math.exp(-dt * camRate));
    camera.lookAt(lookTarget);

    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = aspect < 0.75 ? 38 : 30;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = lerpNumber(camera.fov, targetFov, 1 - Math.exp(-dt * 12));
        camera.updateProjectionMatrix();
      }
    }
  });

  return (
    <>
      <color attach="background" args={["#F4F4F6"]} />
      <fog attach="fog" args={["#F4F4F6", 26, 56]} />

      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={1.5}
          color="#FFFFFF"
          position={[0, 10, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[14, 14, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.25}
          color="#FFF7EA"
          position={[11, 5, 6]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[10, 6, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.95}
          color="#DBE6FF"
          position={[-10, 4, -7]}
          rotation={[0, Math.PI / 3, 0]}
          scale={[12, 6, 1]}
        />
      </Environment>

      <hemisphereLight
        ref={hemiLightRef}
        args={["#FFFFFF", "#C9CAD4", 1.15]}
      />

      <directionalLight
        ref={keyLightRef}
        position={[5.5, 7.2, -11.5]}
        intensity={2.75}
        color="#FFFDF8"
        castShadow
        shadow-mapSize-width={propsShadowSize}
        shadow-mapSize-height={propsShadowSize}
        shadow-camera-near={1}
        shadow-camera-far={34}
        shadow-camera-left={-8.5}
        shadow-camera-right={8.5}
        shadow-camera-top={8.5}
        shadow-camera-bottom={-8.5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />

      <directionalLight
        ref={rimLightRef}
        position={[9.5, 8.5, 10.5]}
        intensity={1.18}
        color="#E6EEFF"
      />

      <StudioDiorama3D
        metrics={metrics}
        hoveredModule={hoveredModule}
        selectedModule={selectedModule}
        choreographyRef={smoothedRef}
        onHoverModule={onHoverModule}
        onSelectModule={onSelectModule}
      />

      <TrafficParticles3D
        packets={packets}
        choreographyRef={smoothedRef}
      />

      <VortexPackets3D choreographyRef={smoothedRef} />
    </>
  );
}

function detectSoftwareRenderer(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? "")
      : String(gl.getParameter(gl.RENDERER) ?? "");
    return /swiftshader|llvmpipe|software|mesa offscreen/i.test(renderer);
  } catch {
    return false;
  }
}

export default function StudioSceneCanvas(props: StudioSceneCanvasProps) {
  const [isSoftwareGl, setIsSoftwareGl] = useState(false);

  useEffect(() => {
    setIsSoftwareGl(detectSoftwareRenderer());
  }, []);

  return (
    <div
      data-testid="relay-3d-canvas-wrap"
      className="fixed inset-0 z-0 h-screen w-screen overflow-hidden"
    >
      <WebGLErrorBoundary>
        <Canvas
          shadows
          dpr={isSoftwareGl ? 1 : [1, 1.75]}
          camera={{ position: [12.5, 9.2, 12.8], fov: 30, near: 0.1, far: 95 }}
          gl={{
            antialias: !isSoftwareGl,
            alpha: false,
            powerPreference: "high-performance",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.0,
          }}
        >
          <ChoreographedStudioRig
            {...props}
            shadowMapSize={isSoftwareGl ? 512 : 2048}
          />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
}
