import { NextResponse } from "next/server";
import { z } from "zod";
import { getRelayStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EventIdSchema = z.string().uuid("Event ID must be a valid UUID.");

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await context.params;
  const idCheck = EventIdSchema.safeParse(id);
  if (!idCheck.success) {
    return NextResponse.json(
      { ok: false, error: idCheck.error.issues[0]?.message ?? "Invalid event ID." },
      { status: 400 }
    );
  }

  const store = getRelayStore();
  const outcome = await store.replayDlqEvent(idCheck.data);

  if (!outcome.ok) {
    return NextResponse.json(
      { ok: false, error: outcome.error },
      { status: outcome.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { ok: true, event: outcome.event },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
