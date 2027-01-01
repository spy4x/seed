import postgres from "postgres"
import { buildPostgresOptions, parsePostgresEnv } from "@spy4x/server/db/postgres"

/** The options of the API's own pool (`sql` in `db.ts`), from the Postgres variables in `env`. */
export function apiPoolOptions(env: Record<string, string | undefined>) {
  const connection = parsePostgresEnv(env)
  if (!connection) {
    throw new Error("Missing environment variable: DB_HOST")
  }
  return {
    ...buildPostgresOptions({
      connection,
      transform: postgres.camel,
      applicationName: "app-backend",
      // In Compose these are connections to PgBouncer, which holds the connections to Postgres
      // (docs/stack.md, "Database connections"). 10 is the driver's own default
      // (postgres@4.3.0 src/index.js:528), kept explicitly over the package's 15.
      max: 10,
    }),
    // Seconds a query or a transaction waits for a free connection before the driver rejects it
    // with `QUEUE_TIMEOUT`, unsent. As long as the package waits for a connection to open. The
    // package's own `createSqlFromEnv` takes no such option.
    queue_timeout: 10,
    // Seconds per query, including the queue and time waiting on locks (docs/stack.md).
    query_timeout: 30,
  }
}
