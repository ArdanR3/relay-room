import { NextResponse } from "next/server";
import { getRelayStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(): Promise<NextResponse> {
  const store = getRelayStore();
  await store.resetSimulation();
  const metrics = await store.getMetrics();
  return NextResponse.json(
    { ok: true, metrics },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
