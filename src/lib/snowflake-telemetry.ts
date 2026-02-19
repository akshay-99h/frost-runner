import "server-only";
import { executeSnowflakeQuery, isSnowflakeConfigured } from "@/lib/snowflake-client";

const DEFAULT_DATABASE = "SNOW_GAMES_DB";
const DEFAULT_SCHEMA = "TELEMETRY";
const INSERT_BATCH_SIZE = 200;

type NumericLike = number | string | null | undefined;

type AggregateRow = {
  TOTAL_EVENTS: NumericLike;
  TOTAL_SESSIONS: NumericLike;
  TOTAL_PLAYERS: NumericLike;
  TOTAL_RUNS: NumericLike;
  LATEST_EVENT_TS: Date | string | null;
};

type EventTypeRow = {
  EVENT_TYPE: string | null;
  EVENT_COUNT: NumericLike;
};

type KpiRow = {
  EVENTS_LAST_5M: NumericLike;
  ACTIVE_PLAYERS_2M: NumericLike;
  AVG_VALUE_30M: NumericLike;
  MAX_VALUE_30M: NumericLike;
};

type TimelineRow = {
  TIME_BUCKET: Date | string;
  EVENT_COUNT: NumericLike;
};

type LeaderboardRow = {
  PLAYER_ID: string | null;
  TOTAL_VALUE: NumericLike;
  EVENT_COUNT: NumericLike;
};

type FailureBucketRow = {
  FAILURE_BUCKET: string | null;
};

type FrostAvgRow = {
  AVG_DISTANCE: NumericLike;
  AVG_SHARDS: NumericLike;
};

export type RawTelemetryEvent = {
  eventId: string;
  eventTs: string;
  gameId: string;
  eventType: string;
  playerId: string;
  sessionId: string;
  runId?: string;
  deviceType?: string;
  valueNum?: number;
  valueStr?: string;
  metadata?: Record<string, unknown>;
};

export type SnowflakeIngestResult = {
  enabled: boolean;
  inserted: number;
  error: string | null;
};

export type SnowflakeGameSummary = {
  gameId: string;
  totalEvents: number;
  totalSessions: number;
  totalPlayers: number;
  totalRuns: number;
  totalsByType: Record<string, number>;
  latestEventTs: string | null;
  topFailureBucket: string | null;
  kpis: {
    eventsLast5m: number;
    activePlayers2m: number;
    avgValue30m: number;
    maxValue30m: number;
  };
  timeline: Array<{
    timeBucket: string;
    eventCount: number;
  }>;
  leaderboard: Array<{
    playerId: string;
    totalValue: number;
    eventCount: number;
  }>;
  source: "snowflake";
};

export type SnowflakeFrostSummary = {
  totalEvents: number;
  totalRuns: number;
  totalsByType: Record<
    | "run_start"
    | "jump"
    | "collision"
    | "speed_level_change"
    | "shard_collect"
    | "run_end",
    number
  >;
  topFailureBucket: string | null;
  avgDistance: number;
  avgShards: number;
  TOTAL_RUNS: number;
  AVG_DISTANCE: number;
  AVG_SHARDS: number;
  timeline: Array<{
    timeBucket: string;
    eventCount: number;
  }>;
  leaderboard: Array<{
    playerId: string;
    totalValue: number;
    eventCount: number;
  }>;
  kpis: {
    eventsLast5m: number;
    activePlayers2m: number;
    avgValue30m: number;
    maxValue30m: number;
  };
  source: "snowflake";
};

function normalizeIdentifier(value: string | undefined, fallback: string): string {
  const resolved = value?.trim() || fallback;
  if (/^[A-Za-z0-9_]+$/.test(resolved)) {
    return resolved.toUpperCase();
  }

  return fallback;
}

function toNumber(value: NumericLike): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
}

function toIsoString(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

function chunkEvents(events: RawTelemetryEvent[], size: number): RawTelemetryEvent[][] {
  const chunks: RawTelemetryEvent[][] = [];

  for (let index = 0; index < events.length; index += size) {
    chunks.push(events.slice(index, index + size));
  }

  return chunks;
}

function getRawTableName(): string {
  const database = normalizeIdentifier(process.env.SNOWFLAKE_DATABASE, DEFAULT_DATABASE);
  const schema = normalizeIdentifier(process.env.SNOWFLAKE_SCHEMA, DEFAULT_SCHEMA);
  return `${database}.${schema}.GAME_EVENTS_RAW`;
}

export async function insertRawTelemetryEvents(
  events: RawTelemetryEvent[],
): Promise<SnowflakeIngestResult> {
  if (events.length === 0) {
    return {
      enabled: isSnowflakeConfigured(),
      inserted: 0,
      error: null,
    };
  }

  if (!isSnowflakeConfigured()) {
    return {
      enabled: false,
      inserted: 0,
      error: null,
    };
  }

  const tableName = getRawTableName();
  let inserted = 0;

  try {
    const batches = chunkEvents(events, INSERT_BATCH_SIZE);

    for (const batch of batches) {
      const placeholders = batch
        .map(
          () =>
            "(?, TO_TIMESTAMP_NTZ(?), ?, ?, ?, ?, ?, ?, ?, ?, PARSE_JSON(?))",
        )
        .join(", ");

      const sqlText = `
        INSERT INTO ${tableName}
          (EVENT_ID, EVENT_TS, GAME_ID, EVENT_TYPE, PLAYER_ID, SESSION_ID, RUN_ID, DEVICE_TYPE, VALUE_NUM, VALUE_STR, METADATA)
        VALUES ${placeholders}
      `;

      const binds: unknown[] = [];

      for (const event of batch) {
        binds.push(
          event.eventId,
          event.eventTs,
          event.gameId,
          event.eventType,
          event.playerId,
          event.sessionId,
          event.runId ?? null,
          event.deviceType ?? null,
          event.valueNum ?? null,
          event.valueStr ?? null,
          JSON.stringify(event.metadata ?? null),
        );
      }

      await executeSnowflakeQuery(sqlText, binds);
      inserted += batch.length;
    }

    return {
      enabled: true,
      inserted,
      error: null,
    };
  } catch (error) {
    return {
      enabled: true,
      inserted,
      error:
        error instanceof Error
          ? error.message
          : "Unknown Snowflake ingestion error",
    };
  }
}

export async function getGameAnalyticsSummaryFromSnowflake(
  gameId: string,
): Promise<SnowflakeGameSummary | null> {
  if (!isSnowflakeConfigured()) {
    return null;
  }

  const tableName = getRawTableName();

  try {
    const aggregateRows = await executeSnowflakeQuery<AggregateRow>(
      `
        SELECT
          COUNT(*) AS TOTAL_EVENTS,
          COUNT(DISTINCT SESSION_ID) AS TOTAL_SESSIONS,
          COUNT(DISTINCT PLAYER_ID) AS TOTAL_PLAYERS,
          COUNT(DISTINCT RUN_ID) AS TOTAL_RUNS,
          MAX(EVENT_TS) AS LATEST_EVENT_TS
        FROM ${tableName}
        WHERE GAME_ID = ?
      `,
      [gameId],
    );

    const byTypeRows = await executeSnowflakeQuery<EventTypeRow>(
      `
        SELECT EVENT_TYPE, COUNT(*) AS EVENT_COUNT
        FROM ${tableName}
        WHERE GAME_ID = ?
        GROUP BY EVENT_TYPE
      `,
      [gameId],
    );

    const kpiRows = await executeSnowflakeQuery<KpiRow>(
      `
        SELECT
          COUNT_IF(EVENT_TS > DATEADD(minute, -5, CURRENT_TIMESTAMP())) AS EVENTS_LAST_5M,
          COUNT(DISTINCT IFF(EVENT_TS > DATEADD(minute, -2, CURRENT_TIMESTAMP()), PLAYER_ID, NULL)) AS ACTIVE_PLAYERS_2M,
          ROUND(AVG(IFF(EVENT_TS > DATEADD(minute, -30, CURRENT_TIMESTAMP()), VALUE_NUM, NULL)), 2) AS AVG_VALUE_30M,
          MAX(IFF(EVENT_TS > DATEADD(minute, -30, CURRENT_TIMESTAMP()), VALUE_NUM, NULL)) AS MAX_VALUE_30M
        FROM ${tableName}
        WHERE GAME_ID = ?
      `,
      [gameId],
    );

    const timelineRows = await executeSnowflakeQuery<TimelineRow>(
      `
        SELECT
          DATE_TRUNC('minute', EVENT_TS) AS TIME_BUCKET,
          COUNT(*) AS EVENT_COUNT
        FROM ${tableName}
        WHERE GAME_ID = ?
          AND EVENT_TS > DATEADD(minute, -60, CURRENT_TIMESTAMP())
        GROUP BY DATE_TRUNC('minute', EVENT_TS)
        ORDER BY TIME_BUCKET ASC
      `,
      [gameId],
    );

    const leaderboardRows = await executeSnowflakeQuery<LeaderboardRow>(
      `
        SELECT
          PLAYER_ID,
          COALESCE(SUM(VALUE_NUM), 0) AS TOTAL_VALUE,
          COUNT(*) AS EVENT_COUNT
        FROM ${tableName}
        WHERE GAME_ID = ?
          AND EVENT_TS > DATEADD(minute, -60, CURRENT_TIMESTAMP())
        GROUP BY PLAYER_ID
        ORDER BY TOTAL_VALUE DESC, EVENT_COUNT DESC
        LIMIT 10
      `,
      [gameId],
    );

    const failureRows = await executeSnowflakeQuery<FailureBucketRow>(
      `
        SELECT
          CONCAT(
            TO_VARCHAR(FLOOR(COALESCE(VALUE_NUM, 0) / 200) * 200),
            '-',
            TO_VARCHAR(FLOOR(COALESCE(VALUE_NUM, 0) / 200) * 200 + 199)
          ) AS FAILURE_BUCKET
        FROM ${tableName}
        WHERE GAME_ID = ?
          AND EVENT_TYPE = 'collision'
        GROUP BY FAILURE_BUCKET
        ORDER BY COUNT(*) DESC
        LIMIT 1
      `,
      [gameId],
    );

    const aggregate = aggregateRows[0];
    const kpis = kpiRows[0];

    const totalsByType: Record<string, number> = {};
    for (const row of byTypeRows) {
      if (!row.EVENT_TYPE) {
        continue;
      }

      totalsByType[row.EVENT_TYPE] = toNumber(row.EVENT_COUNT);
    }

    return {
      gameId,
      totalEvents: toNumber(aggregate?.TOTAL_EVENTS),
      totalSessions: toNumber(aggregate?.TOTAL_SESSIONS),
      totalPlayers: toNumber(aggregate?.TOTAL_PLAYERS),
      totalRuns: toNumber(aggregate?.TOTAL_RUNS),
      totalsByType,
      latestEventTs: toIsoString(aggregate?.LATEST_EVENT_TS),
      topFailureBucket: failureRows[0]?.FAILURE_BUCKET ?? null,
      kpis: {
        eventsLast5m: toNumber(kpis?.EVENTS_LAST_5M),
        activePlayers2m: toNumber(kpis?.ACTIVE_PLAYERS_2M),
        avgValue30m: toNumber(kpis?.AVG_VALUE_30M),
        maxValue30m: toNumber(kpis?.MAX_VALUE_30M),
      },
      timeline: timelineRows.map((row) => ({
        timeBucket: toIsoString(row.TIME_BUCKET) ?? String(row.TIME_BUCKET),
        eventCount: toNumber(row.EVENT_COUNT),
      })),
      leaderboard: leaderboardRows.map((row) => ({
        playerId: row.PLAYER_ID ?? "unknown",
        totalValue: toNumber(row.TOTAL_VALUE),
        eventCount: toNumber(row.EVENT_COUNT),
      })),
      source: "snowflake",
    };
  } catch {
    return null;
  }
}

export async function getFrostRunnerSummaryFromSnowflake(): Promise<SnowflakeFrostSummary | null> {
  const baseSummary = await getGameAnalyticsSummaryFromSnowflake("frost-runner");

  if (!baseSummary) {
    return null;
  }

  const tableName = getRawTableName();

  try {
    const averageRows = await executeSnowflakeQuery<FrostAvgRow>(
      `
        SELECT
          ROUND(AVG(VALUE_NUM), 2) AS AVG_DISTANCE,
          ROUND(AVG(TRY_TO_DOUBLE(METADATA:shardCount)), 2) AS AVG_SHARDS
        FROM ${tableName}
        WHERE GAME_ID = ?
          AND EVENT_TYPE = 'run_end'
      `,
      ["frost-runner"],
    );

    const averageRow = averageRows[0];

    const totalsByType: SnowflakeFrostSummary["totalsByType"] = {
      run_start: baseSummary.totalsByType.run_start ?? 0,
      jump: baseSummary.totalsByType.jump ?? 0,
      collision: baseSummary.totalsByType.collision ?? 0,
      speed_level_change: baseSummary.totalsByType.speed_level_change ?? 0,
      shard_collect: baseSummary.totalsByType.shard_collect ?? 0,
      run_end: baseSummary.totalsByType.run_end ?? 0,
    };

    const avgDistance = toNumber(averageRow?.AVG_DISTANCE);
    const avgShards = toNumber(averageRow?.AVG_SHARDS);

    return {
      totalEvents: baseSummary.totalEvents,
      totalRuns: baseSummary.totalRuns,
      totalsByType,
      topFailureBucket: baseSummary.topFailureBucket,
      avgDistance,
      avgShards,
      TOTAL_RUNS: baseSummary.totalRuns,
      AVG_DISTANCE: avgDistance,
      AVG_SHARDS: avgShards,
      timeline: baseSummary.timeline,
      leaderboard: baseSummary.leaderboard,
      kpis: baseSummary.kpis,
      source: "snowflake",
    };
  } catch {
    return null;
  }
}
