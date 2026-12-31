import { Hono } from "hono"
import type { Context, MiddlewareHandler } from "hono"
import { createSameOriginMutationGuard } from "@spy4x/server/http/same-origin"
import {
  TOKEN_PAGE_HEADERS,
  UNSUBSCRIBE_FORM_MAX_BYTES,
  unsubscribeTokenFrom,
} from "@spy4x/server/subscribers"
import type { UnsubscribeTokens } from "@server/notifications/unsubscribe-tokens.ts"
import type { APIContext } from "../_types.ts"
import { errorResponse } from "../services/error-response.ts"
import { refuseWithoutToken } from "./token-api.ts"

/** The answer to a token no configured secret signed for this kind, the same for every kind. */
export const UNSUBSCRIBE_LINK_NOT_RECOGNISED = `This link is not recognised.`

export interface UnsubscribeRouteDependencies {
  /**
   * Checks this kind's unsubscribe tokens; `null` when `SUBSCRIBERS_SECRET` is not set in
   * production, and no mail of the kind is sent then: every route answers 503.
   */
  tokens: UnsubscribeTokens | null
  /** The app's own address, as `config.webAppUrl`. */
  webAppUrl: string
  /** The app's page that confirms an unsubscribe, such as `/digest/unsubscribe`. */
  page: string
  /** The longest token the GET passes on to `page`, as the tokens' own cap. */
  maxLength: number
  /** The message of the 503 when `tokens` is `null`, such as `Weekly digest links are off`. */
  linksOff: string
  /**
   * The per-IP budget of token links, shared with the newsletter's. A POST spends it only for a
   * link it refuses.
   */
  tokenByIp: MiddlewareHandler<APIContext>
  /** Turns `userId`'s mail of this kind off; doing so again, or for an account gone, is fine. */
  turnOff(userId: number): Promise<void>
}

/**
 * One kind of mail's signed unsubscribe link, without a session, mounted at the kind's API path:
 *
 * - `GET /unsubscribe?token=…` is the link in the mail: it redirects a person to the app's `page`,
 *   which asks before it posts. A token over `maxLength` is dropped from the redirect.
 * - `POST /unsubscribe` turns the mail off: the target of a mail client's one-click POST (RFC
 *   8058), which carries no browser header, and of that page. The token is read from the query or
 *   a form body. A valid token answers `{ state: "done" }` whether the mail was on, already off,
 *   or its account is gone, so the answer tells nothing about an account. Any other token, one of
 *   another kind included, is refused as not recognised and changes nothing. Only a refused token
 *   spends the address's budget (429 once it is spent): a mail provider posts for many people from
 *   a few addresses, so a valid link is never refused by it.
 *
 * Every response carries `Cache-Control: no-store`.
 */
export function createUnsubscribeRoute(deps: UnsubscribeRouteDependencies): Hono<APIContext> {
  const oneClick = createSameOriginMutationGuard<APIContext>({
    expectedOrigin: new URL(deps.webAppUrl).origin,
    requireSessionCookie: false,
    allowHeaderless: true,
  })
  const noStore = (c: Context<APIContext>) => {
    c.header(`Cache-Control`, TOKEN_PAGE_HEADERS[`Cache-Control`])
  }
  return new Hono<APIContext>()
    .use(`*`, async (c, next) => {
      noStore(c)
      if (!deps.tokens) {
        return errorResponse(c, `internal`, { message: deps.linksOff, status: 503 })
      }
      await next()
    })
    .get(`/unsubscribe`, (c) => {
      const token = c.req.query(`token`)
      const query = token && token.length <= deps.maxLength
        ? `?${new URLSearchParams({ token })}`
        : ``
      return c.redirect(`${deps.webAppUrl}${deps.page}${query}`, 303)
    })
    .post(`/unsubscribe`, oneClick, async (c) => {
      const token = await unsubscribeTokenFrom(c.req.raw, { maxBytes: UNSUBSCRIBE_FORM_MAX_BYTES })
      const userId = token === null ? null : await deps.tokens!.verify(token)
      if (userId === null) {
        return await refuseWithoutToken(c, deps.tokenByIp, () =>
          errorResponse(c, `not_found`, {
            message: UNSUBSCRIBE_LINK_NOT_RECOGNISED,
            status: 404,
            reason: `not-recognised`,
          }))
      }
      await deps.turnOff(userId)
      return c.json({ state: `done` })
    })
}
