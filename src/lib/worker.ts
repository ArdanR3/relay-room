import type { BackoffOptions } from "@/lib/backoff";
import { getWebhookSigningSecret, signWebhookPayload } from "@/lib/hmac";
import type { RelayStore } from "@/lib/store";
import type {
  OutboxEventRecord,
  WorkerDeliveryOutcome,
  WorkerTickResult,
} from "@/lib/types";

export interface WebhookDispatchInput {
  url: string;
  rawBody: string;
  headers: Record<string, string>;
  event: OutboxEventRecord;
}

export interface WebhookDispatchResponse {
  ok: boolean;
  status: number | null;
  error?: string;
}

export type WebhookDispatchFn = (
  input: WebhookDispatchInput
) => Promise<WebhookDispatchResponse>;

async function defaultHttpDispatch(
  input: WebhookDispatchInput
): Promise<WebhookDispatchResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const res = await fetch(input.url, {
      method: "POST",
      headers: input.headers,
      body: input.rawBody,
      redirect: "manual",
      signal: controller.signal,
    });
    const text = await res.text().catch(() => "");
    if (res.ok) {
      return { ok: true, status: res.status };
    }
    return {
      ok: false,
      status: res.status,
      error: text.slice(0, 240) || `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      error: err instanceof Error ? err.message : "Network error delivering webhook.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface RunWorkerTickOptions {
  store: RelayStore;
  sinkUrl: string;
  limit?: number;
  forceDue?: boolean;
  signingSecret?: string;
  backoffOptions?: BackoffOptions;
  now?: Date;
  dispatchFn?: WebhookDispatchFn;
}

/**
 * Claims due outbox events atomically (SKIP LOCKED), signs each JSON payload with
 * HMAC-SHA256 + timestamp, delivers to /api/webhook-sink, and transitions states
 * through DELIVERED, RETRYING (exponential backoff + jitter), or DEAD_LETTER.
 */
export async function runWorkerTick(
  options: RunWorkerTickOptions
): Promise<WorkerTickResult> {
  const now = options.now ?? new Date();
  const limit = Math.max(1, Math.min(25, options.limit ?? 10));
  const secret = options.signingSecret ?? getWebhookSigningSecret();
  const dispatch = options.dispatchFn ?? defaultHttpDispatch;

  const claimed = await options.store.claimOutboxBatch(
    limit,
    now,
    Boolean(options.forceDue)
  );

  const outcomes: WorkerDeliveryOutcome[] = [];
  let delivered = 0;
  let retrying = 0;
  let deadLettered = 0;

  for (const event of claimed) {
    const rawBody = JSON.stringify(event.payload);
    const signed = signWebhookPayload(
      rawBody,
      secret,
      Math.floor(now.getTime() / 1000)
    );

    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-webhook-signature": signed.signatureHeader,
      "x-webhook-timestamp": String(signed.timestampSec),
      "x-webhook-event-id": event.id,
      "x-webhook-event-type": event.eventType,
    };

    const result = await dispatch({
      url: options.sinkUrl,
      rawBody,
      headers,
      event,
    });

    if (result.ok && result.status !== null && result.status >= 200 && result.status < 300) {
      const updated = await options.store.markOutboxDelivered(event.id, result.status, now);
      delivered += 1;
      outcomes.push({
        eventId: event.id,
        previousStatus: "PROCESSING",
        nextStatus: "DELIVERED",
        attempts: updated?.attempts ?? event.attempts + 1,
        httpStatus: result.status,
        error: null,
        nextAttemptAt: null,
      });
    } else {
      const failed = await options.store.markOutboxFailed(
        event.id,
        result.status,
        result.error ?? `Downstream webhook returned HTTP ${result.status ?? "error"}`,
        options.backoffOptions,
        now
      );
      if (failed?.movedToDlq) {
        deadLettered += 1;
      } else {
        retrying += 1;
      }
      outcomes.push({
        eventId: event.id,
        previousStatus: "PROCESSING",
        nextStatus: failed?.event.status ?? "RETRYING",
        attempts: failed?.event.attempts ?? event.attempts + 1,
        httpStatus: result.status,
        error: failed?.event.lastError ?? result.error ?? "Delivery failed",
        nextAttemptAt: failed?.movedToDlq ? null : (failed?.event.nextAttemptAt ?? null),
      });
    }
  }

  return {
    processed: claimed.length,
    delivered,
    retrying,
    deadLettered,
    outcomes,
  };
}
