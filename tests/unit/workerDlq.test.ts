import { describe, expect, it } from "vitest";
import { computeExponentialBackoffMs } from "@/lib/backoff";
import { MemoryRelayStore } from "@/lib/store";
import { hashCanonicalPayload } from "@/lib/validation";
import { processWebhookSink } from "@/lib/webhookSink";
import { runWorkerTick, type WebhookDispatchFn } from "@/lib/worker";

describe("Outbox Worker exponential backoff, Dead-Letter Queue, and DLQ Replay", () => {
  it("computes bounded exponential backoff with deterministic jitter", () => {
    const d1 = computeExponentialBackoffMs(1, {
      baseDelayMs: 1000,
      jitterRatio: 0.2,
      randomFn: () => 0.5,
    });
    const d2 = computeExponentialBackoffMs(2, {
      baseDelayMs: 1000,
      jitterRatio: 0.2,
      randomFn: () => 0.5,
    });
    const d3 = computeExponentialBackoffMs(3, {
      baseDelayMs: 1000,
      jitterRatio: 0.2,
      randomFn: () => 0.5,
    });

    expect(d1).toBe(1100);
    expect(d2).toBe(2200);
    expect(d3).toBe(4400);
  });

  it("retries under Chaos Mode with exponential backoff, moves to DEAD_LETTER, and delivers after DLQ replay", async () => {
    const store = new MemoryRelayStore({ maxAttempts: 3 });
    const secret = "worker-dlq-test-secret";

    const createDirectSinkDispatch = (nowDate: Date): WebhookDispatchFn => {
      return async (input) => {
        const res = await processWebhookSink({
          rawBody: input.rawBody,
          signatureHeader: input.headers["x-webhook-signature"] ?? null,
          timestampHeader: input.headers["x-webhook-timestamp"] ?? null,
          eventId: input.headers["x-webhook-event-id"] ?? null,
          store,
          secret,
          nowSec: Math.floor(nowDate.getTime() / 1000),
        });
        return {
          ok: res.status >= 200 && res.status < 300,
          status: res.status,
          error: typeof res.body.error === "string" ? res.body.error : undefined,
        };
      };
    };

    const t0 = new Date("2026-12-15T01:00:00.000Z");
    const payload = {
      customerId: "cust_chaos",
      amountCents: 31000,
      currency: "USD",
      description: "Chaos DLQ verification order",
    };

    await store.setChaosMode(true);
    const created = await store.processIdempotentTransaction(
      {
        idempotencyKey: "idem-chaos-01",
        requestHash: hashCanonicalPayload(payload),
        ...payload,
      },
      t0
    );
    expect(created.kind).toBe("created");
    const eventId = created.kind === "created" ? created.body.outboxEventId : "";

    const backoff = { baseDelayMs: 1000, jitterRatio: 0.1, randomFn: () => 0 };

    // Attempt 1 -> 503 Chaos -> RETRYING (+1000ms)
    const tick1 = await runWorkerTick({
      store,
      sinkUrl: "http://internal/api/webhook-sink",
      signingSecret: secret,
      backoffOptions: backoff,
      now: t0,
      dispatchFn: createDirectSinkDispatch(t0),
    });
    expect(tick1.processed).toBe(1);
    expect(tick1.retrying).toBe(1);
    expect(tick1.outcomes[0]?.httpStatus).toBe(503);
    expect(tick1.outcomes[0]?.nextStatus).toBe("RETRYING");

    // Tick too early (+500ms) must respect nextAttemptAt and claim 0 events
    const tEarly = new Date(t0.getTime() + 500);
    const tickEarly = await runWorkerTick({
      store,
      sinkUrl: "http://internal/api/webhook-sink",
      signingSecret: secret,
      backoffOptions: backoff,
      now: tEarly,
      dispatchFn: createDirectSinkDispatch(tEarly),
    });
    expect(tickEarly.processed).toBe(0);

    // Attempt 2 (+1000ms) -> 503 Chaos -> RETRYING (+2000ms)
    const t2 = new Date(t0.getTime() + 1000);
    const tick2 = await runWorkerTick({
      store,
      sinkUrl: "http://internal/api/webhook-sink",
      signingSecret: secret,
      backoffOptions: backoff,
      now: t2,
      dispatchFn: createDirectSinkDispatch(t2),
    });
    expect(tick2.processed).toBe(1);
    expect(tick2.retrying).toBe(1);
    expect(tick2.outcomes[0]?.attempts).toBe(2);

    // Attempt 3 (+2000ms) -> exhausts maxAttempts (3) -> DEAD_LETTER
    const t3 = new Date(t2.getTime() + 2000);
    const tick3 = await runWorkerTick({
      store,
      sinkUrl: "http://internal/api/webhook-sink",
      signingSecret: secret,
      backoffOptions: backoff,
      now: t3,
      dispatchFn: createDirectSinkDispatch(t3),
    });
    expect(tick3.processed).toBe(1);
    expect(tick3.deadLettered).toBe(1);
    expect(tick3.outcomes[0]?.nextStatus).toBe("DEAD_LETTER");

    const metricsInDlq = await store.getMetrics(t3);
    expect(metricsInDlq.queue.deadLetter).toBe(1);
    expect(metricsInDlq.dlqEvents[0]?.id).toBe(eventId);

    // Restore downstream sink (Chaos OFF), Replay DLQ event, and deliver cleanly
    await store.setChaosMode(false);
    const replayed = await store.replayDlqEvent(eventId, t3);
    expect(replayed.ok).toBe(true);
    expect(replayed.event?.status).toBe("PENDING");

    const t4 = new Date(t3.getTime() + 50);
    const tick4 = await runWorkerTick({
      store,
      sinkUrl: "http://internal/api/webhook-sink",
      signingSecret: secret,
      backoffOptions: backoff,
      now: t4,
      dispatchFn: createDirectSinkDispatch(t4),
    });
    expect(tick4.processed).toBe(1);
    expect(tick4.delivered).toBe(1);
    expect(tick4.outcomes[0]?.httpStatus).toBe(200);

    const finalMetrics = await store.getMetrics(t4);
    expect(finalMetrics.queue.deadLetter).toBe(0);
    expect(finalMetrics.queue.delivered).toBe(1);
  });
});
