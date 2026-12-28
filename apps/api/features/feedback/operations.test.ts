import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { CommandBus } from "@spy4x/platform/cqrs"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { createIdempotencyMiddleware, MemoryIdempotencyStore } from "@spy4x/server/idempotency"
import { FEEDBACK_DAILY_MAX, type FeedbackFields } from "@domain/feedback"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import {
  API_URL,
  mountRoute,
  sameOriginHeaders,
  WEB_APP_URL,
} from "../../_testing/mutation-requests.ts"
import { apiError } from "../../_testing/api-error.ts"
import { FeedbackSendCommand } from "../../cqrs/commands.ts"
import { createCallRoute } from "../../routes/call.ts"
import { toRequestError } from "../../services/realtime.ts"
import { createFeedbackSendHandler } from "./handlers.ts"
import { createFeedbackOperations } from "./operations.ts"

const USER = 7

/**
 * `POST /api/call/feedback.send` as the API serves it: the call route, the operation, the command
 * bus with its idempotency middleware, and the handler, over rows and a daily budget in memory.
 */
function harness(signedIn = true, allow?: (userId: number) => Promise<boolean>) {
  const rows: { id: string; userId: number; fields: FeedbackFields }[] = []
  const spent = new Map<number, number>()
  const commands = new CommandBus()
  commands.use(createIdempotencyMiddleware({ store: new MemoryIdempotencyStore({}) }))
  commands.register(
    FeedbackSendCommand,
    createFeedbackSendHandler({
      feedback: {
        add: (id, userId, fields) => {
          rows.push({ id, userId, fields })
          return Promise.resolve()
        },
      },
      allow: allow ?? ((userId) => {
        spent.set(userId, (spent.get(userId) ?? 0) + 1)
        return Promise.resolve(spent.get(userId)! <= FEEDBACK_DAILY_MAX)
      }),
    }),
  )
  const route = createCallRoute({
    operations: createFeedbackOperations({ send: (command) => commands.execute(command) }),
    mapError: toRequestError,
    log: () => {},
    expectedOrigin: WEB_APP_URL,
  })
  const auth = signedIn ? buildAuthData({ user: { id: USER }, session: { userId: USER } }) : null
  const app = mountRoute(`/call`, route, auth)
  const send = (payload: unknown, key = uuidV7()) =>
    app.request(`${API_URL}/call/feedback.send`, {
      method: `POST`,
      headers: { ...sameOriginHeaders, "x-realtime-user": String(USER), "idempotency-key": key },
      body: JSON.stringify(payload),
    })
  return { rows, send }
}

/** The fields a refused send names, after checking the answer is a 400 with no row stored. */
async function refusedFields(payload: unknown): Promise<string[]> {
  const { rows, send } = harness()
  const response = await send(payload)
  expect(response.status).toBe(400)
  expect(rows).toEqual([])
  return Object.keys((await apiError(response)).fields ?? {})
}

describe(`feedback.send`, () => {
  it(`refuses a caller without a session as unauthorized and stores nothing`, async () => {
    const { rows, send } = harness(false)
    const response = await send({ message: `Hi`, page: `/` })
    expect(response.status).toBe(401)
    expect((await apiError(response)).code).toBe(`unauthorized`)
    expect(rows).toEqual([])
  })

  it(`stores the session's person, not a user id in the payload`, async () => {
    const { rows, send } = harness()
    const response = await send({ message: `Hi`, page: `/notes`, userId: 99, user_id: 99 })
    expect(response.status).toBe(200)
    expect(rows.map((row) => row.userId)).toEqual([USER])
    expect((await response.json()).result).toEqual({ id: rows[0].id })
  })

  it(`stores no rating and no consent when they are left out`, async () => {
    const { rows, send } = harness()
    await send({ message: `  Hi  `, page: `/notes` })
    expect(rows[0].fields).toEqual({
      message: `Hi`,
      rating: null,
      mayQuote: false,
      quoteName: null,
      quotePictureId: null,
      page: `/notes`,
    })
  })

  it(`refuses a 102-character name to show as a field error on it`, async () => {
    const payload = { message: `Hi`, mayQuote: true, quoteName: `a`.repeat(102), page: `/` }
    expect(await refusedFields(payload)).toEqual([`quoteName`])
  })

  it(`stores the consent to quote and the rating the sender gave`, async () => {
    const { rows, send } = harness()
    await send({ message: `Hi`, rating: 5, mayQuote: true, page: `/` })
    expect(rows[0].fields).toMatchObject({ rating: 5, mayQuote: true })
  })

  it(`refuses an empty, blank or 2001-character message as a field error on it`, async () => {
    for (const message of [``, `   \n`, `a`.repeat(2001)]) {
      expect(await refusedFields({ message, page: `/` })).toEqual([`message`])
    }
  })

  it(`refuses a rating of 0, 6, 2.5 or "x" as a field error on the rating`, async () => {
    for (const rating of [0, 6, 2.5, `x`]) {
      expect(await refusedFields({ message: `Hi`, rating, page: `/` })).toEqual([`rating`])
    }
  })

  it(`refuses a page without a leading slash or over 300 characters as a field error`, async () => {
    for (const page of [`notes`, `/${`a`.repeat(300)}`]) {
      expect(await refusedFields({ message: `Hi`, page })).toEqual([`page`])
    }
  })

  it(`stores one row for the same idempotency key sent twice, and answers both alike`, async () => {
    const { rows, send } = harness()
    const key = uuidV7()
    const first = await (await send({ message: `Hi`, page: `/` }, key)).json()
    const second = await (await send({ message: `Hi`, page: `/` }, key)).json()
    expect(rows).toHaveLength(1)
    expect(second).toEqual(first)
  })

  it(`stores the message when the daily limit store is unavailable`, async () => {
    const { rows, send } = harness(true, () => Promise.reject(new Error(`store offline`)))
    const response = await send({ message: `Hi`, page: `/` })
    expect(response.status).toBe(200)
    expect(rows).toHaveLength(1)
  })

  it(`refuses a send past the daily budget as rate limited, storing nothing more`, async () => {
    const { rows, send } = harness()
    for (let i = 0; i < FEEDBACK_DAILY_MAX; i++) await send({ message: `Hi`, page: `/` })
    const response = await send({ message: `Hi`, page: `/` })
    expect(response.status).toBe(429)
    expect((await apiError(response)).code).toBe(`rate_limited`)
    expect(rows).toHaveLength(FEEDBACK_DAILY_MAX)
  })
})
