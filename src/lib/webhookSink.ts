import { verifyWebhookSignature } from "@/lib/hmac";
import type { RelayStore } from "@/lib/store";

export interface WebhookSinkInput {
  rawBody: string;
  signatureHeader: string | null;
  timestampHeader: string | null;
  eventId?: string | null;
  store: RelayStore;
  secret?: string;
  nowSec?: number;
}

export interface WebhookSinkOutcome {
  status: number;
  body: Record<string, unknown>;
}

/**
 * Verifies HMAC-SHA256 webhook signature & timestamp in constant time,
 * then honors persistent Chaos Mode (returning 503 to exercise backoff + DLQ).
 */
export async function processWebhookSink(
  input: WebhookSinkInput
): Promise<WebhookSinkOutcome> {
  const verified = verifyWebhookSignature({
    rawBody: input.rawBody,
    signatureHeader: input.signatureHeader,
    timestampHeader: input.timestampHeader,
    secret: input.secret,
    nowSec: input.nowSec,
  });

  if (!verified.valid) {
    await input.store.appendActivityLog({
      module: "worker",
      kind: "dlq",
      httpStatus: 401,
      summary: `Webhook sink rejected invalid HMAC signature (${verified.reason}).`,
      meta: { eventId: input.eventId ?? null },
    });
    return {
      status: 401,
      body: {
        ok: false,
        verifiedSignature: false,
        error: verified.reason,
      },
    };
  }

  const chaosActive = await input.store.getChaosMode();
  if (chaosActive) {
    return {
      status: 503,
      body: {
        ok: false,
        verifiedSignature: true,
        chaosMode: true,
        eventId: input.eventId ?? null,
        error: "Chaos Mode active: simulated downstream webhook receiver 503 outage.",
      },
    };
  }

  return {
    status: 200,
    body: {
      ok: true,
      verifiedSignature: true,
      chaosMode: false,
      eventId: input.eventId ?? null,
      receivedAt: new Date().toISOString(),
    },
  };
}
