import { type Context, Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { type } from "arktype"
import type postgres from "postgres"
import { isUuid } from "@spy4x/platform/universal/uuid"
import {
  type AdminFeedbackListResponse,
  adminFeedbackQuerySchema,
  FeedbackError,
  type FeedbackErrorCode,
  type FeedbackFilter,
  type FeedbackReplyRequest,
  feedbackReplySchema,
  parseFeedbackReply,
} from "@domain/feedback"
import { type FeedbackActor, PostgresFeedback } from "@server/feedback/postgres-feedback.ts"
import type { APIContext } from "../../_types.ts"
import type { AdminApiModule } from "./module.ts"
import { DEMO_REFUSED } from "./demo-guard.ts"
import {
  codeForStatus,
  errorResponse,
  fieldsOf,
  validationResponse,
} from "../../services/error-response.ts"
import { readFeatureJson } from "../../services/json-body.ts"

/** What the feedback routes call. Who may call it is the route's business. */
export interface AdminFeedbackService {
  list(
    status: FeedbackFilter,
    page: number,
    seededOnly: boolean,
  ): Promise<AdminFeedbackListResponse>
  mark(id: string, done: boolean, actor: FeedbackActor): Promise<{ changed: boolean }>
  setTestimonialApproval(
    id: string,
    approved: boolean,
    actor: FeedbackActor,
  ): Promise<{ changed: boolean }>
  reply(id: string, reply: FeedbackReplyRequest, actor: FeedbackActor): Promise<void>
}

/** What the feedback routes need. */
export interface AdminFeedbackRouteDependencies {
  /** The normal per-user budget the session routes spend too. */
  limit: MiddlewareHandler<APIContext>
  feedback: AdminFeedbackService
  /** Whether this is a demo, which mails nobody: a reply is refused. */
  demo: boolean
}

/** The status of each refusal; any other is a 400. */
const STATUSES: Partial<Record<FeedbackErrorCode, ContentfulStatusCode>> = {
  FEEDBACK_NOT_FOUND: 404,
  FEEDBACK_NO_ADDRESS: 409,
  FEEDBACK_REPLY_ID_TAKEN: 409,
}

/** The operator behind the request, for the audit row. */
function actorOf(c: Context<APIContext>): FeedbackActor {
  return { userId: c.get(`auth`)!.user.id, requestId: c.get(`requestId`) ?? null }
}

/**
 * The feedback routes of the operator area, mounted at `/api/admin` behind the gate in
 * `+routes.ts`: only an operator with a full session reaches them, and every `POST` passed the
 * same-origin guard. The public demo's admin account is refused the writes (`demo-guard.ts`) and
 * reads only seeded feedback.
 *
 * - `GET /feedback?status=new|done|approved&page=n` answers one page, newest first; `new` by
 *   default. Approved testimonials include both new and done feedback.
 * - `POST /feedback/:id/approve` and `/withdraw` answer `{ changed }`. Approval without consent
 *   answers 400, a malformed or unknown id 404. Only a change writes an audit row.
 * - `POST /feedback/:id/done` marks an item done, `POST /feedback/:id/new` new again. Each answers
 *   `{ changed }`: marking an item what it already is changes nothing and writes no audit row. A
 *   change writes one on the operator. An unknown id answers 404.
 * - `POST /feedback/:id/reply` takes `{ id, message }` and mails the message to the item's sender,
 *   from the worker. The client makes the id, and sending the same one again mails nothing more. It
 *   answers `{ id }`; 404 for an unknown item, 409 when its sender has no proven address or the id
 *   is another item's reply. A demo refuses it to every operator, as it does the public demo's.
 */
export function createAdminFeedbackRoutes(
  { limit, feedback, demo }: AdminFeedbackRouteDependencies,
): Hono<APIContext> {
  const idOf = (c: Context<APIContext>) => {
    const id = c.req.param(`id`) ?? ``
    if (!isUuid(id)) throw new FeedbackError(`FEEDBACK_NOT_FOUND`, `This feedback does not exist.`)
    return id.toLowerCase()
  }
  const mark = (done: boolean) => async (c: Context<APIContext>) =>
    c.json(await feedback.mark(idOf(c), done, actorOf(c)))
  const approval = (approved: boolean) => async (c: Context<APIContext>) =>
    c.json(await feedback.setTestimonialApproval(idOf(c), approved, actorOf(c)))

  const route = new Hono<APIContext>()
  route.onError((error, c) => {
    if (!(error instanceof FeedbackError)) throw error
    const status = STATUSES[error.code] ?? 400
    return errorResponse(c, codeForStatus(status), {
      message: error.message,
      reason: error.code,
      fields: fieldsOf(error),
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
    .post(`/feedback/:id/approve`, limit, approval(true))
    .post(`/feedback/:id/withdraw`, limit, approval(false))
    .post(`/feedback/:id/reply`, limit, async (c) => {
      if (demo) {
        return errorResponse(c, `forbidden`, { message: DEMO_REFUSED, reason: `DEMO_REFUSED` })
      }
      const id = idOf(c)
      const input = feedbackReplySchema(
        await readFeatureJson(c, (message) => new FeedbackError(`INVALID_REQUEST`, message)),
      )
      if (input instanceof type.errors) return validationResponse(c, input)
      const reply = parseFeedbackReply(input)
      await feedback.reply(id, reply, actorOf(c))
      return c.json({ id: reply.id })
    })
}

/** The service over the app's database. */
export function createAdminFeedback(sql: postgres.Sql): AdminFeedbackService {
  return new PostgresFeedback(sql)
}

/** The feedback module: what signed-in people sent from the app, for an operator to handle. */
export const feedbackAdminModule: AdminApiModule = {
  id: `feedback`,
  routes: ({ sql, limit, demo }) =>
    createAdminFeedbackRoutes({ limit, feedback: createAdminFeedback(sql), demo }),
}
