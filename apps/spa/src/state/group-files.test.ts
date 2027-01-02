import { expect } from "@std/expect"
import { installLocalStorage } from "@spy4x/platform/browser/testing"
import { afterEach, describe, it } from "@std/testing/bdd"
import type { User } from "@domain/identity"
import { GROUP_IMPORT_MAX_BYTES } from "@domain/groups"
import {
  createGroupExportStore,
  createGroupImportStore,
  type GroupFilePorts,
} from "./group-files.ts"
import { sessionState } from "./session.ts"

const summary = {
  name: "Family",
  parts: [
    { kind: "notes", count: 2, one: "note", other: "notes" },
    { kind: "tags", count: 1, one: "tag", other: "tags" },
  ],
}
const FILE_TEXT = `{"format":"seed.group-export","version":1,"aggregates":{"notes":[{},{},{}]}}`

interface Sent {
  method: string
  url: string
  headers: Headers
  body: string | undefined
}

/** A fake API answering `routes["METHOD url"]` in turn; every request is recorded. */
function harness(routes: Record<string, [number, unknown] | "offline">) {
  const sent: Sent[] = []
  const saved: { filename: string; text: string }[] = []
  const ports: GroupFilePorts = {
    fetch: (url, init) => {
      const method = init?.method ?? "GET"
      sent.push({ method, url, headers: new Headers(init?.headers), body: init?.body as string })
      const route = routes[`${method} ${url}`] ?? [404, { error: { message: "No route" } }]
      if (route === "offline") return Promise.reject(new TypeError("Failed to fetch"))
      const [status, body] = route
      const headers = status === 200 && url.endsWith("/export")
        ? { "content-disposition": `attachment; filename="family-2026-10-21.json"` }
        : undefined
      return Promise.resolve(
        new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers }),
      )
    },
    save: async (response, filename) => void saved.push({ filename, text: await response.text() }),
  }
  return { ports, sent, saved }
}

function file(text = FILE_TEXT): File {
  return new File([text], "family.json", { type: "application/json" })
}

describe("group export store", () => {
  afterEach(() => {
    sessionState.value = { ...sessionState.value, user: null }
  })

  it("saves the owner's file under the name the server gave, as the page's user", async () => {
    sessionState.value = { ...sessionState.value, user: { id: 7 } as User }
    const { ports, sent, saved } = harness({ "GET /api/groups/g-1/export": [200, `{"a":1}`] })
    const store = createGroupExportStore(ports)
    expect(await store.download("g-1", "json", "de")).toBe(true)
    expect(sent[0].url).toBe("/api/groups/g-1/export")
    expect(saved).toEqual([{ filename: "family-2026-10-21.json", text: `{"a":1}` }])
    expect(sent[0].headers.get("x-realtime-user")).toBe("7")
    expect(store.exporting.value).toBe(null)
    expect(store.failed.value).toBe(null)
  })

  it("asks for the spreadsheets in the page's language, encoded", async () => {
    const url = "/api/groups/g-1/export?format=csv&language=pt%26BR"
    const { ports, sent } = harness({ [`GET ${url}`]: [200, "zip"] })
    expect(await createGroupExportStore(ports).download("g-1", "csv", "pt&BR")).toBe(true)
    expect(sent[0].url).toBe(url)
  })

  it("saves spreadsheets the server did not name as group-export.zip", async () => {
    const { ports, saved } = harness({
      "GET /api/groups/g-1/export?format=csv&language=en": [200, "zip"],
    })
    expect(await createGroupExportStore(ports).download("g-1", "csv", "en")).toBe(true)
    expect(saved).toEqual([{ filename: "group-export.zip", text: "zip" }])
  })

  it("refuses a second download while one runs", async () => {
    let answer = (_response: Response) => {}
    const sent: string[] = []
    const store = createGroupExportStore({
      fetch: (url) => {
        sent.push(url)
        return new Promise((resolve) => answer = resolve)
      },
      save: () => Promise.resolve(),
    })
    const first = store.download("g-1", "json", "en")
    expect(store.exporting.value).toEqual({ groupId: "g-1", format: "json" })
    expect(await store.download("g-1", "csv", "en")).toBe(false)
    expect(sent).toEqual(["/api/groups/g-1/export"])
    answer(new Response("{}"))
    expect(await first).toBe(true)
  })

  it("records the group and format of an export the server refuses or the network drops", async () => {
    const refused = createGroupExportStore(
      harness({ "GET /api/groups/g-1/export": [403, { error: { code: "ROLE_INSUFFICIENT" } }] })
        .ports,
    )
    expect(await refused.download("g-1", "json", "en")).toBe(false)
    expect(refused.failed.value).toEqual({ groupId: "g-1", format: "json" })
    const dropped = harness({ "GET /api/groups/g-1/export?format=csv&language=en": "offline" })
    const offline = createGroupExportStore(dropped.ports)
    expect(await offline.download("g-1", "csv", "en")).toBe(false)
    expect(offline.failed.value).toEqual({ groupId: "g-1", format: "csv" })
    expect(dropped.saved).toEqual([])
  })
})

describe("group import store", () => {
  it("checks a chosen file as it is and prefills the name from it", async () => {
    const { ports, sent } = harness({ "POST /api/groups/import/check": [200, summary] })
    const store = createGroupImportStore(ports)
    await store.choose(file())
    expect(sent[0].body).toBe(FILE_TEXT)
    expect(store.state.value).toEqual({ step: "checked", summary })
    expect(store.name.value).toBe("Family")
  })

  it("keeps the size limit unknown until the server answers", async () => {
    const { ports } = harness({ "GET /api/groups/import/limits": "offline" })
    const store = createGroupImportStore(ports)
    expect(store.maxBytes.value).toBeUndefined()
    expect(await store.loadLimits()).toBe(false)
    expect(store.maxBytes.value).toBeUndefined()
  })

  it("refuses a file over the server's limit without sending it", async () => {
    const { ports, sent } = harness({
      "GET /api/groups/import/limits": [200, { maxBytes: GROUP_IMPORT_MAX_BYTES }],
    })
    const store = createGroupImportStore(ports)
    await store.choose(file(" ".repeat(GROUP_IMPORT_MAX_BYTES + 1)))
    expect(sent.map((request) => request.method)).toEqual(["GET"])
    expect(store.state.value).toEqual({
      step: "refused",
      problems: [{ kind: "too_large", maxBytes: GROUP_IMPORT_MAX_BYTES }],
      total: 1,
    })
  })

  it("shows the server's problems, a plan refusal with the file's notes, and a check that did not answer", async () => {
    const problems = [{ kind: "newer_version" }]
    const refused = createGroupImportStore(
      harness({
        "POST /api/groups/import/check": [422, {
          error: {
            code: "bad_request",
            message: "The file cannot be imported",
            reason: "IMPORT_REFUSED",
            details: { problems, total: 1 },
          },
        }],
      }).ports,
    )
    await refused.choose(file())
    expect(refused.state.value).toEqual({ step: "refused", problems, total: 1 })

    const plan = createGroupImportStore(
      harness({
        "POST /api/groups/import/check": [402, {
          error: {
            code: "forbidden",
            message: "The group has reached its plan's limit",
            reason: "PLAN_LIMIT_REACHED",
            details: {
              code: "PLAN_LIMIT_REACHED",
              entitlement: "maxNotes",
              limit: 2,
              canUpgrade: true,
            },
          },
        }],
      }).ports,
    )
    await plan.choose(file())
    expect(plan.state.value).toMatchObject({
      step: "plan",
      refusal: { entitlement: "maxNotes", limit: 2 },
      notes: 3,
    })

    const offline = createGroupImportStore(
      harness({ "POST /api/groups/import/check": "offline" }).ports,
    )
    await offline.choose(file())
    expect(offline.state.value).toEqual({ step: "unchecked" })
  })

  it("says a support view is read-only when it refuses the check", async () => {
    const store = createGroupImportStore(
      harness({
        "POST /api/groups/import/check": [403, {
          error: { code: "forbidden", message: "Read only", reason: "VIEW_ONLY" },
        }],
      }).ports,
    )
    await store.choose(file())
    expect(store.state.value).toEqual({ step: "unchecked", viewOnly: true })
  })

  it("ignores the answer for a file the person replaced", async () => {
    let answer: (response: Response) => void = () => {}
    const ports: GroupFilePorts = {
      fetch: () => new Promise((resolve) => (answer = resolve)),
      save: () => Promise.resolve(),
    }
    const store = createGroupImportStore(ports)
    const first = store.choose(file())
    await new Promise((resolve) => setTimeout(resolve, 0))
    store.reset()
    answer(new Response(JSON.stringify(summary), { status: 200 }))
    await first
    expect(store.state.value).toEqual({ step: "choose" })
  })

  it("imports with the name given and the same key on a retry of the same file", async () => {
    const result = { group: { id: "g-2", name: "Ours" }, parts: summary.parts }
    let fail = true
    const { ports, sent } = harness({ "POST /api/groups/import/check": [200, summary] })
    const store = createGroupImportStore({
      ...ports,
      fetch: (url, init) => {
        if (url !== "/api/groups/import") return ports.fetch!(url, init)
        sent.push({
          method: "POST",
          url,
          headers: new Headers(init?.headers),
          body: init?.body as string,
        })
        if (fail) return Promise.reject(new TypeError("Failed to fetch"))
        return Promise.resolve(new Response(JSON.stringify(result), { status: 201 }))
      },
    })
    await store.choose(file())
    store.name.value = "Ours"
    expect(await store.importNow()).toBe(null)
    expect(store.importFailed.value).toBe(false)
    expect(store.uncertain.value).toBe(true)
    await store.choose(null)
    expect(store.state.value.step).toBe("checked")
    fail = false
    expect(await store.importNow()).toEqual(result)
    const [firstTry, retry] = sent.filter((request) => request.url === "/api/groups/import")
    expect(JSON.parse(retry.body!)).toEqual({ name: "Ours", file: JSON.parse(FILE_TEXT) })
    expect(retry.body).toBe(firstTry.body)
    expect(retry.headers.get("idempotency-key")).toBe(firstTry.headers.get("idempotency-key"))
    expect(retry.headers.get("idempotency-key")?.[14]).toBe("7")
    expect(store.importFailed.value).toBe(false)
    expect(store.uncertain.value).toBe(false)
  })

  for (
    const [status, body] of [
      [500, { error: { code: "bad_request", message: "Failed", reason: "INVALID_REQUEST" } }],
      [403, "proxy"],
      [201, "unreadable"],
      [201, { group: {}, parts: [] }],
      [409, { error: { code: "conflict", message: "Pending", reason: "IDEMPOTENCY_IN_PROGRESS" } }],
    ] as const
  ) {
    it(`keeps a checked file uncertain after ${status} ${JSON.stringify(body)}`, async () => {
      const store = createGroupImportStore(
        harness({
          "POST /api/groups/import/check": [200, summary],
          "POST /api/groups/import": [status, body],
        }).ports,
      )
      await store.choose(file())
      expect(await store.importNow()).toBeNull()
      expect(store.importFailed.value).toBe(false)
      expect(store.uncertain.value).toBe(true)
      expect(store.state.value.step).toBe("checked")
    })
  }

  for (
    const [reason, step, uncertain] of [
      ["VIEW_ONLY", "checked", true],
      ["RATE_LIMITED", "checked", true],
      ["INVALID_REQUEST", "checked", false],
      ["IMPORT_REFUSED", "refused", false],
      ["PLAN_LIMIT_REACHED", "plan", false],
    ] as const
  ) {
    it(`a retry refused with ${reason} leaves uncertainty ${uncertain}`, async () => {
      const routes: Parameters<typeof harness>[0] = {
        "POST /api/groups/import/check": [200, summary],
        "POST /api/groups/import": "offline",
      }
      const store = createGroupImportStore(harness(routes).ports)
      await store.choose(file())
      await store.importNow()
      const details = reason === "PLAN_LIMIT_REACHED"
        ? { code: reason, entitlement: "maxNotes", limit: 2, canUpgrade: true }
        : { problems: [{ kind: "newer_version" }] }
      routes["POST /api/groups/import"] = [reason === "RATE_LIMITED" ? 429 : 403, {
        error: { code: "forbidden", message: "Refused", reason, details },
      }]
      await store.importNow()
      expect(store.importFailed.value).toBe(false)
      expect(store.uncertain.value).toBe(uncertain)
      expect(store.state.value.step).toBe(step)
      expect(Boolean(store.nameError.value)).toBe(reason === "INVALID_REQUEST")
    })
  }

  it("reports a first guard refusal as a failed import", async () => {
    const store = createGroupImportStore(
      harness({
        "POST /api/groups/import/check": [200, summary],
        "POST /api/groups/import": [403, { error: { code: "forbidden", message: "Refused" } }],
      }).ports,
    )
    await store.choose(file())
    await store.importNow()
    expect(store.importFailed.value).toBe(true)
    expect(store.uncertain.value).toBe(false)
  })

  for (const reason of ["FREE_IMPORT_LIMIT_REACHED", "FREE_GROUP_LIMIT_REACHED"]) {
    it(`keeps the reason of a ${reason} refusal for the page to say`, async () => {
      const { ports } = harness({
        "POST /api/groups/import/check": [200, summary],
        "POST /api/groups/import": [402, {
          error: { code: "forbidden", message: "Refused.", reason },
        }],
      })
      const store = createGroupImportStore(ports)
      await store.choose(file())
      expect(await store.importNow()).toBe(null)
      expect(store.importFailed.value).toMatchObject({ error: { reason } })
      expect(store.state.value.step).toBe("checked")
    })
  }

  it("starts over on Choose another file, with a fresh picker", async () => {
    const store = createGroupImportStore(
      harness({ "POST /api/groups/import/check": [200, summary] }).ports,
    )
    await store.choose(file())
    store.reset()
    expect(store.state.value).toEqual({ step: "choose" })
    expect(store.name.value).toBe("")
    expect(store.attempt.value).toBe(1)
    expect(await store.importNow()).toBe(null)
  })

  describe("a file over 5 MiB where the server takes any size", () => {
    const PART = 2 * 1024 * 1024
    const UPLOADS = "/api/groups/import/uploads"
    const created = { group: { id: "g-2", name: "Ours" }, parts: summary.parts }
    type Answer = [number, unknown, Record<string, string>?] | "offline"

    /** A server that keeps the parts; `script` gives the first answers of a "METHOD url". */
    function server(script: Record<string, Answer[]> = {}) {
      const sent: string[] = []
      const parts = new Map<string, Blob>()
      const waits: number[] = []
      const usual: Record<string, Answer> = {
        "GET /api/groups/import/limits": [200, { maxBytes: null }],
        [`POST ${UPLOADS}`]: [201, { id: "u-1", partBytes: PART }],
        [`POST ${UPLOADS}/u-1/check`]: [200, summary],
        [`POST ${UPLOADS}/u-1/import`]: [201, created],
      }
      const store = createGroupImportStore({
        fetch: (url, init) => {
          const route = `${init?.method ?? "GET"} ${url}`
          sent.push(route)
          const answer = script[route]?.shift() ?? usual[route] ?? [204, null]
          if (answer === "offline") return Promise.reject(new TypeError("Failed to fetch"))
          const [status, body, headers] = answer
          if (status === 204 && init?.method === "PUT") parts.set(url, init.body as Blob)
          return Promise.resolve(
            new Response(body === null ? null : JSON.stringify(body), { status, headers }),
          )
        },
        save: () => Promise.resolve(),
        wait: (ms) => Promise.resolve(void waits.push(ms)),
      })
      const count = (route: string) => sent.filter((one) => one === route).length
      return { store, sent, parts, waits, count }
    }
    /** Five and a half MiB that differ from place to place, and that nobody may read whole. */
    function bigFile(): File {
      const big = file("0123456789a".repeat(PART / 4))
      big.text = () => Promise.reject(new Error("the whole file was read"))
      return big
    }
    const busy: Answer = [409, {
      error: { code: "conflict", reason: "IMPORT_BUSY", message: "Busy" },
    }]

    it("sends the file in parts that make it up, then shows the check", async () => {
      const { store, sent, parts } = server()
      const big = bigFile()
      await store.choose(big)
      expect(store.maxBytes.value).toBe(null)
      expect(store.state.value).toEqual({ step: "checked", summary })
      expect(sent.slice(1)).toEqual([
        `POST ${UPLOADS}`,
        ...[0, 1, 2].map((part) => `PUT ${UPLOADS}/u-1/parts/${part}`),
        `POST ${UPLOADS}/u-1/check`,
      ])
      expect(await new Blob([...parts.values()]).text()).toBe(await big.slice().text())
      expect(await store.importNow()).toEqual(created)
    })

    it("sends a part again after a lost connection, and carries on from it on Try again", async () => {
      const part = `PUT ${UPLOADS}/u-1/parts/1`
      const { store, count } = server({ [part]: ["offline", "offline", "offline"] })
      await store.choose(bigFile())
      expect(count(part)).toBe(3)
      expect(store.state.value).toEqual({ step: "unchecked" })
      await store.retry()
      expect(store.state.value).toEqual({ step: "checked", summary })
      expect(count(`PUT ${UPLOADS}/u-1/parts/0`)).toBe(1)
      expect(count(`POST ${UPLOADS}`)).toBe(1)
    })

    it("starts again when the server no longer has the upload", async () => {
      const gone: Answer = [404, {
        error: { code: "not_found", reason: "UPLOAD_NOT_FOUND", message: "Gone" },
      }]
      const { store, count } = server({ [`POST ${UPLOADS}/u-1/check`]: [gone] })
      await store.choose(bigFile())
      expect(store.state.value).toEqual({ step: "unchecked" })
      await store.retry()
      expect(store.state.value).toEqual({ step: "checked", summary })
      expect(count(`POST ${UPLOADS}`)).toBe(2)
    })

    it("reuploads and checks an expired confirmation before asking to import again", async () => {
      const route = `POST ${UPLOADS}/u-1/import`
      const { store, count } = server({
        [route]: [[404, {
          error: { code: "not_found", reason: "UPLOAD_NOT_FOUND", message: "Gone" },
        }]],
      })
      await store.choose(bigFile())
      expect(await store.importNow()).toBeNull()
      expect(store.state.value).toEqual({ step: "unchecked" })
      await store.retry()
      expect(count(`POST ${UPLOADS}`)).toBe(2)
      expect(count(`PUT ${UPLOADS}/u-1/parts/0`)).toBe(2)
      expect(store.state.value).toEqual({ step: "checked", summary })
      expect(count(route)).toBe(1)
      expect(await store.importNow()).toEqual(created)
    })

    it("waits out the write limit and a busy server", async () => {
      const { store, waits } = server({
        [`PUT ${UPLOADS}/u-1/parts/0`]: [[429, null, { "retry-after": "40" }]],
        [`POST ${UPLOADS}/u-1/check`]: [busy],
      })
      await store.choose(bigFile())
      expect(store.state.value).toEqual({ step: "checked", summary })
      expect(waits).toEqual([40_000, 5000])
    })

    it("asks again for an import whose answer was lost, and gets the group", async () => {
      const route = `POST ${UPLOADS}/u-1/import`
      const { store, count } = server({ [route]: ["offline", [504, null], busy] })
      await store.choose(bigFile())
      expect(await store.importNow()).toEqual(created)
      expect(count(route)).toBe(4)
      expect(store.importFailed.value).toBe(false)
    })

    for (
      const losses of [["offline", "offline", "offline"], ["offline", [403, {
        error: { code: "forbidden", message: "Denied" },
      }]]] satisfies Answer[][]
    ) {
      it(`keeps the same upload after a lost result followed by ${JSON.stringify(losses.slice(1))}`, async () => {
        const route = `POST ${UPLOADS}/u-1/import`
        const { store, count } = server({ [route]: losses })
        await store.choose(bigFile())
        await store.importNow()
        expect(store.importFailed.value).toBe(false)
        expect(store.uncertain.value).toBe(true)
        expect(await store.importNow()).toEqual(created)
        expect(count(`POST ${UPLOADS}`)).toBe(1)
      })
    }

    it("does not wait an hour for the import limit", async () => {
      const { store, waits } = server({
        [`POST ${UPLOADS}`]: [[429, null, { "retry-after": "3000" }]],
      })
      await store.choose(bigFile())
      expect(store.state.value).toEqual({ step: "unchecked" })
      expect(waits).toEqual([])
    })

    it("has the server delete the parts on Choose another file", async () => {
      const { store, sent } = server()
      await store.choose(bigFile())
      store.reset()
      expect(sent.at(-1)).toBe(`DELETE ${UPLOADS}/u-1`)
    })
  })

  describe("an import answered after the person left the page", () => {
    /** A store whose imports answer only when told to; the check answers at once. */
    function importing() {
      const imports: PromiseWithResolvers<Response>[] = []
      const store = createGroupImportStore({
        fetch: (url) => {
          if (url !== "/api/groups/import") {
            return Promise.resolve(new Response(JSON.stringify(summary), { status: 200 }))
          }
          const request = Promise.withResolvers<Response>()
          imports.push(request)
          return request.promise
        },
        save: () => Promise.resolve(),
      })
      return { store, imports }
    }
    const created = { group: { id: "g-2", name: "Ours" }, parts: summary.parts }

    it("imports even when the browser blocks storage", async () => {
      const { restore } = installLocalStorage()
      const original = sessionState.value
      try {
        sessionState.value = { ...original, user: { id: 7 } as User }
        Object.defineProperty(globalThis, "localStorage", {
          configurable: true,
          get() {
            throw new Error("Blocked")
          },
        })
        const { store, imports } = importing()
        await store.choose(file())
        const pending = store.importNow()
        imports[0].resolve(Response.json(created))
        expect(await pending).toEqual(created)
        expect(store.reminder()).toBeNull()
      } finally {
        sessionState.value = original
        restore()
      }
    })

    it("remembers only the user's name and key before sending, until dismissal or confirmation", async () => {
      const { kept, restore } = installLocalStorage()
      const original = sessionState.value
      try {
        sessionState.value = { ...original, user: { id: 7 } as User }
        const first = importing()
        await first.store.choose(file())
        const pending = first.store.importNow()
        const saved = JSON.parse(kept.getItem("group-import:7") ?? "null")
        expect(saved).toEqual({ id: expect.any(String), name: "Family" })
        first.store.reset()
        const next = importing()
        expect(next.store.reminder()).toEqual(saved)
        sessionState.value = { ...original, user: { id: 8 } as User }
        expect(next.store.reminder()).toBeNull()
        sessionState.value = { ...original, user: { id: 7 } as User }
        await next.store.choose(file())
        next.store.name.value = "Another"
        const fresh = next.store.importNow()
        first.imports[0].resolve(Response.json(created))
        await pending
        first.store.dismiss(saved.id)
        expect(next.store.reminder()?.name).toBe("Another")
        next.imports[0].reject(new TypeError("offline"))
        await fresh
        next.store.dismiss(next.store.reminder()!.id)
        expect(next.store.reminder()).toBeNull()
        const retry = next.store.importNow()
        expect(next.store.reminder()?.name).toBe("Another")
        next.imports[1].resolve(Response.json(created))
        await retry
        expect(next.store.reminder()).toBeNull()
      } finally {
        sessionState.value = original
        restore()
      }
    })

    it("resolves null for a created group, so the page does not open it", async () => {
      const { store, imports } = importing()
      await store.choose(file())
      const imported = store.importNow()
      store.reset()
      expect(store.importing.value).toBe(false)

      imports[0].resolve(new Response(JSON.stringify(created), { status: 201 }))

      expect(await imported).toBe(null)
      expect(store.state.value).toEqual({ step: "choose" })
    })

    it("shows no failure for an import that failed or was refused after the reset", async () => {
      const { store, imports } = importing()
      await store.choose(file())
      const failed = store.importNow()
      store.reset()
      imports[0].reject(new TypeError("Failed to fetch"))
      expect(await failed).toBe(null)
      expect(store.importFailed.value).toBe(false)

      await store.choose(file())
      const refused = store.importNow()
      store.reset()
      imports[1].resolve(
        new Response(JSON.stringify({ error: { reason: "INVALID_REQUEST" } }), { status: 400 }),
      )
      expect(await refused).toBe(null)
      expect(store.nameError.value).toBe(null)
    })

    it("keeps the new import's flag when the old import ends", async () => {
      const { store, imports } = importing()
      await store.choose(file())
      const old = store.importNow()
      store.reset()
      await store.choose(file())
      const fresh = store.importNow()
      expect(store.importing.value).toBe(true)

      imports[0].resolve(new Response(JSON.stringify(created), { status: 201 }))
      await old

      expect(store.importing.value).toBe(true)
      imports[1].resolve(new Response(JSON.stringify(created), { status: 201 }))
      expect(await fresh).toEqual(created)
      expect(store.importing.value).toBe(false)
    })
  })

  describe("cancelling stale uploads", () => {
    const PART = 2 * 1024 * 1024
    const UPLOADS = "/api/groups/import/uploads"
    const bigFile = () => {
      const big = file("0123456789a".repeat(PART / 4))
      big.text = () => Promise.reject(new Error("the whole file was read"))
      return big
    }
    const abortable = (signal?: AbortSignal | null, onAbort?: () => void) => {
      const deferred = Promise.withResolvers<Response>()
      signal?.addEventListener("abort", () => {
        onAbort?.()
        deferred.reject(new DOMException("Aborted", "AbortError"))
      })
      return deferred
    }
    const json = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }))
    const startPart = (
      onPart: (url: string, init?: RequestInit) => Promise<Response>,
      wait: (ms: number) => Promise<void> = () => Promise.resolve(),
    ) =>
      createGroupImportStore({
        fetch: (url, init) =>
          url === "/api/groups/import/limits"
            ? json({ maxBytes: null })
            : url === UPLOADS
            ? json({ id: "u-1", partBytes: PART }, 201)
            : onPart(url, init),
        save: () => Promise.resolve(),
        wait,
      })

    it("aborts a small file check when another file is chosen under a 1-upload-at-a-time gate", async () => {
      let inFlight = false
      const signals: (AbortSignal | null | undefined)[] = []
      const started = [Promise.withResolvers<void>(), Promise.withResolvers<void>()]
      const pending: PromiseWithResolvers<Response>[] = []
      const store = createGroupImportStore({
        fetch: (_url, init) => {
          started[signals.length]?.resolve()
          signals.push(init?.signal)
          if (inFlight) return json({ error: { code: "rate_limited", reason: "TOO_MANY" } }, 429)
          inFlight = true
          const request = abortable(init?.signal, () => (inFlight = false))
          pending.push(request)
          return request.promise
        },
        save: () => Promise.resolve(),
      })

      const first = store.choose(file())
      await started[0].promise
      const second = store.choose(file(FILE_TEXT))
      await started[1].promise
      expect(signals[0]?.aborted).toBe(true)
      pending[1].resolve(Response.json(summary))
      await Promise.all([first, second])
      expect(store.state.value).toEqual({ step: "checked", summary })
    })

    it("aborts a large file upload and skips retry when another file is chosen", async () => {
      const waits: number[] = []
      const signals: (AbortSignal | null | undefined)[] = []
      const started = Promise.withResolvers<void>()
      const store = startPart((url, init) => {
        if (url === `${UPLOADS}/u-1/parts/0`) {
          signals.push(init?.signal)
          if (signals.length === 1) {
            started.resolve()
            return abortable(init?.signal).promise
          }
        }
        return Promise.resolve(
          url.endsWith("/check") ? Response.json(summary) : new Response(null, { status: 204 }),
        )
      }, (ms) => Promise.resolve(void waits.push(ms)))

      const first = store.choose(bigFile())
      await started.promise
      const second = store.choose(bigFile())
      await first
      await second
      expect(signals[0]?.aborted).toBe(true)
      expect(waits).toEqual([])
      expect(store.state.value).toEqual({ step: "checked", summary })
    })

    it("aborts an in-flight upload on reset and still sends the DELETE un-aborted", async () => {
      const signals: Record<string, AbortSignal | null | undefined> = {}
      const started = Promise.withResolvers<void>()
      const store = startPart((url, init) => {
        if (url === `${UPLOADS}/u-1/parts/0`) {
          signals.part = init?.signal
          started.resolve()
          return abortable(init?.signal).promise
        }
        if (init?.method === "DELETE" && url === `${UPLOADS}/u-1`) signals.delete = init?.signal
        return Promise.resolve(new Response(null, { status: 204 }))
      })

      const first = store.choose(bigFile())
      await started.promise
      store.reset()
      await first
      expect(signals.part?.aborted).toBe(true)
      expect(signals.delete?.aborted ?? false).toBe(false)
      expect("delete" in signals).toBe(true)
      expect(store.state.value).toEqual({ step: "choose" })
    })

    it("does not abort or change state when another file is chosen while uncertain", async () => {
      let importSignal: AbortSignal | null | undefined
      const store = createGroupImportStore({
        fetch: (url, init) => {
          if (url === "/api/groups/import/check") return Promise.resolve(Response.json(summary))
          importSignal = init?.signal
          return Promise.reject(new TypeError("Failed to fetch"))
        },
        save: () => Promise.resolve(),
      })

      await store.choose(file())
      await store.importNow()
      expect(store.uncertain.value).toBe(true)
      const before = store.state.value
      await store.choose(file(FILE_TEXT))
      expect(store.uncertain.value).toBe(true)
      expect(store.state.value).toEqual(before)
      expect(importSignal?.aborted ?? false).toBe(false)
    })

    it("treats a 408 UPLOAD_TIMEOUT check answer as unchecked rather than refused", async () => {
      const { ports } = harness({
        "POST /api/groups/import/check": [408, {
          error: {
            code: "timeout",
            reason: "UPLOAD_TIMEOUT",
            message: "The upload took too long.",
          },
        }],
      })
      const store = createGroupImportStore(ports)
      await store.choose(file())
      expect(store.state.value).toEqual({ step: "unchecked" })
    })
  })
})
