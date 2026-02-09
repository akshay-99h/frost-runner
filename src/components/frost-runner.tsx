"use client";

import {
  Activity,
  BarChart3,
  Gauge,
  Pause,
  Play,
  RefreshCw,
  Rocket,
  RotateCcw,
  Snowflake,
  TriangleAlert,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ThemeModeToggle } from "@/components/theme-mode-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useVisualTheme, type VisualThemeMode } from "@/hooks/use-visual-theme";
import {
  type AnalyticsSummary,
  type DeviceType,
  type DifficultyConfigPayload,
  type DifficultySegment,
  defaultDifficultyConfig,
  type GameEvent,
  type GameEventType,
  gameEventTypes,
} from "@/lib/game-events";

const API_BASE_URL = process.env.NEXT_PUBLIC_EVENTS_API_URL ?? "/api";

const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 420;
const PLAYER_WIDTH = 38;
const PLAYER_HEIGHT = 56;
const PLAYER_X = 112;
const GROUND_Y = 336;
const GRAVITY = 0.00222;
const JUMP_VELOCITY = -0.86;
const HUD_REFRESH_MS = 70;
const JUMP_BUFFER_MS = 110;
const COYOTE_TIME_MS = 95;

const brutalCardClass =
  "game-panel cyber-card rounded-none border-4 border-black shadow-[8px_8px_0_0_#111]";
const brutalButtonClass =
  "game-button cyber-button rounded-none border-4 border-black font-bold shadow-[4px_4px_0_0_#111] transition-transform hover:translate-y-[1px] hover:translate-x-[1px] active:translate-y-[3px] active:translate-x-[3px] active:shadow-none";

type GameStatus = "idle" | "running" | "paused" | "ended";
type EndReason = "collision" | "manual";
type ObstacleType = "spike" | "wall";

type Obstacle = {
  id: string;
  type: ObstacleType;
  x: number;
  y: number;
  width: number;
  height: number;
};

type Shard = {
  id: string;
  x: number;
  y: number;
  radius: number;
};

type StatusTone = "ready" | "run" | "pause" | "over";

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function detectDeviceType(): DeviceType {
  if (typeof window === "undefined") {
    return "unknown";
  }

  if (window.innerWidth < 768) {
    return "mobile";
  }

  if (window.innerWidth < 1180) {
    return "tablet";
  }

  return "desktop";
}

function getOrCreatePlayerId(): string {
  if (typeof window === "undefined") {
    return "anonymous";
  }

  const storageKey = "frost-runner-player-id";
  const existingPlayerId = window.localStorage.getItem(storageKey);

  if (existingPlayerId) {
    return existingPlayerId;
  }

  const playerId = crypto.randomUUID();
  window.localStorage.setItem(storageKey, playerId);
  return playerId;
}

function rectsOverlap(
  first: { x: number; y: number; width: number; height: number },
  second: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    first.x < second.x + second.width &&
    first.x + first.width > second.x &&
    first.y < second.y + second.height &&
    first.y + first.height > second.y
  );
}

function circleOverlapsRect(
  circleX: number,
  circleY: number,
  radius: number,
  rect: { x: number; y: number; width: number; height: number },
): boolean {
  const nearestX = Math.max(rect.x, Math.min(circleX, rect.x + rect.width));
  const nearestY = Math.max(rect.y, Math.min(circleY, rect.y + rect.height));
  const distanceX = circleX - nearestX;
  const distanceY = circleY - nearestY;
  return distanceX * distanceX + distanceY * distanceY <= radius * radius;
}

function statusToTone(status: GameStatus): StatusTone {
  switch (status) {
    case "running":
      return "run";
    case "paused":
      return "pause";
    case "ended":
      return "over";
    default:
      return "ready";
  }
}

function statusToneClass(tone: StatusTone, themeMode: VisualThemeMode): string {
  if (themeMode === "cyberpunk") {
    if (tone === "run") {
      return "bg-[#2ef3ff] text-[#02040c]";
    }

    if (tone === "pause") {
      return "bg-[#ffe863] text-[#1a1302]";
    }

    if (tone === "over") {
      return "bg-[#ff4de1] text-[#1a0420]";
    }

    return "bg-[#130323] text-[#2ef3ff]";
  }

  if (tone === "run") {
    return "bg-[#45ff8f] text-black";
  }

  if (tone === "pause") {
    return "bg-[#ffe863] text-black";
  }

  if (tone === "over") {
    return "bg-[#ff6b58] text-black";
  }

  return "bg-[#00ddff] text-black";
}

function drawNeoBrutalBackground(
  context: CanvasRenderingContext2D,
  distance: number,
): void {
  context.fillStyle = "#fff6df";
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  context.fillStyle = "#ffd84f";
  context.fillRect(0, 0, CANVAS_WIDTH, 74);

  context.fillStyle = "#111";
  context.fillRect(0, 74, CANVAS_WIDTH, 6);

  context.fillStyle = "#00ddff";
  context.fillRect(0, 80, 280, 42);
  context.fillStyle = "#ff6b58";
  context.fillRect(280, 80, 260, 42);
  context.fillStyle = "#45ff8f";
  context.fillRect(540, 80, 180, 42);
  context.fillStyle = "#111";
  context.fillRect(720, 80, CANVAS_WIDTH - 720, 42);

  context.fillStyle = "#111";
  context.fillRect(0, GROUND_Y, CANVAS_WIDTH, CANVAS_HEIGHT - GROUND_Y);

  context.strokeStyle = "rgba(255,255,255,0.85)";
  context.lineWidth = 4;
  context.setLineDash([26, 14]);
  context.lineDashOffset = -(distance * 0.4);
  context.beginPath();
  context.moveTo(0, GROUND_Y + 38);
  context.lineTo(CANVAS_WIDTH, GROUND_Y + 38);
  context.stroke();
  context.setLineDash([]);

  for (let x = 0; x < CANVAS_WIDTH; x += 44) {
    context.fillStyle = x % 88 === 0 ? "#111" : "#ffe863";
    context.fillRect(x, GROUND_Y - 6, 22, 6);
  }
}

function drawObstacle(
  context: CanvasRenderingContext2D,
  obstacle: Obstacle,
): void {
  context.lineWidth = 4;

  if (obstacle.type === "wall") {
    context.fillStyle = "#ff6b58";
    context.fillRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
    context.strokeStyle = "#111";
    context.strokeRect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);

    context.strokeStyle = "#111";
    context.beginPath();
    context.moveTo(obstacle.x + 8, obstacle.y + 8);
    context.lineTo(
      obstacle.x + obstacle.width - 8,
      obstacle.y + obstacle.height - 8,
    );
    context.moveTo(obstacle.x + obstacle.width - 8, obstacle.y + 8);
    context.lineTo(obstacle.x + 8, obstacle.y + obstacle.height - 8);
    context.stroke();
    return;
  }

  context.fillStyle = "#ff9e2c";
  context.strokeStyle = "#111";
  context.beginPath();
  context.moveTo(obstacle.x, obstacle.y + obstacle.height);
  context.lineTo(obstacle.x + obstacle.width / 2, obstacle.y);
  context.lineTo(obstacle.x + obstacle.width, obstacle.y + obstacle.height);
  context.closePath();
  context.fill();
  context.stroke();
}

function drawShard(context: CanvasRenderingContext2D, shard: Shard): void {
  context.fillStyle = "#ffe863";
  context.strokeStyle = "#111";
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(shard.x, shard.y - shard.radius);
  context.lineTo(shard.x + shard.radius, shard.y);
  context.lineTo(shard.x, shard.y + shard.radius);
  context.lineTo(shard.x - shard.radius, shard.y);
  context.closePath();
  context.fill();
  context.stroke();
}

function drawPlayer(
  context: CanvasRenderingContext2D,
  playerY: number,
  velocity: number,
): void {
  context.fillStyle = "#00ddff";
  context.fillRect(PLAYER_X, playerY, PLAYER_WIDTH, PLAYER_HEIGHT);

  context.strokeStyle = "#111";
  context.lineWidth = 4;
  context.strokeRect(PLAYER_X, playerY, PLAYER_WIDTH, PLAYER_HEIGHT);

  context.fillStyle = "#111";
  context.fillRect(PLAYER_X + 8, playerY + 12, 8, 8);
  context.fillRect(PLAYER_X + 21, playerY + 12, 8, 8);

  const legHeight = velocity < -0.05 ? 8 : 12;
  context.fillRect(
    PLAYER_X + 6,
    playerY + PLAYER_HEIGHT - legHeight,
    10,
    legHeight,
  );
  context.fillRect(
    PLAYER_X + PLAYER_WIDTH - 16,
    playerY + PLAYER_HEIGHT - legHeight,
    10,
    legHeight,
  );
}

function drawCyberBackground(
  context: CanvasRenderingContext2D,
  distance: number,
  speedLevel: number,
): void {
  context.fillStyle = "#05060f";
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  context.fillStyle = "#140429";
  context.fillRect(0, 0, CANVAS_WIDTH, 220);

  context.fillStyle = "#1f0b38";
  for (let x = 0; x < CANVAS_WIDTH; x += 44) {
    const barHeight = 44 + ((x / 44) % 5) * 20;
    context.fillRect(x, 220 - barHeight, 30, barHeight);
  }

  const starDrift = Math.floor(distance * 0.24);
  for (let index = 0; index < 72; index += 1) {
    const x = ((index * 137 + starDrift) % (CANVAS_WIDTH + 24)) - 12;
    const y = 10 + ((index * 89) % 210);
    const size = index % 3 === 0 ? 2 : 1;
    context.fillStyle = index % 2 === 0 ? "#2ef3ff" : "#ff4de1";
    context.fillRect(x, y, size, size);
  }

  context.fillStyle = "rgba(255, 77, 225, 0.23)";
  context.fillRect(0, GROUND_Y - 18, CANVAS_WIDTH, 18);

  context.fillStyle = "#060712";
  context.fillRect(0, GROUND_Y, CANVAS_WIDTH, CANVAS_HEIGHT - GROUND_Y);

  context.strokeStyle = "rgba(46, 243, 255, 0.55)";
  context.lineWidth = 1;
  const laneOffset = (distance * 0.45) % 24;
  for (let y = GROUND_Y + laneOffset; y < CANVAS_HEIGHT; y += 24) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(CANVAS_WIDTH, y);
    context.stroke();
  }

  const perspectiveDepth = 0.16 + Math.min(0.18, speedLevel * 0.01);
  for (let x = -CANVAS_WIDTH; x < CANVAS_WIDTH * 2; x += 64) {
    const offset = (distance * 0.62) % 64;
    context.beginPath();
    context.moveTo(x - offset, CANVAS_HEIGHT);
    context.lineTo(
      CANVAS_WIDTH / 2 + (x - CANVAS_WIDTH / 2) * perspectiveDepth,
      GROUND_Y,
    );
    context.stroke();
  }
}

function drawCyberObstacle(
  context: CanvasRenderingContext2D,
  obstacle: Obstacle,
): void {
  const x = Math.round(obstacle.x);
  const y = Math.round(obstacle.y);

  if (obstacle.type === "wall") {
    context.fillStyle = "#180c2f";
    context.fillRect(x, y, obstacle.width, obstacle.height);

    context.strokeStyle = "#2ef3ff";
    context.lineWidth = 3;
    context.strokeRect(x, y, obstacle.width, obstacle.height);

    for (
      let stripeY = y + 8;
      stripeY < y + obstacle.height - 6;
      stripeY += 10
    ) {
      context.fillStyle = stripeY % 20 === 0 ? "#ff4de1" : "#2ef3ff";
      context.fillRect(x + 6, stripeY, Math.max(8, obstacle.width - 12), 3);
    }
    return;
  }

  const stepWidth = 6;
  const steps = Math.max(4, Math.ceil(obstacle.width / stepWidth));
  const center = (steps - 1) / 2;

  for (let stepIndex = 0; stepIndex < steps; stepIndex += 1) {
    const distanceFromCenter = Math.abs(stepIndex - center);
    const columnHeight = Math.max(
      12,
      Math.round(obstacle.height - distanceFromCenter * 10),
    );
    const columnX = x + stepIndex * stepWidth;
    const columnY = y + obstacle.height - columnHeight;
    context.fillStyle = stepIndex % 2 === 0 ? "#ff4de1" : "#ff8ad8";
    context.fillRect(columnX, columnY, stepWidth - 1, columnHeight);
  }

  context.strokeStyle = "#2ef3ff";
  context.lineWidth = 2;
  context.strokeRect(x, y, obstacle.width, obstacle.height);
}

function drawCyberShard(context: CanvasRenderingContext2D, shard: Shard): void {
  const x = Math.round(shard.x);
  const y = Math.round(shard.y);
  const arm = Math.max(4, Math.round(shard.radius * 0.65));
  const flickerOn = Math.floor(shard.x / 20) % 2 === 0;

  context.fillStyle = flickerOn ? "#ffe863" : "#2ef3ff";
  context.fillRect(x - arm, y - arm, arm * 2, arm * 2);

  context.fillStyle = "#ff4de1";
  context.fillRect(x - 1, y - arm - 4, 2, 4);
  context.fillRect(x - 1, y + arm, 2, 4);
  context.fillRect(x - arm - 4, y - 1, 4, 2);
  context.fillRect(x + arm, y - 1, 4, 2);

  context.strokeStyle = "#0b0513";
  context.lineWidth = 2;
  context.strokeRect(x - arm, y - arm, arm * 2, arm * 2);
}

function drawCyberPlayer(
  context: CanvasRenderingContext2D,
  playerY: number,
  velocity: number,
): void {
  const x = PLAYER_X;
  const y = Math.round(playerY);

  context.fillStyle = "#2ef3ff";
  context.fillRect(x + 4, y + 4, 30, 48);

  context.fillStyle = "#130723";
  context.fillRect(x + 8, y + 8, 22, 18);

  context.fillStyle = "#ff4de1";
  context.fillRect(x + 10, y + 12, 18, 8);

  context.fillStyle = "#05050b";
  context.fillRect(x + 11, y + 28, 6, 6);
  context.fillRect(x + 21, y + 28, 6, 6);

  const legHeight = velocity < -0.05 ? 8 : 14;
  context.fillStyle = "#2ef3ff";
  context.fillRect(x + 8, y + 52 - legHeight, 8, legHeight);
  context.fillRect(x + 22, y + 52 - legHeight, 8, legHeight);

  if (velocity < -0.1) {
    context.fillStyle = "#ffe863";
    context.fillRect(x - 4, y + 40, 4, 6);
    context.fillStyle = "#ff4de1";
    context.fillRect(x - 8, y + 42, 4, 4);
  }

  context.strokeStyle = "#2ef3ff";
  context.lineWidth = 2;
  context.strokeRect(x + 4, y + 4, 30, 48);
}

type DrawSceneOptions = {
  themeMode: VisualThemeMode;
  playerY: number;
  playerVelocity: number;
  speedLevel: number;
  obstacles: Obstacle[];
  shards: Shard[];
  distance: number;
  score: number;
  flashAlpha: number;
};

function drawScene(
  context: CanvasRenderingContext2D,
  options: DrawSceneOptions,
): void {
  const {
    themeMode,
    playerY,
    playerVelocity,
    speedLevel,
    obstacles,
    shards,
    distance,
    score,
    flashAlpha,
  } = options;

  if (themeMode === "cyberpunk") {
    drawCyberBackground(context, distance, speedLevel);
    drawCyberPlayer(context, playerY, playerVelocity);

    for (const obstacle of obstacles) {
      drawCyberObstacle(context, obstacle);
    }

    for (const shard of shards) {
      drawCyberShard(context, shard);
    }

    context.fillStyle = "#120a24";
    context.fillRect(12, 12, 230, 42);
    context.strokeStyle = "#2ef3ff";
    context.lineWidth = 2;
    context.strokeRect(12, 12, 230, 42);
    context.fillStyle = "#d8ffff";
    context.font = '700 16px "Courier New", monospace';
    context.fillText(`DIST:${Math.round(distance)}m`, 20, 38);

    context.fillStyle = "#120a24";
    context.fillRect(248, 12, 168, 42);
    context.strokeStyle = "#ff4de1";
    context.strokeRect(248, 12, 168, 42);
    context.fillStyle = "#ffcff8";
    context.fillText(`SCORE:${score}`, 256, 38);

    context.fillStyle = "#120a24";
    context.fillRect(CANVAS_WIDTH - 186, 12, 174, 42);
    context.strokeStyle = "#ffe863";
    context.strokeRect(CANVAS_WIDTH - 186, 12, 174, 42);
    context.fillStyle = "#fff2af";
    context.fillText(`SPD:x${speedLevel}`, CANVAS_WIDTH - 176, 38);

    if (flashAlpha > 0) {
      context.fillStyle = `rgba(255, 77, 225, ${Math.min(0.55, flashAlpha + 0.08)})`;
      context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }
    return;
  }

  drawNeoBrutalBackground(context, distance);
  drawPlayer(context, playerY, playerVelocity);

  for (const obstacle of obstacles) {
    drawObstacle(context, obstacle);
  }

  for (const shard of shards) {
    drawShard(context, shard);
  }

  context.fillStyle = "#111";
  context.fillRect(12, 12, 224, 48);
  context.fillStyle = "#fff6df";
  context.font = '700 20px "Trebuchet MS", "Arial Black", sans-serif';
  context.fillText(`DIST ${Math.round(distance)}m`, 20, 41);

  context.fillStyle = "#00ddff";
  context.fillRect(242, 12, 170, 48);
  context.strokeStyle = "#111";
  context.lineWidth = 4;
  context.strokeRect(242, 12, 170, 48);
  context.fillStyle = "#111";
  context.fillText(`SCORE ${score}`, 252, 41);

  context.fillStyle = "#ffe863";
  context.fillRect(CANVAS_WIDTH - 184, 12, 170, 48);
  context.strokeStyle = "#111";
  context.strokeRect(CANVAS_WIDTH - 184, 12, 170, 48);
  context.fillStyle = "#111";
  context.fillText(`SPD x${speedLevel}`, CANVAS_WIDTH - 174, 41);

  if (flashAlpha > 0) {
    context.fillStyle = `rgba(255, 107, 88, ${flashAlpha})`;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }
}

export function FrostRunner() {
  const { mode: themeMode, themeClassName, toggleMode } = useVisualTheme();
  const [status, setStatus] = useState<GameStatus>("idle");
  const [distance, setDistance] = useState(0);
  const [speedLevel, setSpeedLevel] = useState(1);
  const [shards, setShards] = useState(0);
  const [score, setScore] = useState(0);
  const [segment, setSegment] = useState<DifficultySegment>(
    defaultDifficultyConfig.segment,
  );
  const [activeConfig, setActiveConfig] = useState<DifficultyConfigPayload>(
    defaultDifficultyConfig,
  );
  const [syncedEvents, setSyncedEvents] = useState(0);
  const [pendingEvents, setPendingEvents] = useState(0);
  const [lastRunDistance, setLastRunDistance] = useState(0);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [apiOnline, setApiOnline] = useState(true);
  const isCyberpunk = themeMode === "cyberpunk";

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const flushTimerRef = useRef<number | null>(null);
  const summaryTimerRef = useRef<number | null>(null);
  const flushingRef = useRef(false);

  const statusRef = useRef<GameStatus>("idle");
  const playerIdRef = useRef("anonymous");
  const sessionIdRef = useRef("");
  const runIdRef = useRef("");

  const playerYRef = useRef(GROUND_Y - PLAYER_HEIGHT);
  const playerVelocityRef = useRef(0);
  const playerOnGroundRef = useRef(true);
  const threatSeenAtRef = useRef<number | null>(null);
  const lastGroundedAtRef = useRef(0);
  const jumpBufferUntilRef = useRef(0);
  const hitFlashRef = useRef(0);

  const lastTickAtRef = useRef(0);
  const lastHudAtRef = useRef(0);
  const nextObstacleAtRef = useRef(0);
  const nextShardAtRef = useRef(0);

  const obstaclesRef = useRef<Obstacle[]>([]);
  const shardsRef = useRef<Shard[]>([]);
  const themeModeRef = useRef<VisualThemeMode>(themeMode);
  const configRef = useRef<DifficultyConfigPayload>(defaultDifficultyConfig);
  const eventQueueRef = useRef<GameEvent[]>([]);
  const runStatsRef = useRef({
    distance: 0,
    shards: 0,
    speedLevel: 1,
    score: 0,
  });

  const statusTone = statusToTone(status);

  const speedProgress = useMemo(() => {
    const checkpoint = activeConfig.speedRampDistance;
    if (checkpoint <= 0) {
      return 0;
    }

    return ((distance % checkpoint) / checkpoint) * 100;
  }, [activeConfig.speedRampDistance, distance]);

  const eventCounts = useMemo(() => {
    return gameEventTypes.map((eventType) => ({
      eventType,
      count: summary?.totalsByType[eventType] ?? 0,
    }));
  }, [summary]);

  const drawCurrentFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");

    if (!canvas || !context) {
      return;
    }

    drawScene(context, {
      themeMode: themeModeRef.current,
      playerY: playerYRef.current,
      playerVelocity: playerVelocityRef.current,
      speedLevel: runStatsRef.current.speedLevel,
      obstacles: obstaclesRef.current,
      shards: shardsRef.current,
      distance: runStatsRef.current.distance,
      score: runStatsRef.current.score,
      flashAlpha: hitFlashRef.current,
    });
  }, []);

  useEffect(() => {
    themeModeRef.current = themeMode;
    drawCurrentFrame();
  }, [drawCurrentFrame, themeMode]);

  const queueEvent = useCallback(
    (eventType: GameEventType, overrides: Partial<GameEvent> = {}) => {
      if (!runIdRef.current) {
        return;
      }

      const stats = runStatsRef.current;
      const event: GameEvent = {
        eventId: crypto.randomUUID(),
        eventTs: new Date().toISOString(),
        playerId: playerIdRef.current,
        sessionId: sessionIdRef.current,
        runId: runIdRef.current,
        eventType,
        distance: Number(stats.distance.toFixed(2)),
        speedLevel: stats.speedLevel,
        shardCount: stats.shards,
        deviceType: detectDeviceType(),
        ...overrides,
      };

      eventQueueRef.current.push(event);
      setPendingEvents(eventQueueRef.current.length);
    },
    [],
  );

  const fetchSummary = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/analytics/summary`, {
        cache: "no-store",
      });

      if (!response.ok) {
        setApiOnline(false);
        return;
      }

      const data = (await response.json()) as AnalyticsSummary;
      setSummary(data);
      setApiOnline(true);
    } catch {
      setApiOnline(false);
    }
  }, []);

  const flushEvents = useCallback(async () => {
    if (flushingRef.current || eventQueueRef.current.length === 0) {
      return;
    }

    const batch = eventQueueRef.current.splice(0, eventQueueRef.current.length);
    setPendingEvents(eventQueueRef.current.length);
    flushingRef.current = true;

    try {
      const response = await fetch(`${API_BASE_URL}/events`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ events: batch }),
        keepalive: true,
      });

      if (!response.ok) {
        throw new Error("Event ingestion failed");
      }

      const payload = (await response.json()) as { accepted: number };
      setSyncedEvents((previous) => previous + payload.accepted);
      setSyncError(null);
      setApiOnline(true);
    } catch {
      eventQueueRef.current.unshift(...batch);
      setPendingEvents(eventQueueRef.current.length);
      setSyncError("Sync paused: backend unavailable, retrying.");
      setApiOnline(false);
    } finally {
      flushingRef.current = false;
    }
  }, []);

  const fetchDifficultyConfig =
    useCallback(async (): Promise<DifficultyConfigPayload> => {
      try {
        const response = await fetch(
          `${API_BASE_URL}/difficulty-config?playerId=${playerIdRef.current}`,
          {
            cache: "no-store",
          },
        );

        if (!response.ok) {
          setApiOnline(false);
          return defaultDifficultyConfig;
        }

        const payload = (await response.json()) as DifficultyConfigPayload;
        setApiOnline(true);
        return {
          ...defaultDifficultyConfig,
          ...payload,
        };
      } catch {
        setApiOnline(false);
        return defaultDifficultyConfig;
      }
    }, []);

  const stopAnimation = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const triggerHaptic = useCallback((pattern: number | number[]) => {
    if (typeof navigator === "undefined" || !("vibrate" in navigator)) {
      return;
    }

    navigator.vibrate(pattern);
  }, []);

  const finalizeRun = useCallback(
    (reason: EndReason) => {
      if (statusRef.current !== "running") {
        return;
      }

      statusRef.current = "ended";
      setStatus("ended");
      stopAnimation();

      const stats = runStatsRef.current;
      setDistance(Math.round(stats.distance));
      setSpeedLevel(stats.speedLevel);
      setShards(stats.shards);
      setScore(stats.score);
      setLastRunDistance(Math.round(stats.distance));

      queueEvent("run_end", {
        metadata: {
          reason,
          segment: configRef.current.segment,
          score: stats.score,
        },
      });

      if (reason === "collision") {
        hitFlashRef.current = 0.38;
        drawCurrentFrame();
        triggerHaptic([18, 40, 28]);
      }

      void flushEvents();
      void fetchSummary();
    },
    [
      drawCurrentFrame,
      fetchSummary,
      flushEvents,
      queueEvent,
      stopAnimation,
      triggerHaptic,
    ],
  );

  const performJump = useCallback(
    (now: number) => {
      playerOnGroundRef.current = false;
      playerVelocityRef.current = JUMP_VELOCITY;
      jumpBufferUntilRef.current = 0;

      const reactionMs =
        threatSeenAtRef.current === null
          ? undefined
          : Math.max(0, Math.round(now - threatSeenAtRef.current));

      queueEvent("jump", {
        yPos: Number(playerYRef.current.toFixed(2)),
        reactionMs,
      });

      threatSeenAtRef.current = null;
      triggerHaptic(8);
    },
    [queueEvent, triggerHaptic],
  );

  const requestJump = useCallback(() => {
    if (statusRef.current !== "running") {
      return;
    }

    const now = performance.now();
    const withinCoyoteWindow =
      now <= lastGroundedAtRef.current + COYOTE_TIME_MS;

    if (playerOnGroundRef.current || withinCoyoteWindow) {
      performJump(now);
      return;
    }

    jumpBufferUntilRef.current = now + JUMP_BUFFER_MS;
  }, [performJump]);

  const pauseRun = useCallback(() => {
    if (statusRef.current !== "running") {
      return;
    }

    statusRef.current = "paused";
    setStatus("paused");
    stopAnimation();
  }, [stopAnimation]);

  const resumeRun = useCallback(() => {
    if (statusRef.current !== "paused") {
      return;
    }

    const now = performance.now();
    statusRef.current = "running";
    setStatus("running");
    lastTickAtRef.current = now;
    lastHudAtRef.current = now;
    rafIdRef.current = window.requestAnimationFrame((nextTimestamp) => {
      const runFrame = runFrameRef.current;
      runFrame(nextTimestamp);
    });
  }, []);

  const runFrameRef = useRef<(timestamp: number) => void>(() => {
    // initialized below
  });

  const runFrame = useCallback(
    (timestamp: number) => {
      if (statusRef.current !== "running") {
        return;
      }

      const stats = runStatsRef.current;
      const config = configRef.current;
      const deltaMs = Math.min(40, timestamp - lastTickAtRef.current);
      lastTickAtRef.current = timestamp;

      const velocity = config.baseSpeed + (stats.speedLevel - 1) * 0.055;
      stats.distance += velocity * deltaMs;

      const nextSpeedLevel =
        Math.floor(stats.distance / config.speedRampDistance) + 1;
      if (nextSpeedLevel > stats.speedLevel) {
        stats.speedLevel = nextSpeedLevel;
        queueEvent("speed_level_change", {
          speedLevel: nextSpeedLevel,
        });
      }

      playerVelocityRef.current += GRAVITY * deltaMs;
      playerYRef.current += playerVelocityRef.current * deltaMs;

      if (playerYRef.current >= GROUND_Y - PLAYER_HEIGHT) {
        playerYRef.current = GROUND_Y - PLAYER_HEIGHT;
        playerVelocityRef.current = 0;
        playerOnGroundRef.current = true;
        lastGroundedAtRef.current = timestamp;

        if (jumpBufferUntilRef.current > timestamp) {
          performJump(timestamp);
        }
      } else {
        playerOnGroundRef.current = false;
      }

      if (timestamp >= nextObstacleAtRef.current) {
        const type: ObstacleType = Math.random() > 0.58 ? "wall" : "spike";
        const baseHeight = type === "wall" ? 76 : 52;
        const height = Math.max(
          34,
          Math.round(baseHeight * config.obstacleHeightScale),
        );
        const width = type === "wall" ? 48 : 42;

        obstaclesRef.current.push({
          id: crypto.randomUUID(),
          type,
          x: CANVAS_WIDTH + 30,
          y: GROUND_Y - height,
          width,
          height,
        });

        nextObstacleAtRef.current =
          timestamp +
          randomInt(config.obstacleSpawnMinMs, config.obstacleSpawnMaxMs);
      }

      if (timestamp >= nextShardAtRef.current) {
        const highSpawn = Math.random() > 0.42;

        shardsRef.current.push({
          id: crypto.randomUUID(),
          x: CANVAS_WIDTH + 20,
          y: highSpawn
            ? GROUND_Y - PLAYER_HEIGHT - 66
            : GROUND_Y - PLAYER_HEIGHT - 20,
          radius: 11,
        });

        nextShardAtRef.current =
          timestamp + randomInt(config.shardSpawnMinMs, config.shardSpawnMaxMs);
      }

      for (const obstacle of obstaclesRef.current) {
        obstacle.x -= velocity * deltaMs;
      }

      for (const shard of shardsRef.current) {
        shard.x -= velocity * deltaMs;
      }

      obstaclesRef.current = obstaclesRef.current.filter(
        (obstacle) => obstacle.x + obstacle.width > -30,
      );
      shardsRef.current = shardsRef.current.filter(
        (shard) => shard.x + shard.radius > -30,
      );

      const nearestThreat = obstaclesRef.current.find(
        (obstacle) => obstacle.x > PLAYER_X && obstacle.x - PLAYER_X < 200,
      );

      if (nearestThreat && threatSeenAtRef.current === null) {
        threatSeenAtRef.current = timestamp;
      }

      if (!nearestThreat) {
        threatSeenAtRef.current = null;
      }

      const playerRect = {
        x: PLAYER_X + 6,
        y: playerYRef.current + 4,
        width: PLAYER_WIDTH - 12,
        height: PLAYER_HEIGHT - 8,
      };

      const collision = obstaclesRef.current.find((obstacle) => {
        if (obstacle.type === "wall") {
          return rectsOverlap(playerRect, {
            x: obstacle.x + 4,
            y: obstacle.y + 4,
            width: obstacle.width - 8,
            height: obstacle.height - 4,
          });
        }

        return rectsOverlap(playerRect, {
          x: obstacle.x + 6,
          y: obstacle.y + 10,
          width: obstacle.width - 12,
          height: obstacle.height - 10,
        });
      });

      if (collision) {
        queueEvent("collision", {
          obstacleType: collision.type,
          xPos: Number(collision.x.toFixed(2)),
          yPos: Number(collision.y.toFixed(2)),
        });
        finalizeRun("collision");
        return;
      }

      shardsRef.current = shardsRef.current.filter((shard) => {
        const collected = circleOverlapsRect(
          shard.x,
          shard.y,
          shard.radius,
          playerRect,
        );

        if (!collected) {
          return true;
        }

        stats.shards += 1;
        queueEvent("shard_collect", {
          xPos: Number(shard.x.toFixed(2)),
          yPos: Number(shard.y.toFixed(2)),
          shardCount: stats.shards,
        });
        return false;
      });

      stats.score = Math.floor(stats.distance / 11 + stats.shards * 34);
      hitFlashRef.current = Math.max(0, hitFlashRef.current - 0.02);

      drawCurrentFrame();

      if (timestamp - lastHudAtRef.current >= HUD_REFRESH_MS) {
        lastHudAtRef.current = timestamp;
        setDistance(Math.round(stats.distance));
        setSpeedLevel(stats.speedLevel);
        setShards(stats.shards);
        setScore(stats.score);
      }

      rafIdRef.current = window.requestAnimationFrame((nextTimestamp) => {
        const nextFrame = runFrameRef.current;
        nextFrame(nextTimestamp);
      });
    },
    [drawCurrentFrame, finalizeRun, performJump, queueEvent],
  );

  useEffect(() => {
    runFrameRef.current = runFrame;
  }, [runFrame]);

  const beginRun = useCallback(async () => {
    if (statusRef.current === "running") {
      finalizeRun("manual");
    }

    stopAnimation();
    setSyncError(null);

    const config = await fetchDifficultyConfig();
    configRef.current = config;
    setActiveConfig(config);
    setSegment(config.segment);

    runIdRef.current = crypto.randomUUID();
    statusRef.current = "running";
    setStatus("running");

    playerYRef.current = GROUND_Y - PLAYER_HEIGHT;
    playerVelocityRef.current = 0;
    playerOnGroundRef.current = true;
    threatSeenAtRef.current = null;
    jumpBufferUntilRef.current = 0;
    hitFlashRef.current = 0;

    obstaclesRef.current = [];
    shardsRef.current = [];
    runStatsRef.current = {
      distance: 0,
      shards: 0,
      speedLevel: 1,
      score: 0,
    };

    setDistance(0);
    setShards(0);
    setSpeedLevel(1);
    setScore(0);

    const now = performance.now();
    lastTickAtRef.current = now;
    lastHudAtRef.current = now;
    lastGroundedAtRef.current = now;
    nextObstacleAtRef.current =
      now + randomInt(config.obstacleSpawnMinMs, config.obstacleSpawnMaxMs);
    nextShardAtRef.current =
      now + randomInt(config.shardSpawnMinMs, config.shardSpawnMaxMs);

    queueEvent("run_start", {
      metadata: {
        segment: config.segment,
        viewportWidth: window.innerWidth,
      },
    });

    drawCurrentFrame();
    rafIdRef.current = window.requestAnimationFrame((nextTimestamp) => {
      const nextFrame = runFrameRef.current;
      nextFrame(nextTimestamp);
    });
  }, [
    drawCurrentFrame,
    fetchDifficultyConfig,
    finalizeRun,
    queueEvent,
    stopAnimation,
  ]);

  const refreshAnalytics = useCallback(() => {
    void fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    playerIdRef.current = getOrCreatePlayerId();
    sessionIdRef.current = crypto.randomUUID();
    drawCurrentFrame();
    void fetchSummary();
  }, [drawCurrentFrame, fetchSummary]);

  useEffect(() => {
    const keydownHandler = (event: KeyboardEvent) => {
      if (event.code === "Space" || event.code === "ArrowUp") {
        event.preventDefault();

        if (statusRef.current === "running") {
          requestJump();
          return;
        }

        if (statusRef.current === "paused") {
          resumeRun();
          return;
        }

        void beginRun();
        return;
      }

      if (event.code === "Enter" && statusRef.current !== "running") {
        event.preventDefault();
        void beginRun();
        return;
      }

      if (event.code === "KeyP") {
        event.preventDefault();

        if (statusRef.current === "running") {
          pauseRun();
          return;
        }

        if (statusRef.current === "paused") {
          resumeRun();
        }
      }
    };

    window.addEventListener("keydown", keydownHandler);

    return () => {
      window.removeEventListener("keydown", keydownHandler);
    };
  }, [beginRun, pauseRun, requestJump, resumeRun]);

  useEffect(() => {
    const visibilityHandler = () => {
      if (document.hidden && statusRef.current === "running") {
        pauseRun();
      }
    };

    document.addEventListener("visibilitychange", visibilityHandler);
    return () => {
      document.removeEventListener("visibilitychange", visibilityHandler);
    };
  }, [pauseRun]);

  useEffect(() => {
    flushTimerRef.current = window.setInterval(() => {
      void flushEvents();
    }, 1400);

    summaryTimerRef.current = window.setInterval(() => {
      void fetchSummary();
    }, 6500);

    return () => {
      if (flushTimerRef.current !== null) {
        window.clearInterval(flushTimerRef.current);
      }
      if (summaryTimerRef.current !== null) {
        window.clearInterval(summaryTimerRef.current);
      }
      stopAnimation();
      void flushEvents();
    };
  }, [fetchSummary, flushEvents, stopAnimation]);

  const startButtonLabel =
    status === "running"
      ? "Restart Run"
      : status === "ended"
        ? "Run Again"
        : "Start Run";

  const syncStateLabel =
    syncError !== null
      ? "offline"
      : pendingEvents > 0
        ? `buffering ${pendingEvents}`
        : "live";
  const telemetryTileClass = isCyberpunk
    ? "stat-tile border-3 border-black bg-[#0f1d3c] text-[#e8fcff] shadow-[2px_2px_0_0_#111]"
    : "stat-tile border-3 border-black bg-white text-black shadow-[2px_2px_0_0_#111]";
  const adaptiveTileClass = isCyberpunk
    ? "stat-tile border-3 border-black bg-[#11203d] text-[#d6f8ff] shadow-[2px_2px_0_0_#111]"
    : "stat-tile border-3 border-black bg-white text-black shadow-[2px_2px_0_0_#111]";
  const runtimeNoteTileClass = isCyberpunk
    ? "stat-tile border-3 border-black bg-[#102743] text-[#d2fff7] shadow-[2px_2px_0_0_#111]"
    : "stat-tile border-3 border-black bg-white text-black shadow-[2px_2px_0_0_#111]";

  return (
    <div
      className={`frost-theme-base ${themeClassName} pb-28 ${isCyberpunk ? "text-[#ecffff]" : "text-black"}`}
    >
      <main className="cyber-filter mx-auto w-full max-w-7xl px-4 py-7 md:px-8 md:py-10">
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
                  ? "SNOWFLAKE // CYBER GRID CHANNEL"
                  : "SNOWFLAKE BUILDATHON TRACK"}
              </p>
              <h1 className="font-mono text-3xl font-black uppercase tracking-[0.08em] md:text-4xl">
                {isCyberpunk ? "Frost Runner // Neon Core" : "Frost Runner Neo"}
              </h1>
              <p className="max-w-2xl text-sm font-semibold md:text-base">
                {isCyberpunk
                  ? "8-bit cyber module active: pixel lane, neon sprites, and telemetry pulse."
                  : "High-contrast neo-brutalist runner with event telemetry designed for Snowflake analytics."}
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
                size="sm"
                className={`${brutalButtonClass} h-8 border-2 px-2.5 shadow-[2px_2px_0_0_#111] ${isCyberpunk ? "bg-[#130323] text-[#2ef3ff]" : "bg-white text-black"}`}
              >
                <Link href="/analytics">
                  <BarChart3 className="mr-1 size-3.5" />
                  Analytics
                </Link>
              </Button>
              <Badge
                className={`rounded-none border-2 border-black px-3 py-1 text-xs font-black uppercase tracking-[0.16em] ${statusToneClass(statusTone, themeMode)}`}
              >
                {status}
              </Badge>
              <Badge
                className={`rounded-none border-2 border-black px-3 py-1 text-xs font-black uppercase tracking-[0.16em] ${isCyberpunk ? "bg-[#130323] text-[#2ef3ff]" : "bg-white text-black"}`}
              >
                segment {segment}
              </Badge>
              <Badge
                className={`rounded-none border-2 border-black px-3 py-1 text-xs font-black uppercase tracking-[0.16em] ${isCyberpunk ? "bg-[#0b1029] text-[#ff9ef5]" : "bg-black text-[#45ff8f]"}`}
              >
                sync {syncStateLabel}
              </Badge>
            </div>
          </div>
        </header>

        <div className="mt-7 grid gap-6 xl:grid-cols-[1.8fr_1fr]">
          <Card
            className={`${brutalCardClass} ${isCyberpunk ? "bg-[#0f0220]" : "bg-[#fffbed]"}`}
          >
            <CardHeader className="gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle
                  className={`flex items-center gap-2 text-xl font-black uppercase tracking-[0.08em] md:text-2xl ${isCyberpunk ? "text-[#f3ffff]" : ""}`}
                >
                  <Snowflake className="size-5" />
                  {isCyberpunk ? "Neon Arena" : "Live Arena"}
                </CardTitle>
                <div className="flex flex-wrap gap-2">
                  <Badge className="rounded-none border-2 border-black bg-[#00ddff] text-[10px] font-black uppercase tracking-[0.15em] text-black">
                    Jump Buffer {JUMP_BUFFER_MS}ms
                  </Badge>
                  <Badge className="rounded-none border-2 border-black bg-[#45ff8f] text-[10px] font-black uppercase tracking-[0.15em] text-black">
                    Coyote {COYOTE_TIME_MS}ms
                  </Badge>
                </div>
              </div>
              <CardDescription
                className={`font-semibold ${isCyberpunk ? "text-[#c7f7ff]" : "text-black"}`}
              >
                Controls: <span className="font-black">Space/Up</span> jump,
                <span className="font-black"> P</span> pause,
                <span className="font-black"> Enter</span> start.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div
                className={`${isCyberpunk ? "arena-frame bg-[#05060f]" : "bg-white"} relative overflow-hidden border-4 border-black shadow-[6px_6px_0_0_#111]`}
              >
                <canvas
                  ref={canvasRef}
                  width={CANVAS_WIDTH}
                  height={CANVAS_HEIGHT}
                  className={`${isCyberpunk ? "bg-[#05060f] pixel-canvas" : "bg-[#fff6df]"} h-auto w-full touch-none`}
                  onPointerDown={() => {
                    if (statusRef.current === "running") {
                      requestJump();
                      return;
                    }

                    if (statusRef.current === "paused") {
                      resumeRun();
                      return;
                    }

                    void beginRun();
                  }}
                />

                {status !== "running" ? (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/35 p-4">
                    <div
                      className={`${isCyberpunk ? "overlay-card bg-[#120825]" : "bg-[#ffe863]"} border-4 border-black p-4 text-center shadow-[6px_6px_0_0_#111] md:p-5`}
                    >
                      <p className="font-mono text-lg font-black uppercase tracking-[0.08em] md:text-xl">
                        {status === "paused"
                          ? "Paused"
                          : status === "ended"
                            ? "Run Over"
                            : "Ready To Sprint"}
                      </p>
                      <p className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] md:text-sm">
                        {status === "paused"
                          ? "Press P or tap to resume"
                          : "Tap arena or press Enter"}
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div
                  className={`${isCyberpunk ? "stat-tile bg-[#061733] text-[#9ff7ff]" : "bg-[#00ddff] text-black"} border-4 border-black p-3 shadow-[4px_4px_0_0_#111]`}
                >
                  <p className="text-[10px] font-black uppercase tracking-[0.18em]">
                    Distance
                  </p>
                  <p className="mt-1 text-2xl font-black">{distance}m</p>
                </div>
                <div
                  className={`${isCyberpunk ? "stat-tile bg-[#230540] text-[#f7b6ff]" : "bg-[#45ff8f] text-black"} border-4 border-black p-3 shadow-[4px_4px_0_0_#111]`}
                >
                  <p className="text-[10px] font-black uppercase tracking-[0.18em]">
                    Score
                  </p>
                  <p className="mt-1 text-2xl font-black">{score}</p>
                </div>
                <div
                  className={`${isCyberpunk ? "stat-tile bg-[#2b1127] text-[#ffd2f3]" : "bg-[#ff6b58] text-black"} border-4 border-black p-3 shadow-[4px_4px_0_0_#111]`}
                >
                  <p className="text-[10px] font-black uppercase tracking-[0.18em]">
                    Shards
                  </p>
                  <p className="mt-1 text-2xl font-black">{shards}</p>
                </div>
                <div
                  className={`${isCyberpunk ? "stat-tile bg-[#2b260a] text-[#fff3a3]" : "bg-[#ffe863] text-black"} border-4 border-black p-3 shadow-[4px_4px_0_0_#111]`}
                >
                  <p className="text-[10px] font-black uppercase tracking-[0.18em]">
                    Speed
                  </p>
                  <p className="mt-1 text-2xl font-black">x{speedLevel}</p>
                </div>
              </div>

              <div className="space-y-2">
                <div
                  className={`flex items-center justify-between text-xs font-black uppercase tracking-[0.18em] ${isCyberpunk ? "text-[#c7f7ff]" : ""}`}
                >
                  <span>Next Speed Level</span>
                  <span>{Math.round(speedProgress)}%</span>
                </div>
                <div
                  className={`${isCyberpunk ? "hud-bar bg-[#090e22]" : "bg-white"} h-6 border-4 border-black p-0.5`}
                >
                  <div
                    className={`${isCyberpunk ? "hud-fill bg-[#2ef3ff]" : "bg-[#111]"} h-full`}
                    style={{
                      width: `${Math.max(0, Math.min(100, speedProgress))}%`,
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  onClick={() => {
                    void beginRun();
                  }}
                  className={`${brutalButtonClass} min-w-36 bg-black px-5 text-white`}
                >
                  {status === "running" ? (
                    <RotateCcw className="mr-1.5 size-4" />
                  ) : (
                    <Play className="mr-1.5 size-4" />
                  )}
                  {startButtonLabel}
                </Button>

                {status === "running" ? (
                  <Button
                    onClick={pauseRun}
                    className={`${brutalButtonClass} bg-[#ffe863] px-4 text-black`}
                  >
                    <Pause className="mr-1.5 size-4" />
                    Pause
                  </Button>
                ) : null}

                {status === "paused" ? (
                  <Button
                    onClick={resumeRun}
                    className={`${brutalButtonClass} bg-[#45ff8f] px-4 text-black`}
                  >
                    <Play className="mr-1.5 size-4" />
                    Resume
                  </Button>
                ) : null}

                {status === "running" || status === "paused" ? (
                  <Button
                    onClick={() => {
                      finalizeRun("manual");
                    }}
                    className={`${brutalButtonClass} bg-[#ff6b58] px-4 text-black`}
                  >
                    End Run
                  </Button>
                ) : null}

                <p
                  className={`text-xs font-bold uppercase tracking-[0.14em] ${isCyberpunk ? "text-[#b7ecff]" : "text-black/70"}`}
                >
                  Tap anywhere in arena to jump.
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card
              className={`${brutalCardClass} ${isCyberpunk ? "bg-[#071739]" : "bg-[#00ddff]"}`}
            >
              <CardHeader>
                <CardTitle
                  className={`flex items-center justify-between gap-2 text-xl font-black uppercase tracking-[0.08em] ${isCyberpunk ? "text-[#f3ffff]" : ""}`}
                >
                  <span className="flex items-center gap-2">
                    <Activity className="size-5" />
                    {isCyberpunk ? "Signal Telemetry" : "Telemetry"}
                  </span>
                  <Button
                    size="sm"
                    onClick={refreshAnalytics}
                    className={`${brutalButtonClass} h-8 border-2 bg-white px-2.5 text-black shadow-[2px_2px_0_0_#111]`}
                  >
                    <RefreshCw className="size-3.5" />
                  </Button>
                </CardTitle>
                <CardDescription
                  className={`font-semibold ${isCyberpunk ? "text-[#d2f7ff]" : "text-black"}`}
                >
                  Game events flowing to the Express API (Snowflake-ready
                  schema).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <div className={`${telemetryTileClass} p-2 shadow-[3px_3px_0_0_#111]`}>
                    <p className="text-[10px] font-black uppercase tracking-[0.14em]">
                      Synced
                    </p>
                    <p className="text-lg font-black">{syncedEvents}</p>
                  </div>
                  <div className={`${telemetryTileClass} p-2 shadow-[3px_3px_0_0_#111]`}>
                    <p className="text-[10px] font-black uppercase tracking-[0.14em]">
                      Queued
                    </p>
                    <p className="text-lg font-black">{pendingEvents}</p>
                  </div>
                  <div className={`${telemetryTileClass} p-2 shadow-[3px_3px_0_0_#111]`}>
                    <p className="text-[10px] font-black uppercase tracking-[0.14em]">
                      Runs
                    </p>
                    <p className="text-lg font-black">
                      {summary?.totalRuns ?? 0}
                    </p>
                  </div>
                  <div className={`${telemetryTileClass} p-2 shadow-[3px_3px_0_0_#111]`}>
                    <p className="text-[10px] font-black uppercase tracking-[0.14em]">
                      Last Run
                    </p>
                    <p className="text-lg font-black">{lastRunDistance}m</p>
                  </div>
                </div>

                <Separator className="bg-black" />

                <div className="space-y-2">
                  {eventCounts.map(({ eventType, count }) => (
                    <div
                      key={eventType}
                      className={`${telemetryTileClass} flex items-center justify-between px-2 py-1.5 text-xs font-semibold`}
                    >
                      <span className="font-black uppercase tracking-[0.1em]">
                        {eventType.replaceAll("_", " ")}
                      </span>
                      <span className="font-black">{count}</span>
                    </div>
                  ))}
                </div>

                <div
                  className={`${telemetryTileClass} p-2 text-xs font-bold uppercase tracking-[0.08em]`}
                >
                  <p>Top failure bucket</p>
                  <p className="mt-1 text-sm font-black">
                    {summary?.topFailureBucket ?? "No collisions yet"}
                  </p>
                </div>

                {syncError ? (
                  <div className="stat-tile border-3 border-black bg-[#ff6b58] p-2 text-xs font-black uppercase tracking-[0.08em] text-black shadow-[2px_2px_0_0_#111]">
                    <p className="flex items-center gap-2">
                      <TriangleAlert className="size-4" />
                      {syncError}
                    </p>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card
              className={`${brutalCardClass} ${isCyberpunk ? "bg-[#20171a]" : "bg-[#ffe863]"}`}
            >
              <CardHeader>
                <CardTitle
                  className={`flex items-center gap-2 text-xl font-black uppercase tracking-[0.08em] ${isCyberpunk ? "text-[#f3ffff]" : ""}`}
                >
                  <Gauge className="size-5" />
                  {isCyberpunk ? "Adaptive Module" : "Auto-Tune Config"}
                </CardTitle>
                <CardDescription
                  className={`font-semibold ${isCyberpunk ? "text-[#d2f7ff]" : "text-black"}`}
                >
                  Segment-aware difficulty generated from run history.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm font-black uppercase tracking-[0.08em]">
                <div className={`${adaptiveTileClass} p-2`}>
                  <p>Base Speed</p>
                  <p className="mt-1 text-base">
                    {activeConfig.baseSpeed.toFixed(2)}
                  </p>
                </div>
                <div className={`${adaptiveTileClass} p-2`}>
                  <p>Ramp Distance</p>
                  <p className="mt-1 text-base">
                    {activeConfig.speedRampDistance}m
                  </p>
                </div>
                <div className={`${adaptiveTileClass} p-2`}>
                  <p>Obstacle Spawn Window</p>
                  <p className="mt-1 text-base">
                    {activeConfig.obstacleSpawnMinMs}ms -{" "}
                    {activeConfig.obstacleSpawnMaxMs}ms
                  </p>
                </div>
                <div className={`${adaptiveTileClass} p-2`}>
                  <p>Shard Spawn Window</p>
                  <p className="mt-1 text-base">
                    {activeConfig.shardSpawnMinMs}ms -{" "}
                    {activeConfig.shardSpawnMaxMs}ms
                  </p>
                </div>
                <div className={`${adaptiveTileClass} p-2`}>
                  <p>Obstacle Height Scale</p>
                  <p className="mt-1 text-base">
                    {activeConfig.obstacleHeightScale.toFixed(2)}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card
              className={`${brutalCardClass} ${isCyberpunk ? "bg-[#0e2638]" : "bg-[#45ff8f]"}`}
            >
              <CardHeader>
                <CardTitle
                  className={`flex items-center gap-2 text-xl font-black uppercase tracking-[0.08em] ${isCyberpunk ? "text-[#f3ffff]" : ""}`}
                >
                  <BarChart3 className="size-5" />
                  {isCyberpunk ? "Runtime Notes" : "UX Notes"}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs font-black uppercase tracking-[0.08em]">
                <p className={`${runtimeNoteTileClass} p-2`}>
                  Buffered jump avoids missed taps under load.
                </p>
                <p className={`${runtimeNoteTileClass} p-2`}>
                  Auto-pause triggers when tab loses focus.
                </p>
                <p className={`${runtimeNoteTileClass} p-2`}>
                  {apiOnline
                    ? "Telemetry endpoint reachable."
                    : "Backend offline. Events remain queued."}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      {status === "running" ? (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4 md:hidden">
          <Button
            onPointerDown={(event) => {
              event.preventDefault();
              requestJump();
            }}
            onClick={(event) => {
              event.preventDefault();
              requestJump();
            }}
            className={`${brutalButtonClass} h-16 w-full max-w-sm border-4 bg-[#ff6b58] text-lg font-black uppercase tracking-[0.12em] text-black`}
          >
            <Rocket className="mr-2 size-5" />
            Jump
          </Button>
        </div>
      ) : null}

      {status === "ended" ? (
        <div
          className={`${isCyberpunk ? "stat-tile bg-[#190a2e]" : "bg-[#ffe863]"} fixed bottom-4 right-4 z-30 hidden border-4 border-black p-3 shadow-[6px_6px_0_0_#111] md:block`}
        >
          <p className="text-xs font-black uppercase tracking-[0.14em]">
            Run complete
          </p>
          <p className="text-xl font-black">{lastRunDistance}m</p>
          <p className="flex items-center gap-1 text-xs font-black uppercase tracking-[0.12em]">
            <Zap className="size-3.5" />
            score {score}
          </p>
        </div>
      ) : null}
    </div>
  );
}
