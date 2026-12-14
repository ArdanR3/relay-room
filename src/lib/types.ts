export type ModuleId = "gateway" | "limiter" | "outbox" | "worker";

export type OutboxStatus =
  | "PENDING"
  | "PROCESSING"
  | "RETRYING"
  | "DELIVERED"
  | "DEAD_LETTER";

export type ActivityKind =
  | "ok"
  | "rate_limit"
  | "replay"
  | "conflict"
  | "retry"
  | "dlq"
  | "delivered";

export interface TransactionRecord {
  id: string;
  idempotencyKey: string;
  customerId: string;
  amountCents: number;
  currency: string;
  description: string;
  status: string;
  createdAt: string;
}

export interface OutboxEventRecord {
  id: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  lastError: string | null;
  lastHttpStatus: number | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogRecord {
  id: number;
  module: ModuleId;
  kind: ActivityKind;
  httpStatus: number | null;
  summary: string;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

export interface TokenBucketSnapshot {
  key: string;
  tokens: number;
  capacity: number;
  refillRatePerSec: number;
  lastRefillAt: string;
  resetAtEpochSec: number;
}

export interface RateLimitConsumeResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  tokens: number;
  resetAtEpochSec: number;
  retryAfterSec: number;
}

export interface CreateTransactionInput {
  idempotencyKey: string;
  requestHash: string;
  customerId: string;
  amountCents: number;
  currency: string;
  description: string;
}

export type TransactionOutcome =
  | {
      kind: "created";
      status: 201;
      replayed: false;
      body: {
        ok: true;
        replayed: false;
        transaction: TransactionRecord;
        outboxEventId: string;
      };
    }
  | {
      kind: "replayed";
      status: number;
      replayed: true;
      body: Record<string, unknown>;
    }
  | {
      kind: "conflict";
      status: 409;
      replayed: false;
      body: {
        ok: false;
        error: string;
        code: "IDEMPOTENCY_PAYLOAD_MISMATCH";
      };
    };

export interface RelayMetricsSnapshot {
  storageMode: "postgres" | "memory";
  chaosMode: boolean;
  bucket: TokenBucketSnapshot;
  counters: {
    uniqueTransactions: number;
    idempotentReplays: number;
    payloadConflicts: number;
    rateLimited429: number;
  };
  queue: {
    pending: number;
    processing: number;
    retrying: number;
    delivered: number;
    deadLetter: number;
    total: number;
  };
  dlqEvents: OutboxEventRecord[];
  recentOutbox: OutboxEventRecord[];
  recentTransactions: TransactionRecord[];
  recentLogs: ActivityLogRecord[];
  sampledAt: string;
}

export interface RelayHealthSnapshot {
  status: "ok" | "degraded";
  storageMode: "postgres" | "memory";
  dbConnected: boolean;
  dbLatencyMs: number;
  queueDepth: number;
  dlqCount: number;
  chaosMode: boolean;
  buildVersion: string;
  checkedAt: string;
}

export interface WorkerDeliveryOutcome {
  eventId: string;
  previousStatus: OutboxStatus;
  nextStatus: OutboxStatus;
  attempts: number;
  httpStatus: number | null;
  error: string | null;
  nextAttemptAt: string | null;
}

export interface WorkerTickResult {
  processed: number;
  delivered: number;
  retrying: number;
  deadLettered: number;
  outcomes: WorkerDeliveryOutcome[];
}
