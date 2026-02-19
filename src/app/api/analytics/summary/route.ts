import { NextResponse } from "next/server";
import { getAnalyticsSummary } from "@/lib/in-memory-game-store";
import { getFrostRunnerSummaryFromSnowflake } from "@/lib/snowflake-telemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const snowflakeSummary = await getFrostRunnerSummaryFromSnowflake();

  if (snowflakeSummary) {
    return NextResponse.json(snowflakeSummary);
  }

  return NextResponse.json({
    ...getAnalyticsSummary(),
    source: "memory",
  });
}
