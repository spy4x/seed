import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ConnectionLostError, RealtimeRequestError } from "@spy4x/realtime"
import type { NoteItem } from "./notes.ts"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { NOTE_SEARCH_LIMIT, NOTE_SEARCH_MAX_LENGTH } from "@domain/notes"
import { createNoteSearch, type NoteSearchSources, sendSearchEvent } from "./search.ts"

const HOME = "group-home"
const LEFT = "group-left"

function note(
  id: string,
  groupId: string,
  title: string,
  body = "",
  updatedAt = "2026-10-01",
): NoteItem {
  return {
    id,
    groupId,
    title,
    body,
    tagIds: [],
    version: 1,
    changeSequence: "1",
    createdByUserId: 1,
    updatedByUserId: 1,
    createdAt: updatedAt,
    updatedAt,
  }
}

/** The device holds Home's notes and a group the person has since left. */
const DEVICE: Record<string, NoteItem[]> = {
  [HOME]: [
    note("n-old", HOME, "Weekly plan", "call the bank", "2026-10-01"),
    note("n-new", HOME, "Café list", "flat white", "2026-10-05"),
  ],
  [LEFT]: [note("n-left", LEFT, "Weekly secrets", "", "2026-10-09")],
}

function sources(overrides: Partial<NoteSearchSources> = {}): NoteSearchSources & {
  asked: string[]
} {
  const asked: string[] = []
  return {
    asked,
    canCall: () => true,
    server: (q) => {
      asked.push(q)
      return Promise.resolve({
        notes: [{ id: "s1", groupId: HOME, title: "From server", snippet: "…x…", updatedAt: "" }],
      })
    },
    groupIds: () => [HOME],
    selectedGroupId: () => HOME,
    loadedNotes: () => null,
    deviceNotes: (groupId) => Promise.resolve(DEVICE[groupId] ?? []),
    deviceVersion: () => 0,
    ...overrides,
  }
}

const signal = new AbortController().signal
const ids = (answer: { notes: readonly { id: string }[] }) => answer.notes.map((n) => n.id)

describe("the palette's note search", () => {
  it("asks the server, and answers its notes as not from the device", async () => {
    const from = sources()

    const answer = await createNoteSearch(from)("plan", signal)

    expect(from.asked).toEqual(["plan"])
    expect(answer).toEqual({
      notes: [{ id: "s1", groupId: HOME, title: "From server", snippet: "…x…" }],
      onDevice: false,
    })
  })

  it("searches the device when the server cannot be reached, never a group the person left", async () => {
    const search = createNoteSearch(sources({
      server: () => Promise.reject(new ConnectionLostError("offline")),
    }))

    const answer = await search("weekly", signal)

    expect(answer).toEqual({
      notes: [{ id: "n-old", groupId: HOME, title: "Weekly plan", snippet: "call the bank" }],
      onDevice: true,
    })
  })

  it("searches the device without asking when no call can be made, by title or body, folding accents", async () => {
    const from = sources({ canCall: () => false })

    expect(ids(await createNoteSearch(from)("cafe", signal))).toEqual(["n-new"])
    expect(ids(await createNoteSearch(from)("bank", signal))).toEqual(["n-old"])
    expect(from.asked).toEqual([])
  })

  it("finds saved notes offline despite a typo or the other keyboard layout", async () => {
    const search = createNoteSearch(sources({
      canCall: () => false,
      deviceNotes: () => Promise.resolve([note("n-1", HOME, "Shopping note", "milk")]),
    }))

    expect(ids(await search("notse", signal))).toEqual(["n-1"])
    expect(ids(await search("тщеу", signal))).toEqual(["n-1"])
  })

  it("finds the blog post's Palette demo note offline by pallette and зфдуееу", async () => {
    const search = createNoteSearch(sources({
      canCall: () => false,
      deviceNotes: () => Promise.resolve([note("n-1", HOME, "Palette demo", "")]),
    }))

    expect(ids(await search("pallette", signal))).toEqual(["n-1"])
    expect(ids(await search("зфдуееу", signal))).toEqual(["n-1"])
    // Two letters swapped count as one typo, as the post says; two typos in one word find nothing.
    expect(ids(await search("paltete", signal))).toEqual(["n-1"])
    expect(ids(await search("pallete", signal))).toEqual([])
  })

  it("ranks the best match first offline, the newest first among equal matches", async () => {
    const search = createNoteSearch(sources({
      canCall: () => false,
      deviceNotes: () =>
        Promise.resolve([
          note("n-body", HOME, "Errands", "buy a lamp", "2026-10-09"),
          note("n-title-old", HOME, "Lamp", "", "2026-10-01"),
          note("n-title-new", HOME, "Lamp", "", "2026-10-05"),
        ]),
    }))

    expect(ids(await search("lamp", signal))).toEqual(["n-title-new", "n-title-old", "n-body"])
  })

  it("shows the text around a match in the body offline, else the body's start", async () => {
    const long = `${"filler ".repeat(30)}the receipt is here ${"tail ".repeat(30)}`
    const search = createNoteSearch(sources({
      canCall: () => false,
      deviceNotes: () =>
        Promise.resolve([
          note("n-body", HOME, "Taxes", long),
          note("n-title", HOME, "Receipt box", "on the shelf"),
        ]),
    }))

    const { notes } = await search("receipt", signal)

    expect(notes.find((n) => n.id === "n-title")?.snippet).toBe("on the shelf")
    const around = notes.find((n) => n.id === "n-body")?.snippet ?? ""
    expect(around).toContain("the receipt is here")
    expect(around.startsWith("…")).toBe(true)
  })

  it(`answers at most ${NOTE_SEARCH_LIMIT} notes offline`, async () => {
    const many = Array.from(
      { length: NOTE_SEARCH_LIMIT + 5 },
      (_, i) => note(`n-${i}`, HOME, "Plan"),
    )
    const search = createNoteSearch(sources({
      canCall: () => false,
      deviceNotes: () => Promise.resolve(many),
    }))

    expect((await search("plan", signal)).notes).toHaveLength(NOTE_SEARCH_LIMIT)
  })

  it(`searches the device for the first ${NOTE_SEARCH_MAX_LENGTH} characters of a longer query only`, async () => {
    const search = createNoteSearch(sources({
      canCall: () => false,
      deviceNotes: () => Promise.resolve([note("n-1", HOME, "Plan")]),
    }))

    expect(ids(await search(`plan${" ".repeat(NOTE_SEARCH_MAX_LENGTH)}unmatched`, signal)))
      .toEqual(["n-1"])
  })

  it("finds a saved note by the text it was changed to since the last search offline", async () => {
    let version = 0
    let saved = [note("n-1", HOME, "Plan", "", "2026-10-01")]
    const search = createNoteSearch(sources({
      canCall: () => false,
      deviceNotes: () => Promise.resolve(saved),
      deviceVersion: () => version,
    }))
    expect(ids(await search("plan", signal))).toEqual(["n-1"])

    saved = [note("n-1", HOME, "Budget", "", "2026-10-02")]
    version++

    expect(ids(await search("plan", signal))).toEqual([])
    expect(ids(await search("budget", signal))).toEqual(["n-1"])
  })

  it("answers a saved note in the group it was moved to, though its date did not change, offline", async () => {
    const WORK = "group-work"
    let version = 0
    let device: Record<string, NoteItem[]> = { [HOME]: [note("n-1", HOME, "Plan")], [WORK]: [] }
    const search = createNoteSearch(sources({
      canCall: () => false,
      groupIds: () => [HOME, WORK],
      deviceVersion: () => version,
      deviceNotes: (groupId) => Promise.resolve(device[groupId] ?? []),
    }))
    const groups = async () => (await search("plan", signal)).notes.map((n) => n.groupId)
    expect(await groups()).toEqual([HOME])

    device = { [HOME]: [], [WORK]: [note("n-1", WORK, "Plan")] }
    version++

    expect(await groups()).toEqual([WORK])
  })

  it("searches the device when a proxy answers for the server", async () => {
    const answer = await createNoteSearch(sources({
      server: () => Promise.reject(new ReadRefused("Bad gateway", 502)),
    }))("plan", signal)

    expect(answer.onDevice).toBe(true)
  })

  it("passes on a refusal of the server, such as the rate limit", async () => {
    const refusal = new RealtimeRequestError("rate_limited", "Too many searches")
    const search = createNoteSearch(sources({ server: () => Promise.reject(refusal) }))

    await expect(search("plan", signal)).rejects.toBe(refusal)
  })

  it("answers the selected group's newest notes first for the empty query", async () => {
    const answer = await createNoteSearch(sources())("", signal)

    expect(ids(answer)).toEqual(["n-new", "n-old"])
    expect(answer.onDevice).toBe(false)
  })

  it("prefers the notes the page already holds for the empty query", async () => {
    const loaded = [note("n-page", HOME, "On the page")]
    const answer = await createNoteSearch(sources({ loadedNotes: () => loaded }))("", signal)

    expect(ids(answer)).toEqual(["n-page"])
  })

  it("answers no recent notes for a selected group the person is no longer in", async () => {
    const answer = await createNoteSearch(sources({ selectedGroupId: () => LEFT }))("", signal)

    expect(answer.notes).toEqual([])
  })
})

describe("the index of the notes on the device", () => {
  /** A device whose reads are counted per group, and whose version and groups a test changes. */
  function device() {
    const state = {
      version: 0,
      groups: [HOME] as string[],
      reads: [] as string[],
      notes: { ...DEVICE } as Record<string, NoteItem[]>,
      fail: new Set<string>(),
    }
    const from = sources({
      canCall: () => false,
      deviceVersion: () => state.version,
      groupIds: () => state.groups,
      deviceNotes: (groupId) => {
        state.reads.push(groupId)
        if (state.fail.has(groupId)) return Promise.reject(new Error("IndexedDB failed"))
        return Promise.resolve(state.notes[groupId] ?? [])
      },
    })
    return { state, search: createNoteSearch(from) }
  }

  it("reads the device once for three queries while nothing on it changes", async () => {
    const { state, search } = device()

    for (const q of ["p", "pl", "pla"]) await search(q, signal)

    expect(state.reads).toEqual([HOME])
  })

  it("reads again and finds a note added to the device after its version changed", async () => {
    const { state, search } = device()
    expect(ids(await search("lamp", signal))).toEqual([])

    state.notes[HOME] = [...state.notes[HOME], note("n-lamp", HOME, "Lamp")]
    state.version++

    expect(ids(await search("lamp", signal))).toEqual(["n-lamp"])
    expect(state.reads).toEqual([HOME, HOME])
  })

  it("reads again when the groups change, and no longer finds a left group's notes", async () => {
    const { state, search } = device()
    state.groups = [HOME, LEFT]
    expect(ids(await search("secrets", signal))).toEqual(["n-left"])

    state.groups = [HOME]

    expect(ids(await search("secrets", signal))).toEqual([])
    expect(state.reads).toEqual([HOME, LEFT, HOME])
  })

  it("answers from the groups that read, and reads again next query when one rejects", async () => {
    const { state, search } = device()
    state.groups = [HOME, LEFT]
    state.fail.add(LEFT)

    expect(ids(await search("weekly", signal))).toEqual(["n-old"])
    state.fail.clear()

    expect(ids(await search("weekly", signal))).toEqual(["n-left", "n-old"])
    expect(state.reads).toEqual([HOME, LEFT, HOME, LEFT])
  })

  it("shares one read between queries that start before the first read ends", async () => {
    const { state, search } = device()

    await Promise.all([search("p", signal), search("pl", signal)])

    expect(state.reads).toEqual([HOME])
  })

  it("does not reuse an index read while the device version changed", async () => {
    const { state, search } = device()
    const first = search("plan", signal)
    state.version++
    await first

    await search("plan", signal)

    expect(state.reads).toEqual([HOME, HOME])
  })
})

describe("early device matches while the server answers", () => {
  function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason?: unknown) => void
    const promise = new Promise<T>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

  it("shows device matches with onDevice false before a slower server answers", async () => {
    const server = deferred<
      {
        notes: { id: string; groupId: string; title: string; snippet: string; updatedAt: string }[]
      }
    >()
    const shown: unknown[] = []
    const search = createNoteSearch(sources({ server: () => server.promise }))

    const pending = search("weekly", signal, (answer) => void shown.push(answer))
    await flush()

    expect(shown).toEqual([
      {
        notes: [{ id: "n-old", groupId: HOME, title: "Weekly plan", snippet: "call the bank" }],
        onDevice: false,
      },
    ])

    server.resolve({
      notes: [{ id: "s1", groupId: HOME, title: "From server", snippet: "…s…", updatedAt: "" }],
    })
    expect(await pending).toEqual({
      notes: [{ id: "s1", groupId: HOME, title: "From server", snippet: "…s…" }],
      onDevice: false,
    })
  })

  it("does not call show when the device has no matches", async () => {
    const server = deferred<
      {
        notes: { id: string; groupId: string; title: string; snippet: string; updatedAt: string }[]
      }
    >()
    const shown: unknown[] = []
    const search = createNoteSearch(sources({ server: () => server.promise }))

    const pending = search("unmatched", signal, (answer) => void shown.push(answer))
    await flush()

    expect(shown).toEqual([])
    server.resolve({
      notes: [{ id: "s1", groupId: HOME, title: "Server only", snippet: "", updatedAt: "" }],
    })
    expect(ids(await pending)).toEqual(["s1"])
  })

  it("does not call show when the server answers before the device finishes", async () => {
    const device = deferred<readonly NoteItem[]>()
    const shown: unknown[] = []
    const search = createNoteSearch(sources({ deviceNotes: () => device.promise }))

    const answer = await search("weekly", signal, (early) => void shown.push(early))
    device.resolve(DEVICE[HOME])
    await flush()

    expect(ids(answer)).toEqual(["s1"])
    expect(shown).toEqual([])
  })

  it("rejects with a server refusal even after showing early device matches", async () => {
    const server = deferred<
      {
        notes: { id: string; groupId: string; title: string; snippet: string; updatedAt: string }[]
      }
    >()
    const shown: unknown[] = []
    const refusal = new RealtimeRequestError("rate_limited", "Too many searches")
    const search = createNoteSearch(sources({ server: () => server.promise }))

    const pending = search("weekly", signal, (answer) => void shown.push(answer))
    await flush()
    expect(shown).toHaveLength(1)

    server.reject(refusal)
    await expect(pending).rejects.toBe(refusal)
  })

  it("reuses the in-flight device search and marks onDevice true when unreachable or a proxy fails", async () => {
    for (
      const failure of [
        new ConnectionLostError("offline"),
        new ReadRefused("Bad gateway", 502),
      ]
    ) {
      const server = deferred<
        {
          notes: {
            id: string
            groupId: string
            title: string
            snippet: string
            updatedAt: string
          }[]
        }
      >()
      const reads: string[] = []
      const shown: unknown[] = []
      const search = createNoteSearch(sources({
        server: () => server.promise,
        deviceNotes: (groupId) => {
          reads.push(groupId)
          return Promise.resolve(DEVICE[groupId] ?? [])
        },
      }))

      const pending = search("weekly", signal, (answer) => void shown.push(answer))
      await flush()
      expect(shown).toHaveLength(1)

      server.reject(failure)
      expect(await pending).toEqual({
        notes: [{ id: "n-old", groupId: HOME, title: "Weekly plan", snippet: "call the bank" }],
        onDevice: true,
      })
      expect(reads).toEqual([HOME])
    }
  })

  it("does not call show when the query is aborted before the device finishes", async () => {
    const controller = new AbortController()
    const device = deferred<readonly NoteItem[]>()
    const server = deferred<
      {
        notes: { id: string; groupId: string; title: string; snippet: string; updatedAt: string }[]
      }
    >()
    const shown: unknown[] = []
    const search = createNoteSearch(sources({
      server: () => server.promise,
      deviceNotes: () => device.promise,
    }))

    const pending = search("weekly", controller.signal, (early) => void shown.push(early))
    controller.abort()
    device.resolve(DEVICE[HOME])
    await flush()

    expect(shown).toEqual([])
    server.resolve({ notes: [] })
    await pending
  })

  it("does not read the device when show is omitted and the server answers", async () => {
    const reads: string[] = []
    const search = createNoteSearch(sources({
      deviceNotes: (groupId) => {
        reads.push(groupId)
        return Promise.resolve(DEVICE[groupId] ?? [])
      },
    }))

    const answer = await search("weekly", signal)

    expect(ids(answer)).toEqual(["s1"])
    expect(reads).toEqual([])
  })

  it("does not call show when offline", async () => {
    const shown: unknown[] = []
    const search = createNoteSearch(sources({ canCall: () => false }))

    const answer = await search("weekly", signal, (early) => void shown.push(early))

    expect(answer.onDevice).toBe(true)
    expect(ids(answer)).toEqual(["n-old"])
    expect(shown).toEqual([])
  })

  it("does not call show for the empty query", async () => {
    const shown: unknown[] = []
    const search = createNoteSearch(sources())

    const answer = await search("", signal, (early) => void shown.push(early))

    expect(ids(answer)).toEqual(["n-new", "n-old"])
    expect(shown).toEqual([])
  })
})

describe("sendSearchEvent", () => {
  it("posts the event JSON to /api/search-events with keepalive", async () => {
    const calls: { path: string; init?: RequestInit }[] = []
    const send = ((path: string, init?: RequestInit) => {
      calls.push({ path, init })
      return Promise.resolve({ ok: true, data: undefined })
    }) as unknown as Parameters<typeof sendSearchEvent>[1]
    const event = { query: "tomato", results: 2, chosenPosition: 1, chosenKind: "note" as const }

    await sendSearchEvent(event, send)

    expect(calls).toEqual([
      {
        path: "/api/search-events",
        init: {
          method: "POST",
          body: JSON.stringify(event),
          keepalive: true,
        },
      },
    ])
  })

  it("ignores non-ok answers (404, 500, 429) without throwing", async () => {
    for (const status of [404, 500, 429]) {
      const send = (() =>
        Promise.resolve({
          ok: false,
          error: { status, reason: "ERROR", message: "failed" },
        })) as unknown as Parameters<typeof sendSearchEvent>[1]
      await expect(sendSearchEvent({ query: "tomato", results: 0 }, send)).resolves.toBeUndefined()
    }
  })

  it("swallows rejections without throwing", async () => {
    const send = (() => Promise.reject(new TypeError("offline"))) as unknown as Parameters<
      typeof sendSearchEvent
    >[1]
    await expect(sendSearchEvent({ query: "tomato", results: 0 }, send)).resolves.toBeUndefined()
  })
})
