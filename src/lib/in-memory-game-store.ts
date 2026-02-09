import {
  type AnalyticsSummary,
  type DifficultyConfigPayload,
  type DifficultySegment,
  defaultDifficultyConfig,
  type GameEvent,
  gameEventTypes,
} from "@/lib/game-events";

const MAX_STORED_EVENTS = 25_000;
const MAX_PLAYER_RUN_HISTORY = 30;

const eventStore: GameEvent[] = [];
const playerRunDistanceHistory = new Map<string, number[]>();

function median(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }

  return sorted[middle];
}

function getSegmentFromMedianDistance(distance: number): DifficultySegment {
  if (distance < 900) {
    return "novice";
  }

  if (distance < 1900) {
    return "intermediate";
  }

  return "advanced";
}

function buildDifficultyConfig(
  segment: DifficultySegment,
): DifficultyConfigPayload {
  switch (segment) {
    case "intermediate":
      return {
        segment,
        baseSpeed: 0.33,
        speedRampDistance: 520,
        obstacleSpawnMinMs: 1050,
        obstacleSpawnMaxMs: 1650,
        shardSpawnMinMs: 850,
        shardSpawnMaxMs: 1400,
        obstacleHeightScale: 1,
      };
    case "advanced":
      return {
        segment,
        baseSpeed: 0.38,
        speedRampDistance: 610,
        obstacleSpawnMinMs: 850,
        obstacleSpawnMaxMs: 1450,
        shardSpawnMinMs: 760,
        shardSpawnMaxMs: 1300,
        obstacleHeightScale: 1.08,
      };
    default:
      return defaultDifficultyConfig;
  }
}

function trimEventStoreIfNeeded(): void {
  if (eventStore.length <= MAX_STORED_EVENTS) {
    return;
  }

  const removeCount = eventStore.length - MAX_STORED_EVENTS;
  eventStore.splice(0, removeCount);
}

function rememberRunDistance(playerId: string, distance: number): void {
  const previousRuns = playerRunDistanceHistory.get(playerId) ?? [];
  previousRuns.push(distance);

  if (previousRuns.length > MAX_PLAYER_RUN_HISTORY) {
    previousRuns.splice(0, previousRuns.length - MAX_PLAYER_RUN_HISTORY);
  }

  playerRunDistanceHistory.set(playerId, previousRuns);
}

export function getRuntimeHealth() {
  return {
    ok: true,
    storedEvents: eventStore.length,
    trackedPlayers: playerRunDistanceHistory.size,
  };
}

export function getDifficultyConfigForPlayer(playerId: string | undefined) {
  const resolvedPlayerId = playerId?.trim().length ? playerId : "anonymous";
  const runs = playerRunDistanceHistory.get(resolvedPlayerId) ?? [];
  const segment = getSegmentFromMedianDistance(median(runs));
  const config = buildDifficultyConfig(segment);

  return {
    ...config,
    sampleSize: runs.length,
  };
}

export function ingestEvents(events: GameEvent[]) {
  for (const event of events) {
    eventStore.push(event);

    if (event.eventType === "run_end") {
      rememberRunDistance(event.playerId, event.distance);
    }
  }

  trimEventStoreIfNeeded();

  return {
    accepted: events.length,
    totalStored: eventStore.length,
  };
}

export function getAnalyticsSummary(): AnalyticsSummary {
  const totalsByType = Object.fromEntries(
    gameEventTypes.map((eventType) => [eventType, 0]),
  ) as Record<(typeof gameEventTypes)[number], number>;

  const collisionsByDistanceBucket = new Map<string, number>();
  const uniqueRuns = new Set<string>();
  const completedRuns = new Set<string>();
  let totalDistance = 0;
  let totalShards = 0;

  for (const event of eventStore) {
    totalsByType[event.eventType] += 1;

    if (event.eventType === "run_start" || event.eventType === "run_end") {
      uniqueRuns.add(event.runId);
    }

    if (event.eventType === "run_end") {
      completedRuns.add(event.runId);
      totalDistance += event.distance;
      totalShards += event.shardCount ?? 0;
    }

    if (event.eventType === "collision") {
      const bucketStart = Math.floor(event.distance / 200) * 200;
      const bucketLabel = `${bucketStart}-${bucketStart + 199}`;
      const currentCount = collisionsByDistanceBucket.get(bucketLabel) ?? 0;
      collisionsByDistanceBucket.set(bucketLabel, currentCount + 1);
    }
  }

  const topFailureBucket =
    [...collisionsByDistanceBucket.entries()].sort(
      (a, b) => b[1] - a[1],
    )[0]?.[0] ?? null;

  const runCountForAverages = completedRuns.size;
  const avgDistance =
    runCountForAverages === 0
      ? 0
      : Number((totalDistance / runCountForAverages).toFixed(2));
  const avgShards =
    runCountForAverages === 0
      ? 0
      : Number((totalShards / runCountForAverages).toFixed(2));

  return {
    totalEvents: eventStore.length,
    totalRuns: uniqueRuns.size,
    totalsByType,
    topFailureBucket,
    avgDistance,
    avgShards,
    TOTAL_RUNS: uniqueRuns.size,
    AVG_DISTANCE: avgDistance,
    AVG_SHARDS: avgShards,
  };
}
