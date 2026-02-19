import type { GameEvent } from "@/lib/game-events";

type ForwardResult = {
  enabled: boolean;
  forwarded: boolean;
  statusCode: number | null;
  error: string | null;
};

export async function forwardEventsToSnowflake(
  events: GameEvent[],
): Promise<ForwardResult> {
  const webhookUrl = process.env.SNOWFLAKE_INGEST_WEBHOOK_URL;

  if (!webhookUrl) {
    return {
      enabled: false,
      forwarded: false,
      statusCode: null,
      error: null,
    };
  }

  try {
    const apiKey = process.env.SNOWFLAKE_INGEST_API_KEY;
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({ events }),
      cache: "no-store",
    });

    return {
      enabled: true,
      forwarded: response.ok,
      statusCode: response.status,
      error: response.ok ? null : `Forward failed with status ${response.status}`,
    };
  } catch (error) {
    return {
      enabled: true,
      forwarded: false,
      statusCode: null,
      error: error instanceof Error ? error.message : "Unknown forwarding error",
    };
  }
}
