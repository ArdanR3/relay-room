import { NextResponse } from "next/server";
import { getRelayStore } from "@/lib/store";
import { processWebhookSink } from "@/lib/webhookSink";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const rawBody = await request.text();
  const store = getRelayStore();

  const outcome = await processWebhookSink({
    rawBody,
    signatureHeader: request.headers.get("x-webhook-signature"),
    timestampHeader: request.headers.get("x-webhook-timestamp"),
    eventId: request.headers.get("x-webhook-event-id"),
    store,
  });

  return NextResponse.json(outcome.body, {
    status: outcome.status,
    headers: { "Cache-Control": "no-store" },
  });
}
