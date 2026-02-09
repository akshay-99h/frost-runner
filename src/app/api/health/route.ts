import { NextResponse } from "next/server";
import { getRuntimeHealth } from "@/lib/in-memory-game-store";

export async function GET() {
  return NextResponse.json(getRuntimeHealth());
}
