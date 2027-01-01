import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type Env, Hono, type MiddlewareHandler } from "hono"
import { generousLimits } from "../_testing/auth-routes.ts"
import { memoryKv } from "../_testing/token-api-app.ts"
import { createGroupFileRateLimits } from "../features/groups/file-rate-limits.ts"
import { createInvitationRateLimits } from "../features/groups/invitation-rate-limits.ts"
import { createAuthRateLimits } from "./auth-rate-limits.ts"
import { createBlogCommentRateLimit } from "./blog-comment-rate-limit.ts"
import { createPublicReadRateLimit } from "./public-read-rate-limit.ts"
import { createSubscriberRateLimits } from "./subscriber-rate-limits.ts"
import { createTokenRateLimits } from "./token-rate-limits.ts"

const store = memoryKv
const onStoreError = () => {}
const auth = createAuthRateLimits({ ...generousLimits, strictLimit: 1, limit: 1 })
const files = createGroupFileRateLimits({ store })
const invitations = createInvitationRateLimits({ windowMs: 60_000, strictLimit: 1, store })
const subscribers = createSubscriberRateLimits({
  windowMs: 60_000,
  strictLimit: 1,
  store,
  recipientKey: (email) => Promise.resolve(email),
})
const tokens = createTokenRateLimits({ windowMs: 60_000, limit: 1, store, onStoreError })

/** An app whose one route stands behind `limit`. */
const behind = <E extends Env>(limit: MiddlewareHandler<E>) =>
  new Hono<E>().get(`/`, limit, (c) => c.text(`ok`))

const APPS: Record<string, Pick<Hono, "request">> = {
  "strict sign-in": behind(auth.strictByIp),
  "normal API": behind(auth.normal),
  "group export": behind(files.exportByUser),
  "invitation creation": behind(invitations.createByUser),
  "invitation answer": behind(invitations.answerByIp),
  "blog comment": behind(createBlogCommentRateLimit({ store })),
  "public read": behind(createPublicReadRateLimit({ store, onStoreError })),
  "subscribe": behind(subscribers.subscribeByIp),
  "subscriber token": behind(subscribers.tokenByIp),
  "failed token": behind(tokens.failuresByIp),
  "token": behind(tokens.byToken),
}

describe(`two visitors behind one Cloudflare address`, () => {
  for (const [name, app] of Object.entries(APPS)) {
    it(`spend separate ${name} budgets`, async () => {
      const status = async (visitor: string) => {
        const headers = { "x-real-ip": `104.16.0.1`, "cf-connecting-ip": visitor }
        return (await app.request(`/`, { headers })).status
      }

      let last = 200
      // More than the widest limit here, public reads at 300 a minute.
      for (let spent = 0; last === 200 && spent < 400; spent++) last = await status(`198.51.100.7`)

      expect(last).toBe(429)
      expect(await status(`198.51.100.8`)).toBe(200)
    })
  }
})
