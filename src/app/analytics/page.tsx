"use client";

import { ArrowLeft, BarChart3, ExternalLink, Snowflake } from "lucide-react";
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
import type { AnalyticsSummary } from "@/lib/game-events";

const API_URL = process.env.NEXT_PUBLIC_EVENTS_API_URL ?? "/api";
const DASHBOARD_URL = process.env.NEXT_PUBLIC_SNOWFLAKE_DASHBOARD_URL ?? "";

const brutalCardClass =
  "game-panel cyber-card rounded-none border-4 border-black shadow-[8px_8px_0_0_#111]";
const brutalButtonClass =
  "game-button cyber-button rounded-none border-4 border-black font-bold shadow-[4px_4px_0_0_#111] transition-transform hover:translate-y-[1px] hover:translate-x-[1px] active:translate-y-[3px] active:translate-x-[3px] active:shadow-none";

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

type StatCardProps = {
  title: string;
  value: string;
  accentClassName: string;
  icon: string;
};

function StatCard({ title, value, accentClassName, icon }: StatCardProps) {
  return (
    <article
      className={`stat-tile p-4 md:p-5 ${brutalCardClass} ${accentClassName}`}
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

  return (
    <main
      className={`frost-theme-base ${themeClassName} min-h-screen px-4 py-8 text-black md:px-8 md:py-10`}
    >
      <div className="cyber-filter mx-auto flex w-full max-w-7xl flex-col gap-6">
        <header className={`bg-[#ffe863] p-4 md:p-6 ${brutalCardClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.22em]">
                Frost Runner
              </p>
              <h1 className="mt-2 flex items-center gap-2 font-mono text-3xl font-black uppercase tracking-[0.08em] md:text-4xl">
                <Snowflake className="size-6" />
                Snowflake Analytics
              </h1>
              <p className="mt-2 text-sm font-semibold md:text-base">
                Open the Snowflake dashboard in a new tab and view summary cards
                here.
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
                className={`${brutalButtonClass} bg-black px-4 text-white`}
              >
                <Link href="/">
                  <ArrowLeft className="mr-1.5 size-4" />
                  Back To Game
                </Link>
              </Button>
            </div>
          </div>
        </header>

        <Card className={`${brutalCardClass} bg-[#00ddff]`}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-2xl font-black uppercase tracking-[0.08em]">
              <BarChart3 className="size-5" />
              Live Dashboard (Snowflake)
            </CardTitle>
            <CardDescription className="font-semibold text-black">
              Embed attempt plus fallback link.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {DASHBOARD_URL ? (
              <>
                <div className="overflow-hidden border-4 border-black bg-white shadow-[6px_6px_0_0_#111]">
                  <iframe
                    src={DASHBOARD_URL}
                    className="h-[600px] w-full rounded-none border-0"
                    title="Frost Runner Analytics Dashboard"
                  />
                </div>
                <div className="border-4 border-black bg-white p-3 text-xs font-black uppercase tracking-[0.1em] shadow-[4px_4px_0_0_#111]">
                  If this panel is blocked, Snowflake CSP prevents framing for
                  your account. Use the link below.
                </div>
              </>
            ) : (
              <div className="border-4 border-black bg-white p-4 text-sm font-black uppercase tracking-[0.12em] shadow-[6px_6px_0_0_#111]">
                NEXT_PUBLIC_SNOWFLAKE_DASHBOARD_URL is not set.
              </div>
            )}

            {DASHBOARD_URL ? (
              <Button
                asChild
                className={`${brutalButtonClass} w-fit bg-[#ff6b58] text-black`}
              >
                <a href={DASHBOARD_URL} target="_blank" rel="noreferrer">
                  <ExternalLink className="mr-1.5 size-4" />
                  Open Dashboard In New Tab
                </a>
              </Button>
            ) : null}
          </CardContent>
        </Card>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <StatCard
            title="Total Runs"
            value={loading ? "..." : totalRuns.toLocaleString()}
            icon="🎮"
            accentClassName="bg-[#45ff8f]"
          />
          <StatCard
            title="Avg Distance"
            value={loading ? "..." : formatOneDecimal(averageDistance)}
            icon="🏃"
            accentClassName="bg-[#ffe863]"
          />
          <StatCard
            title="Avg Shards"
            value={loading ? "..." : formatOneDecimal(averageShards)}
            icon="💎"
            accentClassName="bg-[#ff6b58]"
          />
        </section>

        {error ? (
          <div className="w-fit border-4 border-black bg-[#ff6b58] px-4 py-2 text-xs font-black uppercase tracking-[0.1em] shadow-[4px_4px_0_0_#111]">
            {error}
          </div>
        ) : null}
      </div>
    </main>
  );
}
