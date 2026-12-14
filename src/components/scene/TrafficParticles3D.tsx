"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  MODULE_METADATA,
  PACKET_HEX,
  type ScrollChoreographyState,
  type VisualPacket,
} from "./scrollChoreography";

interface TrafficParticles3DProps {
  packets: VisualPacket[];
  choreographyRef: React.MutableRefObject<ScrollChoreographyState>;
}

function SingleTrafficOrb({
  packet,
  choreographyRef,
}: {
  packet: VisualPacket;
  choreographyRef: React.MutableRefObject<ScrollChoreographyState>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const coreMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;

    const { explosion, act5 } = choreographyRef.current;
    // Show real API traffic pulses primarily when the diorama is intact (Act 1 or Act 5 core)
    if (explosion > 0.65 && act5 < 0.7) {
      group.visible = false;
      return;
    }

    const elapsed = Date.now() - packet.createdAtMs;
    const rawT = elapsed / packet.durationMs;

    if (rawT < 0 || rawT > 1) {
      group.visible = false;
      return;
    }

    group.visible = true;
    const fromPos = MODULE_METADATA[packet.from].assembledPos;
    const toPos = MODULE_METADATA[packet.to].assembledPos;

    const t = packet.bounceBack
      ? rawT < 0.55
        ? rawT / 0.55
        : 1 - (rawT - 0.55) / 0.45
      : rawT;

    const easeT = t * t * (3 - 2 * t);
    const arcLift = Math.sin(easeT * Math.PI) * 0.95 + 0.68;

    const x = fromPos[0] + (toPos[0] - fromPos[0]) * easeT;
    const y = fromPos[1] + (toPos[1] - fromPos[1]) * easeT + arcLift;
    const z = fromPos[2] + (toPos[2] - fromPos[2]) * easeT;

    group.position.set(x, y, z);

    const pulse = 0.85 + Math.sin(rawT * Math.PI) * 0.45;
    group.scale.setScalar(pulse);

    const fade = Math.sin(rawT * Math.PI);
    if (coreMatRef.current) coreMatRef.current.opacity = Math.min(1, fade * 1.4);
    if (haloMatRef.current) haloMatRef.current.opacity = fade * 0.34;
  });

  const color = PACKET_HEX[packet.tone];

  return (
    <group ref={groupRef} visible={false}>
      <mesh>
        <sphereGeometry args={[0.11, 14, 14]} />
        <meshBasicMaterial ref={coreMatRef} color={color} transparent opacity={0.95} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.24, 12, 12]} />
        <meshBasicMaterial
          ref={haloMatRef}
          color={color}
          transparent
          opacity={0.28}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

export function TrafficParticles3D({
  packets,
  choreographyRef,
}: TrafficParticles3DProps) {
  return (
    <group>
      {packets.map((packet) => (
        <SingleTrafficOrb
          key={packet.id}
          packet={packet}
          choreographyRef={choreographyRef}
        />
      ))}
    </group>
  );
}
