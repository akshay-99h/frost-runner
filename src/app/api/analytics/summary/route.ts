import { NextResponse } from "next/server";
import { getAnalyticsSummary } from "@/lib/in-memory-game-store";

export async function GET() {
  return NextResponse.json(getAnalyticsSummary());
}
