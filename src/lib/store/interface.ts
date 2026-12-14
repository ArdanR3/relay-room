import type { BackoffOptions } from "@/lib/backoff";
import type {
  ActivityKind,
  CreateTransactionInput,
  ModuleId,
  OutboxEventRecord,
  RateLimitConsumeResult,
  RelayHealthSnapshot,
  RelayMetricsSnapshot,
  TransactionOutcome,
} from "@/lib/types";

export interface BucketConfig {
  capacity: number;
  refillRatePerSec: number;
}

export const DEFAULT_BUCKET_KEY = "global_api";
export const DEFAULT_BUCKET_CONFIG: BucketConfig = {
  capacity: 12,
  refillRatePerSec: 2,
};

export interface ReplayDlqResult {
  ok: boolean;
  event?: OutboxEventRecord;
  error?: string;
  status: number;
}

export interface MarkFailedResult {
  event: OutboxEventRecord;
  movedToDlq: boolean;
}

export interface RelayStore {
  readonly mode: "postgres" | "memory";

  consumeToken(
    bucketKey?: string,
    now?: Date,
    config?: Partial<BucketConfig>
  ): Promise<RateLimitConsumeResult>;

  processIdempotentTransaction(
    input: CreateTransactionInput,
    now?: Date
  ): Promise<TransactionOutcome>;

  claimOutboxBatch(
    limit: number,
    now?: Date,
    forceDue?: boolean
  ): Promise<OutboxEventRecord[]>;

  markOutboxDelivered(
    eventId: string,
    httpStatus: number,
    now?: Date
  ): Promise<OutboxEventRecord | null>;

  markOutboxFailed(
    eventId: string,
    httpStatus: number | null,
    errorMessage: string,
    backoffOptions?: BackoffOptions,
    now?: Date
  ): Promise<MarkFailedResult | null>;

  replayDlqEvent(eventId: string, now?: Date): Promise<ReplayDlqResult>;

  getChaosMode(): Promise<boolean>;
  setChaosMode(enabled: boolean): Promise<boolean>;

  appendActivityLog(entry: {
    module: ModuleId;
    kind: ActivityKind;
    httpStatus: number | null;
    summary: string;
    meta?: Record<string, unknown> | null;
    now?: Date;
  }): Promise<void>;

  getMetrics(now?: Date): Promise<RelayMetricsSnapshot>;
  getHealth(now?: Date): Promise<RelayHealthSnapshot>;
  resetSimulation(now?: Date): Promise<void>;
}
