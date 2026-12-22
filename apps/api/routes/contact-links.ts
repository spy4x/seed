import { Hono, type MiddlewareHandler } from "hono"
import type postgres from "postgres"
import type { PublicContactLink, PublicContactLinksResponse } from "@domain/contact-links"
import { listPublicContactLinks } from "@server/contact-links/postgres-contact-links.ts"

/**
 * The public contact links, mounted at `/api/contact-links` for the public website, whose
 * footer and structured data name them. No session: the links are on every page anyway.
 *
 * - `GET /` lists every link in the operator's order: its kind, value and label, no id.
 *
 * `limit` stands in front of the route: production mounts the public read limit
 * (`createPublicReadRateLimit`), per client IP.
 */
export function createPublicContactLinksRoute(
  list: () => Promise<PublicContactLink[]>,
  limit?: MiddlewareHandler,
): Hono {
  const app = new Hono()
  if (limit) app.use(`*`, limit)
  return app.get(`/`, async (c) => {
    const answer: PublicContactLinksResponse = { links: await list() }
    return c.json(answer)
  })
}

/** The read over the app's database. */
export function createPublicContactLinksRead(
  sql: postgres.Sql,
): () => Promise<PublicContactLink[]> {
  return () => listPublicContactLinks(sql)
}
