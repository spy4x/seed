import { logger } from "./log.ts"
import postgres from "postgres"
import { createSqlFromEnv, type Sql } from "@spy4x/server/db"
import { publicAPICache } from "./cache.ts"
import { AppDbBase } from "@server/db/db-base.ts"
import { config } from "./config.ts"
import { listenPostgresEnv } from "./db-direct.ts"
import { apiPoolOptions } from "./db-pool.ts"
import { postgresEnv } from "../../../libs/server/db/postgres-env.ts"
// import { getLatestMetrics } from "../routes/metric.ts"

/**
 * The client every table method and the group repository run against.
 *
 * `DB_PORT` is optional so existing environments that omit it keep the 5432 default,
 * but it is honoured when set - `.env.example` and CI both define it.
 */
export const sql: Sql = postgres(apiPoolOptions(postgresEnv()))

/**
 * The client `LISTEN` runs on, and nothing else: it connects to Postgres directly, past
 * PgBouncer (`directDbEnv`). The driver opens one connection of its own for every channel listened
 * to, so this pool never opens another.
 */
export const listenSql: Sql = (() => {
  const client = createSqlFromEnv(listenPostgresEnv(), {
    transform: postgres.camel,
    applicationName: "app-backend-listen",
    max: 1,
  })
  if (!client) {
    throw new Error("Missing environment variable: DB_HOST")
  }
  return client
})()

export class DbService extends AppDbBase {
  constructor() {
    super({ sql, userCache: publicAPICache.user, notes: config.notes, demo: config.demo })
  }
}

export const db = new DbService()
await db.connect()
logger.info(`✅ Connected to DB`)
