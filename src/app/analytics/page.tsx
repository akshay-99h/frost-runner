"use client";

import {
  Activity,
  ArrowLeft,
  BarChart3,
  ExternalLink,
  Gauge,
  Snowflake,
  Wifi,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useVisualTheme } from "@/hooks/use-visual-theme";
import type { AnalyticsSummary, GameEventType } from "@/lib/game-events";

const API_URL = process.env.NEXT_PUBLIC_EVENTS_API_URL ?? "/api";
const DASHBOARD_URL = process.env.NEXT_PUBLIC_SNOWFLAKE_DASHBOARD_URL ?? "";

const brutalCardClass =
  "game-panel cyber-card rounded-none border-4 border-black shadow-[8px_8px_0_0_#111]";
const brutalButtonClass =
  "game-button cyber-button rounded-none border-4 border-black font-bold shadow-[4px_4px_0_0_#111] transition-transform hover:translate-y-[1px] hover:translate-x-[1px] active:translate-y-[3px] active:translate-x-[3px] active:shadow-none";

type StatTone = "cyan" | "mint" | "pink" | "amber";

type StatCardProps = {
  title: string;
  value: string;
  icon: string;
  tone: StatTone;
  isCyberpunk: boolean;
};

function formatOneDecimal(value: number): string {
  return value.toFixed(1);
}

function getTotalRuns(summary: AnalyticsSummary | null): number {
  if (!summary) {
    return 0;
  }

  return summary.TOTAL_RUNS ?? summary.totalRuns;
}

function getAverageDistance(summary: AnalyticsSummary | null): number {
  if (!summary) {
    return 0;
  }

  return summary.AVG_DISTANCE ?? summary.avgDistance;
}

function getAverageShards(summary: AnalyticsSummary | null): number {
  if (!summary) {
    return 0;
  }

  return summary.AVG_SHARDS ?? summary.avgShards;
}

function StatCard({ title, value, icon, tone, isCyberpunk }: StatCardProps) {
  const classByTone = isCyberpunk
    ? {
        cyan: "bg-[#061733] text-[#9ff7ff]",
        mint: "bg-[#082b26] text-[#b7ffd7]",
        pink: "bg-[#2b1127] text-[#ffd2f3]",
        amber: "bg-[#2b260a] text-[#fff3a3]",
      }
    : {
        cyan: "bg-[#00ddff] text-black",
        mint: "bg-[#45ff8f] text-black",
        pink: "bg-[#ff6b58] text-black",
        amber: "bg-[#ffe863] text-black",
      };

  return (
    <article
      className={`stat-tile p-4 md:p-5 ${brutalCardClass} ${classByTone[tone]}`}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-black uppercase tracking-[0.12em]">
          {title}
        </h3>
        <span className="text-2xl">{icon}</span>
      </div>
      <p className="mt-3 text-3xl font-black md:text-4xl">{value}</p>
    </article>
  );
}

export default function AnalyticsPage() {
  const { mode: themeMode, themeClassName, toggleMode } = useVisualTheme();
  const isCyberpunk = themeMode === "cyberpunk";
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch(`${API_URL}/analytics/summary`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Summary request failed with ${response.status}`);
        }

        return response.json();
      })
      .then((data: AnalyticsSummary) => {
        setSummary(data);
        setError(null);
      })
      .catch((requestError) => {
        if ((requestError as Error).name === "AbortError") {
          return;
        }

        setError("Could not load API summary right now.");
      })
      .finally(() => {
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, []);

  const totalRuns = useMemo(() => getTotalRuns(summary), [summary]);
  const averageDistance = useMemo(() => getAverageDistance(summary), [summary]);
  const averageShards = useMemo(() => getAverageShards(summary), [summary]);
  const totalEvents = summary?.totalEvents ?? 0;
  const topFailureBucket = summary?.topFailureBucket ?? "No collisions yet";

  const eventRows = useMemo(
    () =>
      (
        [
          "run_start",
          "jump",
          "collision",
          "speed_level_change",
          "shard_collect",
          "run_end",
        ] satisfies GameEventType[]
      ).map((eventType) => ({
        eventType,
        count: summary?.totalsByType[eventType] ?? 0,
      })),
    [summary],
  );

  return (
    <main
      className={`frost-theme-base ${themeClassName} min-h-screen px-4 py-8 md:px-8 md:py-10 ${isCyberpunk ? "text-[#ecffff]" : "text-black"}`}
    >
      <div className="cyber-filter mx-auto flex w-full max-w-7xl flex-col gap-6">
        <header
          className={`${isCyberpunk ? "bg-[#12001f]" : "bg-[#ffe863]"} p-4 md:p-6 ${brutalCardClass} relative overflow-hidden`}
        >
          {isCyberpunk ? (
            <>
              <div className="absolute -right-16 -top-10 h-32 w-36 border-3 border-black bg-[#23043e]" />
              <div className="absolute -right-8 bottom-7 h-12 w-28 border-3 border-black bg-[#1c2048]" />
            </>
          ) : (
            <>
              <div className="absolute -right-12 -top-10 h-28 w-28 rotate-12 border-4 border-black bg-[#ff6b58]" />
              <div className="absolute -right-6 bottom-5 h-12 w-24 rotate-12 border-4 border-black bg-[#00ddff]" />
            </>
          )}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-3">
              <p className="text-xs font-black tracking-[0.3em]">
                {isCyberpunk
                  ? "SNOWFLAKE // ANALYTICS CHANNEL"
                  : "FROST RUNNER ANALYTICS"}
              </p>
              <h1 className="flex items-center gap-2 font-mono text-3xl font-black uppercase tracking-[0.08em] md:text-4xl">
                <Snowflake className="size-6" />
                {isCyberpunk ? "Neon Data Deck" : "Snowflake Command Deck"}
              </h1>
              <p
                className={`max-w-3xl text-sm font-semibold md:text-base ${isCyberpunk ? "text-[#c7f7ff]" : ""}`}
              >
                Snowflake blocks iframe embedding for your account policy, so
                this page uses Next.js cards and opens the dashboard in a new
                tab.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <ThemeModeToggle
                mode={themeMode}
                onToggle={toggleMode}
                className={`${brutalButtonClass} h-8 border-2 px-2.5`}
              />
              <Button
                asChild
                className={`${brutalButtonClass} ${isCyberpunk ? "bg-[#130323] text-[#2ef3ff]" : "bg-black text-white"} px-4`}
              >
                <Link href="/">
                  <ArrowLeft className="mr-1.5 size-4" />
                  Back To Game
                </Link>
              </Button>
            </div>
          </div>
        </header>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Total Runs"
            value={loading ? "..." : totalRuns.toLocaleString()}
            icon="🎮"
            tone="mint"
            isCyberpunk={isCyberpunk}
          />
          <StatCard
            title="Avg Distance"
            value={loading ? "..." : `${formatOneDecimal(averageDistance)}m`}
            icon="🏃"
            tone="cyan"
            isCyberpunk={isCyberpunk}
          />
          <StatCard
            title="Avg Shards"
            value={loading ? "..." : formatOneDecimal(averageShards)}
            icon="💎"
            tone="pink"
            isCyberpunk={isCyberpunk}
          />
          <StatCard
            title="Total Events"
            value={loading ? "..." : totalEvents.toLocaleString()}
            icon="⚡"
            tone="amber"
            isCyberpunk={isCyberpunk}
          />
        </section>

        <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
          <Card
            className={`${brutalCardClass} ${isCyberpunk ? "bg-[#071739]" : "bg-[#00ddff]"}`}
          >
            <CardHeader>
              <CardTitle
                className={`flex items-center gap-2 text-xl font-black uppercase tracking-[0.08em] ${isCyberpunk ? "text-[#f3ffff]" : ""}`}
              >
                <Activity className="size-5" />
                {isCyberpunk ? "Signal Breakdown" : "Event Breakdown"}
              </CardTitle>
              <CardDescription
                className={`font-semibold ${isCyberpunk ? "text-[#d2f7ff]" : "text-black"}`}
              >
                Live rollup from <code>{API_URL}/analytics/summary</code>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div
                className={`stat-tile border-3 border-black p-2 text-xs font-black uppercase tracking-[0.12em] shadow-[2px_2px_0_0_#111] ${isCyberpunk ? "bg-[#10213f] text-[#d0f9ff]" : "bg-white text-black"}`}
              >
                <p>Top Failure Bucket</p>
                <p className="mt-1 text-sm font-black">{topFailureBucket}</p>
              </div>

              <div className="space-y-2">
                {eventRows.map(({ eventType, count }) => (
                  <div
                    key={eventType}
                    className={`stat-tile flex items-center justify-between border-3 border-black px-2 py-1.5 text-xs shadow-[2px_2px_0_0_#111] ${isCyberpunk ? "bg-[#0f1d3c] text-[#e8fcff]" : "bg-white text-black"}`}
                  >
                    <span className="font-black uppercase tracking-[0.1em]">
                      {eventType.replaceAll("_", " ")}
                    </span>
                    <span className="font-black">{count}</span>
                  </div>
                ))}
              </div>

              {error ? (
                <div className="stat-tile border-3 border-black bg-[#ff6b58] p-2 text-xs font-black uppercase tracking-[0.08em] shadow-[2px_2px_0_0_#111]">
                  <p className="flex items-center gap-2">
                    <WifiOff className="size-4" />
                    {error}
                  </p>
                </div>
              ) : (
                <div
                  className={`stat-tile border-3 border-black p-2 text-xs font-black uppercase tracking-[0.08em] shadow-[2px_2px_0_0_#111] ${isCyberpunk ? "bg-[#0c1d38] text-[#c7f7ff]" : "bg-white text-black"}`}
                >
                  <p className="flex items-center gap-2">
                    <Wifi className="size-4" />
                    API summary synced
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card
              className={`${brutalCardClass} ${isCyberpunk ? "bg-[#17052c]" : "bg-[#ff6b58]"}`}
            >
              <CardHeader>
                <CardTitle
                  className={`flex items-center gap-2 text-xl font-black uppercase tracking-[0.08em] ${isCyberpunk ? "text-[#f3ffff]" : ""}`}
                >
                  <BarChart3 className="size-5" />
                  Snowflake Dashboard
                </CardTitle>
                <CardDescription
                  className={`font-semibold ${isCyberpunk ? "text-[#ffd7ff]" : "text-black"}`}
                >
                  Open the shared Snowflake dashboard in a separate tab.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {DASHBOARD_URL ? (
                  <>
                    <div
                      className={`stat-tile border-3 border-black p-2 text-xs shadow-[2px_2px_0_0_#111] ${isCyberpunk ? "bg-[#290845] text-[#ffd8ff]" : "bg-white text-black"}`}
                    >
                      <p className="font-black uppercase tracking-[0.12em]">
                        Shared Link
                      </p>
                      <p className="mt-1 break-all text-xs font-black normal-case tracking-normal">
                        {DASHBOARD_URL}
                      </p>
                    </div>
                    <Button
                      asChild
                      className={`${brutalButtonClass} ${isCyberpunk ? "bg-[#2ef3ff] text-[#02040c]" : "bg-black text-white"} w-full sm:w-fit`}
                    >
                      <a href={DASHBOARD_URL} target="_blank" rel="noreferrer">
                        <ExternalLink className="mr-1.5 size-4" />
                        Open Dashboard
                      </a>
                    </Button>
                  </>
                ) : (
                  <div
                    className={`stat-tile border-3 border-black p-2 text-xs font-black uppercase tracking-[0.08em] shadow-[2px_2px_0_0_#111] ${isCyberpunk ? "bg-[#290845] text-[#ffd8ff]" : "bg-white text-black"}`}
                  >
                    Set <code>NEXT_PUBLIC_SNOWFLAKE_DASHBOARD_URL</code> in
                    environment variables.
                  </div>
                )}
              </CardContent>
            </Card>

            <Card
              className={`${brutalCardClass} ${isCyberpunk ? "bg-[#0a2e2b]" : "bg-[#45ff8f]"}`}
            >
              <CardHeader>
                <CardTitle
                  className={`flex items-center gap-2 text-xl font-black uppercase tracking-[0.08em] ${isCyberpunk ? "text-[#f3ffff]" : ""}`}
                >
                  <Gauge className="size-5" />
                  Runtime Notes
                </CardTitle>
              </CardHeader>
              <CardContent
                className={`space-y-2 text-xs font-black uppercase tracking-[0.08em] ${isCyberpunk ? "text-[#d2fff7]" : ""}`}
              >
                <p className="stat-tile border-3 border-black bg-white p-2 text-black shadow-[2px_2px_0_0_#111]">
                  Dashboard opens in a new tab to avoid Snowflake CSP frame
                  errors.
                </p>
                <p className="stat-tile border-3 border-black bg-white p-2 text-black shadow-[2px_2px_0_0_#111]">
                  Use Vercel env vars for API URL and dashboard URL.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </main>
  );
}
