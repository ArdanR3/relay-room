import { NextResponse } from "next/server";
import { getRelayStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const store = getRelayStore();
  const metrics = await store.getMetrics();
  return NextResponse.json(metrics, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
