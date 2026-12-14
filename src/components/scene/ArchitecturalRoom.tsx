"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { smoothstep01, type StudioTheme } from "./sceneLayout";

interface ArchitecturalRoomProps {
  theme: StudioTheme;
  explodeProgress: number;
}

/**
 * Monochrome architectural cutaway studio shell inspired by sunlit/moonlit
 * minimalist Japanese studio interiors: elevated floorplate, left recessed
 * blind-slat window, back structural wall, and subtle floor conduit rails.
 */
export function ArchitecturalRoom({ theme, explodeProgress }: ArchitecturalRoomProps) {
  const wallsRef = useRef<THREE.Group>(null);
  const floorRef = useRef<THREE.Group>(null);
  const strataRef = useRef<THREE.Group>(null);

  const isObsidian = theme === "obsidian";

  const colors = useMemo(
    () => ({
      floor: isObsidian ? "#1C2437" : "#EAECEF",
      floorTrim: isObsidian ? "#323F5E" : "#D6DAE2",
      wall: isObsidian ? "#252F47" : "#F5F6F8",
      wallShadow: isObsidian ? "#1B2336" : "#E2E5EC",
      cornice: isObsidian ? "#41527A" : "#CFD5E0",
      blindSlat: isObsidian ? "#3D4C70" : "#FFFFFF",
      conduit: isObsidian ? "#43557C" : "#CBD2DD",
      strataPlate: isObsidian ? "#2F4269" : "#C9D3E4",
    }),
    [isObsidian]
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const e = smoothstep01(explodeProgress);

    if (wallsRef.current) {
      // Slide architectural shell smoothly backward and drop slightly during Explode Mode
      wallsRef.current.position.x = THREE.MathUtils.lerp(
        wallsRef.current.position.x,
        -e * 2.4,
        1 - Math.exp(-8 * dt)
      );
      wallsRef.current.position.z = THREE.MathUtils.lerp(
        wallsRef.current.position.z,
        -e * 2.4,
        1 - Math.exp(-8 * dt)
      );
      wallsRef.current.position.y = THREE.MathUtils.lerp(
        wallsRef.current.position.y,
        -e * 1.4,
        1 - Math.exp(-8 * dt)
      );
      const targetScale = 1 - e * 0.12;
      wallsRef.current.scale.setScalar(
        THREE.MathUtils.lerp(wallsRef.current.scale.x, targetScale, 1 - Math.exp(-8 * dt))
      );
    }

    if (floorRef.current) {
      floorRef.current.position.y = THREE.MathUtils.lerp(
        floorRef.current.position.y,
        -e * 2.95,
        1 - Math.exp(-8 * dt)
      );
    }

    if (strataRef.current) {
      strataRef.current.visible = e > 0.06;
      strataRef.current.scale.setScalar(0.86 + e * 0.14);
    }
  });

  const blindSlats = [0.7, 1.02, 1.34, 1.66, 1.98, 2.3, 2.62, 2.94, 3.26];

  return (
    <group name="ArchitecturalStudioRoom">
      {/* Main Studio Floor Slab (top surface at y = 0.00) */}
      <group ref={floorRef}>
        <mesh position={[0, -0.18, 0]} receiveShadow castShadow>
          <boxGeometry args={[9.4, 0.36, 8.2]} />
          <meshStandardMaterial color={colors.floor} roughness={0.86} metalness={0.04} />
        </mesh>

        {/* Outer bevelled concrete plinth base */}
        <mesh position={[0, -0.42, 0]} receiveShadow>
          <boxGeometry args={[9.75, 0.14, 8.55]} />
          <meshStandardMaterial color={colors.floorTrim} roughness={0.9} metalness={0.06} />
        </mesh>

        {/* Subtle recessed architectural conduit tracks connecting the 4 hardware stations */}
        {/* Gateway (-2.35, 1.75) -> Limiter (2.25, 1.65) */}
        <mesh position={[-0.05, 0.012, 1.7]} receiveShadow>
          <boxGeometry args={[4.4, 0.02, 0.16]} />
          <meshStandardMaterial color={colors.conduit} roughness={0.55} metalness={0.25} />
        </mesh>
        {/* Limiter (2.25, 1.65) -> Outbox (-2.05, -1.75) diagonal guide */}
        <mesh position={[0.1, 0.012, -0.05]} rotation={[0, -0.66, 0]} receiveShadow>
          <boxGeometry args={[5.4, 0.02, 0.14]} />
          <meshStandardMaterial color={colors.conduit} roughness={0.55} metalness={0.25} />
        </mesh>
        {/* Outbox (-2.05, -1.75) -> Worker (2.15, -1.75) */}
        <mesh position={[0.05, 0.012, -1.75]} receiveShadow>
          <boxGeometry args={[4.2, 0.02, 0.16]} />
          <meshStandardMaterial color={colors.conduit} roughness={0.55} metalness={0.25} />
        </mesh>

        {/* Architectural floor crosshairs / studio registration marks */}
        <mesh position={[0, 0.008, 0]} receiveShadow>
          <boxGeometry args={[0.9, 0.01, 0.04]} />
          <meshStandardMaterial color={colors.floorTrim} roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.008, 0]} receiveShadow>
          <boxGeometry args={[0.04, 0.01, 0.9]} />
          <meshStandardMaterial color={colors.floorTrim} roughness={0.8} />
        </mesh>
      </group>

      {/* Cutaway Back & Left Architectural Studio Walls with Venetian Blinds */}
      <group ref={wallsRef}>
        {/* Back monochrome studio wall */}
        <mesh position={[0, 2.25, -4.02]} receiveShadow castShadow>
          <boxGeometry args={[9.4, 4.5, 0.24]} />
          <meshStandardMaterial color={colors.wall} roughness={0.92} metalness={0.02} />
        </mesh>
        {/* Architectural top coping edge trim for clean dark-mode wall silhouette */}
        <mesh position={[0, 4.53, -4.02]}>
          <boxGeometry args={[9.46, 0.06, 0.3]} />
          <meshStandardMaterial color={colors.cornice} roughness={0.6} metalness={0.2} />
        </mesh>
        <mesh position={[-4.6, 4.53, 0]}>
          <boxGeometry args={[0.3, 0.06, 8.26]} />
          <meshStandardMaterial color={colors.cornice} roughness={0.6} metalness={0.2} />
        </mesh>

        {/* Subtle recessed horizontal architectural shadow reveal on back wall */}
        <mesh position={[0, 3.65, -3.88]} receiveShadow>
          <boxGeometry args={[8.8, 0.06, 0.06]} />
          <meshStandardMaterial color={colors.wallShadow} roughness={0.85} />
        </mesh>

        {/* Architectural shelving / acoustic baffle panels on back wall */}
        {[-3.0, -1.6, 1.6, 3.0].map((x) => (
          <mesh key={x} position={[x, 2.35, -3.85]} castShadow receiveShadow>
            <boxGeometry args={[0.95, 1.85, 0.08]} />
            <meshStandardMaterial color={colors.wallShadow} roughness={0.88} metalness={0.03} />
          </mesh>
        ))}

        {/* Left wall split around architectural studio window opening */}
        {/* Bottom sill wall */}
        <mesh position={[-4.6, 0.32, 0]} receiveShadow castShadow>
          <boxGeometry args={[0.24, 0.64, 8.2]} />
          <meshStandardMaterial color={colors.wall} roughness={0.92} />
        </mesh>
        {/* Top lintel wall */}
        <mesh position={[-4.6, 4.02, 0]} receiveShadow castShadow>
          <boxGeometry args={[0.24, 0.96, 8.2]} />
          <meshStandardMaterial color={colors.wall} roughness={0.92} />
        </mesh>
        {/* Back jamb pillar */}
        <mesh position={[-4.6, 2.25, -3.1]} receiveShadow castShadow>
          <boxGeometry args={[0.24, 4.5, 2.0]} />
          <meshStandardMaterial color={colors.wall} roughness={0.92} />
        </mesh>
        {/* Front jamb pillar */}
        <mesh position={[-4.6, 2.25, 3.15]} receiveShadow castShadow>
          <boxGeometry args={[0.24, 4.5, 1.9]} />
          <meshStandardMaterial color={colors.wall} roughness={0.92} />
        </mesh>

        {/* Physical horizontal window blinds casting crisp slatted light bands */}
        {blindSlats.map((y) => (
          <mesh
            key={y}
            position={[-4.56, y, 0.05]}
            rotation={[0, 0, -0.34]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.22, 0.035, 4.25]} />
            <meshStandardMaterial
              color={colors.blindSlat}
              roughness={0.55}
              metalness={0.12}
            />
          </mesh>
        ))}

        {/* Warm architectural studio ceiling pendant lamp (illuminates Obsidian Night mode) */}
        <group position={[0.2, 4.3, 0.2]}>
          <mesh position={[0, -0.35, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 0.7, 12]} />
            <meshStandardMaterial color="#272C3A" roughness={0.4} metalness={0.7} />
          </mesh>
          <mesh position={[0, -0.75, 0]}>
            <cylinderGeometry args={[0.38, 0.52, 0.24, 24]} />
            <meshStandardMaterial color={isObsidian ? "#252B3B" : "#D4D8E0"} roughness={0.5} metalness={0.3} />
          </mesh>
          <mesh position={[0, -0.87, 0]}>
            <cylinderGeometry args={[0.32, 0.32, 0.04, 24]} />
            <meshStandardMaterial
              color={isObsidian ? "#FDE68A" : "#FFFBEB"}
              emissive={isObsidian ? "#F59E0B" : "#FEF3C7"}
              emissiveIntensity={isObsidian ? 2.4 : 0.45}
            />
          </mesh>
        </group>
      </group>

      {/* 4 Translucent Elevation Strata Plates revealed during Explode Layers Mode */}
      <group ref={strataRef} visible={false}>
        {[2.48, 0.88, -0.82, -2.42].map((layerY, idx) => (
          <group key={layerY} position={[0, layerY, 0]}>
            <mesh receiveShadow>
              <boxGeometry args={[5.6, 0.04, 3.2]} />
              <meshStandardMaterial
                color={colors.strataPlate}
                transparent
                opacity={isObsidian ? 0.22 : 0.28}
                roughness={0.35}
                metalness={0.15}
              />
            </mesh>
            {/* Thin architectural layer index accent bar on front edge */}
            <mesh position={[-2.35, 0.028, 1.56]}>
              <boxGeometry args={[0.7, 0.02, 0.06]} />
              <meshStandardMaterial
                color={idx === 0 ? "#2563EB" : "#F59E0B"}
                emissive={idx === 0 ? "#2563EB" : "#F59E0B"}
                emissiveIntensity={isObsidian ? 0.9 : 0.35}
              />
            </mesh>
          </group>
        ))}

        {/* Vertical axis guide rods connecting the 4 architectural planes */}
        {[
          [-2.65, -1.45],
          [2.65, -1.45],
          [-2.65, 1.45],
          [2.65, 1.45],
        ].map(([gx, gz]) => (
          <mesh key={`${gx}_${gz}`} position={[gx, 0.05, gz]}>
            <cylinderGeometry args={[0.014, 0.014, 5.4, 8]} />
            <meshStandardMaterial
              color={colors.conduit}
              transparent
              opacity={0.45}
              roughness={0.6}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}
