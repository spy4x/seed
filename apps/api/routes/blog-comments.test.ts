import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { createKvStore } from "@spy4x/platform/rate-limit"
import {
  BLOG_COMMENT_MAX_LENGTH,
  BLOG_COMMENTS_PER_USER,
  type CreatedBlogComment,
} from "@domain/blog"
import { GUEST_REFUSAL_CODE } from "@domain/identity"
import type { APIContext } from "../_types.ts"
import { apiError } from "../_testing/api-error.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import {
  API_URL,
  crossSiteHeaders,
  sameOriginHeaders,
  sameOriginWithoutCookieHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../_testing/mutation-requests.ts"
import { createBlogCommentRateLimit } from "../middlewares/blog-comment-rate-limit.ts"
import { GUEST_LIMITED_PATHS, refuseGuests } from "../middlewares/guest-limits.ts"
import { BLOG_POST_NOT_FOUND } from "./blog.ts"
import { createBlogCommentsRoute } from "./blog-comments.ts"

const created: CreatedBlogComment = {
  id: `019a2f6c-0c00-7000-8000-00000000d001`,
  authorName: `Maya Chen`,
  body: `Nice post.`,
  createdAt: `2026-12-16T10:00:00.000Z`,
  status: `pending`,
}

/** The route as `index.ts` mounts it, over a fake that records every call and knows one post. */
function buildApp(auth: APIContext[`Variables`][`auth`] = buildAuthData({ user: { id: 7 } })) {
  const calls: unknown[][] = []
  const entries = new Map<string, unknown>()
  const store = createKvStore({
    backend: {
      get: (key) => Promise.resolve(entries.get(key)),
      set: (key, value) => Promise.resolve(void entries.set(key, value)),
      delete: (key) => Promise.resolve(void entries.delete(key)),
    },
  })
  const route = createBlogCommentsRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    limit: createBlogCommentRateLimit({ store: () => store }),
    create: (slug, userId, body) => {
      calls.push([slug, userId, body])
      return Promise.resolve(slug === `hello-world` ? { ...created, body } : null)
    },
  })
  const app = new Hono<APIContext>().basePath(`/api`)
  app.use(`*`, async (c, next) => {
    c.set(`requestId`, `req-test-1`)
    c.set(`auth`, auth)
    await next()
  })
  app.on(`POST`, [...GUEST_LIMITED_PATHS.comment], refuseGuests(`comment`))
  app.route(`/blog/posts/:slug/comments`, route)
  return { app, calls }
}

function post(
  app: Hono<APIContext>,
  body: BodyInit,
  headers: Readonly<Record<string, string>> = sameOriginHeaders,
  slug = `hello-world`,
) {
  return app.request(`${API_URL}/blog/posts/${slug}/comments`, { method: `POST`, headers, body })
}

const json = (body: unknown) => JSON.stringify(body)

describe(`writing a blog comment`, () => {
  it(`stores a valid comment as waiting for approval, trimmed, and answers 201`, async () => {
    const { app, calls } = buildApp()

    const response = await post(app, json({ body: `  Nice post.  ` }))

    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ comment: created })
    expect(calls).toEqual([[`hello-world`, 7, `Nice post.`]])
  })

  it(`refuses a signed-out request with 401`, async () => {
    const { app, calls } = buildApp(null)

    const response = await post(app, json({ body: `Hi` }), sameOriginWithoutCookieHeaders)

    expect(response.status).toBe(401)
    expect(calls).toEqual([])
  })

  it(`refuses a guest account with 403 and the guest refusal code`, async () => {
    const { app, calls } = buildApp(
      buildAuthData({ user: { id: 7, guestSince: new Date(`2026-12-01T00:00:00Z`) } }),
    )

    const response = await post(app, json({ body: `Hi` }))

    expect(response.status).toBe(403)
    expect(await apiError(response)).toMatchObject({
      reason: GUEST_REFUSAL_CODE,
      details: { action: `comment` },
    })
    expect(calls).toEqual([])
  })

  it(`refuses an empty body and a whitespace body with 400`, async () => {
    const { app, calls } = buildApp()

    for (const body of [``, `   \n\t `]) {
      const response = await post(app, json({ body }))
      expect(response.status).toBe(400)
    }
    expect(calls).toEqual([])
  })

  it(`refuses NUL and lone surrogates as body errors without creating a comment`, async () => {
    const { app, calls } = buildApp()

    for (const body of [`x\0y`, `x\ud800y`]) {
      const response = await post(app, json({ body }))
      expect(response.status).toBe(400)
      expect(await apiError(response)).toMatchObject({
        code: `bad_request`,
        reason: `validation`,
        fields: { body: { code: `unstorableCharacters` } },
      })
    }
    expect(calls).toEqual([])
  })

  it(`refuses a body over the length cap with 400 and takes one at the cap`, async () => {
    const { app, calls } = buildApp()

    const over = await post(app, json({ body: `a`.repeat(BLOG_COMMENT_MAX_LENGTH + 1) }))
    const at = await post(app, json({ body: `🌱`.repeat(BLOG_COMMENT_MAX_LENGTH) }))

    expect(over.status).toBe(400)
    expect(at.status).toBe(201)
    expect(calls.length).toBe(1)
  })

  it(`refuses a body that is not JSON with 400 and one not declared as JSON with 415`, async () => {
    const { app, calls } = buildApp()

    const broken = await post(app, `{not json`)
    const plain = await post(app, json({ body: `Hi` }), {
      ...sameOriginHeaders,
      "content-type": `text/plain`,
    })

    expect(broken.status).toBe(400)
    expect(plain.status).toBe(415)
    expect(calls).toEqual([])
  })

  it(`refuses a body with an unknown key with 400`, async () => {
    const { app, calls } = buildApp()

    const response = await post(app, json({ body: `Hi`, status: `approved` }))

    expect(response.status).toBe(400)
    expect(calls).toEqual([])
  })

  it(`answers 404 for a post that is not live and for a slug that is no slug`, async () => {
    const { app } = buildApp()

    for (const slug of [`a-draft`, `Not_A_Slug`]) {
      const response = await post(app, json({ body: `Hi` }), sameOriginHeaders, slug)
      expect(response.status).toBe(404)
      expect((await apiError(response)).message).toBe(BLOG_POST_NOT_FOUND)
    }
  })

  it(`answers 429 with Retry-After past the per-person limit, counting refused attempts`, async () => {
    const { app, calls } = buildApp()

    for (let i = 0; i < BLOG_COMMENTS_PER_USER; i++) {
      expect((await post(app, json({ body: `Hi ${i}` }))).status).toBe(201)
    }
    const response = await post(app, json({ body: `One more` }))

    expect(response.status).toBe(429)
    expect(response.headers.get(`retry-after`)).not.toBeNull()
    expect(calls.length).toBe(BLOG_COMMENTS_PER_USER)
  })

  it(`refuses a request another site sends with the person's cookie`, async () => {
    const { app, calls } = buildApp()

    const response = await post(app, json({ body: `Hi` }), crossSiteHeaders)

    expect(response.status).toBe(403)
    expect(calls).toEqual([])
  })
})
