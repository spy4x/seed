import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  GROUP_EXPORT_FORMAT,
  GROUP_EXPORT_VERSION,
  GROUP_IMPORT_BATCH_BYTES,
  GROUP_IMPORT_BATCH_ENTRIES,
  GROUP_IMPORT_ENTRIES_MAX,
  GROUP_IMPORT_PROBLEMS_MAX,
  GroupImportError,
  largeImportsOn,
} from "@domain/groups"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { notePortable } from "../notes/note-portable.ts"
import { tagPortable } from "../tags/tag-portable.ts"
import { parseGroupFile, type PortableAggregate } from "./portable.ts"
import { checkGroupStream, readGroupBatches } from "./portable-stream.ts"

const AGGREGATES = [tagPortable, notePortable]
const at = "2026-10-01T09:00:00.000Z"

/** `value` as JSON, in chunks small enough to cut its values apart. */
async function* chunksOf(value: unknown, size = 7): AsyncGenerator<Uint8Array> {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  for (let start = 0; start < bytes.length; start += size) {
    yield await Promise.resolve(bytes.subarray(start, start + size))
  }
}

const tag = (name: string) => ({
  id: uuidV7(),
  name,
  color: "#b91c1c",
  createdAt: at,
  updatedAt: at,
})
const note = (extra: Record<string, unknown> = {}) => ({
  id: uuidV7(),
  title: "A note",
  body: "",
  tagIds: [],
  createdAt: at,
  updatedAt: at,
  ...extra,
})
const file = (notes: unknown, extra: Record<string, unknown> = {}) => ({
  format: GROUP_EXPORT_FORMAT,
  version: GROUP_EXPORT_VERSION,
  exportedAt: at,
  group: { name: "Home", description: "", color: null, emoji: null },
  aggregates: { notes, tags: [] },
  ...extra,
})

function problemsOf(error: unknown) {
  expect(error).toBeInstanceOf(GroupImportError)
  return (error as GroupImportError).problems
}

describe("required references in group files", () => {
  const target = { ...notePortable, kind: "targets" }
  const strict: PortableAggregate = {
    ...notePortable,
    check(entries, has) {
      return entries.flatMap(({ id }, index) =>
        has("targets", id) ? [] : [{ index, problem: "missing target" }]
      )
    },
  }
  const first = note()
  const second = note()
  const notes = [first, second]
  for (const stream of [false, true]) {
    const path = stream ? "stream" : "ordinary"
    const check = async (aggregates: object, ignore = false) => {
      const value = file([], { aggregates })
      const active = ignore ? [strict] : [strict, target]
      const ignored = ignore ? [target] : []
      if (stream) await checkGroupStream(chunksOf(value), active, ignored)
      else parseGroupFile(value, active, ignored)
    }

    it(`${path} reports missing required references by kind and row`, async () => {
      const missing = (index: number) =>
        expect.objectContaining({
          where: `Note ${index}`,
          place: { part: "notes", index },
          problem: "missing target",
        })
      expect(await check({ notes, targets: [first] }).catch(problemsOf)).toEqual([missing(2)])
      const results = [
        await check({ notes }).catch(problemsOf),
        await check({ notes, targets: [] }).catch(problemsOf),
        await check({ notes, targets: notes }, true).catch(problemsOf),
      ]
      for (const result of results) expect(result).toEqual([missing(1), missing(2)])
    })

    it(`${path} accepts forward references into a later batched list`, async () => {
      await check({ notes, targets: [second, first] })
    })

    it(`${path} avoids reporting missing ids when the problem cap cuts a list short`, async () => {
      const targets = [...Array(GROUP_IMPORT_PROBLEMS_MAX).fill({}), first]
      const found = await check({ notes: [first], targets }).catch(problemsOf)
      expect(found).toHaveLength(GROUP_IMPORT_PROBLEMS_MAX)
      expect(found?.[0]).toMatchObject({ place: { part: "targets", index: 1 } })
    })

    it(`${path} skips checks on invalid sources and refuses malformed targets`, async () => {
      for (const invalid of [[first, {}], [first, first]]) {
        expect(await check({ notes: invalid }).catch(problemsOf)).toEqual([
          expect.objectContaining({ place: { part: "notes", index: 2 } }),
        ])
      }
      expect(await check({ notes: [first], targets: [{}] }).catch(problemsOf)).toEqual([
        expect.objectContaining({ problem: "missing target" }),
        expect.objectContaining({ place: { part: "targets", index: 1 } }),
      ])
    })

    it(`${path} clears retained ids when a non-batched target list is too long`, async () => {
      const value = file([], {
        aggregates: {
          notes: [first],
          targets: [first, ...Array(GROUP_IMPORT_ENTRIES_MAX).fill(0)],
        },
      })
      const unbatched = { ...target, inBatches: false }
      const found = stream
        ? await checkGroupStream(chunksOf(value, 65_536), [strict, unbatched]).catch(problemsOf)
        : await Promise.resolve().then(() => parseGroupFile(value, [strict, unbatched])).catch(
          problemsOf,
        )
      expect(found).toEqual(expect.arrayContaining([
        expect.objectContaining({
          place: { part: "notes", index: 1 },
          problem: "missing target",
        }),
        expect.objectContaining({
          place: { part: "targets" },
          issue: {
            code: "tooManyEntries",
            values: { count: GROUP_IMPORT_ENTRIES_MAX + 1, max: GROUP_IMPORT_ENTRIES_MAX },
          },
        }),
      ]))
    })
  }
})

describe("checkGroupStream", () => {
  const twice = note()
  const bad: [string, unknown][] = [
    ["a list as the file", [1]],
    ["another format", { format: "other" }],
    ["a newer version", file([], { version: GROUP_EXPORT_VERSION + 1 })],
    ["an unknown key and a bad date", file([], { extra: 1, exportedAt: "soon" })],
    ["an out-of-range early date", file([], { exportedAt: "1969-12-31T23:59:59.999Z" })],
    ["an out-of-range late date", file([], { exportedAt: "9999-01-01T00:00:00.000Z" })],
    ["no group", file([], { group: 4 })],
    ["aggregates that are a list", file([], { aggregates: [] })],
    ["an unknown kind", file([], { aggregates: { notes: [], other: [1] } })],
    [
      "unknown fields alongside a scalar instead of a list",
      file([], {
        extra: "x".repeat(65536),
        aggregates: { notes: false, tags: null, other: "y".repeat(65536) },
      }),
    ],
    ["a kind that is an object", file({ a: 1 })],
    [
      "bad entries of both kinds",
      file([1, note({ title: 3 })], {
        aggregates: { notes: [1, {}], tags: [tag("a"), tag("a"), 2] },
      }),
    ],
    ["tags with the same name", file([], { aggregates: { tags: [tag("a"), tag("a")] } })],
    ["the same id twice", file([twice, twice])],
    ["over twenty problems", file(Array.from({ length: 30 }, () => ({})), { extra: 1 })],
    [
      "too many tags",
      file([], { aggregates: { tags: Array(GROUP_IMPORT_ENTRIES_MAX + 1).fill(0) } }),
    ],
  ]
  for (const [name, value] of bad) {
    it(`reports the same problems as parseGroupFile for ${name}`, async () => {
      let expected: unknown
      try {
        parseGroupFile(value, AGGREGATES)
      } catch (error) {
        expected = problemsOf(error)
      }
      expect(expected).toBeDefined()
      const found = await checkGroupStream(chunksOf(value, 4096), AGGREGATES).then(
        () => undefined,
        problemsOf,
      )
      expect(found).toEqual(expected)
    })
  }

  it("counts each list, and a switched-off one without checking it", async () => {
    const value = file([1, 2], { aggregates: { tags: [tag("a")], notes: [1, 2] } })
    const found = await checkGroupStream(chunksOf(value), [tagPortable], [notePortable])
    expect(found.lists.get("tags")?.count).toBe(1)
    expect(found.skipped).toEqual([{ kind: "notes", count: 2, one: "note", other: "notes" }])
  })

  it("takes more notes than a small file may hold, as they are written in batches", async () => {
    const notes = Array.from({ length: GROUP_IMPORT_ENTRIES_MAX + 1 }, () => note())
    const found = await checkGroupStream(chunksOf(file(notes), 1 << 20), AGGREGATES)
    expect(found.lists.get("notes")?.count).toBe(notes.length)
  })

  it("refuses broken JSON as not an export, without quoting it", async () => {
    async function* broken() {
      yield await Promise.resolve(new TextEncoder().encode(`{"format": secret`))
    }
    const found = await checkGroupStream(broken(), AGGREGATES).catch(problemsOf)
    expect(found).toEqual([{ kind: "not_export" }])
  })
})

describe("readGroupBatches", () => {
  const sizes = async (entries: unknown[], batched: boolean) => {
    const found: number[] = []
    for await (const batch of readGroupBatches(chunksOf(entries, 65_536), batched)) {
      found.push(batch.length)
    }
    return found
  }

  it("gives at most 1,000 entries a batch", async () => {
    const entries = Array(GROUP_IMPORT_BATCH_ENTRIES * 2 + 1).fill(1)
    expect(await sizes(entries, true)).toEqual([1000, 1000, 1])
    expect(await sizes(entries, false)).toEqual([2001])
  })

  it("gives at most 4 MiB of source a batch, and a larger entry alone", async () => {
    const half = "x".repeat(GROUP_IMPORT_BATCH_BYTES / 2 - 2)
    const large = "x".repeat(GROUP_IMPORT_BATCH_BYTES)
    expect(await sizes([half, half, half, large, 1], true)).toEqual([2, 1, 1, 1])
  })

  it("gives an empty list as one empty batch", async () => {
    expect(await sizes([], true)).toEqual([0])
  })
})

describe("largeImportsOn", () => {
  it("follows the setting, else is on only without billing and the demo", () => {
    const on = (setting: string | undefined, billingEnabled: boolean, demo: boolean) =>
      largeImportsOn({ setting, billingEnabled, demo })
    expect([on("true", true, true), on("false", false, false)]).toEqual([true, false])
    expect([on("", false, false), on(undefined, false, false)]).toEqual([true, true])
    expect([on("", true, false), on("", false, true)]).toEqual([false, false])
  })
})
