import { Hono } from "hono"
import postgres from "postgres"
import { processEnv } from "@spy4x/platform/server/process"
import { serve } from "@spy4x/platform/server/serve"
import { shutdownSignal } from "@spy4x/platform/server/shutdown-signal"
import { createHealthHandler } from "@spy4x/server/http/health"
import { FILES_OFF_STORE, s3ServerFiles } from "@server/files/files.ts"
import { isFilesOn, readServerFilesSetup } from "@server/files/settings.ts"
import { postgresEnv } from "../../libs/server/db/postgres-env.ts"
import {
  createPublicBlogReads,
  createPublicBlogRoute,
  type PublicBlogReads,
} from "./routes/blog.ts"
import { apiPoolOptions } from "./services/db-pool.ts"
import { apiListenAddress } from "./start.ts"

/** Private release probes only. Keep live middleware, listeners and jobs out of this process. */
export function createStagedApi(reads: PublicBlogReads, database: () => Promise<boolean>) {
  const health = createHealthHandler({ required: { database } })
  return new Hono()
    .use(async (c, next) => {
      if (c.req.method !== `GET`) return c.body(null, 405, { Allow: `GET` })
      if (c.req.raw.headers.has(`Upgrade`)) return c.body(null, 400)
      await next()
    })
    .get(`/api/health`, () => health())
    .route(`/api/blog`, createPublicBlogRoute(reads))
}

/**
 * The candidate's pool: two connections of Postgres' few, under a name of its own, in sessions that
 * refuse writes unless a statement asks otherwise.
 */
export function stagedPoolOptions(env: Record<string, string | undefined>) {
  const options = apiPoolOptions(env)
  return {
    ...options,
    max: 2,
    connection: {
      ...options.connection,
      application_name: `app-staged`,
      default_transaction_read_only: true,
    },
  }
}

if (import.meta.main) {
  const { hostname, port } = apiListenAddress(processEnv)
  const setup = isFilesOn(processEnv) ? readServerFilesSetup(processEnv) : null
  if (setup && !setup.success) throw new Error(setup.error)
  const files = setup ? s3ServerFiles(setup.output) : FILES_OFF_STORE
  const sql = postgres(stagedPoolOptions(postgresEnv()))
  const app = createStagedApi(createPublicBlogReads(sql, files.read), async () => {
    await sql`SELECT 1`
    return true
  })
  try {
    const server = await serve(app.fetch, { hostname, port, signal: shutdownSignal() })
    await server.finished
  } finally {
    await sql.end({ timeout: 5 })
  }
}
