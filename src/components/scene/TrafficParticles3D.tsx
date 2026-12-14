"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  getModuleWorldPosition,
  PACKET_HEX,
  type VisualPacket,
} from "./sceneLayout";

interface TrafficParticles3DProps {
  packets: VisualPacket[];
  explodeProgress: number;
}

const MAX_PACKETS = 64;

/**
 * Animates real-time API traffic packets flying between backend modules along
 * smooth elevated arcs using a single GPU InstancedMesh (1 draw call).
 * - Cobalt (#2563EB): 200/201 healthy transactions & HMAC deliveries
 * - Amber (#F59E0B): 429 rate-limit deflections & exponential backoff retries
 * - Crimson (#DC2626): Dead-Letter Queue isolation & verification failures
 */
export function TrafficParticles3D({
  packets,
  explodeProgress,
}: TrafficParticles3DProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  const startVec = useMemo(() => new THREE.Vector3(), []);
  const endVec = useMemo(() => new THREE.Vector3(), []);
  const midVec = useMemo(() => new THREE.Vector3(), []);
  const posVec = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const nowMs = Date.now();
    let visibleCount = 0;

    for (let i = 0; i < packets.length && visibleCount < MAX_PACKETS; i += 1) {
      const p = packets[i]!;
      const rawT = (nowMs - p.createdAtMs) / p.durationMs;
      if (rawT < 0 || rawT > 1) continue;

      const [sx, sy, sz] = getModuleWorldPosition(p.from, explodeProgress);
      const [ex, ey, ez] = getModuleWorldPosition(p.to, explodeProgress);

      startVec.set(sx, sy + 0.95, sz);
      endVec.set(ex, ey + 0.95, ez);

      let u = rawT;
      if (p.bounceBack) {
        // Rate-limited 429 deflection bounces back mid-flight toward Gateway
        u = rawT < 0.55 ? rawT / 0.55 : 1 - (rawT - 0.55) / 0.45;
      }

      midVec.copy(startVec).lerp(endVec, 0.5);
      midVec.y += 1.05 + (p.tone === "error" ? 0.35 : 0);

      // Quadratic Bezier interpolation: (1-u)^2 * P0 + 2(1-u)u * P1 + u^2 * P2
      const inv = 1 - u;
      posVec
        .set(0, 0, 0)
        .addScaledVector(startVec, inv * inv)
        .addScaledVector(midVec, 2 * inv * u)
        .addScaledVector(endVec, u * u);

      const scale = Math.sin(rawT * Math.PI) * 0.16 + 0.05;
      dummy.position.copy(posVec);
      dummy.scale.setScalar(scale);
      dummy.rotation.set(rawT * Math.PI * 2, rawT * Math.PI * 3, 0);
      dummy.updateMatrix();

      mesh.setMatrixAt(visibleCount, dummy.matrix);
      colorObj.set(PACKET_HEX[p.tone]);
      mesh.setColorAt(visibleCount, colorObj);
      visibleCount += 1;
    }

    // Hide remaining pool instances
    dummy.position.set(0, -100, 0);
    dummy.scale.setScalar(0.0001);
    dummy.updateMatrix();
    for (let i = visibleCount; i < MAX_PACKETS; i += 1) {
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.count = MAX_PACKETS;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, MAX_PACKETS]}
      frustumCulled={false}
    >
      <octahedronGeometry args={[1, 0]} />
      <meshStandardMaterial
        toneMapped={false}
        roughness={0.18}
        metalness={0.2}
        emissive="#ffffff"
        emissiveIntensity={0.45}
      />
    </instancedMesh>
  );
}
