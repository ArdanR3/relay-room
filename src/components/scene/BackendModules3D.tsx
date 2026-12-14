"use client";

import { useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { ModuleId, RelayMetricsSnapshot } from "@/lib/types";
import {
  getModuleWorldPosition,
  MODULE_METADATA,
  type StudioTheme,
} from "./sceneLayout";

interface BackendModules3DProps {
  metrics: RelayMetricsSnapshot | null;
  theme: StudioTheme;
  explodeProgress: number;
  selectedModule: ModuleId | null;
  onSelectModule: (id: ModuleId) => void;
}

const AMBER_PRIMARY = "#E89B12";
const AMBER_WARM = "#F5B027";
const CHARCOAL_CHASSIS = "#202531";
const STEEL_TRIM = "#3B4254";

export function BackendModules3D({
  metrics,
  theme,
  explodeProgress,
  selectedModule,
  onSelectModule,
}: BackendModules3DProps) {
  const gatewayRef = useRef<THREE.Group>(null);
  const limiterRef = useRef<THREE.Group>(null);
  const outboxRef = useRef<THREE.Group>(null);
  const workerRef = useRef<THREE.Group>(null);

  const fluidMeshRef = useRef<THREE.Mesh>(null);
  const drawer1Ref = useRef<THREE.Mesh>(null);
  const drawer2Ref = useRef<THREE.Mesh>(null);
  const antennaRef = useRef<THREE.Group>(null);
  const dlqBeaconRef = useRef<THREE.Mesh>(null);

  const [hoveredId, setHoveredId] = useState<ModuleId | null>(null);

  const tokens = metrics?.bucket.tokens ?? 12;
  const capacity = metrics?.bucket.capacity ?? 12;
  const tokenRatio = Math.max(0.03, Math.min(1, tokens / Math.max(1, capacity)));
  const pendingOrRetry =
    (metrics?.queue.pending ?? 0) +
    (metrics?.queue.processing ?? 0) +
    (metrics?.queue.retrying ?? 0);
  const dlqCount = metrics?.queue.deadLetter ?? 0;
  const chaosMode = Boolean(metrics?.chaosMode);
  const isObsidian = theme === "obsidian";

  const bucketTone =
    tokens < 1 ? "#DC2626" : tokenRatio <= 0.35 ? "#F59E0B" : "#2563EB";

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const ease = 1 - Math.exp(-8 * dt);

    const targets: Array<[THREE.Group | null, ModuleId]> = [
      [gatewayRef.current, "gateway"],
      [limiterRef.current, "limiter"],
      [outboxRef.current, "outbox"],
      [workerRef.current, "worker"],
    ];

    for (const [group, id] of targets) {
      if (!group) continue;
      const [tx, ty, tz] = getModuleWorldPosition(id, explodeProgress);
      const lift = selectedModule === id ? 0.14 : hoveredId === id ? 0.07 : 0;
      group.position.x = THREE.MathUtils.lerp(group.position.x, tx, ease);
      group.position.y = THREE.MathUtils.lerp(group.position.y, ty + lift, ease);
      group.position.z = THREE.MathUtils.lerp(group.position.z, tz, ease);
    }

    // Live Token Bucket cylinder fill animation
    if (fluidMeshRef.current) {
      const targetScaleY = tokenRatio;
      fluidMeshRef.current.scale.y = THREE.MathUtils.lerp(
        fluidMeshRef.current.scale.y,
        targetScaleY,
        1 - Math.exp(-6 * dt)
      );
      fluidMeshRef.current.position.y = 0.28 + (fluidMeshRef.current.scale.y * 1.18) / 2;
    }

    // Outbox drawers slide slightly open when events are queued / retrying
    const drawerExtend = Math.min(0.28, pendingOrRetry * 0.05);
    if (drawer1Ref.current) {
      drawer1Ref.current.position.z = THREE.MathUtils.lerp(
        drawer1Ref.current.position.z,
        0.04 + drawerExtend,
        ease
      );
    }
    if (drawer2Ref.current) {
      drawer2Ref.current.position.z = THREE.MathUtils.lerp(
        drawer2Ref.current.position.z,
        0.04 + drawerExtend * 0.65,
        ease
      );
    }

    // Worker relay antenna spins faster when events are active or retrying
    if (antennaRef.current) {
      const speed = pendingOrRetry > 0 ? 2.4 : 0.45;
      antennaRef.current.rotation.y += dt * speed;
    }

    // DLQ beacon pulse when Dead-Letter Queue has failed messages or Chaos Mode is active
    if (dlqBeaconRef.current) {
      const mat = dlqBeaconRef.current.material as THREE.MeshStandardMaterial;
      if (dlqCount > 0 || chaosMode) {
        mat.emissiveIntensity = 1.1 + Math.sin(t * 6) * 0.65;
      } else {
        mat.emissiveIntensity = isObsidian ? 0.4 : 0.18;
      }
    }
  });

  const handleSelect = (id: ModuleId) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelectModule(id);
  };

  const handlePointerOver = (id: ModuleId) => (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    setHoveredId(id);
    if (typeof document !== "undefined") {
      document.body.style.cursor = "pointer";
    }
  };

  const handlePointerOut = () => {
    setHoveredId(null);
    if (typeof document !== "undefined") {
      document.body.style.cursor = "auto";
    }
  };

  return (
    <group name="BackendHardwareModules">
      {/* 01 API GATEWAY CONSOLE */}
      <group
        ref={gatewayRef}
        name="Module_Gateway"
        position={MODULE_METADATA.gateway.assembledPos}
        onClick={handleSelect("gateway")}
        onPointerOver={handlePointerOver("gateway")}
        onPointerOut={handlePointerOut}
      >
        {/* Heavy dark steel pedestal */}
        <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.65, 0.2, 1.3]} />
          <meshStandardMaterial color={CHARCOAL_CHASSIS} roughness={0.55} metalness={0.4} />
        </mesh>
        {/* Amber industrial desk cabinet */}
        <mesh position={[0, 0.62, -0.04]} castShadow receiveShadow>
          <boxGeometry args={[1.45, 0.84, 1.02]} />
          <meshStandardMaterial
            color={selectedModule === "gateway" ? AMBER_WARM : AMBER_PRIMARY}
            roughness={0.38}
            metalness={0.22}
          />
        </mesh>
        {/* Angled terminal screen housing */}
        <mesh position={[0, 1.18, -0.18]} rotation={[0.35, 0, 0]} castShadow>
          <boxGeometry args={[1.28, 0.52, 0.14]} />
          <meshStandardMaterial color={CHARCOAL_CHASSIS} roughness={0.4} metalness={0.5} />
        </mesh>
        {/* Luminous cobalt ingress display face */}
        <mesh position={[0, 1.19, -0.105]} rotation={[0.35, 0, 0]}>
          <planeGeometry args={[1.1, 0.36]} />
          <meshStandardMaterial
            color="#1E3A8A"
            emissive="#2563EB"
            emissiveIntensity={isObsidian ? 1.5 : 0.75}
            roughness={0.2}
          />
        </mesh>
        {/* Front status light bar */}
        <mesh position={[0, 0.86, 0.48]}>
          <boxGeometry args={[0.96, 0.08, 0.05]} />
          <meshStandardMaterial
            color="#2563EB"
            emissive="#2563EB"
            emissiveIntensity={isObsidian ? 1.7 : 0.85}
          />
        </mesh>
      </group>

      {/* 02 TOKEN BUCKET RATE LIMITER COLUMN */}
      <group
        ref={limiterRef}
        name="Module_TokenBucket"
        position={MODULE_METADATA.limiter.assembledPos}
        onClick={handleSelect("limiter")}
        onPointerOver={handlePointerOver("limiter")}
        onPointerOut={handlePointerOut}
      >
        {/* Base manifold plinth */}
        <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.78, 0.86, 0.24, 28]} />
          <meshStandardMaterial color={CHARCOAL_CHASSIS} roughness={0.5} metalness={0.45} />
        </mesh>
        {/* Lower amber collar */}
        <mesh position={[0, 0.27, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.68, 0.72, 0.1, 28]} />
          <meshStandardMaterial color={AMBER_PRIMARY} roughness={0.35} metalness={0.28} />
        </mesh>
        {/* Dynamic Token Level Core (height scales smoothly with remaining tokens) */}
        <mesh ref={fluidMeshRef} position={[0, 0.87, 0]}>
          <cylinderGeometry args={[0.48, 0.48, 1.18, 24]} />
          <meshStandardMaterial
            color={bucketTone}
            emissive={bucketTone}
            emissiveIntensity={isObsidian ? 1.1 : 0.45}
            roughness={0.25}
            metalness={0.1}
          />
        </mesh>
        {/* Outer architectural glass cylinder shell */}
        <mesh position={[0, 0.9, 0]}>
          <cylinderGeometry args={[0.58, 0.58, 1.24, 28]} />
          <meshPhysicalMaterial
            color={isObsidian ? "#93C5FD" : "#FFFFFF"}
            transparent
            opacity={0.24}
            roughness={0.08}
            metalness={0.05}
            depthWrite={false}
          />
        </mesh>
        {/* 4 Industrial amber vertical structural struts */}
        {[0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((angle) => (
          <mesh
            key={angle}
            position={[Math.cos(angle) * 0.62, 0.9, Math.sin(angle) * 0.62]}
            castShadow
          >
            <cylinderGeometry args={[0.04, 0.04, 1.32, 12]} />
            <meshStandardMaterial color={AMBER_PRIMARY} roughness={0.36} metalness={0.32} />
          </mesh>
        ))}
        {/* Top gauge cap */}
        <mesh position={[0, 1.56, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.68, 0.7, 0.14, 28]} />
          <meshStandardMaterial
            color={selectedModule === "limiter" ? AMBER_WARM : AMBER_PRIMARY}
            roughness={0.35}
            metalness={0.28}
          />
        </mesh>
        <mesh position={[0, 1.66, 0]} castShadow>
          <cylinderGeometry args={[0.24, 0.28, 0.1, 20]} />
          <meshStandardMaterial
            color={bucketTone}
            emissive={bucketTone}
            emissiveIntensity={isObsidian ? 1.4 : 0.7}
          />
        </mesh>
      </group>

      {/* 03 POSTGRESQL + TRANSACTIONAL OUTBOX VAULT */}
      <group
        ref={outboxRef}
        name="Module_OutboxVault"
        position={MODULE_METADATA.outbox.assembledPos}
        onClick={handleSelect("outbox")}
        onPointerOver={handlePointerOver("outbox")}
        onPointerOut={handlePointerOut}
      >
        {/* Base platform */}
        <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.0, 0.2, 1.35]} />
          <meshStandardMaterial color={CHARCOAL_CHASSIS} roughness={0.55} metalness={0.45} />
        </mesh>

        {/* Left: Outbox Vault Cabinet (amber steel frame + animated drawers) */}
        <group position={[-0.44, 0.2, 0]}>
          <mesh position={[0, 0.68, -0.02]} castShadow receiveShadow>
            <boxGeometry args={[0.98, 1.36, 1.08]} />
            <meshStandardMaterial
              color={selectedModule === "outbox" ? AMBER_WARM : AMBER_PRIMARY}
              roughness={0.38}
              metalness={0.25}
            />
          </mesh>
          {/* Drawer 1 (top - slides out when queue has pending events) */}
          <mesh ref={drawer1Ref} position={[0, 1.0, 0.04]} castShadow>
            <boxGeometry args={[0.82, 0.34, 1.02]} />
            <meshStandardMaterial color={CHARCOAL_CHASSIS} roughness={0.45} metalness={0.45} />
          </mesh>
          {/* Drawer 2 (middle) */}
          <mesh ref={drawer2Ref} position={[0, 0.56, 0.04]} castShadow>
            <boxGeometry args={[0.82, 0.34, 1.02]} />
            <meshStandardMaterial color={STEEL_TRIM} roughness={0.48} metalness={0.42} />
          </mesh>
          {/* Outbox status indicator bar */}
          <mesh position={[0, 1.4, 0.42]}>
            <boxGeometry args={[0.74, 0.06, 0.06]} />
            <meshStandardMaterial
              color={pendingOrRetry > 0 ? "#F59E0B" : "#2563EB"}
              emissive={pendingOrRetry > 0 ? "#F59E0B" : "#2563EB"}
              emissiveIntensity={isObsidian ? 1.5 : 0.75}
            />
          </mesh>
        </group>

        {/* Right: Dual PostgreSQL ACID Database Cylinders */}
        <group position={[0.56, 0.2, 0]}>
          {[0.24, 0.68, 1.12].map((cy, idx) => (
            <group key={cy} position={[0, cy, 0]}>
              <mesh castShadow receiveShadow>
                <cylinderGeometry args={[0.4, 0.4, 0.32, 24]} />
                <meshStandardMaterial
                  color={idx === 1 ? AMBER_PRIMARY : CHARCOAL_CHASSIS}
                  roughness={0.38}
                  metalness={0.38}
                />
              </mesh>
              {/* Luminous ring band between platters */}
              <mesh position={[0, 0.17, 0]}>
                <cylinderGeometry args={[0.37, 0.37, 0.04, 24]} />
                <meshStandardMaterial
                  color="#2563EB"
                  emissive="#2563EB"
                  emissiveIntensity={isObsidian ? 1.35 : 0.6}
                />
              </mesh>
            </group>
          ))}
        </group>
      </group>

      {/* 04 WEBHOOK WORKER RELAY & DEAD-LETTER QUEUE CRATE */}
      <group
        ref={workerRef}
        name="Module_WorkerDLQ"
        position={MODULE_METADATA.worker.assembledPos}
        onClick={handleSelect("worker")}
        onPointerOver={handlePointerOver("worker")}
        onPointerOut={handlePointerOut}
      >
        {/* Base platform */}
        <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.0, 0.2, 1.35]} />
          <meshStandardMaterial color={CHARCOAL_CHASSIS} roughness={0.55} metalness={0.45} />
        </mesh>

        {/* Left: Webhook Relay Tower with spinning HMAC transmitter */}
        <group position={[-0.45, 0.2, 0]}>
          <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.82, 0.88, 0.86]} />
            <meshStandardMaterial
              color={selectedModule === "worker" ? AMBER_WARM : AMBER_PRIMARY}
              roughness={0.38}
              metalness={0.25}
            />
          </mesh>
          {/* Spinning relay dish assembly */}
          <group ref={antennaRef} position={[0, 1.18, 0]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.05, 0.07, 0.62, 12]} />
              <meshStandardMaterial color={CHARCOAL_CHASSIS} roughness={0.4} metalness={0.6} />
            </mesh>
            <mesh position={[0, 0.22, 0]} rotation={[0.45, 0, 0]} castShadow>
              <torusGeometry args={[0.3, 0.045, 12, 24]} />
              <meshStandardMaterial
                color="#2563EB"
                emissive="#2563EB"
                emissiveIntensity={isObsidian ? 1.5 : 0.7}
              />
            </mesh>
          </group>
        </group>

        {/* Right: Dead-Letter Queue (DLQ) Industrial Containment Box */}
        <group position={[0.52, 0.2, 0.04]}>
          <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.84, 0.72, 0.84]} />
            <meshStandardMaterial
              color={dlqCount > 0 || chaosMode ? "#3B151A" : CHARCOAL_CHASSIS}
              roughness={0.5}
              metalness={0.38}
            />
          </mesh>
          {/* Amber / Crimson top lid frame */}
          <mesh position={[0, 0.76, 0]} castShadow>
            <boxGeometry args={[0.88, 0.1, 0.88]} />
            <meshStandardMaterial
              color={dlqCount > 0 || chaosMode ? "#DC2626" : AMBER_PRIMARY}
              roughness={0.38}
              metalness={0.25}
            />
          </mesh>
          {/* DLQ Warning Beacon */}
          <mesh ref={dlqBeaconRef} position={[0, 0.92, 0]}>
            <cylinderGeometry args={[0.16, 0.2, 0.22, 18]} />
            <meshStandardMaterial
              color={dlqCount > 0 || chaosMode ? "#DC2626" : "#64748B"}
              emissive={dlqCount > 0 || chaosMode ? "#DC2626" : "#334155"}
              emissiveIntensity={dlqCount > 0 || chaosMode ? 1.4 : 0.2}
            />
          </mesh>
        </group>
      </group>
    </group>
  );
}
