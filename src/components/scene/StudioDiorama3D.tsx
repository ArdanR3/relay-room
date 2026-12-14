"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { ModuleId, RelayMetricsSnapshot } from "@/lib/types";
import {
  lerpNumber,
  MODULE_METADATA,
  smoothstep01,
  type ScrollChoreographyState,
} from "./scrollChoreography";
import {
  screenRingToWorld,
  STUDIO_PROPS,
  type ClayTone,
  type StudioPropSpec,
} from "./StudioFurnitureCatalog";

interface StudioDiorama3DProps {
  metrics: RelayMetricsSnapshot | null;
  hoveredModule: ModuleId | null;
  selectedModule: ModuleId | null;
  choreographyRef: React.MutableRefObject<ScrollChoreographyState>;
  onHoverModule: (id: ModuleId | null, clientX?: number, clientY?: number) => void;
  onSelectModule: (id: ModuleId) => void;
}

const LIGHT_CLAY: Record<ClayTone, THREE.Color> = {
  light: new THREE.Color("#EFEFF2"),
  mid: new THREE.Color("#DCDCE2"),
  deep: new THREE.Color("#C4C4CC"),
};

const OBSIDIAN_CLAY: Record<ClayTone, THREE.Color> = {
  light: new THREE.Color("#25252E"),
  mid: new THREE.Color("#1C1C24"),
  deep: new THREE.Color("#31313D"),
};

const MINIATURE_SILVER_CLAY: Record<ClayTone, THREE.Color> = {
  light: new THREE.Color("#F0F0F5"),
  mid: new THREE.Color("#D6D6E0"),
  deep: new THREE.Color("#B4B4C2"),
};

const AMBER_HERO = new THREE.Color("#D89B00");
const AMBER_BRIGHT = new THREE.Color("#E5A900");
const MINIATURE_ACCENT = new THREE.Color("#E6E6EE");
const OBSIDIAN_MONO_MODULE = new THREE.Color("#2C2C36");
const EMISSIVE_NONE = new THREE.Color("#000000");
const EMISSIVE_HOVER = new THREE.Color("#3D2B00");
const CRIMSON_ALERT = new THREE.Color("#E02424");
const COBALT_ACTIVE = new THREE.Color("#2447FF");

interface ModuleExplodeSpec {
  id: ModuleId;
  /** Exact screen-space outer corners so Act 2 typography stays 100% clear */
  explodePos: [number, number, number];
  explodeRot: [number, number, number];
  /** Act 3 far-right sculptural placement (never touches left monogram or dark copy) */
  act3Pos: [number, number, number];
  /** Act 6 obsidian peripheral constellation (avoids top-right header pills) */
  act6Pos: [number, number, number];
  act6Rot: [number, number, number];
  phase: number;
}

const MODULE_EXPLODE_SPECS: Record<ModuleId, ModuleExplodeSpec> = {
  gateway: {
    id: "gateway",
    explodePos: screenRingToWorld(-8.6, 3.25, 2.5),
    explodeRot: [0.42, -0.7, 0.28],
    act3Pos: screenRingToWorld(-11.4, 3.8, 4.0),
    act6Pos: [-7.2, 2.0, -3.2],
    act6Rot: [0.35, -0.5, 0.2],
    phase: 0.4,
  },
  limiter: {
    id: "limiter",
    explodePos: screenRingToWorld(8.6, 3.15, 2.6),
    explodeRot: [-0.32, 0.55, -0.35],
    act3Pos: screenRingToWorld(9.8, 2.9, 4.4),
    act6Pos: [7.4, -1.6, -3.0],
    act6Rot: [-0.25, 0.4, -0.3],
    phase: 1.8,
  },
  outbox: {
    id: "outbox",
    explodePos: screenRingToWorld(-9.1, -3.95, 3.1),
    explodeRot: [0.48, 0.4, -0.3],
    act3Pos: screenRingToWorld(-11.2, -4.4, 4.2),
    act6Pos: [-6.8, -2.5, -3.6],
    act6Rot: [0.25, 0.35, -0.25],
    phase: 3.1,
  },
  worker: {
    id: "worker",
    explodePos: screenRingToWorld(9.3, -3.9, 3.0),
    explodeRot: [-0.45, -0.65, 0.38],
    act3Pos: screenRingToWorld(10.0, -3.5, 4.5),
    act6Pos: [6.8, -3.1, -3.8],
    act6Rot: [-0.3, -0.45, 0.25],
    phase: 4.5,
  },
};

function SculptedClayProp({
  spec,
  matLight,
  matMid,
  matDeep,
}: {
  spec: StudioPropSpec;
  matLight: THREE.MeshStandardMaterial;
  matMid: THREE.MeshStandardMaterial;
  matDeep: THREE.MeshStandardMaterial;
}) {
  const mat =
    spec.tone === "light" ? matLight : spec.tone === "mid" ? matMid : matDeep;
  const [w, h, d] = spec.size;
  const cs = spec.castShadow ?? true;
  const rs = spec.receiveShadow ?? true;

  switch (spec.kind) {
    case "studio_table":
      return (
        <group>
          <mesh position={[0, h - 0.035, 0]} castShadow={cs} receiveShadow={rs} material={mat}>
            <boxGeometry args={[w, 0.07, d]} />
          </mesh>
          <mesh position={[0, h - 0.11, 0]} castShadow={cs} receiveShadow={rs} material={matMid}>
            <boxGeometry args={[w - 0.16, 0.06, d - 0.22]} />
          </mesh>
          {(
            [
              [-w / 2 + 0.09, (h - 0.07) / 2, -d / 2 + 0.11],
              [w / 2 - 0.09, (h - 0.07) / 2, -d / 2 + 0.11],
              [-w / 2 + 0.09, (h - 0.07) / 2, d / 2 - 0.11],
              [w / 2 - 0.09, (h - 0.07) / 2, d / 2 - 0.11],
            ] as [number, number, number][]
          ).map((p, idx) => (
            <mesh key={idx} position={p} castShadow={cs} receiveShadow={rs} material={matDeep}>
              <cylinderGeometry args={[0.026, 0.02, h - 0.07, 10]} />
            </mesh>
          ))}
        </group>
      );

    case "studio_chair":
      return (
        <group>
          <mesh position={[0, 0.04, 0]} castShadow={cs} receiveShadow={rs} material={matDeep}>
            <cylinderGeometry args={[0.24, 0.27, 0.06, 16]} />
          </mesh>
          <mesh position={[0, 0.24, 0]} castShadow={cs} receiveShadow={rs} material={matDeep}>
            <cylinderGeometry args={[0.035, 0.04, 0.38, 12]} />
          </mesh>
          <mesh position={[0, 0.45, 0]} castShadow={cs} receiveShadow={rs} material={mat}>
            <boxGeometry args={[w * 0.88, 0.08, d * 0.86]} />
          </mesh>
          <mesh position={[0, 0.68, -d * 0.36]} castShadow={cs} receiveShadow={rs} material={mat}>
            <boxGeometry args={[w * 0.84, 0.38, 0.07]} />
          </mesh>
          <mesh position={[-w * 0.42, 0.58, 0.02]} castShadow={cs} receiveShadow={rs} material={matMid}>
            <boxGeometry args={[0.05, 0.18, d * 0.68]} />
          </mesh>
          <mesh position={[w * 0.42, 0.58, 0.02]} castShadow={cs} receiveShadow={rs} material={matMid}>
            <boxGeometry args={[0.05, 0.18, d * 0.68]} />
          </mesh>
        </group>
      );

    case "monitor_unit":
      return (
        <group>
          <mesh position={[0, 0.015, 0]} castShadow={cs} receiveShadow={rs} material={matDeep}>
            <boxGeometry args={[0.18, 0.025, 0.28]} />
          </mesh>
          <mesh position={[-0.04, 0.18, 0]} castShadow={cs} receiveShadow={rs} material={matDeep}>
            <boxGeometry args={[0.04, 0.32, 0.06]} />
          </mesh>
          <mesh position={[0.02, 0.38, 0]} castShadow={cs} receiveShadow={rs} material={matMid}>
            <boxGeometry args={[0.045, 0.44, d]} />
          </mesh>
          <mesh position={[0.046, 0.38, 0]} receiveShadow={rs} material={matDeep}>
            <boxGeometry args={[0.012, 0.38, d - 0.06]} />
          </mesh>
        </group>
      );

    case "desk_lamp":
      return (
        <group>
          <mesh position={[0, 0.03, 0]} castShadow={cs} receiveShadow={rs} material={matDeep}>
            <cylinderGeometry args={[0.12, 0.14, 0.05, 16]} />
          </mesh>
          <mesh position={[-0.04, 0.28, 0]} rotation={[0, 0, 0.24]} castShadow={cs} material={matDeep}>
            <cylinderGeometry args={[0.016, 0.016, 0.48, 8]} />
          </mesh>
          <mesh position={[0.06, 0.54, 0]} rotation={[0, 0, -0.58]} castShadow={cs} material={matDeep}>
            <cylinderGeometry args={[0.015, 0.015, 0.34, 8]} />
          </mesh>
          <mesh position={[0.16, 0.58, 0]} rotation={[0, 0, -0.35]} castShadow={cs} receiveShadow={rs} material={mat}>
            <coneGeometry args={[0.13, 0.18, 16]} />
          </mesh>
        </group>
      );

    case "book_stack":
      return (
        <group>
          <mesh position={[0, 0.04, 0]} castShadow={cs} receiveShadow={rs} material={mat}>
            <boxGeometry args={[w, 0.075, d]} />
          </mesh>
          <mesh position={[0.01, 0.115, -0.01]} rotation={[0, 0.12, 0]} castShadow={cs} receiveShadow={rs} material={matLight}>
            <boxGeometry args={[w * 0.92, 0.07, d * 0.94]} />
          </mesh>
          <mesh position={[-0.015, 0.18, 0.01]} rotation={[0, -0.18, 0]} castShadow={cs} receiveShadow={rs} material={matDeep}>
            <boxGeometry args={[w * 0.84, 0.06, d * 0.86]} />
          </mesh>
        </group>
      );

    case "server_rack":
      return (
        <group>
          <mesh position={[0, h / 2, 0]} castShadow={cs} receiveShadow={rs} material={mat}>
            <boxGeometry args={[w, h, d]} />
          </mesh>
          {[0.32, 0.72, 1.12, 1.52, 1.9].map((slotY, idx) => (
            <mesh key={idx} position={[0, slotY, d / 2 + 0.012]} castShadow={false} receiveShadow={rs} material={matDeep}>
              <boxGeometry args={[w - 0.14, 0.12, 0.03]} />
            </mesh>
          ))}
        </group>
      );

    case "credenza":
      return (
        <group>
          <mesh position={[0, 0.06, 0]} castShadow={cs} receiveShadow={rs} material={matDeep}>
            <boxGeometry args={[w - 0.1, 0.12, d - 0.12]} />
          </mesh>
          <mesh position={[0, 0.48, 0]} castShadow={cs} receiveShadow={rs} material={mat}>
            <boxGeometry args={[w, h - 0.12, d]} />
          </mesh>
          <mesh position={[-w / 2 - 0.01, 0.48, 0]} material={matDeep}>
            <boxGeometry args={[0.02, h - 0.24, 0.03]} />
          </mesh>
        </group>
      );

    case "stool":
      return (
        <group>
          <mesh position={[0, h - 0.04, 0]} castShadow={cs} receiveShadow={rs} material={mat}>
            <cylinderGeometry args={[w * 0.48, w * 0.46, 0.07, 18]} />
          </mesh>
          <mesh position={[0, h * 0.32, 0]} castShadow={cs} material={matDeep}>
            <torusGeometry args={[w * 0.34, 0.016, 8, 20]} />
          </mesh>
          {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((ang, idx) => (
            <mesh
              key={idx}
              position={[Math.cos(ang) * 0.13, (h - 0.06) / 2, Math.sin(ang) * 0.13]}
              rotation={[Math.sin(ang) * 0.08, 0, -Math.cos(ang) * 0.08]}
              castShadow={cs}
              material={matDeep}
            >
              <cylinderGeometry args={[0.018, 0.015, h - 0.06, 8]} />
            </mesh>
          ))}
        </group>
      );

    case "planter":
      return (
        <group>
          <mesh position={[0, 0.24, 0]} castShadow={cs} receiveShadow={rs} material={mat}>
            <cylinderGeometry args={[w * 0.44, w * 0.34, 0.48, 12]} />
          </mesh>
          <mesh position={[0, 0.46, 0]} receiveShadow={rs} material={matDeep}>
            <cylinderGeometry args={[w * 0.39, w * 0.39, 0.03, 12]} />
          </mesh>
          {[
            { pos: [0, 0.72, 0] as [number, number, number], rot: [0.18, 0.2, 0.12] as [number, number, number], s: 0.44 },
            { pos: [0.09, 0.66, 0.07] as [number, number, number], rot: [-0.32, 1.1, 0.24] as [number, number, number], s: 0.36 },
            { pos: [-0.1, 0.64, 0.05] as [number, number, number], rot: [0.28, -1.2, -0.3] as [number, number, number], s: 0.38 },
            { pos: [0.02, 0.62, -0.1] as [number, number, number], rot: [-0.36, 2.3, 0.1] as [number, number, number], s: 0.34 },
          ].map((leaf, idx) => (
            <mesh key={idx} position={leaf.pos} rotation={leaf.rot} castShadow={cs} receiveShadow={rs} material={matLight}>
              <coneGeometry args={[0.11, leaf.s, 6]} />
            </mesh>
          ))}
        </group>
      );

    case "storage_crate":
      return (
        <group>
          <mesh position={[0, h / 2, 0]} castShadow={cs} receiveShadow={rs} material={mat}>
            <boxGeometry args={[w, h, d]} />
          </mesh>
          <mesh position={[0, h + 0.015, 0]} castShadow={cs} receiveShadow={rs} material={matDeep}>
            <boxGeometry args={[w + 0.03, 0.03, d + 0.03]} />
          </mesh>
        </group>
      );

    case "pendant_rail":
      return (
        <group>
          <mesh position={[0, 0, 0]} castShadow={cs} receiveShadow={rs} material={matDeep}>
            <boxGeometry args={[w, h, d]} />
          </mesh>
          <mesh position={[-w * 0.38, 0.45, 0]} material={matDeep}>
            <cylinderGeometry args={[0.01, 0.01, 0.9, 6]} />
          </mesh>
          <mesh position={[w * 0.38, 0.45, 0]} material={matDeep}>
            <cylinderGeometry args={[0.01, 0.01, 0.9, 6]} />
          </mesh>
        </group>
      );

    case "blueprint_frame":
      return (
        <group>
          <mesh castShadow={cs} receiveShadow={rs} material={matDeep}>
            <boxGeometry args={[w, h, d]} />
          </mesh>
          <mesh position={[0.035, 0, 0]} receiveShadow={rs} material={matLight}>
            <boxGeometry args={[0.015, h - 0.14, d - 0.14]} />
          </mesh>
        </group>
      );

    case "mug_prop":
      return (
        <mesh position={[0, h / 2, 0]} castShadow={cs} receiveShadow={rs} material={mat}>
          <cylinderGeometry args={[w * 0.46, w * 0.42, h, 14]} />
        </mesh>
      );

    case "trash_cylinder":
      return (
        <mesh position={[0, h / 2, 0]} castShadow={cs} receiveShadow={rs} material={mat}>
          <cylinderGeometry args={[w * 0.5, w * 0.42, h, 14]} />
        </mesh>
      );

    default:
      return (
        <mesh castShadow={cs} receiveShadow={rs} material={mat}>
          <boxGeometry args={[w, h, d]} />
        </mesh>
      );
  }
}

export function StudioDiorama3D({
  metrics,
  hoveredModule,
  selectedModule,
  choreographyRef,
  onHoverModule,
  onSelectModule,
}: StudioDiorama3DProps) {
  const worldGroupRef = useRef<THREE.Group>(null);
  const propGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const moduleGroupRefs = useRef<Record<ModuleId, THREE.Group | null>>({
    gateway: null,
    limiter: null,
    outbox: null,
    worker: null,
  });

  const tokenColumnRef = useRef<THREE.Mesh>(null);
  const outboxDrawer1Ref = useRef<THREE.Mesh>(null);
  const outboxDrawer2Ref = useRef<THREE.Mesh>(null);
  const outboxDrawer3Ref = useRef<THREE.Mesh>(null);
  const workerRotorRef = useRef<THREE.Group>(null);
  const dlqBeaconMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const materials = useMemo(() => {
    const clayLight = new THREE.MeshStandardMaterial({
      color: LIGHT_CLAY.light.clone(),
      roughness: 0.88,
      metalness: 0.02,
    });
    const clayMid = new THREE.MeshStandardMaterial({
      color: LIGHT_CLAY.mid.clone(),
      roughness: 0.89,
      metalness: 0.02,
    });
    const clayDeep = new THREE.MeshStandardMaterial({
      color: LIGHT_CLAY.deep.clone(),
      roughness: 0.86,
      metalness: 0.04,
    });
    const heroMats: Record<ModuleId, THREE.MeshStandardMaterial> = {
      gateway: new THREE.MeshStandardMaterial({
        color: AMBER_HERO.clone(),
        roughness: 0.44,
        metalness: 0.08,
      }),
      limiter: new THREE.MeshStandardMaterial({
        color: AMBER_HERO.clone(),
        roughness: 0.44,
        metalness: 0.08,
      }),
      outbox: new THREE.MeshStandardMaterial({
        color: AMBER_HERO.clone(),
        roughness: 0.44,
        metalness: 0.08,
      }),
      worker: new THREE.MeshStandardMaterial({
        color: AMBER_HERO.clone(),
        roughness: 0.44,
        metalness: 0.08,
      }),
    };
    const heroBright = new THREE.MeshStandardMaterial({
      color: AMBER_BRIGHT.clone(),
      roughness: 0.36,
      metalness: 0.1,
    });
    const charcoalTrim = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#222228"),
      roughness: 0.56,
      metalness: 0.15,
    });
    const glassHousing = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#FFFFFF"),
      roughness: 0.14,
      metalness: 0,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });

    return {
      clayLight,
      clayMid,
      clayDeep,
      heroMats,
      heroBright,
      charcoalTrim,
      glassHousing,
    };
  }, []);

  useEffect(() => {
    return () => {
      materials.clayLight.dispose();
      materials.clayMid.dispose();
      materials.clayDeep.dispose();
      Object.values(materials.heroMats).forEach((m) => m.dispose());
      materials.heroBright.dispose();
      materials.charcoalTrim.dispose();
      materials.glassHousing.dispose();
    };
  }, [materials]);

  const tmpColor = useMemo(() => new THREE.Color(), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    const ch = choreographyRef.current;

    const explode = smoothstep01(ch.explosion);
    const act3Shift = smoothstep01(ch.act3 / 0.45) * (1 - smoothstep01(ch.act5 / 0.18));
    const act4Clear = smoothstep01(ch.act4 / 0.35) * (1 - smoothstep01(ch.act5 / 0.18));
    const act5In = smoothstep01(ch.act5 / 0.18);
    const act5Settle = smoothstep01((ch.act5 - 0.42) / 0.42);
    const act6In = smoothstep01(ch.act6 / 0.32);

    // 1. Seamless clay & hero material palette interpolation
    const obs = smoothstep01(ch.obsidianBlend);
    const miniSilver = act5In * (1 - act6In);

    const blendTone = (
      targetMat: THREE.MeshStandardMaterial,
      tone: ClayTone
    ) => {
      tmpColor.copy(LIGHT_CLAY[tone]).lerp(OBSIDIAN_CLAY[tone], obs);
      if (miniSilver > 0.001) {
        tmpColor.lerp(MINIATURE_SILVER_CLAY[tone], miniSilver);
      }
      targetMat.color.copy(tmpColor);
    };

    blendTone(materials.clayLight, "light");
    blendTone(materials.clayMid, "mid");
    blendTone(materials.clayDeep, "deep");

    // Hero amber stays vivid in Acts 1-4, turns sleek silver-monochrome in Act 5 miniature,
    // and transforms into moody dark architectural monochrome in Act 6!
    (["gateway", "limiter", "outbox", "worker"] as ModuleId[]).forEach((modId) => {
      const mat = materials.heroMats[modId];
      tmpColor.copy(AMBER_HERO);
      if (miniSilver > 0.001) {
        tmpColor.lerp(MINIATURE_ACCENT, miniSilver * 0.92);
      }
      if (act6In > 0.001) {
        tmpColor.lerp(OBSIDIAN_MONO_MODULE, act6In);
      }
      mat.color.copy(tmpColor);

      const isHovered = hoveredModule === modId && explode < 0.25 && act5In < 0.1;
      const isSelected = selectedModule === modId && explode < 0.25 && act5In < 0.1;
      mat.emissive.lerp(
        isHovered || isSelected ? EMISSIVE_HOVER : EMISSIVE_NONE,
        1 - Math.exp(-dt * 10)
      );
      mat.emissiveIntensity = isHovered ? 0.55 : isSelected ? 0.3 : 0;
    });

    // Sync secondary heroBright trim with Act 5 monochrome miniature & Act 6 obsidian charcoal
    tmpColor.copy(AMBER_BRIGHT);
    if (miniSilver > 0.001) tmpColor.lerp(MINIATURE_ACCENT, miniSilver * 0.9);
    if (act6In > 0.001) tmpColor.lerp(OBSIDIAN_MONO_MODULE, act6In);
    materials.heroBright.color.copy(tmpColor);

    // 2. Master architectural world transform:
    // Act 1 = full studio, Act 5 = smaller tilted miniature positioned in LOWER-MIDDLE
    // so massive white "delivery." headline floats over pure Obsidian ABOVE it!
    if (worldGroupRef.current) {
      const miniScale = lerpNumber(0.4, 0.45, act5Settle);
      const targetScale = lerpNumber(
        1.0,
        lerpNumber(miniScale, 0.9, act6In),
        act5In
      );

      const miniRotX = lerpNumber(0.22, 0.06, act5Settle) * act5In * (1 - act6In);
      const miniRotZ = lerpNumber(-0.16, -0.02, act5Settle) * act5In * (1 - act6In);
      const miniRotY =
        (lerpNumber(-0.34, 0.08, act5Settle) + Math.sin(t * 0.45) * 0.04) *
        act5In *
        (1 - act6In);

      const heroParallaxY = ch.pointerX * 0.04 * (1 - explode);
      const heroParallaxX = -ch.pointerY * 0.024 * (1 - explode);

      // Push miniature cleanly into lower half (-1.18y) so "delivery." sits entirely on pure #0A0A0C above it
      const targetY = lerpNumber(0, -1.18, act5In * (1 - act6In));

      worldGroupRef.current.scale.setScalar(
        lerpNumber(worldGroupRef.current.scale.x, targetScale, 1 - Math.exp(-dt * 9))
      );
      worldGroupRef.current.position.y = lerpNumber(
        worldGroupRef.current.position.y,
        targetY,
        1 - Math.exp(-dt * 9)
      );
      worldGroupRef.current.rotation.x = lerpNumber(
        worldGroupRef.current.rotation.x,
        miniRotX + heroParallaxX,
        1 - Math.exp(-dt * 9)
      );
      worldGroupRef.current.rotation.y = lerpNumber(
        worldGroupRef.current.rotation.y,
        miniRotY + heroParallaxY,
        1 - Math.exp(-dt * 9)
      );
      worldGroupRef.current.rotation.z = lerpNumber(
        worldGroupRef.current.rotation.z,
        miniRotZ,
        1 - Math.exp(-dt * 9)
      );
    }

    const debrisSpread = explode * (1 - act5In);
    // In Act 4, smoothly clear debris completely off-frame so the 2x2 Cobalt cards stay pure & clean
    const act4HideScale = 1 - act4Clear * 0.98;

    // 3. Animate all 56 matte clay architectural objects
    for (let i = 0; i < STUDIO_PROPS.length; i += 1) {
      const grp = propGroupRefs.current[i];
      const spec = STUDIO_PROPS[i]!;
      if (!grp) continue;

      const baseRotX = spec.rot?.[0] ?? 0;
      const baseRotY = spec.rot?.[1] ?? 0;
      const baseRotZ = spec.rot?.[2] ?? 0;

      if ((act6In > 0.65 && !spec.inAct6) || (act4Clear > 0.92 && act5In < 0.02)) {
        grp.visible = false;
        continue;
      }
      grp.visible = true;

      const floatAmp = debrisSpread * 0.18 + act6In * 0.28;
      const bobY = Math.sin(t * 0.68 + spec.phase) * floatAmp;
      const driftX = Math.cos(t * 0.44 + spec.phase) * floatAmp * 0.35;

      // Blend Act 2 peripheral ring -> Act 3 far-edge clearance
      const exX = lerpNumber(spec.explodePos[0], spec.act3Pos[0], act3Shift);
      const exY = lerpNumber(spec.explodePos[1], spec.act3Pos[1], act3Shift);
      const exZ = lerpNumber(spec.explodePos[2], spec.act3Pos[2], act3Shift);

      let px = lerpNumber(spec.pos[0], exX, debrisSpread);
      let py = lerpNumber(spec.pos[1], exY, debrisSpread);
      let pz = lerpNumber(spec.pos[2], exZ, debrisSpread);

      let rx = lerpNumber(baseRotX, baseRotX + spec.explodeRot[0], debrisSpread);
      let ry = lerpNumber(baseRotY, baseRotY + spec.explodeRot[1], debrisSpread);
      let rz = lerpNumber(baseRotZ, baseRotZ + spec.explodeRot[2], debrisSpread);

      if (act6In > 0.001) {
        px = lerpNumber(px, spec.act6Pos[0], act6In);
        py = lerpNumber(py, spec.act6Pos[1], act6In);
        pz = lerpNumber(pz, spec.act6Pos[2], act6In);

        rx = lerpNumber(rx, spec.act6Rot[0] + t * 0.07 * (spec.phase % 2 > 1 ? 1 : -1), act6In);
        ry = lerpNumber(ry, spec.act6Rot[1] + t * 0.09, act6In);
        rz = lerpNumber(rz, spec.act6Rot[2], act6In);
      } else if (debrisSpread > 0.02) {
        rx += Math.sin(t * 0.36 + spec.phase) * 0.12 * debrisSpread;
        ry += Math.cos(t * 0.3 + spec.phase) * 0.14 * debrisSpread;
      }

      grp.position.set(px + driftX, py + bobY, pz);
      grp.rotation.set(rx, ry, rz);

      const act6Scale = !spec.inAct6 && act6In > 0.01 ? 1 - act6In : 1;
      grp.scale.setScalar(Math.max(0.001, act6Scale * act4HideScale));
    }

    // 4. Animate the 4 Signature Mustard Amber Hero Backend Modules
    (["gateway", "limiter", "outbox", "worker"] as ModuleId[]).forEach((modId) => {
      const grp = moduleGroupRefs.current[modId];
      if (!grp) return;

      if (act4Clear > 0.92 && act5In < 0.02) {
        grp.visible = false;
        return;
      }
      grp.visible = true;

      const base = MODULE_METADATA[modId].assembledPos;
      const spec = MODULE_EXPLODE_SPECS[modId];
      const hoverLift =
        hoveredModule === modId && debrisSpread < 0.2 && act5In < 0.1 ? 0.08 : 0;

      const exX = lerpNumber(spec.explodePos[0], spec.act3Pos[0], act3Shift);
      const exY = lerpNumber(spec.explodePos[1], spec.act3Pos[1], act3Shift);
      const exZ = lerpNumber(spec.explodePos[2], spec.act3Pos[2], act3Shift);

      let px = lerpNumber(base[0], exX, debrisSpread);
      let py = lerpNumber(base[1] + hoverLift, exY, debrisSpread);
      let pz = lerpNumber(base[2], exZ, debrisSpread);

      let rx = lerpNumber(0, spec.explodeRot[0], debrisSpread);
      let ry = lerpNumber(0, spec.explodeRot[1], debrisSpread);
      let rz = lerpNumber(0, spec.explodeRot[2], debrisSpread);

      const floatAmp = debrisSpread * 0.16 + act6In * 0.25;
      py += Math.sin(t * 0.78 + spec.phase) * floatAmp;

      if (act6In > 0.001) {
        px = lerpNumber(px, spec.act6Pos[0], act6In);
        py = lerpNumber(py, spec.act6Pos[1] + Math.sin(t * 0.65 + spec.phase) * 0.22, act6In);
        pz = lerpNumber(pz, spec.act6Pos[2], act6In);
        rx = lerpNumber(rx, spec.act6Rot[0], act6In);
        ry = lerpNumber(ry, spec.act6Rot[1] + t * 0.1, act6In);
        rz = lerpNumber(rz, spec.act6Rot[2], act6In);
      }

      grp.position.set(px, py, pz);
      grp.rotation.set(rx, ry, rz);
      grp.scale.setScalar(Math.max(0.001, act4HideScale));
    });

    // 5. Real backend-driven sub-animations inside the 4 Amber Structures
    const tokenRatio = metrics
      ? Math.max(0.06, Math.min(1, metrics.bucket.tokens / Math.max(1, metrics.bucket.capacity)))
      : 1;
    if (tokenColumnRef.current) {
      tokenColumnRef.current.scale.y = lerpNumber(
        tokenColumnRef.current.scale.y,
        tokenRatio,
        1 - Math.exp(-dt * 8)
      );
      tokenColumnRef.current.position.y = 0.24 + tokenColumnRef.current.scale.y * 0.62;
    }

    const activeQueue = (metrics?.queue.pending ?? 0) + (metrics?.queue.retrying ?? 0);
    const draw1 = activeQueue > 0 ? 0.22 : 0.02;
    const draw2 = activeQueue > 2 ? 0.26 : activeQueue > 0 ? 0.1 : 0.02;
    const draw3 = activeQueue > 5 ? 0.28 : 0.02;
    if (outboxDrawer1Ref.current) {
      outboxDrawer1Ref.current.position.z = lerpNumber(
        outboxDrawer1Ref.current.position.z,
        0.52 + draw1,
        1 - Math.exp(-dt * 6)
      );
    }
    if (outboxDrawer2Ref.current) {
      outboxDrawer2Ref.current.position.z = lerpNumber(
        outboxDrawer2Ref.current.position.z,
        0.52 + draw2,
        1 - Math.exp(-dt * 6)
      );
    }
    if (outboxDrawer3Ref.current) {
      outboxDrawer3Ref.current.position.z = lerpNumber(
        outboxDrawer3Ref.current.position.z,
        0.52 + draw3,
        1 - Math.exp(-dt * 6)
      );
    }

    if (workerRotorRef.current) {
      const spinSpeed = metrics?.chaosMode ? 0.45 : activeQueue > 0 ? 3.8 : 1.05;
      workerRotorRef.current.rotation.z -= dt * spinSpeed;
    }

    if (dlqBeaconMatRef.current) {
      const isAlert = Boolean(metrics?.chaosMode) || (metrics?.queue.deadLetter ?? 0) > 0;
      dlqBeaconMatRef.current.color.lerp(
        isAlert ? CRIMSON_ALERT : COBALT_ACTIVE,
        1 - Math.exp(-dt * 8)
      );
      dlqBeaconMatRef.current.emissive.copy(dlqBeaconMatRef.current.color);
      dlqBeaconMatRef.current.emissiveIntensity = isAlert
        ? 0.7 + Math.sin(t * 6) * 0.35
        : 0.38;
    }
  });

  const makePointerHandlers = (id: ModuleId) => ({
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      if (choreographyRef.current.explosion > 0.25 || choreographyRef.current.act5 > 0.1) return;
      e.stopPropagation();
      document.body.style.cursor = "pointer";
      onHoverModule(id, e.clientX, e.clientY);
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (choreographyRef.current.explosion > 0.25 || choreographyRef.current.act5 > 0.1) return;
      e.stopPropagation();
      onHoverModule(id, e.clientX, e.clientY);
    },
    onPointerOut: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      document.body.style.cursor = "auto";
      onHoverModule(null);
    },
    onClick: (e: ThreeEvent<MouseEvent>) => {
      if (choreographyRef.current.explosion > 0.25 || choreographyRef.current.act5 > 0.1) return;
      e.stopPropagation();
      onSelectModule(id);
    },
  });

  return (
    <group ref={worldGroupRef}>
      {STUDIO_PROPS.map((spec, idx) => (
        <group
          key={spec.id}
          ref={(el) => {
            propGroupRefs.current[idx] = el;
          }}
          position={spec.pos}
          rotation={spec.rot ?? [0, 0, 0]}
        >
          <SculptedClayProp
            spec={spec}
            matLight={materials.clayLight}
            matMid={materials.clayMid}
            matDeep={materials.clayDeep}
          />
        </group>
      ))}

      {/* 01 · API GATEWAY DESK */}
      <group
        ref={(el) => {
          moduleGroupRefs.current.gateway = el;
        }}
        position={MODULE_METADATA.gateway.assembledPos}
        {...makePointerHandlers("gateway")}
      >
        <mesh position={[0, 0.08, 0]} castShadow receiveShadow material={materials.charcoalTrim}>
          <boxGeometry args={[1.52, 0.16, 1.02]} />
        </mesh>
        <mesh position={[0, 0.48, 0]} castShadow receiveShadow material={materials.heroMats.gateway}>
          <boxGeometry args={[1.44, 0.64, 0.94]} />
        </mesh>
        <mesh position={[0, 0.92, -0.14]} rotation={[0.24, 0, 0]} castShadow receiveShadow material={materials.heroMats.gateway}>
          <boxGeometry args={[1.32, 0.26, 0.56]} />
        </mesh>
        <mesh position={[-0.64, 0.62, 0.18]} castShadow receiveShadow material={materials.heroBright}>
          <boxGeometry args={[0.22, 0.72, 0.48]} />
        </mesh>
        <mesh position={[0.08, 0.64, 0.48]} material={materials.charcoalTrim}>
          <boxGeometry args={[0.92, 0.12, 0.04]} />
        </mesh>
        <mesh position={[0.08, 0.64, 0.505]}>
          <boxGeometry args={[0.62, 0.032, 0.015]} />
          <meshStandardMaterial color="#2447FF" emissive="#2447FF" emissiveIntensity={0.45} />
        </mesh>
      </group>

      {/* 02 · TOKEN BUCKET TOWER */}
      <group
        ref={(el) => {
          moduleGroupRefs.current.limiter = el;
        }}
        position={MODULE_METADATA.limiter.assembledPos}
        {...makePointerHandlers("limiter")}
      >
        <mesh position={[0, 0.12, 0]} castShadow receiveShadow material={materials.charcoalTrim}>
          <cylinderGeometry args={[0.62, 0.68, 0.24, 24]} />
        </mesh>
        <mesh position={[0, 0.28, 0]} castShadow receiveShadow material={materials.heroMats.limiter}>
          <cylinderGeometry args={[0.54, 0.58, 0.14, 24]} />
        </mesh>
        <mesh position={[0, 0.96, 0]} material={materials.glassHousing}>
          <cylinderGeometry args={[0.46, 0.46, 1.24, 24]} />
        </mesh>
        <mesh ref={tokenColumnRef} position={[0, 0.86, 0]} castShadow receiveShadow material={materials.heroBright}>
          <cylinderGeometry args={[0.37, 0.37, 1.24, 24]} />
        </mesh>
        {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((ang, idx) => (
          <mesh key={idx} position={[Math.cos(ang) * 0.49, 0.96, Math.sin(ang) * 0.49]} castShadow receiveShadow material={materials.heroMats.limiter}>
            <boxGeometry args={[0.075, 1.32, 0.075]} />
          </mesh>
        ))}
        <mesh position={[0, 1.64, 0]} castShadow receiveShadow material={materials.heroMats.limiter}>
          <cylinderGeometry args={[0.56, 0.52, 0.14, 24]} />
        </mesh>
        <mesh position={[0, 1.74, 0]} castShadow material={materials.charcoalTrim}>
          <cylinderGeometry args={[0.32, 0.36, 0.07, 20]} />
        </mesh>
      </group>

      {/* 03 · POSTGRESQL & OUTBOX VAULT */}
      <group
        ref={(el) => {
          moduleGroupRefs.current.outbox = el;
        }}
        position={MODULE_METADATA.outbox.assembledPos}
        {...makePointerHandlers("outbox")}
      >
        <mesh position={[0, 0.09, 0]} castShadow receiveShadow material={materials.charcoalTrim}>
          <boxGeometry args={[1.92, 0.18, 1.12]} />
        </mesh>
        <mesh position={[0, 0.76, 0]} castShadow receiveShadow material={materials.heroMats.outbox}>
          <boxGeometry args={[1.82, 1.16, 1.02]} />
        </mesh>
        <mesh position={[-0.44, 1.48, -0.06]} castShadow receiveShadow material={materials.heroMats.outbox}>
          <cylinderGeometry args={[0.38, 0.38, 0.24, 24]} />
        </mesh>
        <mesh position={[0.44, 1.54, -0.06]} castShadow receiveShadow material={materials.heroBright}>
          <cylinderGeometry args={[0.38, 0.38, 0.36, 24]} />
        </mesh>
        <mesh ref={outboxDrawer1Ref} position={[0, 1.06, 0.54]} castShadow receiveShadow material={materials.heroBright}>
          <boxGeometry args={[1.56, 0.24, 0.16]} />
        </mesh>
        <mesh ref={outboxDrawer2Ref} position={[0, 0.74, 0.54]} castShadow receiveShadow material={materials.heroBright}>
          <boxGeometry args={[1.56, 0.24, 0.16]} />
        </mesh>
        <mesh ref={outboxDrawer3Ref} position={[0, 0.42, 0.54]} castShadow receiveShadow material={materials.heroBright}>
          <boxGeometry args={[1.56, 0.24, 0.16]} />
        </mesh>
      </group>

      {/* 04 · WEBHOOK WORKER & DLQ STATION */}
      <group
        ref={(el) => {
          moduleGroupRefs.current.worker = el;
        }}
        position={MODULE_METADATA.worker.assembledPos}
        {...makePointerHandlers("worker")}
      >
        <mesh position={[0, 0.08, 0]} castShadow receiveShadow material={materials.charcoalTrim}>
          <boxGeometry args={[1.52, 0.16, 1.12]} />
        </mesh>
        <mesh position={[-0.28, 0.72, 0]} castShadow receiveShadow material={materials.heroMats.worker}>
          <boxGeometry args={[0.82, 1.12, 0.92]} />
        </mesh>
        <group ref={workerRotorRef} position={[-0.28, 0.88, 0.5]}>
          <mesh castShadow material={materials.charcoalTrim}>
            <torusGeometry args={[0.25, 0.045, 10, 24]} />
          </mesh>
          <mesh castShadow material={materials.heroBright}>
            <boxGeometry args={[0.48, 0.055, 0.055]} />
          </mesh>
          <mesh castShadow material={materials.heroBright}>
            <boxGeometry args={[0.055, 0.48, 0.055]} />
          </mesh>
        </group>
        <mesh position={[0.44, 0.62, 0]} castShadow receiveShadow material={materials.heroBright}>
          <boxGeometry args={[0.5, 0.92, 0.82]} />
        </mesh>
        <mesh position={[0.08, 1.48, 0]} castShadow receiveShadow material={materials.charcoalTrim}>
          <boxGeometry args={[1.38, 0.08, 0.14]} />
        </mesh>
        <mesh position={[-0.56, 1.32, 0]} castShadow material={materials.charcoalTrim}>
          <boxGeometry args={[0.08, 0.32, 0.14]} />
        </mesh>
        <mesh position={[0.66, 1.24, 0]} castShadow material={materials.charcoalTrim}>
          <boxGeometry args={[0.08, 0.56, 0.14]} />
        </mesh>
        <mesh position={[0.44, 1.16, 0.24]} castShadow>
          <cylinderGeometry args={[0.11, 0.11, 0.14, 18]} />
          <meshStandardMaterial
            ref={dlqBeaconMatRef}
            color="#2447FF"
            emissive="#2447FF"
            emissiveIntensity={0.4}
            roughness={0.28}
          />
        </mesh>
      </group>
    </group>
  );
}
