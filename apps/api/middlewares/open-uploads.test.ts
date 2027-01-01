import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { readBoundedBody } from "@spy4x/net/bounded-body"
import type { APIContext } from "../_types.ts"
import { apiError } from "../_testing/api-error.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import { slowBody } from "../_testing/slow-bodies.ts"
import { OpenUploads, UPLOADS_MAX } from "./open-uploads.ts"

const BYTES = new TextEncoder().encode(`title,body`)

interface AppOptions {
  /** Called right after the body is read (or before throwing on `/fail`). */
  onHandle?: (path: string) => void
  /** Called when a route throws, before the error response finishes. */
  onError?: (error: Error) => void
}

/** Two upload routes on one limit; the `x-user` header names who sends. */
function app(uploads = new OpenUploads(), options: AppOptions = {}) {
  const hono = new Hono<APIContext>()
  hono.onError((error, c) => {
    options.onError?.(error)
    return c.text(error.name, 422)
  })
  hono.use(async (c, next) => {
    c.set(`auth`, buildAuthData({ user: { id: Number(c.req.header(`x-user`)) } }))
    await next()
  })
  for (const path of [`/one`, `/two`]) {
    hono.post(path, uploads.limit, async (c) => {
      const body = await readBoundedBody(c.req.raw, {
        maxBytes: 100,
        deadlineMs: uploads.deadlineMs,
      })
      options.onHandle?.(path)
      return c.json({ bytes: body.length })
    })
  }
  hono.post(`/fail`, uploads.limit, async () => {
    options.onHandle?.(`/fail`)
    throw new Error(`boom`)
  })
  return async (user: number, body: BodyInit = BYTES, path = `/one`) =>
    await hono.request(path, { method: `POST`, headers: { "x-user": String(user) }, body })
}

describe(`uploads in progress`, () => {
  it(`takes one per person across routes, and refuses the second unread with 429`, async () => {
    const send = app()
    const first = slowBody(BYTES)
    const pending = send(1, first.body)
    await first.read

    const second = slowBody(BYTES)
    const refused = await send(1, second.body, `/two`)
    expect(refused.status).toBe(429)
    expect(refused.headers.get(`retry-after`)).toBe(`1`)
    expect((await apiError(refused)).code).toBe(`rate_limited`)
    expect(second.wasRead()).toBe(false)
    // Somebody else is not held up.
    expect((await send(2)).status).toBe(200)

    first.finish()
    expect((await pending).status).toBe(200)
    expect((await send(1)).status).toBe(200)
  })

  it(`takes four in the process and refuses the fifth person until one ends`, async () => {
    const send = app()
    expect(UPLOADS_MAX).toBe(4)
    const bodies = [1, 2, 3, 4].map((user) => {
      const slow = slowBody(BYTES)
      return { slow, answer: send(user, slow.body) }
    })
    await Promise.all(bodies.map(({ slow }) => slow.read))

    expect((await send(5)).status).toBe(429)
    bodies[0].slow.finish()
    await bodies[0].answer
    expect((await send(5)).status).toBe(200)

    for (const { slow } of bodies) slow.finish()
    await Promise.all(bodies.map(({ answer }) => answer))
  })

  it(`takes the person's next upload after one that broke off`, async () => {
    const send = app()
    const broken = slowBody(BYTES)
    const pending = send(1, broken.body)
    await broken.read
    broken.fail(new Error(`The connection was reset`))
    expect((await pending).status).toBe(422)
    expect((await send(1)).status).toBe(200)
  })

  it(`ends an upload at the deadline and takes the person's next one`, async () => {
    const send = app(new OpenUploads(100))
    const slow = slowBody(BYTES)
    const late = await send(1, slow.body)
    expect(await late.text()).toBe(`BodyReadTimeoutError`)
    expect((await send(1)).status).toBe(200)
  })
})

describe(`open upload time cap`, () => {
  it(`defaults to 15 minutes per person per hour across routes`, async () => {
    let now = 1_000_000
    const send = app(new OpenUploads(100, { now: () => now }), {
      onHandle: (path) => {
        if (path === `/one`) now += 10 * 60_000
        if (path === `/two`) now += 5 * 60_000
      },
    })

    expect((await send(1, BYTES, `/one`)).status).toBe(200)
    expect((await send(1, BYTES, `/two`)).status).toBe(200)

    const slow = slowBody(BYTES)
    const refused = await send(1, slow.body, `/one`)
    expect(refused.status).toBe(429)
    expect(refused.headers.get(`retry-after`)).toBe(`2701`)
    const error = await apiError(refused)
    expect(error.code).toBe(`rate_limited`)
    expect(error.message).toBe(`Upload time limit reached. Try again later.`)
    expect(slow.wasRead()).toBe(false)

    // Another person keeps uploading normally.
    expect((await send(2)).status).toBe(200)

    now = 1_000_000 + 60 * 60_000
    expect((await send(1)).status).toBe(429)

    now = 1_000_000 + 60 * 60_000 + 1
    expect((await send(1)).status).toBe(200)
  })

  it(`does not record time or extend the window for refused requests`, async () => {
    let now = 0
    const send = app(new OpenUploads(100, { windowMs: 10_000, maxTimeMs: 1_000, now: () => now }), {
      onHandle: () => {
        now += 1_000
      },
    })

    expect((await send(1)).status).toBe(200)

    // Several refused requests before expiry must not push back the release instant.
    for (const at of [1_000, 5_000, 9_500]) {
      now = at
      const slow = slowBody(BYTES)
      const refused = await send(1, slow.body)
      expect(refused.status).toBe(429)
      expect(slow.wasRead()).toBe(false)
    }

    now = 10_000
    expect((await send(1)).status).toBe(429)

    now = 10_001
    expect((await send(1)).status).toBe(200)
  })

  it(`records open time when a handler throws, a body breaks, or a deadline expires`, async () => {
    let now = 0
    const send = app(new OpenUploads(50, { windowMs: 10_000, maxTimeMs: 150, now: () => now }), {
      onHandle: (path) => {
        if (path === `/fail`) now += 50
      },
      onError: () => {
        now += 50
      },
    })

    // Thrown handler records 50 + 50 = 100 ms (leaves 50 ms).
    expect((await send(1, BYTES, `/fail`)).status).toBe(422)

    // Deadline expiry records 50 ms -> hits 150 ms cap and frees the slot.
    const timedOut = slowBody(BYTES)
    expect(await (await send(1, timedOut.body)).text()).toBe(`BodyReadTimeoutError`)

    // Next upload is refused for the time cap, not the concurrency cap.
    const refused = await send(1)
    expect(refused.status).toBe(429)
    expect((await apiError(refused)).message).toBe(`Upload time limit reached. Try again later.`)

    // Broken body records its open time for another user too.
    const broken = slowBody(BYTES)
    const pending = send(2, broken.body)
    await broken.read
    now += 100
    broken.fail(new Error(`reset`))
    expect((await pending).status).toBe(422)
    // With 150 ms used (100 before fail + 50 in onError), user 2 is capped.
    expect((await send(2)).status).toBe(429)
  })

  it(`computes exact Retry-After and expiry across multiple spans with a gap`, async () => {
    let now = 0
    let duration = 2_000
    const send = app(new OpenUploads(100, { windowMs: 20_000, maxTimeMs: 5_000, now: () => now }), {
      onHandle: () => {
        now += duration
      },
    })

    // Span 1: [0, 2_000] (2s).
    expect((await send(1)).status).toBe(200)

    // Gap: [2_000, 6_000] (4s).
    now = 6_000
    // Span 2: [6_000, 12_000] (6s). Total used: 8s (need to shed 3_001 ms).
    duration = 6_000
    expect((await send(1)).status).toBe(200)

    // Shedding 2_000 ms clears span 1, leaving 1_001 ms to shed from span 2 (start 6_000 -> 7_001).
    // At now = 12_000 (cutoff -8_000), retryAfterMs = 15_001 -> Retry-After: 16.
    const refused = await send(1)
    expect(refused.status).toBe(429)
    expect(refused.headers.get(`retry-after`)).toBe(`16`)

    now = 27_000
    const stillRefused = await send(1)
    expect(stillRefused.status).toBe(429)
    expect(stillRefused.headers.get(`retry-after`)).toBe(`1`)

    now = 27_001
    expect((await send(1)).status).toBe(200)
  })

  it(`ignores zero-duration and backwards-clock spans and coalesces overlapping ones`, async () => {
    let now = 100
    let nextNow = 100
    const send = app(new OpenUploads(100, { windowMs: 1_000, maxTimeMs: 100, now: () => now }), {
      onHandle: () => {
        now = nextNow
      },
    })

    // Zero duration: ignored.
    nextNow = 100
    expect((await send(1)).status).toBe(200)

    // Backwards clock: ignored (never subtracts from budget).
    nextNow = 50
    expect((await send(1)).status).toBe(200)

    // Span 1: [50, 100] (50 ms).
    now = 50
    nextNow = 100
    expect((await send(1)).status).toBe(200)

    // Clock steps back to 70 and ends at 120: coalesces to [50, 120] (70 ms, not 100 ms).
    now = 70
    nextNow = 120
    expect((await send(1)).status).toBe(200)

    // Still 30 ms left, so the next upload is admitted and finishes the budget.
    now = 120
    nextNow = 150
    expect((await send(1)).status).toBe(200)

    expect((await send(1)).status).toBe(429)
  })

  it(`throws RangeError for non-positive or non-finite duration options`, () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => new OpenUploads(100, { windowMs: bad })).toThrow(RangeError)
      expect(() => new OpenUploads(100, { maxTimeMs: bad })).toThrow(RangeError)
    }
  })

  it(`sweeps expired accounts so rotated users stay bounded in memory`, async () => {
    let now = 0
    const uploads = new OpenUploads(100, { windowMs: 1_000, maxTimeMs: 500, now: () => now })
    const send = app(uploads, {
      onHandle: () => {
        now += 1
      },
    })

    for (let user = 1; user <= 600; user++) {
      expect((await send(user)).status).toBe(200)
    }
    expect(uploads.trackedUsers).toBe(600)

    // Once the window has elapsed, the next request sweeps every expired account away.
    now += 1_000
    expect((await send(999)).status).toBe(200)
    expect(uploads.trackedUsers).toBe(1)
  })

  it(`sweeps expired accounts by operation count before a full window elapses since the last sweep`, async () => {
    let now = 0
    const uploads = new OpenUploads(100, { windowMs: 1_000, maxTimeMs: 500, now: () => now })
    const send = app(uploads, {
      onHandle: () => {
        now += 1
      },
    })

    // User 1 finishes at t = 1 (lastSweepAt = 0).
    expect((await send(1)).status).toBe(200)

    // At t = 1_000, time-based sweep runs (lastSweepAt = 1_000); user 1 (end = 1 > cutoff 0) stays.
    now = 1_000
    expect((await send(2)).status).toBe(200)

    // Users 3..512 plus two more uploads from user 2 reach opsSinceSweep === 512 (usage.size === 512)
    // at t = 1_512, keeping now - lastSweepAt < windowMs (1_000), and sweep user 1 (end = 1 <= 512).
    for (let user = 3; user <= 512; user++) {
      expect((await send(user)).status).toBe(200)
    }
    expect((await send(2)).status).toBe(200)
    expect((await send(2)).status).toBe(200)
    expect(uploads.trackedUsers).toBe(511)
  })
})
