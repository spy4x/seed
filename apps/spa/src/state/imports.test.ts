import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import {
  type ImportCheckResult,
  type ImportMapping,
  ImportStatus,
  type ImportSummary,
} from "@domain/imports"
import { GUEST_REFUSAL_CODE } from "@domain/identity"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { messageText } from "@ui/shell/message.ts"
import {
  createImportsStore,
  IMPORT_CHECK_DELAY_MS,
  importsHttp,
  type ImportsResult,
  type ImportsTimer,
  type ImportsTransport,
} from "./imports.ts"

const english = (message: Parameters<typeof messageText>[1]) => messageText(ENGLISH, message)

const GROUP = `0190a000-0000-7000-8000-0000000000aa`
const ID = `0190a000-0000-7000-8000-000000000001`

function summary(overrides: Partial<ImportSummary> = {}): ImportSummary {
  return {
    id: ID,
    groupId: GROUP,
    kind: `notes`,
    status: ImportStatus.READY,
    userId: 1,
    fileName: `notes.csv`,
    fileSize: 120,
    fields: [
      { key: `title`, label: `Title`, required: true },
      { key: `body`, label: `Body` },
    ],
    preview: {
      columns: [`Title`, `Body`],
      sample: [[`A`, `a`]],
      mapping: { title: 0 },
      choices: {},
      keep: [],
    },
    rowCount: 1,
    savedCount: null,
    errorCount: null,
    skippedCount: null,
    options: null,
    input: null,
    failure: null,
    refusal: null,
    keptUntil: null,
    createdAt: new Date(),
    readAt: new Date(),
    failedAt: null,
    commitRequestedAt: null,
    committedAt: null,
    undoneAt: null,
    ...overrides,
  }
}

const CHECK: ImportCheckResult = { rowCount: 1, valid: 1, withErrors: 0, rows: [] }

const ok = <T>(data: T): ImportsResult<T> => ({ ok: true, data })
const refusal = (status: number, code?: string, error = `Refused.`): ImportsResult<never> => ({
  ok: false,
  status,
  error,
  code,
})

/** A transport that records each call and answers from `answers`, in order, per call kind. */
function fake(answers: Partial<{ [K in keyof ImportsTransport]: unknown[] }> = {}) {
  const calls: { name: string; args: unknown[] }[] = []
  const next = (name: keyof ImportsTransport, fallback: unknown) => {
    const queue = answers[name]
    return queue && queue.length > 0 ? queue.shift() : fallback
  }
  const transport: ImportsTransport = {
    upload: (...args) => {
      calls.push({ name: `upload`, args })
      return Promise.resolve(next(`upload`, ok(summary({ status: ImportStatus.READING }))) as never)
    },
    list: (...args) => {
      calls.push({ name: `list`, args })
      return Promise.resolve(next(`list`, ok({ imports: [summary()] })) as never)
    },
    get: (...args) => {
      calls.push({ name: `get`, args })
      return Promise.resolve(next(`get`, ok(summary())) as never)
    },
    check: (...args) => {
      calls.push({ name: `check`, args })
      const answer = next(`check`, ok(CHECK))
      return answer instanceof Promise ? answer as never : Promise.resolve(answer as never)
    },
    commit: (...args) => {
      calls.push({ name: `commit`, args })
      return Promise.resolve(
        next(`commit`, ok(summary({ status: ImportStatus.COMMITTING }))) as never,
      )
    },
    answer: (...args) => {
      calls.push({ name: `answer`, args })
      return Promise.resolve(next(`answer`, ok(summary({ status: ImportStatus.READING }))) as never)
    },
    undo: (...args) => {
      calls.push({ name: `undo`, args })
      return Promise.resolve(next(`undo`, ok(summary({ status: ImportStatus.UNDONE }))) as never)
    },
    cancel: (...args) => {
      calls.push({ name: `cancel`, args })
      const answer = next(`cancel`, ok(null))
      return answer instanceof Promise ? answer as never : Promise.resolve(answer as never)
    },
  }
  return { transport, calls, of: (name: string) => calls.filter((c) => c.name === name) }
}

/** A timer the test fires by hand, recording each delay asked for. */
function manualTimer() {
  const waiting = new Map<number, () => void>()
  const delays: number[] = []
  let handles = 0
  const timer: ImportsTimer = {
    set(run, ms) {
      delays.push(ms)
      waiting.set(++handles, run)
      return handles
    },
    clear: (handle) => void waiting.delete(handle),
  }
  return {
    timer,
    delays,
    pending: () => waiting.size,
    fire: async () => {
      const runs = [...waiting.values()]
      waiting.clear()
      for (const run of runs) run()
      await Promise.resolve()
      await Promise.resolve()
    },
  }
}

/** Lets a settled answer and the check it starts run to their end. */
const ticks = () => new Promise((resolve) => setTimeout(resolve, 0))

describe(`the imports store`, () => {
  it(`opens a read import on its saved mapping, every field listed, and checks it at once`, async () => {
    const { transport, of } = fake()
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    await ticks()
    expect(store.mapping.value).toEqual({ title: 0, body: null })
    expect(of(`check`).map((c) => c.args[2])).toEqual([{ title: 0 }])
    expect(store.check.value).toEqual(CHECK)
    expect(store.groupId.value).toBe(GROUP)
  })

  it(`opens an import on the choices and kept rows its last save asked for`, async () => {
    const { transport, of } = fake({
      get: [ok(summary({
        preview: { ...summary().preview!, choices: { 2: { tag: `home` } }, keep: [3] },
      }))],
    })
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    expect(store.choices.value).toEqual({ 2: { tag: `home` } })
    expect(store.keep.value).toEqual([3])
    await store.commit()
    expect(of(`commit`)[0].args[4]).toEqual({ choices: { 2: { tag: `home` } }, keep: [3] })
  })

  it(`keeps what the person chose when the open import is read again`, async () => {
    const { transport } = fake()
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    store.choose(1, `tag`, `home`)
    store.setKeep(3, true)
    await store.refresh()
    expect(store.choices.value).toEqual({ 1: { tag: `home` } })
    expect(store.keep.value).toEqual([3])
  })

  it(`keeps an upload's plan refusal apart from its error, until the next upload`, async () => {
    const plan = {
      code: `PLAN_LIMIT_REACHED`,
      entitlement: `maxNotes`,
      limit: 10,
      canUpgrade: true,
    }
    const { transport } = fake({
      upload: [{
        ok: false,
        status: 402,
        error: `Full`,
        refusal: { message: `Full`, details: plan },
      }],
    })
    const store = createImportsStore(transport, manualTimer().timer)
    const file = new File([`a`], `notes.csv`)
    expect(await store.upload(GROUP, `notes`, file)).toBeNull()
    expect(store.uploadRefusal.value).toEqual(plan)
    expect(store.uploadError.value).toBeNull()
    await store.upload(GROUP, `notes`, file)
    expect(store.uploadRefusal.value).toBeNull()
  })

  it(`checks once, ${IMPORT_CHECK_DELAY_MS} ms after the last of several column changes`, async () => {
    const { transport, of } = fake()
    const clock = manualTimer()
    const store = createImportsStore(transport, clock.timer)
    await store.open(GROUP, ID)
    store.map(`body`, 1)
    store.map(`body`, 0)
    store.map(`body`, 1)
    expect(clock.pending()).toBe(1)
    expect(clock.delays).toEqual([400, 400, 400])
    await clock.fire()
    expect(of(`check`).map((c) => c.args[2] as ImportMapping)).toEqual([
      { title: 0 },
      { title: 0, body: 1 },
    ])
  })

  it(`waits for a running check before sending one with the latest mapping, dropping the stale answer`, async () => {
    const first = Promise.withResolvers<ImportsResult<ImportCheckResult>>()
    const newer = { ...CHECK, valid: 0, withErrors: 1 }
    const { transport, of } = fake({ check: [first.promise, ok(newer)] })
    const clock = manualTimer()
    const store = createImportsStore(transport, clock.timer)
    await store.open(GROUP, ID)
    store.map(`body`, 1)
    await clock.fire()
    expect(of(`check`)).toHaveLength(1)
    first.resolve(ok({ ...CHECK, valid: 99 }))
    await ticks()
    expect(of(`check`).map((c) => c.args[2])).toEqual([{ title: 0 }, { title: 0, body: 1 }])
    expect(store.check.value).toEqual(newer)
    expect(store.checking.value).toBe(false)
  })

  it(`sends one follow-up check only, with the last mapping, after several changes during a check`, async () => {
    const first = Promise.withResolvers<ImportsResult<ImportCheckResult>>()
    const { transport, of } = fake({ check: [first.promise] })
    const clock = manualTimer()
    const store = createImportsStore(transport, clock.timer)
    await store.open(GROUP, ID)
    for (const column of [1, null, 0]) {
      store.map(`body`, column)
      await clock.fire()
    }
    first.resolve(ok(CHECK))
    await ticks()
    expect(of(`check`).map((c) => c.args[2])).toEqual([{ title: 0 }, { title: 0, body: 0 }])
  })

  it(`sends no follow-up check when nothing changed while a check ran`, async () => {
    const first = Promise.withResolvers<ImportsResult<ImportCheckResult>>()
    const { transport, of } = fake({ check: [first.promise] })
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    first.resolve(ok(CHECK))
    await ticks()
    expect(of(`check`)).toHaveLength(1)
    expect(store.check.value).toEqual(CHECK)
  })

  it(`sends no follow-up check for an import the page left while its check ran`, async () => {
    const OTHER = `0190a000-0000-7000-8000-000000000002`
    for (const leave of [`close`, `open another`]) {
      const first = Promise.withResolvers<ImportsResult<ImportCheckResult>>()
      const { transport, of } = fake({
        check: [first.promise],
        get: [ok(summary()), ok(summary({ id: OTHER }))],
      })
      const clock = manualTimer()
      const store = createImportsStore(transport, clock.timer)
      await store.open(GROUP, ID)
      store.map(`body`, 1)
      await clock.fire()
      if (leave === `close`) store.close()
      else await store.open(GROUP, OTHER)
      first.resolve(ok(CHECK))
      await ticks()
      expect([leave, of(`check`).filter((c) => c.args[1] === ID).length]).toEqual([leave, 1])
    }
  })

  it(`saves only the mapped fields, with one idempotency key kept until an answer comes`, async () => {
    const { transport, of } = fake({
      commit: [refusal(0), ok(summary({ status: ImportStatus.COMMITTING }))],
    })
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    await store.commit()
    expect(english(store.error.value)).toBe(`Something went wrong, and nothing changed. Try again.`)
    await store.commit()
    const [first, retry] = of(`commit`)
    expect(first.args[2]).toEqual({ title: 0 })
    expect(retry.args[3]).toBe(first.args[3])
    expect(String(first.args[3])[14]).toBe(`7`)
    expect(store.current.value?.status).toBe(ImportStatus.COMMITTING)
    await store.undo()
    await store.undo()
    const [undo1, undo2] = of(`undo`)
    expect(undo2.args[2]).not.toBe(undo1.args[2])
  })

  it(`cancels with one key kept until an answer comes, then drops the import from the recent list`, async () => {
    const { transport, of } = fake({
      list: [ok({ imports: [summary(), summary({ id: `other` })] })],
      cancel: [refusal(0)],
    })
    const store = createImportsStore(transport, manualTimer().timer)
    await store.loadRecent(GROUP)
    await store.open(GROUP, ID)
    expect(await store.cancel()).toBe(false)
    expect(english(store.error.value)).toBe(`Something went wrong, and nothing changed. Try again.`)
    expect(await store.cancel()).toBe(true)
    const [first, retry] = of(`cancel`)
    expect(first.args.slice(0, 2)).toEqual([GROUP, ID])
    expect(retry.args[2]).toBe(first.args[2])
    expect(String(first.args[2])[14]).toBe(`7`)
    expect(store.cancelling.value).toBe(false)
    expect(store.recent.value?.map((one) => one.id)).toEqual([`other`])
  })

  it(`counts a cancel answered 404 as done, and shows no gone page while a cancel waits`, async () => {
    let answer: (value: ImportsResult<null>) => void = () => {}
    const waiting = new Promise<ImportsResult<null>>((resolve) => (answer = resolve))
    const { transport } = fake({
      get: [ok(summary()), refusal(404)],
      cancel: [waiting, refusal(404, `ITEM_NOT_FOUND`)],
    })
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    const first = store.cancel()
    expect(store.cancelling.value).toBe(true)
    // The change feed's hint of the cancel arrives before its answer.
    await store.refresh()
    expect(store.gone.value).toBe(false)
    answer(ok(null))
    expect(await first).toBe(true)
    expect(await store.cancel()).toBe(true)
    expect(store.gone.value).toBe(false)
    expect(store.error.value).toBeNull()
  })

  it(`reads the import again when a cancel meets a status changed first (409)`, async () => {
    const { transport, of } = fake({
      cancel: [refusal(409, `VERSION_CONFLICT`)],
      get: [ok(summary()), ok(summary({ status: ImportStatus.COMMITTING }))],
    })
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    expect(await store.cancel()).toBe(false)
    await ticks()
    expect(of(`get`).length).toBe(2)
    expect(store.current.value?.status).toBe(ImportStatus.COMMITTING)
  })

  it(`sends the answer to what the read asked for with one key kept until an answer comes`, async () => {
    const { transport, of } = fake({
      get: [ok(summary({ status: ImportStatus.NEEDS_INPUT }))],
      answer: [refusal(0), ok(summary({ status: ImportStatus.READING }))],
    })
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    await store.answer({ account: `Main` })
    expect(store.answering.value).toBe(false)
    await store.answer({ account: `Main` })
    const [first, retry] = of(`answer`)
    expect(first.args.slice(0, 3)).toEqual([GROUP, ID, { account: `Main` }])
    expect(retry.args[3]).toBe(first.args[3])
    expect(store.current.value?.status).toBe(ImportStatus.READING)
  })

  it(`reads the import again when a save meets a change made first (409)`, async () => {
    const { transport, of } = fake({
      commit: [refusal(409, `VERSION_CONFLICT`)],
      get: [ok(summary()), ok(summary({ status: ImportStatus.COMMITTED, savedCount: 1 }))],
    })
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    await store.commit()
    await ticks()
    expect(of(`get`).length).toBe(2)
    expect(store.current.value?.status).toBe(ImportStatus.COMMITTED)
    expect(store.error.value).toBeNull()
  })

  it(`says the import is gone on a 404, and a role too low on a 403`, async () => {
    const gone = createImportsStore(fake({ get: [refusal(404)] }).transport, manualTimer().timer)
    await gone.open(GROUP, ID)
    expect(gone.gone.value).toBe(true)

    const viewer = createImportsStore(
      fake({ commit: [refusal(403, `ROLE_INSUFFICIENT`)] }).transport,
      manualTimer().timer,
    )
    await viewer.open(GROUP, ID)
    await viewer.commit()
    expect(viewer.forbidden.value).toBe(true)
    expect(viewer.error.value).toBeNull()
  })

  it(`shows another refusal of a save in the API's words`, async () => {
    const store = createImportsStore(
      fake({ commit: [refusal(422, `IMPORT_REFUSED`, `The plan has no room.`)] }).transport,
      manualTimer().timer,
    )
    await store.open(GROUP, ID)
    await store.commit()
    expect(english(store.error.value)).toBe(`The plan has no room.`)
  })

  it(`uploads a file and gives its id, or says why it was refused`, async () => {
    const file = new File([`Title\nA`], `notes.csv`, { type: `text/csv` })
    const { transport, of } = fake({
      upload: [
        refusal(413, `FILE_TOO_LARGE`, `The file is larger than 2 MB.`),
        refusal(0),
        refusal(403, GUEST_REFUSAL_CODE),
      ],
    })
    const store = createImportsStore(transport, manualTimer().timer)
    expect(await store.upload(GROUP, `notes`, file)).toBeNull()
    expect(english(store.uploadError.value)).toBe(`The file is larger than 2 MB.`)
    expect(await store.upload(GROUP, `notes`, file)).toBeNull()
    expect(english(store.uploadError.value)).toBe(`Could not upload the file. Try again.`)
    // A guest's refusal is the frame's to say: the picker shows nothing of its own.
    expect(await store.upload(GROUP, `notes`, file)).toBeNull()
    expect(store.uploadError.value).toBeNull()
    expect(await store.upload(GROUP, `notes`, file)).toBe(ID)
    const keys = of(`upload`).map((c) => c.args[3])
    // The retry after no answer kept the key; after an answer, a new one.
    expect(keys[2]).toBe(keys[1])
    expect(keys[1]).not.toBe(keys[0])
    expect(of(`upload`)[0].args.slice(0, 2)).toEqual([GROUP, `notes`])
  })

  it(`uploads with the kind's options, and with none for a kind without them`, async () => {
    const file = new File([`Date\n1`], `bank.csv`, { type: `text/csv` })
    const { transport, of } = fake()
    const store = createImportsStore(transport, manualTimer().timer)
    await store.upload(GROUP, `bank`, file, { accountId: `a1` })
    await store.upload(GROUP, `notes`, file)
    expect(of(`upload`).map((c) => c.args[4])).toEqual([{ accountId: `a1` }, undefined])
  })

  it(`sends options in the upload's query, and choices and keep in the save`, async () => {
    const sent: { url: string; body: unknown }[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), `http://x`)
      sent.push({ url: url.pathname + url.search, body: init?.body })
      return Promise.resolve(
        new Response(`{}`, { status: 200, headers: { "content-type": `application/json` } }),
      )
    }
    try {
      const file = new File([`Date\n1`], `b.csv`, { type: `text/csv` })
      await importsHttp.upload(GROUP, `bank`, file, `k1`, { accountId: `a1` })
      await importsHttp.upload(GROUP, `notes`, file, `k2`)
      await importsHttp.commit(GROUP, ID, { date: 0 }, `k3`, {
        choices: { "1": { category: `rent` } },
        keep: [3],
      })
      await importsHttp.commit(GROUP, ID, { title: 0 }, `k4`)
    } finally {
      globalThis.fetch = realFetch
    }
    const query = (index: number) => new URLSearchParams(sent[index].url.split(`?`)[1])
    expect(query(0).get(`options`)).toBe(`{"accountId":"a1"}`)
    expect(query(1).has(`options`)).toBe(false)
    expect(JSON.parse(String(sent[2].body))).toEqual({
      mapping: { date: 0 },
      choices: { "1": { category: `rent` } },
      keep: [3],
    })
    expect(JSON.parse(String(sent[3].body))).toEqual({ mapping: { title: 0 } })
  })

  it(`sends a cancel as a DELETE of the import with its idempotency key, and reads its 204`, async () => {
    const sent: { method?: string; url: string; key: string | null }[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), `http://x`)
      const key = new Headers(init?.headers).get(`idempotency-key`)
      sent.push({ method: init?.method, url: url.pathname, key })
      return Promise.resolve(new Response(null, { status: 204 }))
    }
    let result: ImportsResult<null>
    try {
      result = await importsHttp.cancel(GROUP, ID, `k1`)
    } finally {
      globalThis.fetch = realFetch
    }
    expect(sent).toEqual([{
      method: `DELETE`,
      url: `/api/groups/${GROUP}/imports/${ID}`,
      key: `k1`,
    }])
    expect(result).toEqual({ ok: true, data: null })
  })

  it(`forgets the options the person set when the picker opens again`, () => {
    const store = createImportsStore(fake().transport, manualTimer().timer)
    store.setOptions({ accountId: `a1` })
    expect(store.options.value).toEqual({ accountId: `a1` })
    store.startNew()
    expect(store.options.value).toBeNull()
  })

  it(`saves the person's choices that differ from the review, and the kept rows`, async () => {
    const reviewed: ImportCheckResult = {
      ...CHECK,
      reviews: [
        { row: 1, cells: [`A`], skip: null, suggestions: { category: `food` }, overridable: false },
      ],
    }
    const { transport, of } = fake({ check: [ok(reviewed)] })
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    await ticks()
    store.choose(1, `category`, `rent`)
    store.choose(1, `transfer`, `t1`)
    store.choose(1, `transfer`, ``)
    store.choose(2, `category`, `food`)
    expect(store.choices.value).toEqual({ "1": { category: `rent` }, "2": { category: `food` } })
    // Back to the suggestion: nothing left to send for the field, nor for a row with no field.
    store.choose(1, `category`, `food`)
    store.choose(2, `category`, ``)
    expect(store.choices.value).toEqual({})
    store.choose(1, `category`, `rent`)
    store.setKeep(3, true)
    store.setKeep(5, true)
    store.setKeep(3, true)
    store.setKeep(5, false)
    expect(store.keep.value).toEqual([3])
    await store.commit()
    expect(of(`commit`)[0].args[4]).toEqual({ choices: { "1": { category: `rent` } }, keep: [3] })
  })

  it(`saves a notes import with no choices and no kept rows in the body`, async () => {
    const { transport, of } = fake()
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    await store.commit()
    expect(of(`commit`)[0].args.length).toBe(5)
    expect(of(`commit`)[0].args[4]).toBeUndefined()
  })

  it(`forgets the choices and kept rows when another import opens, or at sign-out`, async () => {
    const store = createImportsStore(fake().transport, manualTimer().timer)
    await store.open(GROUP, ID)
    store.choose(1, `category`, `rent`)
    store.setKeep(3, true)
    await store.open(GROUP, `0190a000-0000-7000-8000-000000000002`)
    expect(store.choices.value).toEqual({})
    expect(store.keep.value).toEqual([])
    store.choose(1, `category`, `rent`)
    store.setKeep(3, true)
    store.reset()
    expect(store.choices.value).toEqual({})
    expect(store.keep.value).toEqual([])
  })

  it(`reads nothing more for an import once the page left it`, async () => {
    let answer: (value: ImportsResult<ImportSummary>) => void = () => {}
    const late = new Promise<ImportsResult<ImportSummary>>((resolve) => (answer = resolve))
    const { transport, of } = fake({ get: [ok(summary()), late as unknown] })
    const store = createImportsStore(transport, manualTimer().timer)
    await store.open(GROUP, ID)
    const refreshing = store.refresh()
    store.close()
    answer(ok(summary({ status: ImportStatus.COMMITTED })))
    await refreshing
    expect(store.current.value?.status).toBe(ImportStatus.READY)
    expect(store.groupId.value).toBeNull()
    await store.refresh()
    expect(of(`get`).length).toBe(2)
  })

  describe(`while the server is busy (429)`, () => {
    const busy = refusal(429, `rate_limited`)

    /** Opens the import against `answers`, and restores the real time after `run`. */
    async function opening(
      answers: Parameters<typeof fake>[0],
      run: (
        store: ReturnType<typeof createImportsStore>,
        of: ReturnType<typeof fake>["of"],
        time: FakeTime,
      ) => Promise<void>,
    ) {
      const time = new FakeTime()
      try {
        const { transport, of } = fake(answers)
        const store = createImportsStore(transport, manualTimer().timer)
        const open = store.open(GROUP, ID)
        await time.runMicrotasks()
        await run(store, of, time)
        await time.tickAsync(20_000)
        await open
      } finally {
        time.restore()
      }
    }

    it(`waits and shows the import without an error`, async () => {
      await opening({ get: [busy, busy] }, async (store, of, time) => {
        expect(store.current.value).toBeNull()
        await time.tickAsync(1_500)
        await time.tickAsync(3_000)
        await time.runMicrotasks()

        expect(store.current.value?.id).toBe(ID)
        expect(store.error.value).toBeNull()
        expect(of(`get`).length).toBe(3)
      })
    })

    it(`starts no second read when a hint arrives during the wait`, async () => {
      await opening({ get: [busy] }, async (store, of, time) => {
        void store.refresh()
        void store.refresh()
        await time.tickAsync(999)
        expect(of(`get`).length).toBe(1)

        await time.tickAsync(20_000)
        expect(of(`get`).length).toBe(2)
      })
    })

    it(`asks no more for an import the page left`, async () => {
      await opening({ get: [busy] }, async (store, of, time) => {
        store.close()
        await time.tickAsync(20_000)

        expect(of(`get`).length).toBe(1)
      })
    })

    it(`waits with the check of its rows too`, async () => {
      await opening({ check: [busy] }, async (store, of, time) => {
        expect(store.checking.value).toBe(true)
        await time.tickAsync(1_500)
        await time.runMicrotasks()

        expect(store.check.value).toEqual(CHECK)
        expect(store.checking.value).toBe(false)
        expect(of(`check`).length).toBe(2)
      })
    })
  })

  it(`reads once more after a hint that arrived while a read ran`, async () => {
    const first = Promise.withResolvers<ImportsResult<ImportSummary>>()
    const { transport, of } = fake({
      get: [
        first.promise,
        ok(summary({ status: ImportStatus.COMMITTED })),
      ],
    })
    const store = createImportsStore(transport, manualTimer().timer)
    const open = store.open(GROUP, ID)
    void store.refresh()
    void store.refresh()
    expect(of(`get`).length).toBe(1)

    first.resolve(ok(summary({ status: ImportStatus.COMMITTING })))
    await open

    expect(of(`get`).length).toBe(2)
    expect(store.current.value?.status).toBe(ImportStatus.COMMITTED)
  })

  it(`drops the recent imports of a group the picker was left for another`, async () => {
    const first = Promise.withResolvers<ImportsResult<{ imports: ImportSummary[] }>>()
    const { transport } = fake({
      list: [first.promise, ok({ imports: [summary({ id: `in-b` })] })],
    })
    const store = createImportsStore(transport, manualTimer().timer)
    store.startNew()
    const stale = store.loadRecent(GROUP)
    store.startNew()
    await store.loadRecent(`g-2`)

    first.resolve(ok({ imports: [summary({ id: `in-a` })] }))
    await stale

    expect(store.recent.value?.map((one) => one.id)).toEqual([`in-b`])
  })

  it(`shows no guest refusal for a group the picker was left for another`, async () => {
    const first = Promise.withResolvers<ImportsResult<{ imports: ImportSummary[] }>>()
    const { transport } = fake({ list: [first.promise, ok({ imports: [] })] })
    const store = createImportsStore(transport, manualTimer().timer)
    const stale = store.loadRecent(GROUP)
    store.startNew()
    await store.loadRecent(`g-2`)

    first.resolve(refusal(403, `ROLE_INSUFFICIENT`))
    await stale

    expect(store.forbidden.value).toBe(false)
  })
})
