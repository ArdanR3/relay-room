import { mulberry32 } from "./scrollChoreography";

export type ClayTone = "light" | "mid" | "deep";

export type PropGeometryKind =
  | "floor_slab"
  | "plinth_base"
  | "rug_mat"
  | "wall_slab"
  | "louver_slat"
  | "partition_fin"
  | "coping_beam"
  | "studio_table"
  | "studio_chair"
  | "monitor_unit"
  | "desk_lamp"
  | "book_stack"
  | "server_rack"
  | "credenza"
  | "storage_crate"
  | "stool"
  | "planter"
  | "cable_tray"
  | "wall_shelf"
  | "vent_box"
  | "pendant_rail"
  | "blueprint_frame"
  | "mug_prop"
  | "keyboard_slab"
  | "trash_cylinder"
  | "ceiling_baffle"
  | "side_pedestal";

export interface StudioPropSpec {
  id: string;
  kind: PropGeometryKind;
  pos: [number, number, number];
  rot?: [number, number, number];
  size: [number, number, number];
  tone: ClayTone;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Outward screen-space perimeter halo position for Act 2 (center text 100% clear) */
  explodePos: [number, number, number];
  explodeRot: [number, number, number];
  /** Act 3 right-perimeter gentle float (keeps left monogram & body copy 100% unobstructed) */
  act3Pos: [number, number, number];
  /** Calm zero-gravity Obsidian constellation position for Act 6 */
  act6Pos: [number, number, number];
  act6Rot: [number, number, number];
  phase: number;
  inAct6: boolean;
}

const rng = mulberry32(20260419);

/**
 * Projects a screen-space peripheral ellipse (u = horizontal right, v = vertical up,
 * w = depth away from camera along view ray) into world coordinates for the isometric
 * camera located in the (+X, +Y, +Z) octant.
 * Guarantees ZERO 3D objects sit inside the central headline safe zone!
 */
export function screenRingToWorld(
  u: number,
  v: number,
  depthBehind = 1.6
): [number, number, number] {
  // For camera at (+12, +6, +12) looking at origin:
  // screenRight = (+0.7071, 0, -0.7071), awayFromCam = (-0.7071, 0, -0.7071)
  const s = Math.SQRT1_2;
  const x = u * s - depthBehind * s;
  const z = -u * s - depthBehind * s;
  const y = v + 0.55;
  return [x, y, z];
}

let ringSlot = 0;

function makeChoreographyPositions(): {
  explodePos: [number, number, number];
  explodeRot: [number, number, number];
  act3Pos: [number, number, number];
  act6Pos: [number, number, number];
  act6Rot: [number, number, number];
  phase: number;
} {
  const idx = ringSlot++;
  // Evenly distribute around an outer elliptical halo with guaranteed wide center hole:
  // horizontal semi-axis >= 6.4, vertical semi-axis >= 4.0
  const theta = (idx / 56) * Math.PI * 2 + (rng() - 0.5) * 0.22;
  const rx = 7.6 + rng() * 3.1;
  const ry = 4.45 + rng() * 2.1;
  const u = Math.cos(theta) * rx;
  const v = Math.sin(theta) * ry;
  const depth = 1.6 + rng() * 3.8;

  const explodePos = screenRingToWorld(u, v, depth);

  // Act 3 pushes debris gently to the far outer right/top corners so the left monogram
  // and dark editorial paragraph remain 100% crisp and legible on #F4F4F6
  const u3 = (u >= 0 ? 7.6 : -9.8) + (rng() - 0.5) * 1.8;
  const v3 = v * 1.15 + (rng() - 0.5) * 1.2;
  const act3Pos = screenRingToWorld(u3, v3, depth + 2.4);

  // Act 6 camera sits straight on Z = +13.8 looking toward -Z (x = right, y = up).
  // Keep central headline ("Let's stress the system.") and top-right header pills unobstructed.
  const theta6 = (idx / 56) * Math.PI * 2 + rng() * 0.35;
  let a6x = Math.cos(theta6) * (6.2 + rng() * 3.4);
  let a6y = Math.sin(theta6) * (3.6 + rng() * 2.0);
  // Clear top-right header pills zone (x > 3.5 && y > 2.4)
  if (a6x > 3.2 && a6y > 2.2) {
    a6y = -Math.abs(a6y) - 0.4;
  }
  const a6z = -2.2 - rng() * 4.5;

  return {
    explodePos,
    explodeRot: [(rng() - 0.5) * 2.2, (rng() - 0.5) * 2.6, (rng() - 0.5) * 2.0],
    act3Pos,
    act6Pos: [a6x, a6y, a6z],
    act6Rot: [(rng() - 0.5) * 1.6, (rng() - 0.5) * 1.9, (rng() - 0.5) * 1.5],
    phase: rng() * Math.PI * 2,
  };
}

function prop(
  id: string,
  kind: PropGeometryKind,
  pos: [number, number, number],
  size: [number, number, number],
  tone: ClayTone,
  options?: {
    rot?: [number, number, number];
    castShadow?: boolean;
    receiveShadow?: boolean;
    inAct6?: boolean;
  }
): StudioPropSpec {
  const dynamics = makeChoreographyPositions();
  return {
    id,
    kind,
    pos,
    rot: options?.rot,
    size,
    tone,
    castShadow: options?.castShadow ?? true,
    receiveShadow: options?.receiveShadow ?? true,
    inAct6: options?.inAct6 ?? true,
    ...dynamics,
  };
}

/**
 * 56 sculpted matte architectural clay objects forming the cutaway studio room.
 * Combined with the 4 Mustard Amber backend hero installations, the scene holds 60 assemblies.
 */
export const STUDIO_PROPS: StudioPropSpec[] = [
  // --- Architectural Floor Plinth & Panel Slabs (6) ---
  prop("plinth-main", "plinth_base", [0, -0.34, 0], [8.2, 0.28, 7.6], "deep", { inAct6: false }),
  prop("floor-nw", "floor_slab", [-2.02, -0.1, -1.87], [3.94, 0.2, 3.64], "light", { castShadow: false, inAct6: false }),
  prop("floor-ne", "floor_slab", [2.02, -0.1, -1.87], [3.94, 0.2, 3.64], "light", { castShadow: false, inAct6: false }),
  prop("floor-sw", "floor_slab", [-2.02, -0.1, 1.87], [3.94, 0.2, 3.64], "light", { castShadow: false, inAct6: false }),
  prop("floor-se", "floor_slab", [2.02, -0.1, 1.87], [3.94, 0.2, 3.64], "light", { castShadow: false, inAct6: false }),
  prop("studio-rug", "rug_mat", [-0.15, 0.014, 0.55], [4.5, 0.025, 3.3], "mid", { castShadow: false, inAct6: false }),

  // --- Back-Left Cutaway Wall with Deep Louvered Window Opening (12) ---
  prop("wall-back-left", "wall_slab", [-2.95, 1.65, -3.72], [2.1, 3.3, 0.24], "light", { inAct6: true }),
  prop("wall-back-right", "wall_slab", [2.85, 1.65, -3.72], [2.3, 3.3, 0.24], "light", { inAct6: false }),
  prop("wall-back-sill", "wall_slab", [-0.1, 0.45, -3.72], [3.65, 0.9, 0.24], "mid", { inAct6: false }),
  prop("wall-back-lintel", "wall_slab", [-0.1, 3.05, -3.72], [3.65, 0.5, 0.24], "light", { inAct6: true }),
  prop("louver-1", "louver_slat", [-0.1, 1.08, -3.7], [3.52, 0.045, 0.26], "mid", { rot: [0.42, 0, 0], inAct6: true }),
  prop("louver-2", "louver_slat", [-0.1, 1.34, -3.7], [3.52, 0.045, 0.26], "mid", { rot: [0.42, 0, 0], inAct6: false }),
  prop("louver-3", "louver_slat", [-0.1, 1.6, -3.7], [3.52, 0.045, 0.26], "mid", { rot: [0.42, 0, 0], inAct6: true }),
  prop("louver-4", "louver_slat", [-0.1, 1.86, -3.7], [3.52, 0.045, 0.26], "mid", { rot: [0.42, 0, 0], inAct6: false }),
  prop("louver-5", "louver_slat", [-0.1, 2.12, -3.7], [3.52, 0.045, 0.26], "mid", { rot: [0.42, 0, 0], inAct6: true }),
  prop("louver-6", "louver_slat", [-0.1, 2.38, -3.7], [3.52, 0.045, 0.26], "mid", { rot: [0.42, 0, 0], inAct6: false }),
  prop("louver-7", "louver_slat", [-0.1, 2.64, -3.7], [3.52, 0.045, 0.26], "mid", { rot: [0.42, 0, 0], inAct6: true }),
  prop("coping-back", "coping_beam", [0, 3.36, -3.72], [8.2, 0.12, 0.3], "deep", { inAct6: true }),

  // --- Side-Left Cutaway Wall, Coping, Floating Shelf & Acoustic Fins (10) ---
  prop("wall-side-main", "wall_slab", [-4.02, 1.65, -0.02], [0.24, 3.3, 7.56], "light", { inAct6: false }),
  prop("coping-side", "coping_beam", [-4.02, 3.36, -0.02], [0.3, 0.12, 7.64], "deep", { inAct6: false }),
  prop("wall-shelf-upper", "wall_shelf", [-3.68, 2.08, 0.55], [0.42, 0.07, 2.35], "mid", { inAct6: true }),
  prop("blueprint-frame", "blueprint_frame", [-3.86, 1.92, -1.75], [0.06, 1.25, 1.55], "mid", { inAct6: true }),
  prop("fin-1", "partition_fin", [1.05, 1.32, -2.55], [0.08, 2.64, 0.24], "mid", { inAct6: true }),
  prop("fin-2", "partition_fin", [1.05, 1.32, -2.12], [0.08, 2.64, 0.24], "mid", { inAct6: false }),
  prop("fin-3", "partition_fin", [1.05, 1.32, -1.69], [0.08, 2.64, 0.24], "mid", { inAct6: true }),
  prop("fin-4", "partition_fin", [1.05, 1.32, -1.26], [0.08, 2.64, 0.24], "mid", { inAct6: false }),
  prop("fin-5", "partition_fin", [1.05, 1.32, -0.83], [0.08, 2.64, 0.24], "mid", { inAct6: true }),
  prop("vent-box-wall", "vent_box", [2.65, 2.52, -3.52], [0.92, 0.42, 0.16], "deep", { inAct6: true }),

  // --- Studio Drafting Workstation & Desk Props (11) ---
  prop("drafting-table", "studio_table", [-2.95, 0, -0.35], [1.22, 0.78, 2.55], "light", { inAct6: true }),
  prop("chair-primary", "studio_chair", [-1.92, 0, -0.35], [0.62, 0.88, 0.62], "mid", { rot: [0, -Math.PI * 0.45, 0], inAct6: true }),
  prop("chair-secondary", "studio_chair", [-2.95, 0, 2.65], [0.58, 0.84, 0.58], "mid", { rot: [0, 0.45, 0], inAct6: true }),
  prop("monitor-left", "monitor_unit", [-3.18, 0.78, -0.82], [0.24, 0.58, 0.82], "deep", { rot: [0, 0.16, 0], inAct6: true }),
  prop("monitor-right", "monitor_unit", [-3.18, 0.78, 0.08], [0.24, 0.58, 0.82], "deep", { rot: [0, -0.14, 0], inAct6: true }),
  prop("desk-lamp", "desk_lamp", [-3.22, 0.78, 0.68], [0.34, 0.72, 0.34], "mid", { rot: [0, 0.65, 0], inAct6: true }),
  prop("keyboard-slab", "keyboard_slab", [-2.68, 0.79, -0.38], [0.22, 0.035, 0.62], "deep", { inAct6: true }),
  prop("mug-desk", "mug_prop", [-2.62, 0.78, 0.45], [0.12, 0.14, 0.12], "light", { inAct6: true }),
  prop("books-desk", "book_stack", [-3.18, 0.78, -1.35], [0.38, 0.24, 0.28], "mid", { rot: [0, 0.28, 0], inAct6: true }),
  prop("books-shelf-1", "book_stack", [-3.68, 2.12, 0.12], [0.32, 0.28, 0.34], "deep", { rot: [0, -0.12, 0], inAct6: true }),
  prop("books-shelf-2", "book_stack", [-3.68, 2.12, 1.12], [0.3, 0.22, 0.32], "light", { rot: [0, 0.2, 0], inAct6: true }),

  // --- Rear Server Racks, Storage, Planters & Studio Details (17) ---
  prop("rack-rear-1", "server_rack", [2.12, 0, -2.72], [0.88, 2.22, 0.78], "mid", { inAct6: true }),
  prop("rack-rear-2", "server_rack", [3.16, 0, -2.72], [0.88, 2.22, 0.78], "mid", { inAct6: true }),
  prop("credenza-right", "credenza", [3.22, 0, -1.08], [0.84, 0.86, 1.72], "light", { inAct6: true }),
  prop("crate-1", "storage_crate", [3.28, 0, 1.88], [0.68, 0.44, 0.56], "mid", { rot: [0, -0.22, 0], inAct6: true }),
  prop("crate-2", "storage_crate", [3.24, 0.44, 1.86], [0.58, 0.36, 0.48], "deep", { rot: [0, 0.18, 0], inAct6: true }),
  prop("crate-3", "storage_crate", [-3.35, 0, 1.62], [0.62, 0.42, 0.54], "mid", { rot: [0, 0.1, 0], inAct6: true }),
  prop("stool-1", "stool", [1.22, 0, 2.48], [0.44, 0.58, 0.44], "light", { inAct6: true }),
  prop("stool-2", "stool", [-0.88, 0, 2.62], [0.44, 0.58, 0.44], "mid", { inAct6: true }),
  prop("planter-back-left", "planter", [-3.25, 0, -2.85], [0.62, 1.18, 0.62], "mid", { inAct6: true }),
  prop("planter-front-right", "planter", [3.38, 0, 2.86], [0.54, 0.96, 0.54], "light", { inAct6: true }),
  prop("side-pedestal", "side_pedestal", [3.26, 0.86, -1.22], [0.42, 0.38, 0.42], "deep", { inAct6: true }),
  prop("trash-bin", "trash_cylinder", [-2.22, 0, -1.62], [0.3, 0.38, 0.3], "deep", { inAct6: true }),
  prop("cable-tray-1", "cable_tray", [-0.85, 0.025, 1.72], [1.95, 0.04, 0.24], "deep", { castShadow: false, inAct6: false }),
  prop("cable-tray-2", "cable_tray", [-0.35, 0.025, 0.05], [0.24, 0.04, 2.65], "deep", { castShadow: false, rot: [0, 0.34, 0], inAct6: false }),
  prop("cable-tray-3", "cable_tray", [0.85, 0.025, -0.58], [2.45, 0.04, 0.24], "deep", { castShadow: false, rot: [0, -0.56, 0], inAct6: false }),
  prop("pendant-rail", "pendant_rail", [-0.35, 3.12, 0.15], [3.6, 0.1, 0.18], "deep", { inAct6: true }),
  prop("ceiling-baffle-1", "ceiling_baffle", [-1.25, 3.22, -1.45], [2.2, 0.18, 0.09], "mid", { inAct6: true }),
  prop("ceiling-baffle-2", "ceiling_baffle", [1.45, 3.22, -1.45], [2.2, 0.18, 0.09], "mid", { inAct6: true }),
];
