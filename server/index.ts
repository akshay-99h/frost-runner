import cors from "cors";
import express from "express";
import { z } from "zod";
import { eventsIngestSchema } from "../src/lib/game-events";
import {
  getAnalyticsSummary,
  getDifficultyConfigForPlayer,
  getRuntimeHealth,
  ingestEvents,
} from "../src/lib/in-memory-game-store";

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_request, response) => {
  response.json(getRuntimeHealth());
});

app.get("/difficulty-config", (request, response) => {
  const query = z
    .object({
      playerId: z.string().trim().min(1).optional(),
    })
    .safeParse(request.query);

  response.json(
    getDifficultyConfigForPlayer(
      query.success ? query.data.playerId : undefined,
    ),
  );
});

app.post("/events", (request, response) => {
  const payload = eventsIngestSchema.safeParse(request.body);

  if (!payload.success) {
    response.status(400).json({
      message: "Invalid events payload",
      issues: payload.error.format(),
    });
    return;
  }

  response.status(202).json(ingestEvents(payload.data.events));
});

app.get("/analytics/summary", (_request, response) => {
  response.json(getAnalyticsSummary());
});

const port = z.coerce.number().parse(process.env.PORT ?? 4000);

app.listen(port, () => {
  console.log(`[frost-runner-api] listening on http://localhost:${port}`);
});
