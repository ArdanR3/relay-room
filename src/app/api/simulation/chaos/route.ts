import { NextResponse } from "next/server";
import { getRelayStore } from "@/lib/store";
import { ChaosToggleSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const store = getRelayStore();
  const chaosMode = await store.getChaosMode();
  return NextResponse.json(
    { ok: true, chaosMode },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = ChaosToggleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Expected boolean field 'enabled'." },
      { status: 400 }
    );
  }

  const store = getRelayStore();
  const chaosMode = await store.setChaosMode(parsed.data.enabled);
  return NextResponse.json(
    { ok: true, chaosMode },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
