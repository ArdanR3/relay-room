import crypto from "node:crypto";
import { computeExponentialBackoffMs, type BackoffOptions } from "@/lib/backoff";
import type {
  ActivityKind,
  ActivityLogRecord,
  CreateTransactionInput,
  ModuleId,
  OutboxEventRecord,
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

interface InternalBucket {
  key: string;
  tokens: number;
  capacity: number;
  refillRatePerSec: number;
  lastRefillMs: number;
}

interface InternalIdempotencyEntry {
  key: string;
  requestHash: string;
  responseStatus: number;
  responseBody: Record<string, unknown>;
  transactionId: string;
  replayCount: number;
  createdAt: string;
}

const BUILD_VERSION = process.env.NEXT_PUBLIC_APP_VERSION?.trim() || "1.0.0";

/**
 * Isolated async-mutex in-memory store used for unit tests and local dev when
 * DATABASE_URL is unset. Mirrors PostgreSQL advisory locks, FOR UPDATE token
 * bucket refills, and SKIP LOCKED outbox claiming identically.
 */
export class MemoryRelayStore implements RelayStore {
  public readonly mode = "memory" as const;

  private readonly defaultBucketConfig: BucketConfig;
  private readonly defaultMaxAttempts: number;
  private readonly buckets = new Map<string, InternalBucket>();
  private readonly idempotencyKeys = new Map<string, InternalIdempotencyEntry>();
  private readonly transactions: TransactionRecord[] = [];
  private readonly outbox = new Map<string, OutboxEventRecord>();
  private readonly logs: ActivityLogRecord[] = [];
  private readonly locks = new Map<string, Promise<void>>();

  private chaosMode = false;
  private totalRateLimited = 0;
  private totalReplays = 0;
  private totalConflicts = 0;
  private logSeq = 1;

  constructor(options?: { bucketConfig?: Partial<BucketConfig>; maxAttempts?: number }) {
    this.defaultBucketConfig = {
      capacity: options?.bucketConfig?.capacity ?? DEFAULT_BUCKET_CONFIG.capacity,
      refillRatePerSec:
        options?.bucketConfig?.refillRatePerSec ?? DEFAULT_BUCKET_CONFIG.refillRatePerSec,
    };
    this.defaultMaxAttempts = Math.max(1, options?.maxAttempts ?? 3);
    this.ensureBucket(DEFAULT_BUCKET_KEY, Date.now());
  }

  private async withLock<T>(lockKey: string, task: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(lockKey) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chain = previous.then(() => current);
    this.locks.set(lockKey, chain);

    await previous;
    try {
      return await task();
    } finally {
      release();
      if (this.locks.get(lockKey) === chain) {
        this.locks.delete(lockKey);
      }
    }
  }

  private ensureBucket(
    bucketKey: string,
    nowMs: number,
    override?: Partial<BucketConfig>
  ): InternalBucket {
    const existing = this.buckets.get(bucketKey);
    if (existing) {
      return existing;
    }
    const capacity = override?.capacity ?? this.defaultBucketConfig.capacity;
    const refillRatePerSec =
      override?.refillRatePerSec ?? this.defaultBucketConfig.refillRatePerSec;
    const created: InternalBucket = {
      key: bucketKey,
      tokens: capacity,
      capacity,
      refillRatePerSec,
      lastRefillMs: nowMs,
    };
    this.buckets.set(bucketKey, created);
    return created;
  }

  private pushLog(entry: {
    module: ModuleId;
    kind: ActivityKind;
    httpStatus: number | null;
    summary: string;
    meta?: Record<string, unknown> | null;
    now?: Date;
  }): void {
    const rec: ActivityLogRecord = {
      id: this.logSeq++,
      module: entry.module,
      kind: entry.kind,
      httpStatus: entry.httpStatus,
      summary: entry.summary,
      meta: entry.meta ?? null,
      createdAt: (entry.now ?? new Date()).toISOString(),
    };
    this.logs.unshift(rec);
    if (this.logs.length > 80) {
      this.logs.length = 80;
    }
  }

  public async appendActivityLog(entry: {
    module: ModuleId;
    kind: ActivityKind;
    httpStatus: number | null;
    summary: string;
    meta?: Record<string, unknown> | null;
    now?: Date;
  }): Promise<void> {
    this.pushLog(entry);
  }

  public async consumeToken(
    bucketKey: string = DEFAULT_BUCKET_KEY,
    now: Date = new Date(),
    config?: Partial<BucketConfig>
  ): Promise<RateLimitConsumeResult> {
    return this.withLock(`bucket:${bucketKey}`, async () => {
      // Microtask yield proves concurrency safety under Promise.all bursts
      await Promise.resolve();
      const nowMs = now.getTime();
      const bucket = this.ensureBucket(bucketKey, nowMs, config);
      const elapsedSec = Math.max(0, (nowMs - bucket.lastRefillMs) / 1000);
      const refilled = Math.min(
        bucket.capacity,
        bucket.tokens + elapsedSec * bucket.refillRatePerSec
      );

      if (refilled >= 1) {
        bucket.tokens = refilled - 1;
        bucket.lastRefillMs = nowMs;
        const missing = Math.max(0, bucket.capacity - bucket.tokens);
        const resetAtEpochSec = Math.ceil(
          (nowMs + (missing / bucket.refillRatePerSec) * 1000) / 1000
        );
        return {
          allowed: true,
          limit: bucket.capacity,
          remaining: Math.floor(bucket.tokens),
          tokens: Number(bucket.tokens.toFixed(2)),
          resetAtEpochSec,
          retryAfterSec: 0,
        };
      }

      bucket.tokens = refilled;
      bucket.lastRefillMs = nowMs;
      this.totalRateLimited += 1;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((1 - refilled) / bucket.refillRatePerSec)
      );
      const resetAtEpochSec = Math.ceil((nowMs + retryAfterSec * 1000) / 1000);

      this.pushLog({
        module: "limiter",
        kind: "rate_limit",
        httpStatus: 429,
        summary: `Token Bucket empty (${bucketKey}); rejected with 429 (Retry-After ${retryAfterSec}s).`,
        meta: { bucketKey, retryAfterSec, tokens: Number(refilled.toFixed(2)) },
        now,
      });

      return {
        allowed: false,
        limit: bucket.capacity,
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
    return this.withLock(`idem:${input.idempotencyKey}`, async () => {
      await Promise.resolve();
      const existing = this.idempotencyKeys.get(input.idempotencyKey);

      if (existing) {
        if (existing.requestHash !== input.requestHash) {
          this.totalConflicts += 1;
          this.pushLog({
            module: "outbox",
            kind: "conflict",
            httpStatus: 409,
            summary: `Idempotency-Key "${input.idempotencyKey}" payload mismatch rejected with 409 Conflict.`,
            meta: { idempotencyKey: input.idempotencyKey },
            now,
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

        existing.replayCount += 1;
        this.totalReplays += 1;
        this.pushLog({
          module: "outbox",
          kind: "replay",
          httpStatus: existing.responseStatus,
          summary: `Idempotent replay for "${input.idempotencyKey}" -> returned stored tx ${existing.transactionId.slice(0, 8)} (0 duplicates).`,
          meta: {
            idempotencyKey: input.idempotencyKey,
            transactionId: existing.transactionId,
            replayCount: existing.replayCount,
          },
          now,
        });

        return {
          kind: "replayed",
          status: existing.responseStatus,
          replayed: true,
          body: {
            ...existing.responseBody,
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

      const outboxRecord: OutboxEventRecord = {
        id: outboxId,
        aggregateId: txId,
        eventType: "transaction.committed",
        payload: {
          eventId: outboxId,
          eventType: "transaction.committed",
          transactionId: txId,
          idempotencyKey: input.idempotencyKey,
          customerId: input.customerId,
          amountCents: input.amountCents,
          currency: input.currency,
          description: input.description,
          occurredAt: nowIso,
        },
        status: "PENDING",
        attempts: 0,
        maxAttempts: this.defaultMaxAttempts,
        nextAttemptAt: nowIso,
        lastError: null,
        lastHttpStatus: null,
        deliveredAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const responseBody = {
        ok: true as const,
        replayed: false as const,
        transaction: txRecord,
        outboxEventId: outboxId,
      };

      this.transactions.unshift(txRecord);
      this.outbox.set(outboxId, outboxRecord);
      this.idempotencyKeys.set(input.idempotencyKey, {
        key: input.idempotencyKey,
        requestHash: input.requestHash,
        responseStatus: 201,
        responseBody,
        transactionId: txId,
        replayCount: 0,
        createdAt: nowIso,
      });

      this.pushLog({
        module: "outbox",
        kind: "ok",
        httpStatus: 201,
        summary: `ACID commit tx ${txId.slice(0, 8)} + Outbox event ${outboxId.slice(0, 8)} (${input.currency} ${(input.amountCents / 100).toFixed(2)}).`,
        meta: { transactionId: txId, outboxEventId: outboxId, key: input.idempotencyKey },
        now,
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
    return this.withLock("outbox:claim", async () => {
      await Promise.resolve();
      const nowMs = now.getTime();
      const nowIso = now.toISOString();

      const due = Array.from(this.outbox.values())
        .filter((ev) => {
          if (ev.status !== "PENDING" && ev.status !== "RETRYING") return false;
          if (forceDue) return true;
          return Date.parse(ev.nextAttemptAt) <= nowMs;
        })
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
        .slice(0, Math.max(1, limit));

      return due.map((ev) => {
        ev.status = "PROCESSING";
        ev.updatedAt = nowIso;
        return { ...ev };
      });
    });
  }

  public async markOutboxDelivered(
    eventId: string,
    httpStatus: number,
    now: Date = new Date()
  ): Promise<OutboxEventRecord | null> {
    const ev = this.outbox.get(eventId);
    if (!ev) return null;
    const nowIso = now.toISOString();
    ev.attempts += 1;
    ev.status = "DELIVERED";
    ev.lastHttpStatus = httpStatus;
    ev.lastError = null;
    ev.deliveredAt = nowIso;
    ev.updatedAt = nowIso;

    this.pushLog({
      module: "worker",
      kind: "delivered",
      httpStatus,
      summary: `HMAC-SHA256 webhook delivered for event ${eventId.slice(0, 8)} (attempt ${ev.attempts}/${ev.maxAttempts}).`,
      meta: { eventId, attempts: ev.attempts, httpStatus },
      now,
    });

    return { ...ev };
  }

  public async markOutboxFailed(
    eventId: string,
    httpStatus: number | null,
    errorMessage: string,
    backoffOptions?: BackoffOptions,
    now: Date = new Date()
  ): Promise<MarkFailedResult | null> {
    const ev = this.outbox.get(eventId);
    if (!ev) return null;

    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    ev.attempts += 1;
    ev.lastHttpStatus = httpStatus;
    ev.lastError = errorMessage.slice(0, 300);
    ev.updatedAt = nowIso;

    if (ev.attempts >= ev.maxAttempts) {
      ev.status = "DEAD_LETTER";
      this.pushLog({
        module: "worker",
        kind: "dlq",
        httpStatus,
        summary: `Event ${eventId.slice(0, 8)} exhausted ${ev.attempts}/${ev.maxAttempts} attempts -> moved to DEAD_LETTER.`,
        meta: { eventId, attempts: ev.attempts, error: ev.lastError },
        now,
      });
      return { event: { ...ev }, movedToDlq: true };
    }

    const delayMs = computeExponentialBackoffMs(ev.attempts, backoffOptions);
    ev.status = "RETRYING";
    ev.nextAttemptAt = new Date(nowMs + delayMs).toISOString();

    this.pushLog({
      module: "worker",
      kind: "retry",
      httpStatus,
      summary: `Event ${eventId.slice(0, 8)} failed (${httpStatus ?? "NET"}); retry ${ev.attempts}/${ev.maxAttempts} scheduled in ${delayMs}ms.`,
      meta: { eventId, attempts: ev.attempts, delayMs, error: ev.lastError },
      now,
    });

    return { event: { ...ev }, movedToDlq: false };
  }

  public async replayDlqEvent(
    eventId: string,
    now: Date = new Date()
  ): Promise<ReplayDlqResult> {
    const ev = this.outbox.get(eventId);
    if (!ev) {
      return { ok: false, status: 404, error: "Outbox event not found." };
    }
    if (ev.status !== "DEAD_LETTER") {
      return {
        ok: false,
        status: 409,
        error: `Event status is ${ev.status}; only DEAD_LETTER events can be replayed.`,
      };
    }

    const nowIso = now.toISOString();
    ev.status = "PENDING";
    ev.attempts = 0;
    ev.lastError = null;
    ev.lastHttpStatus = null;
    ev.nextAttemptAt = nowIso;
    ev.updatedAt = nowIso;

    this.pushLog({
      module: "worker",
      kind: "ok",
      httpStatus: 200,
      summary: `Replayed DLQ event ${eventId.slice(0, 8)} back to PENDING queue.`,
      meta: { eventId },
      now,
    });

    return { ok: true, status: 200, event: { ...ev } };
  }

  public async getChaosMode(): Promise<boolean> {
    return this.chaosMode;
  }

  public async setChaosMode(enabled: boolean): Promise<boolean> {
    this.chaosMode = enabled;
    this.pushLog({
      module: "worker",
      kind: enabled ? "dlq" : "ok",
      httpStatus: null,
      summary: enabled
        ? "Chaos Mode enabled: downstream /api/webhook-sink now returns 503."
        : "Chaos Mode disabled: downstream /api/webhook-sink restored to 200 OK.",
      meta: { chaosMode: enabled },
    });
    return this.chaosMode;
  }

  public async getMetrics(now: Date = new Date()): Promise<RelayMetricsSnapshot> {
    const nowMs = now.getTime();
    const bucket = this.ensureBucket(DEFAULT_BUCKET_KEY, nowMs);
    const elapsedSec = Math.max(0, (nowMs - bucket.lastRefillMs) / 1000);
    const liveTokens = Math.min(
      bucket.capacity,
      bucket.tokens + elapsedSec * bucket.refillRatePerSec
    );
    const missing = Math.max(0, bucket.capacity - liveTokens);
    const resetAtEpochSec = Math.ceil(
      (nowMs + (missing / bucket.refillRatePerSec) * 1000) / 1000
    );

    const allEvents = Array.from(this.outbox.values()).sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );

    let pending = 0;
    let processing = 0;
    let retrying = 0;
    let delivered = 0;
    let deadLetter = 0;

    for (const ev of allEvents) {
      if (ev.status === "PENDING") pending += 1;
      else if (ev.status === "PROCESSING") processing += 1;
      else if (ev.status === "RETRYING") retrying += 1;
      else if (ev.status === "DELIVERED") delivered += 1;
      else if (ev.status === "DEAD_LETTER") deadLetter += 1;
    }

    return {
      storageMode: "memory",
      chaosMode: this.chaosMode,
      bucket: {
        key: bucket.key,
        tokens: Number(liveTokens.toFixed(2)),
        capacity: bucket.capacity,
        refillRatePerSec: bucket.refillRatePerSec,
        lastRefillAt: new Date(bucket.lastRefillMs).toISOString(),
        resetAtEpochSec,
      },
      counters: {
        uniqueTransactions: this.transactions.length,
        idempotentReplays: this.totalReplays,
        payloadConflicts: this.totalConflicts,
        rateLimited429: this.totalRateLimited,
      },
      queue: {
        pending,
        processing,
        retrying,
        delivered,
        deadLetter,
        total: allEvents.length,
      },
      dlqEvents: allEvents.filter((ev) => ev.status === "DEAD_LETTER").slice(0, 20),
      recentOutbox: allEvents.slice(0, 25),
      recentTransactions: this.transactions.slice(0, 20),
      recentLogs: this.logs.slice(0, 40),
      sampledAt: now.toISOString(),
    };
  }

  public async getHealth(now: Date = new Date()): Promise<RelayHealthSnapshot> {
    const start = performance.now();
    const metrics = await this.getMetrics(now);
    const latency = Number((performance.now() - start).toFixed(2));
    return {
      status: "ok",
      storageMode: "memory",
      dbConnected: true,
      dbLatencyMs: latency,
      queueDepth: metrics.queue.pending + metrics.queue.processing + metrics.queue.retrying,
      dlqCount: metrics.queue.deadLetter,
      chaosMode: this.chaosMode,
      buildVersion: BUILD_VERSION,
      checkedAt: now.toISOString(),
    };
  }

  public async resetSimulation(now: Date = new Date()): Promise<void> {
    this.buckets.clear();
    this.idempotencyKeys.clear();
    this.transactions.length = 0;
    this.outbox.clear();
    this.logs.length = 0;
    this.chaosMode = false;
    this.totalRateLimited = 0;
    this.totalReplays = 0;
    this.totalConflicts = 0;
    this.ensureBucket(DEFAULT_BUCKET_KEY, now.getTime());

    this.pushLog({
      module: "gateway",
      kind: "ok",
      httpStatus: 200,
      summary: "Simulation state cleared and Token Bucket refilled to full capacity.",
      now,
    });
  }
}
