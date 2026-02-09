import { NextResponse } from "next/server";
import { eventsIngestSchema } from "@/lib/game-events";
import { ingestEvents } from "@/lib/in-memory-game-store";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const payload = eventsIngestSchema.safeParse(body);

  if (!payload.success) {
    return NextResponse.json(
      {
        message: "Invalid events payload",
        issues: payload.error.flatten(),
      },
      { status: 400 },
    );
  }

  return NextResponse.json(ingestEvents(payload.data.events), { status: 202 });
}
