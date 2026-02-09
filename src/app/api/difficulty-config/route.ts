import { NextResponse } from "next/server";
import { getDifficultyConfigForPlayer } from "@/lib/in-memory-game-store";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const playerId = url.searchParams.get("playerId") ?? undefined;

  return NextResponse.json(getDifficultyConfigForPlayer(playerId));
}
