import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ConnectionLostError, RealtimeRequestError } from "@spy4x/realtime"
import type { RetryOptions } from "@spy4x/realtime/calls"
import type { FeedbackSendRequest } from "@domain/feedback"
import { createFeedbackStore, FEEDBACK_FAILED } from "./feedback.ts"

interface Sent {
  payload: FeedbackSendRequest
  key: string
}

/** A store whose sends are recorded, and answered by `answer` in turn; each key is `k<n>`. */
function setup(...answers: (() => Promise<unknown>)[]) {
  const sent: Sent[] = []
  let keys = 0
  const store = createFeedbackStore({
    send: (payload: FeedbackSendRequest, options: RetryOptions) => {
      sent.push({ payload, key: options.newKey!() })
      return (answers.shift() ?? (() => Promise.resolve({ id: `x` })))()
    },
    newKey: () => `k${++keys}`,
  })
  return { store, sent }
}

describe("the feedback store", () => {
  it("removes invitation credentials, queries and fragments before sending", async () => {
    const { store, sent } = setup()
    for (const path of [`/invite/abc`, `/Invite/abc/?q=1#x`, `/notes?q=1#x`]) {
      store.message.value = `Hi`
      await store.send(path)
    }
    expect(sent.map((s) => s.payload.page)).toEqual([`/invite/:token`, `/invite/:token`, `/notes`])
  })

  it("renews the key after a lost response only when the payload changes", async () => {
    const lost = () => Promise.reject(new ConnectionLostError(`lost response`))
    const { store, sent } = setup(lost, lost, lost, lost, lost)
    store.message.value = `Hi`
    await store.send(`/`)
    await store.send(`/`)
    store.message.value = `Edited`
    await store.send(`/`)
    store.rating.value = 4
    await store.send(`/`)
    store.mayQuote.value = true
    await store.send(`/`)
    await store.send(`/notes`)
    expect(sent.map((s) => s.key)).toEqual([`k1`, `k1`, `k2`, `k3`, `k4`, `k5`])
  })

  it("sends the message, rating, consent and page, then closes and empties the form", async () => {
    const { store, sent } = setup()
    store.show()
    store.message.value = `Love the shortcuts`
    store.rating.value = 4
    store.mayQuote.value = true
    expect(await store.send(`/notes`)).toBe(true)
    expect(sent.map((s) => s.payload)).toEqual([
      { message: `Love the shortcuts`, rating: 4, mayQuote: true, page: `/notes` },
    ])
    expect([store.open.value, store.message.value, store.rating.value, store.mayQuote.value])
      .toEqual([false, ``, null, false])
  })

  it("sends no rating and no consent as null and false", async () => {
    const { store, sent } = setup()
    store.message.value = `Hi`
    await store.send(`/`)
    expect([sent[0].payload.rating, sent[0].payload.mayQuote]).toEqual([null, false])
  })

  it("refuses an empty or blank message under its field, with no call", async () => {
    const { store, sent } = setup()
    store.message.value = `   `
    expect(await store.send(`/`)).toBe(false)
    expect(sent).toEqual([])
    expect(store.errors.value).toEqual({ fields: { message: { code: `required` } } })
  })

  it("keeps the text and one key across a failed try, and takes a new key after a send", async () => {
    const { store, sent } = setup(
      () => Promise.reject(new ConnectionLostError(`offline`)),
      () => Promise.resolve({ id: `x` }),
    )
    store.show()
    store.message.value = `Hi`
    expect(await store.send(`/`)).toBe(false)
    expect([store.open.value, store.message.value]).toEqual([true, `Hi`])
    expect(store.errors.value).toEqual({ form: FEEDBACK_FAILED })
    await store.send(`/`)
    store.message.value = `Again`
    await store.send(`/`)
    expect(sent.map((s) => s.key)).toEqual([`k1`, `k1`, `k2`])
  })

  it("shows the server's field errors under their fields, and any other refusal under the form", async () => {
    const fields = { rating: { code: `max`, values: { rule: 5 } } }
    const { store } = setup(
      () =>
        Promise.reject(
          new RealtimeRequestError(`bad_request`, `Check the rating.`, undefined, { fields }),
        ),
      () => Promise.reject(new RealtimeRequestError(`rate_limited`, `Too many sends today.`)),
    )
    store.message.value = `Hi`
    await store.send(`/`)
    expect(store.errors.value).toEqual({ fields })
    await store.send(`/`)
    expect(store.errors.value).toEqual({ form: `Too many sends today.` })
  })

  it("ignores a second send while one is on its way", async () => {
    let finish = () => {}
    const { store, sent } = setup(() => new Promise<void>((resolve) => finish = resolve))
    store.message.value = `Hi`
    const first = store.send(`/`)
    expect(await store.send(`/`)).toBe(false)
    finish()
    expect(await first).toBe(true)
    expect(sent.length).toBe(1)
  })

  it("forgets the text and closes on reset, for the next person on this device", () => {
    const { store } = setup()
    store.show()
    store.message.value = `Mine`
    store.rating.value = 2
    store.reset()
    expect([store.open.value, store.message.value, store.rating.value]).toEqual([false, ``, null])
  })
})
