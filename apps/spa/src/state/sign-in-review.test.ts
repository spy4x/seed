import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { ApiResult } from "@spy4x/platform/api"
import type { SignInReview } from "@domain/identity"
import type { EmailFetch } from "./email.ts"
import { createSignInReviewStore } from "./sign-in-review.ts"

const REVIEW: SignInReview = {
  resetAt: `2026-12-26T09:00:00.000Z`,
  methods: [{
    id: 8,
    kind: `google`,
    email: `ada@example.com`,
    current: false,
    createdAt: `2026-11-12T09:00:00.000Z`,
  }],
}

const ok = (data: unknown): ApiResult<unknown> => ({ ok: true, status: 200, data })
const refused = (status: number, message: string): ApiResult<unknown> => ({
  ok: false,
  status,
  error: { status, message },
})

/** A fake API: the read answers `review`, the answer gets `reply`; `null` is out of reach. */
function harness() {
  const api: {
    calls: unknown[]
    review: ApiResult<unknown> | Promise<ApiResult<unknown>> | null
    reply: ApiResult<unknown> | null
  } = {
    calls: [],
    review: ok({ review: REVIEW }),
    reply: ok({ signedOut: false }),
  }
  const store = createSignInReviewStore(
    ((url: string, init?: RequestInit) => {
      api.calls.push([url, init?.method ?? `GET`, init?.body && JSON.parse(String(init.body))])
      const answer = init?.method === `POST` ? api.reply : api.review
      return answer ? Promise.resolve(answer) : Promise.reject(new TypeError(`Failed to fetch`))
    }) as EmailFetch,
  )
  return { api, store }
}

describe(`sign-in review store`, () => {
  it(`ignores a read that finishes after sign-out`, async () => {
    const { store } = harness()
    const read = store.show()
    store.reset()
    expect(store.loading.value).toBe(false)
    await read
    expect(store.review.value).toBeNull()
  })

  it(`keeps the latest list when an older read finishes last`, async () => {
    const { api, store } = harness()
    const older = Promise.withResolvers<ApiResult<unknown>>()
    api.review = older.promise
    const read = store.refresh()
    api.review = ok({ review: REVIEW })
    await store.show()
    older.resolve(ok({ review: null }))
    await read
    expect(store.review.value).toEqual(REVIEW)
    expect(store.open.value).toBe(true)
  })

  it(`ignores an answer that finishes after sign-out`, async () => {
    const { api, store } = harness()
    api.reply = ok({ signedOut: true })
    const sent = store.answer(`remove`, `New-passw0rd`)
    store.reset()
    expect(store.pending.value).toBeNull()
    expect(await sent).toBe(`ignored`)
  })

  it(`reads the list again each time the dialog opens, and closes it once nothing is left`, async () => {
    const { api, store } = harness()
    await store.refresh()
    expect(store.review.value).toEqual(REVIEW)
    expect(store.open.value).toBe(false)

    const shown = store.show()
    expect([store.open.value, store.loading.value]).toEqual([true, true])
    await shown
    expect([store.open.value, store.loading.value]).toEqual([true, false])

    // Another tab answered.
    api.review = ok({ review: null })
    await store.show()
    expect([store.open.value, store.review.value]).toEqual([false, null])
  })

  it(`keeps the notice when a read fails, and says so until a retry reads it`, async () => {
    const { api, store } = harness()
    await store.refresh()
    for (const failure of [null, refused(500, `Internal server error`)]) {
      api.review = failure
      await store.show()
      expect([store.review.value, store.loadFailed.value]).toEqual([REVIEW, true])
    }

    api.review = ok({ review: REVIEW })
    const retry = store.refresh()
    // Until the retry answers, "Try again" stays.
    expect(store.loadFailed.value).toBe(true)
    await retry
    expect(store.loadFailed.value).toBe(false)
  })

  it(`sends the answer with the password, then has nothing left to review`, async () => {
    for (
      const [answer, signedOut, outcome] of [
        [`keep`, false, `kept`],
        [`remove`, false, `removed`],
        [`remove`, true, `signed-out`],
      ] as const
    ) {
      const { api, store } = harness()
      await store.show()
      api.calls.length = 0
      api.reply = ok({ signedOut })

      const sent = store.answer(answer, `New-passw0rd`)
      expect(store.pending.value).toBe(answer)
      expect(await sent).toBe(outcome)

      expect(api.calls).toEqual([
        [`/api/auth/methods/review`, `POST`, { answer, password: `New-passw0rd` }],
      ])
      expect([store.review.value, store.open.value, store.pending.value]).toEqual([
        null,
        false,
        null,
      ])
    }
  })

  it(`keeps the dialog open with the API's refusal, and drops it when opened again`, async () => {
    const { api, store } = harness()
    await store.show()
    api.reply = refused(400, `Invalid password`)

    expect(await store.answer(`remove`, `Wrong-passw0rd`)).toBe(`failed`)
    expect(store.error.value).toEqual({ error: { status: 400, message: `Invalid password` } })
    expect([store.review.value, store.open.value, store.pending.value])
      .toEqual([REVIEW, true, null])

    store.close()
    await store.show()
    expect(store.error.value).toBe(null)
  })

  it(`says the choice was not saved when the API fails or is out of reach`, async () => {
    for (const reply of [refused(500, `Internal server error`), null]) {
      const { api, store } = harness()
      await store.show()
      api.reply = reply

      expect(await store.answer(`keep`, `New-passw0rd`)).toBe(`failed`)
      expect(store.error.value).toBe(`SignInReview.failed`)
      expect(store.review.value).toEqual(REVIEW)
    }
  })

  it(`forgets everything on sign-out`, async () => {
    const { api, store } = harness()
    await store.show()
    api.reply = refused(400, `Invalid password`)
    await store.answer(`keep`, `Wrong-passw0rd`)

    store.reset()
    expect([store.review.value, store.open.value, store.error.value]).toEqual([null, false, null])
  })
})
