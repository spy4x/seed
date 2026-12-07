import { type Context, Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import { type } from "arktype"
import type postgres from "postgres"
import { isUuid } from "@spy4x/platform/universal/uuid"
import {
  type AdminFeedbackListResponse,
  adminFeedbackQuerySchema,
  FeedbackError,
  type FeedbackStatus,
} from "@domain/feedback"
import { type FeedbackActor, PostgresFeedback } from "@server/feedback/postgres-feedback.ts"
import type { APIContext } from "../../_types.ts"
import type { AdminApiModule } from "./module.ts"
import { codeForStatus, errorResponse } from "../../services/error-response.ts"

/** What the feedback routes call. Who may call it is the route's business. */
export interface AdminFeedbackService {
  list(
    status: FeedbackStatus,
    page: number,
    examplesOnly: boolean,
  ): Promise<AdminFeedbackListResponse>
  mark(id: string, done: boolean, actor: FeedbackActor): Promise<{ changed: boolean }>
}

/** What the feedback routes need. */
export interface AdminFeedbackRouteDependencies {
  /** The normal per-user budget the session routes spend too. */
  limit: MiddlewareHandler<APIContext>
  feedback: AdminFeedbackService
}

/** The operator behind the request, for the audit row. */
function actorOf(c: Context<APIContext>): FeedbackActor {
  return { userId: c.get(`auth`)!.user.id, requestId: c.get(`requestId`) ?? null }
}

/**
 * The feedback routes of the operator area (#781), mounted at `/api/admin` behind the gate in
 * `+routes.ts`: only an operator with a full session reaches them, and every `POST` passed the
 * same-origin guard. The public demo's admin account is refused the writes (`demo-guard.ts`) and
 * reads only the fake people's feedback.
 *
 * - `GET /feedback?status=new|done&page=n` answers one page, newest first; `new` by default.
 * - `POST /feedback/:id/done` marks an item done, `POST /feedback/:id/new` new again. Each answers
 *   `{ changed }`: marking an item what it already is changes nothing and writes no audit row. A
 *   change writes one on the operator. An unknown id answers 404.
 */
export function createAdminFeedbackRoutes(
  { limit, feedback }: AdminFeedbackRouteDependencies,
): Hono<APIContext> {
  const mark = (done: boolean) => async (c: Context<APIContext>) => {
    const id = c.req.param(`id`) ?? ``
    if (!isUuid(id)) throw new FeedbackError(`FEEDBACK_NOT_FOUND`, `This feedback does not exist.`)
    return c.json(await feedback.mark(id.toLowerCase(), done, actorOf(c)))
  }

  const route = new Hono<APIContext>()
  route.onError((error, c) => {
    if (!(error instanceof FeedbackError)) throw error
    const status = error.code === `FEEDBACK_NOT_FOUND` ? 404 : 400
    return errorResponse(c, codeForStatus(status), {
      message: error.message,
      reason: error.code,
      status,
    })
  })

  return route
    .get(`/feedback`, limit, async (c) => {
      const query = adminFeedbackQuerySchema(c.req.query())
      if (query instanceof type.errors) {
        throw new FeedbackError(`INVALID_REQUEST`, query.summary)
      }
      const { status = `new`, page = `1` } = query
      const demo = c.get(`publicDemoAdmin`) === true
      return c.json(await feedback.list(status, Number(page), demo))
    })
    .post(`/feedback/:id/done`, limit, mark(true))
    .post(`/feedback/:id/new`, limit, mark(false))
}

/** The service over the app's database. */
export function createAdminFeedback(sql: postgres.Sql): AdminFeedbackService {
  const repository = new PostgresFeedback(sql)
  return {
    list: (status, page, examplesOnly) => repository.list(status, page, examplesOnly),
    mark: (id, done, actor) => repository.mark(id, done, actor),
  }
}

/** The feedback module: what signed-in people sent from the app, for an operator to handle. */
export const feedbackAdminModule: AdminApiModule = {
  id: `feedback`,
  routes: ({ sql, limit }) =>
    createAdminFeedbackRoutes({ limit, feedback: createAdminFeedback(sql) }),
}
