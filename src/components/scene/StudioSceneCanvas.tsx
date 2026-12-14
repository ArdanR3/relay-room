"use client";

import React, { useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { ModuleId, RelayMetricsSnapshot } from "@/lib/types";
import { ArchitecturalRoom } from "./ArchitecturalRoom";
import { BackendModules3D } from "./BackendModules3D";
import {
  getModuleWorldPosition,
  ORDERED_MODULES,
  smoothstep01,
  type StudioTheme,
  type VisualPacket,
} from "./sceneLayout";
import { TrafficParticles3D } from "./TrafficParticles3D";

export interface StudioSceneCanvasProps {
  metrics: RelayMetricsSnapshot | null;
  theme: StudioTheme;
  explodeProgress: number;
  selectedModule: ModuleId | null;
  packets: VisualPacket[];
  onSelectModule: (id: ModuleId) => void;
}

const LABEL_Y_OFFSETS: Record<ModuleId, number> = {
  gateway: 1.72,
  limiter: 2.08,
  outbox: 1.98,
  worker: 2.02,
};

function ModuleLabelProjector({
  explodeProgress,
  labelRefs,
}: {
  explodeProgress: number;
  labelRefs: React.RefObject<Record<ModuleId, HTMLButtonElement | null>>;
}) {
  const { camera, size } = useThree();
  const projected = useRef(new THREE.Vector3());

  useFrame(() => {
    const refs = labelRefs.current;
    if (!refs || size.width === 0 || size.height === 0) return;

    for (const mod of ORDERED_MODULES) {
      const btn = refs[mod.id];
      if (!btn) continue;
      const [wx, wy, wz] = getModuleWorldPosition(mod.id, explodeProgress);
      projected.current.set(wx, wy + LABEL_Y_OFFSETS[mod.id], wz).project(camera);

      const x = (projected.current.x * 0.5 + 0.5) * size.width;
      const y = (-projected.current.y * 0.5 + 0.5) * size.height;
      const inFront = projected.current.z < 1;

      btn.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      btn.style.opacity = inFront ? "1" : "0";
    }
  });

  return null;
}

function CameraRig({ explodeProgress }: { explodeProgress: number }) {
  const { camera } = useThree();
  const basePos = useRef(new THREE.Vector3(8.9, 6.8, 9.8));

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const e = smoothstep01(explodeProgress);
    // Slightly pull camera back & level out when 4 architectural strata explode vertically
    const targetZ = THREE.MathUtils.lerp(9.8, 12.2, e);
    const targetY = THREE.MathUtils.lerp(6.8, 4.9, e);
    const targetX = THREE.MathUtils.lerp(8.9, 9.6, e);
    basePos.current.set(targetX, targetY, targetZ);

    // Only softly nudge camera distance when explode slider/scroll moves
    if (Math.abs(camera.position.length() - basePos.current.length()) > 0.25) {
      camera.position.lerp(basePos.current, 1 - Math.exp(-2.2 * dt));
    }
  });

  return null;
}

function StudioLighting({ theme }: { theme: StudioTheme }) {
  const isObsidian = theme === "obsidian";
  return (
    <>
      <color attach="background" args={[isObsidian ? "#0B0D14" : "#F0F1F3"]} />
      <fog attach="fog" args={[isObsidian ? "#0B0D14" : "#F0F1F3", 18, 36]} />

      <hemisphereLight
        args={[
          isObsidian ? "#3B5284" : "#FFFFFF",
          isObsidian ? "#0F121D" : "#CFD5E0",
          isObsidian ? 0.65 : 1.05,
        ]}
      />

      {/* Primary directional sunlight (day) or cool moonlight (night) angled through window blinds */}
      <directionalLight
        position={[-9.5, 9.2, 4.5]}
        intensity={isObsidian ? 1.15 : 2.65}
        color={isObsidian ? "#93B4F5" : "#FFFBF2"}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-normalBias={0.03}
        shadow-camera-near={2}
        shadow-camera-far={28}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
      />

      {/* Subtle architectural rim/fill light from front-right */}
      <directionalLight
        position={[7, 5, 7]}
        intensity={isObsidian ? 0.95 : 0.7}
        color={isObsidian ? "#7CB3FF" : "#E6EEFF"}
      />

      {/* Warm pendant interior pool light active in Obsidian Studio night theme */}
      <pointLight
        position={[0.2, 3.25, 0.2]}
        intensity={isObsidian ? 14 : 0}
        distance={14}
        decay={2}
        color="#FBBF24"
        visible={isObsidian}
      />

      {/* Procedural studio softbox IBL (zero external HDR network fetches) */}
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={isObsidian ? 1.0 : 2.2}
          position={[0, 8, 2]}
          scale={[10, 6, 1]}
          rotation={[Math.PI / 2, 0, 0]}
          color={isObsidian ? "#93C5FD" : "#FFFFFF"}
        />
        <Lightformer
          form="rect"
          intensity={isObsidian ? 1.4 : 1.1}
          position={[-8, 3, 0]}
          scale={[6, 6, 1]}
          rotation={[0, Math.PI / 2, 0]}
          color={isObsidian ? "#F59E0B" : "#FFF8EB"}
        />
      </Environment>
    </>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class CanvasErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function SchematicFallback({
  metrics,
  selectedModule,
  onSelectModule,
}: {
  metrics: RelayMetricsSnapshot | null;
  selectedModule: ModuleId | null;
  onSelectModule: (id: ModuleId) => void;
}) {
  return (
    <div
      data-testid="scene-fallback-schematic"
      className="flex h-full w-full flex-col items-center justify-center gap-4 p-6"
    >
      <p className="font-mono-tech text-xs uppercase tracking-widest text-[var(--ink-secondary)]">
        ARCHITECTURAL SCHEMATIC FALLBACK (WEBGL UNAVAILABLE)
      </p>
      <div className="grid w-full max-w-2xl grid-cols-2 gap-3">
        {ORDERED_MODULES.map((mod) => (
          <button
            key={mod.id}
            type="button"
            onClick={() => onSelectModule(mod.id)}
            className={`rounded-lg border p-4 text-left transition-colors ${
              selectedModule === mod.id
                ? "border-[var(--accent-cobalt)] bg-[var(--accent-cobalt-soft)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
            }`}
          >
            <div className="font-mono-tech text-[11px] text-[var(--accent-amber-ink)]">
              {mod.index} / {mod.layerName}
            </div>
            <div className="mt-1 font-semibold">{mod.title}</div>
            <div className="mt-1 font-mono-tech text-xs text-[var(--ink-secondary)]">
              {mod.id === "limiter" &&
                `${Math.floor(metrics?.bucket.tokens ?? 12)}/${metrics?.bucket.capacity ?? 12} tokens`}
              {mod.id === "gateway" &&
                `${metrics?.counters.uniqueTransactions ?? 0} unique tx`}
              {mod.id === "outbox" && `${metrics?.queue.pending ?? 0} pending`}
              {mod.id === "worker" && `${metrics?.queue.deadLetter ?? 0} DLQ`}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function StudioSceneCanvas({
  metrics,
  theme,
  explodeProgress,
  selectedModule,
  packets,
  onSelectModule,
}: StudioSceneCanvasProps) {
  const [compactViewport, setCompactViewport] = useState(false);
  const labelRefs = useRef<Record<ModuleId, HTMLButtonElement | null>>({
    gateway: null,
    limiter: null,
    outbox: null,
    worker: null,
  });

  useEffect(() => {
    const update = () => setCompactViewport(window.innerWidth < 640);
    update();
    window.addEventListener("resize", update, { passive: true });
    return () => window.removeEventListener("resize", update);
  }, []);

  const tokens = metrics?.bucket.tokens ?? 12;
  const capacity = metrics?.bucket.capacity ?? 12;
  const pendingOrRetry =
    (metrics?.queue.pending ?? 0) +
    (metrics?.queue.processing ?? 0) +
    (metrics?.queue.retrying ?? 0);
  const dlqCount = metrics?.queue.deadLetter ?? 0;
  const chaosMode = Boolean(metrics?.chaosMode);
  const isObsidian = theme === "obsidian";

  const bucketTone =
    tokens < 1 ? "#DC2626" : tokens / Math.max(1, capacity) <= 0.35 ? "#F59E0B" : "#2563EB";

  const badgeInfo: Record<ModuleId, { metric: string; dot: string }> = {
    gateway: {
      metric: `${metrics?.counters.uniqueTransactions ?? 0} TX`,
      dot: "#2563EB",
    },
    limiter: {
      metric: `${Math.floor(tokens)}/${capacity}`,
      dot: bucketTone,
    },
    outbox: {
      metric: `${pendingOrRetry} QUEUED`,
      dot: pendingOrRetry > 0 ? "#F59E0B" : "#2563EB",
    },
    worker: {
      metric: dlqCount > 0 ? `${dlqCount} DLQ` : `${metrics?.queue.delivered ?? 0} SENT`,
      dot: dlqCount > 0 || chaosMode ? "#DC2626" : "#2563EB",
    },
  };

  return (
    <CanvasErrorBoundary
      fallback={
        <SchematicFallback
          metrics={metrics}
          selectedModule={selectedModule}
          onSelectModule={onSelectModule}
        />
      }
    >
      <div
        data-testid="relay-3d-canvas-wrap"
        className="relative h-full w-full select-none overflow-hidden"
      >
        <Canvas
          shadows="percentage"
          dpr={[1, 1.5]}
          camera={{ position: [8.9, 6.8, 9.8], fov: compactViewport ? 48 : 35, near: 0.1, far: 80 }}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: theme === "obsidian" ? 1.08 : 1.0,
          }}
        >
          <StudioLighting theme={theme} />
          <CameraRig explodeProgress={explodeProgress} />
          <ModuleLabelProjector
            explodeProgress={explodeProgress}
            labelRefs={labelRefs}
          />

          <ArchitecturalRoom theme={theme} explodeProgress={explodeProgress} />

          <BackendModules3D
            metrics={metrics}
            theme={theme}
            explodeProgress={explodeProgress}
            selectedModule={selectedModule}
            onSelectModule={onSelectModule}
          />

          <TrafficParticles3D
            packets={packets}
            explodeProgress={explodeProgress}
          />

          <group visible={explodeProgress < 0.25}>
            <ContactShadows
              position={[0, 0.005, 0]}
              opacity={theme === "obsidian" ? 0.55 : 0.32}
              scale={12}
              blur={2.2}
              far={4}
              resolution={256}
            />
          </group>

          <OrbitControls
            makeDefault
            enableDamping
            dampingFactor={0.07}
            enablePan={false}
            minDistance={5.5}
            maxDistance={16}
            minPolarAngle={0.28}
            maxPolarAngle={Math.PI / 2 - 0.08}
            target={[0, 0.55, 0]}
          />
        </Canvas>

        {/* Native React 3D-to-2D Projected Module Callouts (zero portal unmount issues, all 4 always synced) */}
        <div
          aria-hidden={compactViewport}
          className={`${compactViewport ? "hidden" : "block"} pointer-events-none absolute inset-0 z-10 overflow-hidden`}
        >
          {ORDERED_MODULES.map((mod) => {
            const info = badgeInfo[mod.id];
            const isSelected = selectedModule === mod.id;
            return (
              <button
                key={mod.id}
                ref={(el) => {
                  labelRefs.current[mod.id] = el;
                }}
                type="button"
                onClick={() => onSelectModule(mod.id)}
                data-testid={`module-tag-${mod.id}`}
                className={`pointer-events-auto absolute left-0 top-0 flex items-center gap-1.5 whitespace-nowrap rounded border px-2 py-0.5 text-left shadow-sm transition-colors ${
                  isObsidian
                    ? "border-[#3D4B6B] bg-[#131722] text-[#F3F4F6] hover:border-[#60A5FA]"
                    : "border-[#BFC7D5] bg-white text-[#111318] hover:border-[#2563EB]"
                } ${isSelected ? "ring-2 ring-[#2563EB]" : ""}`}
                style={{ opacity: 0 }}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: info.dot }}
                />
                <span className="font-mono-tech text-[10px] font-semibold tracking-wider text-[var(--accent-cobalt)]">
                  {mod.index}
                </span>
                <span className="text-[10.5px] font-semibold tracking-tight">
                  {mod.shortLabel}
                </span>
                <span
                  className={`font-mono-tech text-[10px] font-medium ${
                    isObsidian ? "text-[#D1D5DB]" : "text-[#374151]"
                  }`}
                >
                  {info.metric}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </CanvasErrorBoundary>
  );
}
