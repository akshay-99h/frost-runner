import "server-only";
import snowflake from "snowflake-sdk";

type SnowflakeConnection = ReturnType<typeof snowflake.createConnection>;
type QueryRow = Record<string, unknown>;

let connectionPromise: Promise<SnowflakeConnection> | null = null;

function getSnowflakeUser(): string | null {
  return (
    process.env.SNOWFLAKE_USER ??
    process.env.SNOWFLAKE_USERNAME ??
    process.env.SNOWFLAKE_LOGIN ??
    null
  );
}

function normalizeBind(value: unknown): snowflake.Bind {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (value === undefined) {
    return null;
  }

  return JSON.stringify(value);
}

function normalizeBinds(values: unknown[]): snowflake.Bind[] {
  return values.map(normalizeBind);
}

export function isSnowflakeConfigured(): boolean {
  return Boolean(
    process.env.SNOWFLAKE_ACCOUNT &&
      getSnowflakeUser() &&
      process.env.SNOWFLAKE_PASSWORD,
  );
}

function createConnection(): SnowflakeConnection {
  const username = getSnowflakeUser();

  if (!process.env.SNOWFLAKE_ACCOUNT || !username || !process.env.SNOWFLAKE_PASSWORD) {
    throw new Error("Snowflake environment variables are not fully configured.");
  }

  return snowflake.createConnection({
    account: process.env.SNOWFLAKE_ACCOUNT,
    username,
    password: process.env.SNOWFLAKE_PASSWORD,
    role: process.env.SNOWFLAKE_ROLE,
    warehouse: process.env.SNOWFLAKE_WAREHOUSE ?? "SNOW_GAMES_WH",
    database: process.env.SNOWFLAKE_DATABASE ?? "SNOW_GAMES_DB",
    schema: process.env.SNOWFLAKE_SCHEMA ?? "TELEMETRY",
    clientSessionKeepAlive: true,
  });
}

async function getConnection(): Promise<SnowflakeConnection> {
  if (!isSnowflakeConfigured()) {
    throw new Error("Snowflake is not configured.");
  }

  if (!connectionPromise) {
    connectionPromise = new Promise((resolve, reject) => {
      const connection = createConnection();

      connection.connect((error) => {
        if (error) {
          connectionPromise = null;
          reject(error);
          return;
        }

        resolve(connection);
      });
    });
  }

  return connectionPromise;
}

export async function executeSnowflakeQuery<T extends QueryRow = QueryRow>(
  sqlText: string,
  binds: unknown[] = [],
): Promise<T[]> {
  const connection = await getConnection();

  return new Promise((resolve, reject) => {
    connection.execute({
      sqlText,
      binds: normalizeBinds(binds),
      complete: (error, _statement, rows) => {
        if (error) {
          reject(error);
          return;
        }

        resolve((rows ?? []) as T[]);
      },
    });
  });
}
