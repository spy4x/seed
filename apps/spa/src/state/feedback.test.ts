import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ConnectionLostError, RealtimeRequestError } from "@spy4x/realtime"
import type { RetryOptions } from "@spy4x/realtime/calls"
import type { FeedbackSendRequest } from "@domain/feedback"
import { createFeedbackStore, FEEDBACK_FAILED, type QuoteProfile } from "./feedback.ts"

interface Sent {
  payload: FeedbackSendRequest
  key: string
}

const PROFILE: QuoteProfile = { name: `Maria Lopez`, pictureId: `pic-1` }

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
      await store.send(path, PROFILE)
    }
    expect(sent.map((s) => s.payload.page)).toEqual([`/invite/:token`, `/invite/:token`, `/notes`])
  })

  it("renews the key after a lost response only when the payload changes", async () => {
    const lost = () => Promise.reject(new ConnectionLostError(`lost response`))
    const { store, sent } = setup(lost, lost, lost, lost, lost)
    store.message.value = `Hi`
    await store.send(`/`, PROFILE)
    await store.send(`/`, PROFILE)
    store.message.value = `Edited`
    await store.send(`/`, PROFILE)
    store.rating.value = 4
    await store.send(`/`, PROFILE)
    store.mayQuote.value = true
    await store.send(`/`, PROFILE)
    await store.send(`/notes`, PROFILE)
    expect(sent.map((s) => s.key)).toEqual([`k1`, `k1`, `k2`, `k3`, `k4`, `k5`])
  })

  it("sends the message, rating, consent and page, then closes and empties the form", async () => {
    const { store, sent } = setup()
    store.show()
    store.message.value = `Love the shortcuts`
    store.rating.value = 4
    store.mayQuote.value = true
    expect(await store.send(`/notes`, PROFILE)).toBe(true)
    expect(sent.map((s) => s.payload)).toEqual([
      {
        message: `Love the shortcuts`,
        rating: 4,
        mayQuote: true,
        quoteName: `Maria Lopez`,
        quotePictureId: null,
        page: `/notes`,
      },
    ])
    expect([store.open.value, store.message.value, store.rating.value, store.mayQuote.value])
      .toEqual([false, ``, null, false])
  })

  it("sends no rating and no consent as null and false", async () => {
    const { store, sent } = setup()
    store.message.value = `Hi`
    await store.send(`/`, PROFILE)
    expect([sent[0].payload.rating, sent[0].payload.mayQuote]).toEqual([null, false])
  })

  /** The name and picture of one consenting send made with `profile`. */
  const quoted = async (
    prepare: (store: ReturnType<typeof setup>[`store`]) => void,
    profile = PROFILE,
  ) => {
    const { store, sent } = setup()
    store.message.value = `Hi`
    store.mayQuote.value = true
    prepare(store)
    await store.send(`/`, profile)
    return [sent[0].payload.quoteName, sent[0].payload.quotePictureId]
  }

  it("sends the edited or cleared name, and the picture only when ticked and still shown", async () => {
    expect(await quoted((s) => s.quoteName.value = `M.`)).toEqual([`M.`, null])
    expect(await quoted((s) => s.quoteName.value = ``)).toEqual([``, null])
    expect(await quoted((s) => s.quotePicture.value = true)).toEqual([`Maria Lopez`, `pic-1`])
    const noPicture = { name: ``, pictureId: null }
    expect(await quoted((s) => s.quotePicture.value = true, noPicture)).toEqual([``, null])
  })

  it("sends no name and no picture without the consent, whatever was chosen", async () => {
    expect(
      await quoted((s) => {
        s.quoteName.value = `M.`
        s.quotePicture.value = true
        s.mayQuote.value = false
      }),
    ).toEqual([null, null])
  })

  it("keeps the edited name and the picture tick across close and reopen, until sent", async () => {
    const { store } = setup()
    store.quoteName.value = `M.`
    store.quotePicture.value = true
    store.close()
    store.show()
    expect([store.quoteName.value, store.quotePicture.value]).toEqual([`M.`, true])
    store.message.value = `Hi`
    await store.send(`/`, PROFILE)
    expect([store.quoteName.value, store.quotePicture.value]).toEqual([null, false])
  })

  it("takes a new key when only the name or the picture changes", async () => {
    const lost = () => Promise.reject(new ConnectionLostError(`lost response`))
    const { store, sent } = setup(lost, lost, lost)
    store.message.value = `Hi`
    store.mayQuote.value = true
    await store.send(`/`, PROFILE)
    store.quoteName.value = `M.`
    await store.send(`/`, PROFILE)
    store.quotePicture.value = true
    await store.send(`/`, PROFILE)
    expect(sent.map((s) => s.key)).toEqual([`k1`, `k2`, `k3`])
  })

  it("refuses an empty or blank message under its field, with no call", async () => {
    const { store, sent } = setup()
    store.message.value = `   `
    expect(await store.send(`/`, PROFILE)).toBe(false)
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
    expect(await store.send(`/`, PROFILE)).toBe(false)
    expect([store.open.value, store.message.value]).toEqual([true, `Hi`])
    expect(store.errors.value).toEqual({ form: FEEDBACK_FAILED })
    await store.send(`/`, PROFILE)
    store.message.value = `Again`
    await store.send(`/`, PROFILE)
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
    await store.send(`/`, PROFILE)
    expect(store.errors.value).toEqual({ fields })
    await store.send(`/`, PROFILE)
    expect(store.errors.value).toEqual({ form: `Too many sends today.` })
  })

  it("ignores a second send while one is on its way", async () => {
    let finish = () => {}
    const { store, sent } = setup(() => new Promise<void>((resolve) => finish = resolve))
    store.message.value = `Hi`
    const first = store.send(`/`, PROFILE)
    expect(await store.send(`/`, PROFILE)).toBe(false)
    finish()
    expect(await first).toBe(true)
    expect(sent.length).toBe(1)
  })

  it("forgets the text and closes on reset, for the next person on this device", () => {
    const { store } = setup()
    store.show()
    store.message.value = `Mine`
    store.rating.value = 2
    store.quoteName.value = `Mine`
    store.quotePicture.value = true
    store.reset()
    expect([store.open.value, store.message.value, store.rating.value]).toEqual([false, ``, null])
    expect([store.quoteName.value, store.quotePicture.value]).toEqual([null, false])
  })
})
