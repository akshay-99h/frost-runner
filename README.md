# Frost Runner (Snowflake Buildathon)

Infinite runner game built with Next.js App Router + TypeScript + Tailwind + shadcn UI components (WarcraftCN-compatible design system).

Core loop:
- Player jumps to dodge obstacles and collect shards.
- Game events are streamed to an Express API.
- API serves analytics summary and per-player difficulty config.

## Stack
- Frontend: Next.js `16.1.6`, React `19`, App Router, Tailwind v4
- UI: shadcn component setup
- Backend: Express + Zod validation
- Analytics target: Snowflake (schema in `snowflake/schema.sql`)

## Run Locally
1. Copy env values:
```bash
cp .env.example .env.local
```
2. Start Next.js app:
```bash
npm run dev
```
3. Open [http://localhost:3000](http://localhost:3000)

Optional: run the standalone Express API for local backend testing:
```bash
npm run server:dev
```

Default API URL is `/api` via `NEXT_PUBLIC_EVENTS_API_URL` (Next.js route handlers).
Snowflake shared dashboard URL is loaded from `NEXT_PUBLIC_SNOWFLAKE_DASHBOARD_URL`.

## Routes
- `/` - Frost Runner game
- `/analytics` - Snowflake dashboard link + API summary cards

## API Endpoints
- `GET /api/health`
- `POST /api/events` (batched game events)
- `GET /api/difficulty-config?playerId=...`
- `GET /api/analytics/summary`

## Event Types
- `run_start`
- `jump`
- `collision`
- `speed_level_change`
- `shard_collect`
- `run_end`

## Snowflake
Use `snowflake/schema.sql` to create starter tables:
- `GAME_EVENTS`
- `RUN_SUMMARY`
- `DIFFICULTY_CONFIG`

Current backend stores events in memory for quick iteration; wire `POST /events` to Snowflake ingestion next.
