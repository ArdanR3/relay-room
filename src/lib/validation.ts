import crypto from "node:crypto";
import { z } from "zod";

export const TransactionPayloadSchema = z.object({
  customerId: z
    .string()
    .trim()
    .min(2, "customerId must be at least 2 characters.")
    .max(64, "customerId must be at most 64 characters.")
    .regex(/^[a-zA-Z0-9._-]+$/, "customerId may contain only letters, digits, ., _, and -."),
  amountCents: z.coerce
    .number()
    .int("amountCents must be an integer.")
    .min(100, "amountCents must be at least 100.")
    .max(100_000_000, "amountCents exceeds single-transaction ceiling."),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine((val) => ["USD", "IDR", "EUR", "JPY"].includes(val), {
      message: "currency must be one of USD, IDR, EUR, or JPY.",
    }),
  description: z
    .string()
    .trim()
    .min(2, "description must be at least 2 characters.")
    .max(160, "description must be at most 160 characters."),
});

export type TransactionPayload = z.infer<typeof TransactionPayloadSchema>;

export const IdempotencyKeySchema = z
  .string()
  .trim()
  .min(4, "Idempotency-Key header must be at least 4 characters.")
  .max(128, "Idempotency-Key header must be at most 128 characters.")
  .regex(
    /^[a-zA-Z0-9:._-]+$/,
    "Idempotency-Key header contains unsupported characters."
  );

export const ChaosToggleSchema = z.object({
  enabled: z.boolean(),
});

export const WorkerTickBodySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(25).optional(),
    forceDue: z.boolean().optional(),
  })
  .optional();

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b)
    );
    const out: Record<string, unknown> = {};
    for (const [k, v] of entries) {
      out[k] = sortKeysDeep(v);
    }
    return out;
  }
  return value;
}

/**
 * Computes a canonical SHA-256 hex digest of a parsed JSON payload so key order
 * differences do not trigger false 409 conflicts while any value change does.
 */
export function hashCanonicalPayload(payload: unknown): string {
  const canonical = JSON.stringify(sortKeysDeep(payload));
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}
