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
  sqlTechnique: string;
  sqlPreview: string;
  assembledPos: [number, number, number];
}

export const MODULE_METADATA: Record<ModuleId, ModuleMetadata> = {
  gateway: {
    id: "gateway",
    index: "01",
    shortLabel: "API GATEWAY",
    title: "API Gateway Desk",
    layerName: "01 / INGRESS & IDEMPOTENCY",
    subtitle:
      "Validates Idempotency-Key headers, Zod payloads, and deterministic canonical SHA-256 body hashes before database entry.",
    sqlTechnique: "Zod Validation + Canonical SHA-256 Digest",
    sqlPreview: `const hash = sha256(canonicalJson(payload));
// Reuses stored response on identical replay
// Rejects with 409 Conflict on payload drift`,
    assembledPos: [-2.05, 0, 1.55],
  },
  limiter: {
    id: "limiter",
    index: "02",
    shortLabel: "TOKEN BUCKET",
    title: "Token Bucket Tower",
    layerName: "02 / ATOMIC TOKEN BUCKET",
    subtitle:
      "Computes elapsed refill and decrements capacity inside a row-locked PostgreSQL transaction with zero distributed race drift.",
    sqlTechnique: "SELECT ... FROM rate_limit_buckets FOR UPDATE",
    sqlPreview: `BEGIN;
SELECT tokens, last_refill_at
FROM rate_limit_buckets
WHERE bucket_key = $1 FOR UPDATE;
UPDATE rate_limit_buckets SET tokens = $2 WHERE bucket_key = $1;
COMMIT;`,
    assembledPos: [0.35, 0, 1.85],
  },
  outbox: {
    id: "outbox",
    index: "03",
    shortLabel: "OUTBOX VAULT",
    title: "PostgreSQL & Outbox Vault",
    layerName: "03 / TRANSACTIONAL OUTBOX",
    subtitle:
      "Guards concurrent duplicate keys with pg_advisory_xact_lock and commits transactions plus outbox_events atomically.",
    sqlTechnique: "pg_advisory_xact_lock + Single ACID Commit",
    sqlPreview: `BEGIN;
SELECT pg_advisory_xact_lock(hashtext($idempotency_key));
INSERT INTO transactions (...) VALUES (...);
INSERT INTO outbox_events (status, payload) VALUES ('PENDING', $body);
COMMIT;`,
    assembledPos: [-0.95, 0, -1.65],
  },
  worker: {
    id: "worker",
    index: "04",
    shortLabel: "WORKER & DLQ",
    title: "Webhook Worker & DLQ Station",
    layerName: "04 / HMAC WORKER & DLQ",
    subtitle:
      "Claims due outbox rows via FOR UPDATE SKIP LOCKED, signs HMAC-SHA256 payloads, backs off on 503, and isolates exhausted jobs in DLQ.",
    sqlTechnique: "FOR UPDATE SKIP LOCKED + HMAC-SHA256 + Backoff",
    sqlPreview: `SELECT id, payload, attempts
FROM outbox_events
WHERE status IN ('PENDING', 'RETRYING')
  AND next_attempt_at <= NOW()
ORDER BY next_attempt_at ASC
LIMIT $1
FOR UPDATE SKIP LOCKED;`,
    assembledPos: [2.25, 0, 0.35],
  },
};

export const ORDERED_MODULES: ModuleMetadata[] = [
  MODULE_METADATA.gateway,
  MODULE_METADATA.limiter,
  MODULE_METADATA.outbox,
  MODULE_METADATA.worker,
];

export const PACKET_HEX: Record<PacketTone, string> = {
  healthy: "#2447FF",
  warning: "#F59E0B",
  error: "#E02424",
};

export interface ScrollChoreographyState {
  /** Global scroll progress 0..1 */
  globalProgress: number;
  /** 0 in Act 1, ramps 0 -> 1 entering Act 2 */
  explosion: number;
  /** 0..1 progress inside Act 2 */
  act2: number;
  /** 0..1 progress inside Act 3 */
  act3: number;
  /** 0..1 progress inside Act 4 */
  act4: number;
  /** 0..1 progress inside Act 5 pinned vortex climax */
  act5: number;
  /** 0..1 progress inside Act 6 obsidian finale */
  act6: number;
  /** 0 = Light Studio (#F4F4F6), 1 = Obsidian (#0A0A0C) */
  obsidianBlend: number;
  /** Which act 1..6 currently dominates viewport */
  activeAct: number;
  /** Normalized mouse pointer -1..1 */
  pointerX: number;
  pointerY: number;
}

export function createInitialChoreographyState(): ScrollChoreographyState {
  return {
    globalProgress: 0,
    explosion: 0,
    act2: 0,
    act3: 0,
    act4: 0,
    act5: 0,
    act6: 0,
    obsidianBlend: 0,
    activeAct: 1,
    pointerX: 0,
    pointerY: 0,
  };
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

export function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Deterministic seeded PRNG so every 3D explosion vector is reproducible */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
