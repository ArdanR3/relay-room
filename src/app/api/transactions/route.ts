import { NextResponse } from "next/server";
import { getRelayStore } from "@/lib/store";
import {
  hashCanonicalPayload,
  IdempotencyKeySchema,
  TransactionPayloadSchema,
} from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const rawIdemKey = request.headers.get("idempotency-key");
  const keyCheck = IdempotencyKeySchema.safeParse(rawIdemKey ?? "");
  if (!keyCheck.success) {
    return NextResponse.json(
      {
        ok: false,
        error:
          keyCheck.error.issues[0]?.message ??
          "Missing or invalid Idempotency-Key header.",
        code: "INVALID_IDEMPOTENCY_KEY",
      },
      { status: 400 }
    );
  }

  let jsonBody: unknown;
  try {
    jsonBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Request body must be valid JSON.", code: "INVALID_JSON" },
      { status: 400 }
    );
  }

  const payloadCheck = TransactionPayloadSchema.safeParse(jsonBody);
  if (!payloadCheck.success) {
    return NextResponse.json(
      {
        ok: false,
        error: payloadCheck.error.issues[0]?.message ?? "Invalid transaction payload.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 }
    );
  }

  const store = getRelayStore();
  const rate = await store.consumeToken("global_api");

  const rateHeaders: Record<string, string> = {
    "X-RateLimit-Limit": String(rate.limit),
    "X-RateLimit-Remaining": String(rate.remaining),
    "X-RateLimit-Reset": String(rate.resetAtEpochSec),
    "Cache-Control": "no-store",
  };

  if (!rate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Rate limit exceeded. Retry after ${rate.retryAfterSec}s.`,
        code: "RATE_LIMIT_EXCEEDED",
        rateLimit: rate,
      },
      {
        status: 429,
        headers: {
          ...rateHeaders,
          "Retry-After": String(rate.retryAfterSec),
        },
      }
    );
  }

  const requestHash = hashCanonicalPayload(payloadCheck.data);
  const outcome = await store.processIdempotentTransaction({
    idempotencyKey: keyCheck.data,
    requestHash,
    customerId: payloadCheck.data.customerId,
    amountCents: payloadCheck.data.amountCents,
    currency: payloadCheck.data.currency,
    description: payloadCheck.data.description,
  });

  const headers: Record<string, string> = {
    ...rateHeaders,
    "X-Idempotent-Replayed": outcome.replayed ? "true" : "false",
  };

  return NextResponse.json(outcome.body, {
    status: outcome.status,
    headers,
  });
}
