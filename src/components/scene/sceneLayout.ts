import type { ModuleId } from "@/lib/types";

export type StudioTheme = "light" | "obsidian";

export type PacketTone = "healthy" | "warning" | "error";

export interface VisualPacket {
  id: string;
  from: ModuleId;
  to: ModuleId;
  tone: PacketTone;
  createdAtMs: number;
  durationMs: number;
  bounceBack?: boolean;
}

export interface ModuleMetadata {
  id: ModuleId;
  index: string;
  shortLabel: string;
  title: string;
  layerName: string;
  subtitle: string;
  assembledPos: [number, number, number];
  explodedPos: [number, number, number];
  sqlTechnique: string;
}

export const MODULE_METADATA: Record<ModuleId, ModuleMetadata> = {
  gateway: {
    id: "gateway",
    index: "01",
    shortLabel: "GATEWAY",
    title: "API Gateway Console",
    layerName: "Layer 01 / Edge Ingress",
    subtitle: "Validates Idempotency-Key headers, JSON schemas via Zod, and canonical SHA-256 request hashes.",
    assembledPos: [-2.35, 0, 1.75],
    explodedPos: [-1.15, 2.55, 0.5],
    sqlTechnique: "Zod Schema + Canonical SHA-256 Hash",
  },
  limiter: {
    id: "limiter",
    index: "02",
    shortLabel: "TOKEN BUCKET",
    title: "Token Bucket Limiter",
    layerName: "Layer 02 / Flow Control",
    subtitle: "Atomic PostgreSQL token refill and decrement via SELECT ... FOR UPDATE returning X-RateLimit-* and 429 Retry-After.",
    assembledPos: [2.25, 0, 1.65],
    explodedPos: [1.15, 0.95, 0.35],
    sqlTechnique: "SELECT ... FROM rate_limit_buckets FOR UPDATE",
  },
  outbox: {
    id: "outbox",
    index: "03",
    shortLabel: "OUTBOX VAULT",
    title: "PostgreSQL + Outbox",
    layerName: "Layer 03 / ACID Persistence",
    subtitle: "Single ACID transaction guarded by pg_advisory_xact_lock writing transaction + outbox_events together with zero dual-write drift.",
    assembledPos: [-2.05, 0, -1.75],
    explodedPos: [-1.1, -0.75, -0.35],
    sqlTechnique: "pg_advisory_xact_lock + ACID Tx + Outbox",
  },
  worker: {
    id: "worker",
    index: "04",
    shortLabel: "WORKER & DLQ",
    title: "Webhook Worker & DLQ",
    layerName: "Layer 04 / Async Relay",
    subtitle: "Claims due events via FOR UPDATE SKIP LOCKED, signs with HMAC-SHA256, applies exponential backoff + jitter, and isolates DLQ.",
    assembledPos: [2.15, 0, -1.75],
    explodedPos: [1.15, -2.35, -0.5],
    sqlTechnique: "FOR UPDATE SKIP LOCKED + HMAC-SHA256 + DLQ",
  },
};

export const ORDERED_MODULES: ModuleMetadata[] = [
  MODULE_METADATA.gateway,
  MODULE_METADATA.limiter,
  MODULE_METADATA.outbox,
  MODULE_METADATA.worker,
];

export function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Computes the live world-space anchor of each backend module across
 * explodeProgress ∈ [0, 1] so meshes, conduits, and particles stay aligned.
 */
export function getModuleWorldPosition(
  moduleId: ModuleId,
  explodeProgress: number
): [number, number, number] {
  const meta = MODULE_METADATA[moduleId];
  const e = smoothstep01(explodeProgress);
  return [
    lerpNumber(meta.assembledPos[0], meta.explodedPos[0], e),
    lerpNumber(meta.assembledPos[1], meta.explodedPos[1], e),
    lerpNumber(meta.assembledPos[2], meta.explodedPos[2], e),
  ];
}

export const PACKET_HEX: Record<PacketTone, string> = {
  healthy: "#2563EB",
  warning: "#F59E0B",
  error: "#DC2626",
};
