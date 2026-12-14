import crypto from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { getDb, getPool, type RelayDatabase } from "@/db";
import {
  activityLogs,
  idempotencyKeys,
  outboxEvents,
  rateLimitBuckets,
  simulationSettings,
  transactions,
} from "@/db/schema";
import { computeExponentialBackoffMs, type BackoffOptions } from "@/lib/backoff";
import type {
  ActivityKind,
  ActivityLogRecord,
  CreateTransactionInput,
  ModuleId,
  OutboxEventRecord,
  OutboxStatus,
  RateLimitConsumeResult,
  RelayHealthSnapshot,
  RelayMetricsSnapshot,
  TransactionOutcome,
  TransactionRecord,
} from "@/lib/types";
import {
  DEFAULT_BUCKET_CONFIG,
  DEFAULT_BUCKET_KEY,
  type BucketConfig,
  type MarkFailedResult,
  type RelayStore,
  type ReplayDlqResult,
} from "./interface";

const BUILD_VERSION = process.env.NEXT_PUBLIC_APP_VERSION?.trim() || "1.0.0";
const SETTINGS_KEY = "default";

function toOutboxRecord(row: {
  id: string;
  aggregateId: string;
  eventType: string;
  payload: unknown;
  status: string;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date | string;
  lastError: string | null;
  lastHttpStatus: number | null;
  deliveredAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}): OutboxEventRecord {
  return {
    id: row.id,
    aggregateId: row.aggregateId,
    eventType: row.eventType,
    payload: (row.payload as Record<string, unknown>) ?? {},
    status: row.status as OutboxStatus,
    attempts: Number(row.attempts),
    maxAttempts: Number(row.maxAttempts),
    nextAttemptAt:
      row.nextAttemptAt instanceof Date
        ? row.nextAttemptAt.toISOString()
        : new Date(row.nextAttemptAt).toISOString(),
    lastError: row.lastError,
    lastHttpStatus: row.lastHttpStatus,
    deliveredAt: row.deliveredAt
      ? row.deliveredAt instanceof Date
        ? row.deliveredAt.toISOString()
        : new Date(row.deliveredAt).toISOString()
      : null,
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : new Date(row.createdAt).toISOString(),
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : new Date(row.updatedAt).toISOString(),
  };
}

/**
 * Stateless-safe PostgreSQL (Neon) store powered by Drizzle ORM + node-postgres.
 * Uses SELECT ... FOR UPDATE for atomic token buckets, pg_advisory_xact_lock
 * for race-free idempotency transactions, and FOR UPDATE SKIP LOCKED for worker claims.
 */
export class PostgresRelayStore implements RelayStore {
  public readonly mode = "postgres" as const;

  private readonly db: RelayDatabase;
  private readonly defaultMaxAttempts: number;

  constructor(db?: RelayDatabase, options?: { maxAttempts?: number }) {
    this.db = db ?? getDb();
    this.defaultMaxAttempts = Math.max(1, options?.maxAttempts ?? 3);
  }

  private async ensureSettingsRow(tx: Pick<RelayDatabase, "insert"> = this.db): Promise<void> {
    await tx
      .insert(simulationSettings)
      .values({
        key: SETTINGS_KEY,
        chaosMode: false,
        totalRateLimited: 0,
        totalReplays: 0,
        totalConflicts: 0,
      })
      .onConflictDoNothing();
  }

  public async appendActivityLog(entry: {
    module: ModuleId;
    kind: ActivityKind;
    httpStatus: number | null;
    summary: string;
    meta?: Record<string, unknown> | null;
    now?: Date;
  }): Promise<void> {
    await this.db.insert(activityLogs).values({
      module: entry.module,
      kind: entry.kind,
      httpStatus: entry.httpStatus,
      summary: entry.summary,
      meta: entry.meta ?? null,
      createdAt: entry.now ?? new Date(),
    });
  }

  public async consumeToken(
    bucketKey: string = DEFAULT_BUCKET_KEY,
    now: Date = new Date(),
    config?: Partial<BucketConfig>
  ): Promise<RateLimitConsumeResult> {
    const capacity = config?.capacity ?? DEFAULT_BUCKET_CONFIG.capacity;
    const refillRatePerSec =
      config?.refillRatePerSec ?? DEFAULT_BUCKET_CONFIG.refillRatePerSec;
    const nowMs = now.getTime();

    return this.db.transaction(async (tx) => {
      await tx
        .insert(rateLimitBuckets)
        .values({
          key: bucketKey,
          tokens: capacity,
          capacity,
          refillRatePerSec,
          lastRefillAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();

      const locked = await tx.execute(sql`
        SELECT key, tokens, capacity, refill_rate_per_sec, last_refill_at
        FROM rate_limit_buckets
        WHERE key = ${bucketKey}
        FOR UPDATE
      `);

      const row = locked.rows[0] as {
        tokens: number;
        capacity: number;
        refill_rate_per_sec: number;
        last_refill_at: string | Date;
      };

      const prevTokens = Number(row.tokens);
      const rowCap = Number(row.capacity);
      const rowRate = Number(row.refill_rate_per_sec);
      const lastRefillMs =
        row.last_refill_at instanceof Date
          ? row.last_refill_at.getTime()
          : Date.parse(String(row.last_refill_at));

      const elapsedSec = Math.max(0, (nowMs - lastRefillMs) / 1000);
      const refilled = Math.min(rowCap, prevTokens + elapsedSec * rowRate);

      if (refilled >= 1) {
        const nextTokens = refilled - 1;
        await tx
          .update(rateLimitBuckets)
          .set({
            tokens: nextTokens,
            lastRefillAt: now,
            updatedAt: now,
          })
          .where(eq(rateLimitBuckets.key, bucketKey));

        const missing = Math.max(0, rowCap - nextTokens);
        const resetAtEpochSec = Math.ceil((nowMs + (missing / rowRate) * 1000) / 1000);

        return {
          allowed: true,
          limit: rowCap,
          remaining: Math.floor(nextTokens),
          tokens: Number(nextTokens.toFixed(2)),
          resetAtEpochSec,
          retryAfterSec: 0,
        };
      }

      await tx
        .update(rateLimitBuckets)
        .set({
          tokens: refilled,
          lastRefillAt: now,
          updatedAt: now,
        })
        .where(eq(rateLimitBuckets.key, bucketKey));

      await this.ensureSettingsRow(tx);
      await tx
        .update(simulationSettings)
        .set({
          totalRateLimited: sql`${simulationSettings.totalRateLimited} + 1`,
          updatedAt: now,
        })
        .where(eq(simulationSettings.key, SETTINGS_KEY));

      const retryAfterSec = Math.max(1, Math.ceil((1 - refilled) / rowRate));
      const resetAtEpochSec = Math.ceil((nowMs + retryAfterSec * 1000) / 1000);

      await tx.insert(activityLogs).values({
        module: "limiter",
        kind: "rate_limit",
        httpStatus: 429,
        summary: `Token Bucket empty (${bucketKey}); rejected with 429 (Retry-After ${retryAfterSec}s).`,
        meta: { bucketKey, retryAfterSec, tokens: Number(refilled.toFixed(2)) },
        createdAt: now,
      });

      return {
        allowed: false,
        limit: rowCap,
        remaining: 0,
        tokens: Number(refilled.toFixed(2)),
        resetAtEpochSec,
        retryAfterSec,
      };
    });
  }

  public async processIdempotentTransaction(
    input: CreateTransactionInput,
    now: Date = new Date()
  ): Promise<TransactionOutcome> {
    return this.db.transaction(async (tx) => {
      // Serialize concurrent requests sharing the same Idempotency-Key safely across Vercel instances
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${input.idempotencyKey}))`);
      await this.ensureSettingsRow(tx);

      const existingRows = await tx
        .select()
        .from(idempotencyKeys)
        .where(eq(idempotencyKeys.key, input.idempotencyKey))
        .limit(1);

      const existing = existingRows[0];

      if (existing) {
        if (existing.requestHash !== input.requestHash) {
          await tx
            .update(simulationSettings)
            .set({
              totalConflicts: sql`${simulationSettings.totalConflicts} + 1`,
              updatedAt: now,
            })
            .where(eq(simulationSettings.key, SETTINGS_KEY));

          await tx.insert(activityLogs).values({
            module: "outbox",
            kind: "conflict",
            httpStatus: 409,
            summary: `Idempotency-Key "${input.idempotencyKey}" payload mismatch rejected with 409 Conflict.`,
            meta: { idempotencyKey: input.idempotencyKey },
            createdAt: now,
          });

          return {
            kind: "conflict",
            status: 409,
            replayed: false,
            body: {
              ok: false,
              error:
                "Idempotency-Key was already used with a different request payload.",
              code: "IDEMPOTENCY_PAYLOAD_MISMATCH",
            },
          };
        }

        await tx
          .update(idempotencyKeys)
          .set({ replayCount: sql`${idempotencyKeys.replayCount} + 1` })
          .where(eq(idempotencyKeys.key, input.idempotencyKey));

        await tx
          .update(simulationSettings)
          .set({
            totalReplays: sql`${simulationSettings.totalReplays} + 1`,
            updatedAt: now,
          })
          .where(eq(simulationSettings.key, SETTINGS_KEY));

        await tx.insert(activityLogs).values({
          module: "outbox",
          kind: "replay",
          httpStatus: existing.responseStatus,
          summary: `Idempotent replay for "${input.idempotencyKey}" -> returned stored tx ${(existing.transactionId ?? "").slice(0, 8)} (0 duplicates).`,
          meta: {
            idempotencyKey: input.idempotencyKey,
            transactionId: existing.transactionId,
          },
          createdAt: now,
        });

        const storedBody = (existing.responseBody as Record<string, unknown>) ?? {};
        return {
          kind: "replayed",
          status: existing.responseStatus,
          replayed: true,
          body: {
            ...storedBody,
            replayed: true,
          },
        };
      }

      const txId = crypto.randomUUID();
      const outboxId = crypto.randomUUID();
      const nowIso = now.toISOString();

      const txRecord: TransactionRecord = {
        id: txId,
        idempotencyKey: input.idempotencyKey,
        customerId: input.customerId,
        amountCents: input.amountCents,
        currency: input.currency,
        description: input.description,
        status: "COMMITTED",
        createdAt: nowIso,
      };

      const outboxPayload = {
        eventId: outboxId,
        eventType: "transaction.committed",
        transactionId: txId,
        idempotencyKey: input.idempotencyKey,
        customerId: input.customerId,
        amountCents: input.amountCents,
        currency: input.currency,
        description: input.description,
        occurredAt: nowIso,
      };

      const responseBody = {
        ok: true as const,
        replayed: false as const,
        transaction: txRecord,
        outboxEventId: outboxId,
      };

      await tx.insert(transactions).values({
        id: txId,
        idempotencyKey: input.idempotencyKey,
        customerId: input.customerId,
        amountCents: input.amountCents,
        currency: input.currency,
        description: input.description,
        status: "COMMITTED",
        createdAt: now,
      });

      await tx.insert(outboxEvents).values({
        id: outboxId,
        aggregateId: txId,
        eventType: "transaction.committed",
        payload: outboxPayload,
        status: "PENDING",
        attempts: 0,
        maxAttempts: this.defaultMaxAttempts,
        nextAttemptAt: now,
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(idempotencyKeys).values({
        key: input.idempotencyKey,
        requestHash: input.requestHash,
        responseStatus: 201,
        responseBody,
        transactionId: txId,
        replayCount: 0,
        createdAt: now,
      });

      await tx.insert(activityLogs).values({
        module: "outbox",
        kind: "ok",
        httpStatus: 201,
        summary: `ACID commit tx ${txId.slice(0, 8)} + Outbox event ${outboxId.slice(0, 8)} (${input.currency} ${(input.amountCents / 100).toFixed(2)}).`,
        meta: { transactionId: txId, outboxEventId: outboxId, key: input.idempotencyKey },
        createdAt: now,
      });

      return {
        kind: "created",
        status: 201,
        replayed: false,
        body: responseBody,
      };
    });
  }

  public async claimOutboxBatch(
    limit: number,
    now: Date = new Date(),
    forceDue = false
  ): Promise<OutboxEventRecord[]> {
    const safeLimit = Math.max(1, Math.min(25, limit));
    return this.db.transaction(async (tx) => {
      const result = await tx.execute(sql`
        WITH candidate AS (
          SELECT id
          FROM outbox_events
          WHERE status IN ('PENDING', 'RETRYING')
            AND (${forceDue} OR next_attempt_at <= ${now})
          ORDER BY created_at ASC
          LIMIT ${safeLimit}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE outbox_events e
        SET status = 'PROCESSING', updated_at = ${now}
        FROM candidate c
        WHERE e.id = c.id
        RETURNING
          e.id,
          e.aggregate_id AS "aggregateId",
          e.event_type AS "eventType",
          e.payload,
          e.status,
          e.attempts,
          e.max_attempts AS "maxAttempts",
          e.next_attempt_at AS "nextAttemptAt",
          e.last_error AS "lastError",
          e.last_http_status AS "lastHttpStatus",
          e.delivered_at AS "deliveredAt",
          e.created_at AS "createdAt",
          e.updated_at AS "updatedAt"
      `);

      return (result.rows as Parameters<typeof toOutboxRecord>[0][]).map(toOutboxRecord);
    });
  }

  public async markOutboxDelivered(
    eventId: string,
    httpStatus: number,
    now: Date = new Date()
  ): Promise<OutboxEventRecord | null> {
    return this.db.transaction(async (tx) => {
      const updated = await tx
        .update(outboxEvents)
        .set({
          attempts: sql`${outboxEvents.attempts} + 1`,
          status: "DELIVERED",
          lastHttpStatus: httpStatus,
          lastError: null,
          deliveredAt: now,
          updatedAt: now,
        })
        .where(eq(outboxEvents.id, eventId))
        .returning();

      const row = updated[0];
      if (!row) return null;

      await tx.insert(activityLogs).values({
        module: "worker",
        kind: "delivered",
        httpStatus,
        summary: `HMAC-SHA256 webhook delivered for event ${eventId.slice(0, 8)} (attempt ${row.attempts}/${row.maxAttempts}).`,
        meta: { eventId, attempts: row.attempts, httpStatus },
        createdAt: now,
      });

      return toOutboxRecord(row);
    });
  }

  public async markOutboxFailed(
    eventId: string,
    httpStatus: number | null,
    errorMessage: string,
    backoffOptions?: BackoffOptions,
    now: Date = new Date()
  ): Promise<MarkFailedResult | null> {
    const trimmedErr = errorMessage.slice(0, 300);

    return this.db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(outboxEvents)
        .where(eq(outboxEvents.id, eventId))
        .limit(1);

      const current = existingRows[0];
      if (!current) return null;

      const nextAttempts = current.attempts + 1;
      const movedToDlq = nextAttempts >= current.maxAttempts;
      const delayMs = movedToDlq
        ? 0
        : computeExponentialBackoffMs(nextAttempts, backoffOptions);
      const nextAttemptAt = movedToDlq
        ? current.nextAttemptAt
        : new Date(now.getTime() + delayMs);

      const updated = await tx
        .update(outboxEvents)
        .set({
          attempts: nextAttempts,
          status: movedToDlq ? "DEAD_LETTER" : "RETRYING",
          lastHttpStatus: httpStatus,
          lastError: trimmedErr,
          nextAttemptAt,
          updatedAt: now,
        })
        .where(eq(outboxEvents.id, eventId))
        .returning();

      const row = updated[0];
      if (!row) return null;

      await tx.insert(activityLogs).values({
        module: "worker",
        kind: movedToDlq ? "dlq" : "retry",
        httpStatus,
        summary: movedToDlq
          ? `Event ${eventId.slice(0, 8)} exhausted ${nextAttempts}/${current.maxAttempts} attempts -> moved to DEAD_LETTER.`
          : `Event ${eventId.slice(0, 8)} failed (${httpStatus ?? "NET"}); retry ${nextAttempts}/${current.maxAttempts} scheduled in ${delayMs}ms.`,
        meta: { eventId, attempts: nextAttempts, delayMs, error: trimmedErr },
        createdAt: now,
      });

      return { event: toOutboxRecord(row), movedToDlq };
    });
  }

  public async replayDlqEvent(
    eventId: string,
    now: Date = new Date()
  ): Promise<ReplayDlqResult> {
    return this.db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(outboxEvents)
        .where(eq(outboxEvents.id, eventId))
        .limit(1);

      const current = existingRows[0];
      if (!current) {
        return { ok: false, status: 404, error: "Outbox event not found." };
      }
      if (current.status !== "DEAD_LETTER") {
        return {
          ok: false,
          status: 409,
          error: `Event status is ${current.status}; only DEAD_LETTER events can be replayed.`,
        };
      }

      const updated = await tx
        .update(outboxEvents)
        .set({
          status: "PENDING",
          attempts: 0,
          lastError: null,
          lastHttpStatus: null,
          nextAttemptAt: now,
          updatedAt: now,
        })
        .where(eq(outboxEvents.id, eventId))
        .returning();

      await tx.insert(activityLogs).values({
        module: "worker",
        kind: "ok",
        httpStatus: 200,
        summary: `Replayed DLQ event ${eventId.slice(0, 8)} back to PENDING queue.`,
        meta: { eventId },
        createdAt: now,
      });

      return {
        ok: true,
        status: 200,
        event: toOutboxRecord(updated[0]!),
      };
    });
  }

  public async getChaosMode(): Promise<boolean> {
    await this.ensureSettingsRow();
    const rows = await this.db
      .select({ chaosMode: simulationSettings.chaosMode })
      .from(simulationSettings)
      .where(eq(simulationSettings.key, SETTINGS_KEY))
      .limit(1);
    return Boolean(rows[0]?.chaosMode);
  }

  public async setChaosMode(enabled: boolean): Promise<boolean> {
    const now = new Date();
    await this.ensureSettingsRow();
    await this.db
      .update(simulationSettings)
      .set({ chaosMode: enabled, updatedAt: now })
      .where(eq(simulationSettings.key, SETTINGS_KEY));

    await this.appendActivityLog({
      module: "worker",
      kind: enabled ? "dlq" : "ok",
      httpStatus: null,
      summary: enabled
        ? "Chaos Mode enabled: downstream /api/webhook-sink now returns 503."
        : "Chaos Mode disabled: downstream /api/webhook-sink restored to 200 OK.",
      meta: { chaosMode: enabled },
      now,
    });
    return enabled;
  }

  public async getMetrics(now: Date = new Date()): Promise<RelayMetricsSnapshot> {
    const nowMs = now.getTime();
    await this.ensureSettingsRow();

    await this.db
      .insert(rateLimitBuckets)
      .values({
        key: DEFAULT_BUCKET_KEY,
        tokens: DEFAULT_BUCKET_CONFIG.capacity,
        capacity: DEFAULT_BUCKET_CONFIG.capacity,
        refillRatePerSec: DEFAULT_BUCKET_CONFIG.refillRatePerSec,
        lastRefillAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();

    const [
      bucketRows,
      settingsRows,
      txCountResult,
      queueCountsResult,
      dlqRows,
      recentOutboxRows,
      recentTxRows,
      recentLogRows,
    ] = await Promise.all([
      this.db
        .select()
        .from(rateLimitBuckets)
        .where(eq(rateLimitBuckets.key, DEFAULT_BUCKET_KEY))
        .limit(1),
      this.db
        .select()
        .from(simulationSettings)
        .where(eq(simulationSettings.key, SETTINGS_KEY))
        .limit(1),
      this.db.execute(sql`SELECT COUNT(*)::int AS count FROM transactions`),
      this.db.execute(
        sql`SELECT status, COUNT(*)::int AS count FROM outbox_events GROUP BY status`
      ),
      this.db
        .select()
        .from(outboxEvents)
        .where(eq(outboxEvents.status, "DEAD_LETTER"))
        .orderBy(desc(outboxEvents.updatedAt))
        .limit(20),
      this.db
        .select()
        .from(outboxEvents)
        .orderBy(desc(outboxEvents.createdAt))
        .limit(25),
      this.db
        .select()
        .from(transactions)
        .orderBy(desc(transactions.createdAt))
        .limit(20),
      this.db
        .select()
        .from(activityLogs)
        .orderBy(desc(activityLogs.id))
        .limit(40),
    ]);

    const bucketRow = bucketRows[0]!;
    const lastRefillMs = bucketRow.lastRefillAt.getTime();
    const elapsedSec = Math.max(0, (nowMs - lastRefillMs) / 1000);
    const liveTokens = Math.min(
      bucketRow.capacity,
      bucketRow.tokens + elapsedSec * bucketRow.refillRatePerSec
    );
    const missing = Math.max(0, bucketRow.capacity - liveTokens);
    const resetAtEpochSec = Math.ceil(
      (nowMs + (missing / bucketRow.refillRatePerSec) * 1000) / 1000
    );

    const queue = {
      pending: 0,
      processing: 0,
      retrying: 0,
      delivered: 0,
      deadLetter: 0,
      total: 0,
    };

    for (const row of queueCountsResult.rows as Array<{ status: string; count: number }>) {
      const c = Number(row.count);
      queue.total += c;
      if (row.status === "PENDING") queue.pending = c;
      else if (row.status === "PROCESSING") queue.processing = c;
      else if (row.status === "RETRYING") queue.retrying = c;
      else if (row.status === "DELIVERED") queue.delivered = c;
      else if (row.status === "DEAD_LETTER") queue.deadLetter = c;
    }

    const settings = settingsRows[0];
    const uniqueTransactions = Number(
      (txCountResult.rows[0] as { count: number } | undefined)?.count ?? 0
    );

    return {
      storageMode: "postgres",
      chaosMode: Boolean(settings?.chaosMode),
      bucket: {
        key: bucketRow.key,
        tokens: Number(liveTokens.toFixed(2)),
        capacity: bucketRow.capacity,
        refillRatePerSec: bucketRow.refillRatePerSec,
        lastRefillAt: bucketRow.lastRefillAt.toISOString(),
        resetAtEpochSec,
      },
      counters: {
        uniqueTransactions,
        idempotentReplays: Number(settings?.totalReplays ?? 0),
        payloadConflicts: Number(settings?.totalConflicts ?? 0),
        rateLimited429: Number(settings?.totalRateLimited ?? 0),
      },
      queue,
      dlqEvents: dlqRows.map(toOutboxRecord),
      recentOutbox: recentOutboxRows.map(toOutboxRecord),
      recentTransactions: recentTxRows.map((row) => ({
        id: row.id,
        idempotencyKey: row.idempotencyKey,
        customerId: row.customerId,
        amountCents: row.amountCents,
        currency: row.currency,
        description: row.description,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
      })),
      recentLogs: recentLogRows.map(
        (row): ActivityLogRecord => ({
          id: row.id,
          module: row.module as ModuleId,
          kind: row.kind as ActivityKind,
          httpStatus: row.httpStatus,
          summary: row.summary,
          meta: (row.meta as Record<string, unknown> | null) ?? null,
          createdAt: row.createdAt.toISOString(),
        })
      ),
      sampledAt: now.toISOString(),
    };
  }

  public async getHealth(now: Date = new Date()): Promise<RelayHealthSnapshot> {
    const start = performance.now();
    try {
      await getPool().query("SELECT 1");
      const dbLatencyMs = Number((performance.now() - start).toFixed(2));
      const metrics = await this.getMetrics(now);
      return {
        status: "ok",
        storageMode: "postgres",
        dbConnected: true,
        dbLatencyMs,
        queueDepth: metrics.queue.pending + metrics.queue.processing + metrics.queue.retrying,
        dlqCount: metrics.queue.deadLetter,
        chaosMode: metrics.chaosMode,
        buildVersion: BUILD_VERSION,
        checkedAt: now.toISOString(),
      };
    } catch {
      return {
        status: "degraded",
        storageMode: "postgres",
        dbConnected: false,
        dbLatencyMs: Number((performance.now() - start).toFixed(2)),
        queueDepth: 0,
        dlqCount: 0,
        chaosMode: false,
        buildVersion: BUILD_VERSION,
        checkedAt: now.toISOString(),
      };
    }
  }

  public async resetSimulation(now: Date = new Date()): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(outboxEvents);
      await tx.delete(idempotencyKeys);
      await tx.delete(transactions);
      await tx.delete(activityLogs);

      await tx
        .insert(simulationSettings)
        .values({
          key: SETTINGS_KEY,
          chaosMode: false,
          totalRateLimited: 0,
          totalReplays: 0,
          totalConflicts: 0,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: simulationSettings.key,
          set: {
            chaosMode: false,
            totalRateLimited: 0,
            totalReplays: 0,
            totalConflicts: 0,
            updatedAt: now,
          },
        });

      await tx
        .insert(rateLimitBuckets)
        .values({
          key: DEFAULT_BUCKET_KEY,
          tokens: DEFAULT_BUCKET_CONFIG.capacity,
          capacity: DEFAULT_BUCKET_CONFIG.capacity,
          refillRatePerSec: DEFAULT_BUCKET_CONFIG.refillRatePerSec,
          lastRefillAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: rateLimitBuckets.key,
          set: {
            tokens: DEFAULT_BUCKET_CONFIG.capacity,
            capacity: DEFAULT_BUCKET_CONFIG.capacity,
            refillRatePerSec: DEFAULT_BUCKET_CONFIG.refillRatePerSec,
            lastRefillAt: now,
            updatedAt: now,
          },
        });

      await tx.insert(activityLogs).values({
        module: "gateway",
        kind: "ok",
        httpStatus: 200,
        summary: "Simulation state cleared and Token Bucket refilled to full capacity.",
        createdAt: now,
      });
    });
  }
}
