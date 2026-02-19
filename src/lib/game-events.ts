import { z } from "zod";

export const gameEventTypes = [
  "run_start",
  "jump",
  "collision",
  "speed_level_change",
  "shard_collect",
  "run_end",
] as const;

export const gameEventTypeSchema = z.enum(gameEventTypes);
export type GameEventType = z.infer<typeof gameEventTypeSchema>;

export const deviceTypeSchema = z.enum([
  "desktop",
  "tablet",
  "mobile",
  "unknown",
]);
export type DeviceType = z.infer<typeof deviceTypeSchema>;

const metadataValueSchema = z.union([z.string(), z.number(), z.boolean()]);

export const gameEventSchema = z.object({
  eventId: z.string().min(1),
  eventTs: z.string().datetime(),
  playerId: z.string().min(1),
  sessionId: z.string().min(1),
  runId: z.string().min(1),
  eventType: gameEventTypeSchema,
  distance: z.number().nonnegative(),
  speedLevel: z.number().int().positive(),
  obstacleType: z.string().optional(),
  lane: z.number().int().min(0).max(2).optional(),
  xPos: z.number().optional(),
  yPos: z.number().optional(),
  shardCount: z.number().int().nonnegative().optional(),
  reactionMs: z.number().nonnegative().optional(),
  deviceType: deviceTypeSchema,
  metadata: z.record(z.string(), metadataValueSchema).optional(),
});

export type GameEvent = z.infer<typeof gameEventSchema>;

export const eventsIngestSchema = z.object({
  events: z.array(gameEventSchema).min(1).max(400),
});

export type DifficultySegment = "novice" | "intermediate" | "advanced";

export type DifficultyConfigPayload = {
  segment: DifficultySegment;
  baseSpeed: number;
  speedRampDistance: number;
  obstacleSpawnMinMs: number;
  obstacleSpawnMaxMs: number;
  shardSpawnMinMs: number;
  shardSpawnMaxMs: number;
  obstacleHeightScale: number;
};

export const defaultDifficultyConfig: DifficultyConfigPayload = {
  segment: "novice",
  baseSpeed: 0.28,
  speedRampDistance: 450,
  obstacleSpawnMinMs: 1250,
  obstacleSpawnMaxMs: 1900,
  shardSpawnMinMs: 900,
  shardSpawnMaxMs: 1500,
  obstacleHeightScale: 0.9,
};

export type AnalyticsSummary = {
  totalEvents: number;
  totalRuns: number;
  totalsByType: Record<GameEventType, number>;
  topFailureBucket: string | null;
  avgDistance: number;
  avgShards: number;
  TOTAL_RUNS: number;
  AVG_DISTANCE: number;
  AVG_SHARDS: number;
  kpis?: {
    eventsLast5m: number;
    activePlayers2m: number;
    avgValue30m: number;
    maxValue30m: number;
  };
  timeline?: Array<{
    timeBucket: string;
    eventCount: number;
  }>;
  leaderboard?: Array<{
    playerId: string;
    totalValue: number;
    eventCount: number;
  }>;
  source?: "snowflake" | "memory";
};
