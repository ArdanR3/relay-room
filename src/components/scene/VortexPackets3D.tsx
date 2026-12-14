"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  mulberry32,
  smoothstep01,
  type ScrollChoreographyState,
} from "./scrollChoreography";

interface VortexPackets3DProps {
  choreographyRef: React.MutableRefObject<ScrollChoreographyState>;
}

interface VortexTokenSpec {
  label: string;
  color: string;
  baseRadius: number;
  baseAngle: number;
  baseY: number;
  orbitSpeed: number;
  scale: number;
  phase: number;
}

const TOKEN_LABELS = ["req", "tx", "201", "429", "hmac", "ack"] as const;

function createTokenTexture(label: string, textColor: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '600 44px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = textColor;
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Act 5 Climax 3D Vortex:
 * 68 floating architectural text packet sprites ("req", "tx", "201", "429", "hmac", "ack")
 * in crisp white, Mustard Amber (#F5B700), and Electric Cobalt (#5B7CFF).
 * Orbit cleanly around the lowered tilted silver miniature room (avoiding bottom bar),
 * spiral inward across 0.45 -> 0.82, and dissolve completely by 0.84 so "delivery." locks cleanly.
 */
export function VortexPackets3D({ choreographyRef }: VortexPackets3DProps) {
  const groupRef = useRef<THREE.Group>(null);
  const spriteRefs = useRef<(THREE.Sprite | null)[]>([]);

  const specs = useMemo<VortexTokenSpec[]>(() => {
    const rng = mulberry32(9021042);
    const items: VortexTokenSpec[] = [];
    for (let i = 0; i < 68; i += 1) {
      const label = TOKEN_LABELS[i % TOKEN_LABELS.length]!;
      const roll = rng();
      const color =
        roll < 0.22 ? "#F5B700" : roll < 0.42 ? "#5B7CFF" : "#FFFFFF";
      items.push({
        label,
        color,
        baseRadius: 2.35 + rng() * 3.85,
        baseAngle: (i / 68) * Math.PI * 2 + (rng() - 0.5) * 0.45,
        baseY: (rng() - 0.45) * 3.0,
        orbitSpeed: 0.35 + rng() * 0.65,
        scale: 0.46 + rng() * 0.34,
        phase: rng() * Math.PI * 2,
      });
    }
    return items;
  }, []);

  const materials = useMemo(() => {
    const cache = new Map<string, THREE.SpriteMaterial>();
    for (const s of specs) {
      const key = `${s.label}:${s.color}`;
      if (!cache.has(key)) {
        const tex = createTokenTexture(s.label, s.color);
        cache.set(
          key,
          new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            opacity: 0,
            depthWrite: false,
          })
        );
      }
    }
    return cache;
  }, [specs]);

  useEffect(() => {
    return () => {
      materials.forEach((mat) => {
        mat.map?.dispose();
        mat.dispose();
      });
    };
  }, [materials]);

  useFrame((state) => {
    const group = groupRef.current;
    if (!group) return;

    const act5 = choreographyRef.current.act5;
    const act6 = choreographyRef.current.act6;
    // Completely vanished by 0.84 so ZERO muddy token clump appears behind "delivery."
    const active = act5 > 0.01 && act5 < 0.84 && act6 < 0.1;
    group.visible = active;
    if (!active) return;

    const t = state.clock.getElapsedTime();
    const enter = smoothstep01(act5 / 0.14);
    const suck = smoothstep01((act5 - 0.44) / 0.38);
    const vanish = 1 - smoothstep01((act5 - 0.66) / 0.17);
    const masterOpacity = enter * vanish;

    for (let i = 0; i < specs.length; i += 1) {
      const sp = spriteRefs.current[i];
      const spec = specs[i]!;
      if (!sp) continue;

      const spiralTwist = suck * 4.6;
      const angle = spec.baseAngle + t * spec.orbitSpeed + spiralTwist;
      const radius = spec.baseRadius * (1 - suck * 0.92);
      const y =
        spec.baseY * (1 - suck * 0.9) +
        Math.sin(t * 1.4 + spec.phase) * 0.18 * (1 - suck * 0.7);

      // Orbit centered on the lowered miniature room (y ~ -0.35), staying clear of bottom bar
      sp.position.set(
        Math.cos(angle) * radius,
        y - 0.25,
        Math.sin(angle) * radius
      );

      const scaleFactor = spec.scale * (0.72 + enter * 0.28) * (1 - suck * 0.78);
      sp.scale.set(scaleFactor * 2.05, scaleFactor * 0.76, 1);

      const mat = sp.material as THREE.SpriteMaterial;
      mat.opacity = masterOpacity;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      {specs.map((spec, idx) => {
        const mat = materials.get(`${spec.label}:${spec.color}`)!;
        return (
          <sprite
            key={`${spec.label}-${idx}`}
            ref={(el) => {
              spriteRefs.current[idx] = el;
            }}
            material={mat}
          />
        );
      })}
    </group>
  );
}
