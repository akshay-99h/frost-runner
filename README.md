# Frost Runner (Snowflake Buildathon)

Infinite runner game built with Next.js App Router + TypeScript + Tailwind + shadcn UI components (WarcraftCN-compatible design system).

Core loop:
- Player jumps to dodge obstacles and collect shards.
- Game events are sent to Next.js route handlers.
- API serves analytics summary and per-player difficulty config.

## Stack
- Frontend: Next.js `16.1.6`, React `19`, App Router, Tailwind v4
- UI: shadcn component setup
- Backend: Next.js route handlers + Zod validation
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

## Routes
- `/` - Frost Runner game
- `/analytics` - API summary cards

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

Set these server env vars to enable direct Snowflake SDK ingestion/query:
- `SNOWFLAKE_ACCOUNT`
- `SNOWFLAKE_USER`
- `SNOWFLAKE_PASSWORD`
- `SNOWFLAKE_ROLE` (optional)
- `SNOWFLAKE_WAREHOUSE` (optional, default `SNOW_GAMES_WH`)
- `SNOWFLAKE_DATABASE` (optional, default `SNOW_GAMES_DB`)
- `SNOWFLAKE_SCHEMA` (optional, default `TELEMETRY`)

If Snowflake env vars are absent, the app falls back to in-memory analytics.
