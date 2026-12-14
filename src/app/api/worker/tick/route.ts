import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getRelayStore } from "@/lib/store";
import { WorkerTickBodySchema } from "@/lib/validation";
import { runWorkerTick } from "@/lib/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveSinkUrl(request: Request): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) {
    return `${configured.replace(/\/+$/, "")}/api/webhook-sink`;
  }
  const parsed = new URL(request.url);
  return `${parsed.origin}/api/webhook-sink`;
}

function isValidCronAuthorization(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return true;
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(request: Request): Promise<NextResponse> {
  if (!isValidCronAuthorization(request)) {
    return NextResponse.json({ ok: false, error: "Unauthorized cron request." }, { status: 401 });
  }

  const store = getRelayStore();
  const result = await runWorkerTick({
    store,
    sinkUrl: resolveSinkUrl(request),
    limit: 15,
  });

  return NextResponse.json(
    { ok: true, ...result },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request): Promise<NextResponse> {
  let parsedBody: { limit?: number; forceDue?: boolean } | undefined;
  const rawText = await request.text();
  if (rawText.trim().length > 0) {
    try {
      const json = JSON.parse(rawText);
      const checked = WorkerTickBodySchema.safeParse(json);
      if (!checked.success) {
        return NextResponse.json(
          { ok: false, error: checked.error.issues[0]?.message ?? "Invalid tick payload." },
          { status: 400 }
        );
      }
      parsedBody = checked.data;
    } catch {
      return NextResponse.json(
        { ok: false, error: "Malformed JSON body." },
        { status: 400 }
      );
    }
  }

  const store = getRelayStore();
  const result = await runWorkerTick({
    store,
    sinkUrl: resolveSinkUrl(request),
    limit: parsedBody?.limit ?? 12,
    forceDue: Boolean(parsedBody?.forceDue),
  });

  return NextResponse.json(
    { ok: true, ...result },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
