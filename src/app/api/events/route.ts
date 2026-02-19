import { NextResponse } from "next/server";
import { eventsIngestSchema } from "@/lib/game-events";
import { ingestEvents } from "@/lib/in-memory-game-store";
import { insertRawTelemetryEvents } from "@/lib/snowflake-telemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "Invalid JSON body.",
      },
      { status: 400 },
    );
  }

  const payload = eventsIngestSchema.safeParse(body);

  if (!payload.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Invalid events payload",
        details: payload.error.flatten(),
      },
      { status: 400 },
    );
  }

  const ingestResult = ingestEvents(payload.data.events);
  const rawEvents = payload.data.events.map((event) => ({
    eventId: event.eventId,
    eventTs: event.eventTs,
    gameId: "frost-runner",
    eventType: event.eventType,
    playerId: event.playerId,
    sessionId: event.sessionId,
    runId: event.runId,
    deviceType: event.deviceType,
    valueNum: event.distance,
    valueStr: event.obstacleType,
    metadata: {
      speedLevel: event.speedLevel,
      lane: event.lane ?? null,
      xPos: event.xPos ?? null,
      yPos: event.yPos ?? null,
      shardCount: event.shardCount ?? 0,
      reactionMs: event.reactionMs ?? null,
      ...(event.metadata ?? {}),
    },
  }));
  const snowflakeResult = await insertRawTelemetryEvents(rawEvents);

  return NextResponse.json(
    {
      ok: true,
      accepted: ingestResult.accepted,
      totalStored: ingestResult.totalStored,
      ingest: ingestResult,
      snowflake: snowflakeResult,
    },
    { status: snowflakeResult.error ? 207 : 202 },
  );
}
