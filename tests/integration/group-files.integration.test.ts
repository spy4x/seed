/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import {
  DEFAULT_GRACE_DAYS,
  entitlementsOf,
  FREE_PLAN_ID,
  importLimitsOf,
  PlanError,
} from "@domain/billing"
import { TEST_PLANS, testLimits } from "../../libs/domain/billing/test-plans.ts"
import {
  type AuditDetails,
  GROUP_EXPORT_VERSION,
  GROUP_FILE_EVENTS,
  GroupError,
  GroupImportError,
  GroupRole,
} from "@domain/groups"
import { writeAuditEvent } from "@server/groups/audit.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { PostgresGroupPorter } from "@server/groups/postgres-group-porter.ts"
import { PostgresGroupUploads } from "@server/groups/postgres-group-uploads.ts"
import { readAdminGroup } from "@server/groups/admin-groups.ts"
import { portable } from "@server/groups/portable.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { PostgresTagRepository } from "@server/tags/postgres-tag-repository.ts"
import { tagPortable } from "@server/tags/tag-portable.ts"
import { notePortable } from "@server/notes/note-portable.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { UserMFAStatus } from "@domain/identity"
import { GroupExportCommand, type GroupExportOptions, GroupImportCommand } from "@domain/groups"
import { unzipSync } from "fflate"
import { parseCsv } from "@spy4x/platform/universal/csv"
import {
  createGroupExportHandler,
  createGroupImportHandler,
} from "../../apps/api/features/groups/files.ts"
import { AppDbBase, PORTABLE_AGGREGATES } from "../../apps/api/services/db-base.ts"
import { NOTES_OFF } from "@server/notes/setup.ts"
import { insertUser, withSchema } from "./group-team.ts"

/**
 * A group's export file and the import of one against a real Postgres: the round trip under new
 * ids into a group the importer owns, the owner-only export, and nothing written for a file the
 * import refuses or an import that fails halfway. Needs `DB_*` (`test:integration:throwaway`); it
 * fails when they are missing.
 */

const NO_CAP = { maxNotes: null }

/**
 * The registered aggregates; with `notes` false, without the notes, as `NOTES=false` leaves them.
 * Expectations derive from the registry, so an aggregate a product adds keeps these tests green.
 */
const registered = (notes = true) =>
  PORTABLE_AGGREGATES.filter((aggregate) => notes || aggregate.kind !== "notes")
/** What `seed` writes of Seed's own aggregates; one a product adds stays empty. */
const SEEDED: Record<string, number> = { notes: 3, tags: 2 }
/** The `[kind, count]` parts an import of `seed`'s group lists, in display order. */
const seededParts = (notes = true) =>
  [...registered(notes)].reverse().map(({ kind }): [string, number] => [kind, SEEDED[kind] ?? 0])
/** The spreadsheet file names of the registered aggregates that have one, in registry order. */
const spreadsheets = (notes = true) =>
  registered(notes).filter((aggregate) => aggregate.csv).map(({ kind }) => `${kind}.csv`)

async function seed(sql: postgres.Sql) {
  const groups = new PostgresGroupRepository(sql)
  const notes = new PostgresNoteRepository(sql)
  const tags = new PostgresTagRepository(sql)
  const owner = await insertUser(sql)
  const groupId = uuidV7()
  await groups.create(
    { id: groupId, name: "Family", description: "Our home", color: "#15803d", emoji: "🏡" },
    owner,
  )
  const home = uuidV7()
  const work = uuidV7()
  await tags.create({ groupId, id: home, name: "Home", color: "#1d4ed8" }, owner)
  await tags.create({ groupId, id: work, name: "Work", color: "#b91c1c" }, owner)
  const noteIds = [uuidV7(), uuidV7(), uuidV7(), uuidV7()]
  await notes.create(
    { groupId, id: noteIds[0], title: "Groceries", body: "Milk", tagIds: [home] },
    owner,
    null,
  )
  await notes.create(
    { groupId, id: noteIds[1], title: "Plan", body: "Q4", tagIds: [home, work] },
    owner,
    null,
  )
  await notes.create({ groupId, id: noteIds[2], title: "Plain", body: "" }, owner, null)
  await notes.create({ groupId, id: noteIds[3], title: "Gone", body: "" }, owner, null)
  await notes.delete({ groupId, id: noteIds[3], expectedVersion: 1 }, owner)
  return { owner, groupId, tagIds: [home, work], noteIds }
}

/** What the owner downloads, through the handler: the file's name, media type and pieces. */
async function download(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
  options: GroupExportOptions = {},
) {
  const groups = new PostgresGroupRepository(sql)
  const handler = createGroupExportHandler({
    roleOf: async (id, user) => (await groups.getForMember(id, user))?.role ?? null,
    porter: new PostgresGroupPorter(sql, PORTABLE_AGGREGATES),
    newGroupAllowances: () => NO_CAP,
    uploads: new PostgresGroupUploads(sql, PORTABLE_AGGREGATES),
    largeImports: () => false,
    freeGroupCap: () => Promise.reject(new Error(`Not used`)),
  })
  return await handler(
    new GroupExportCommand({
      actor: {
        userId,
        userMfa: UserMFAStatus.NOT_CONFIGURED,
        sessionSecondFactor: SecondFactorStatus.NotRequired,
      },
      groupId,
      requestId: "req-export",
      ...options,
    }),
  )
}

/** The export file the owner downloads, through the handler, as the parsed JSON. */
async function exportAs(sql: postgres.Sql, groupId: string, userId: number): Promise<unknown> {
  const file = await download(sql, groupId, userId)
  let text = ""
  for await (const piece of file.chunks) text += piece
  return JSON.parse(text)
}

/** The spreadsheets the owner downloads, through the handler: each file's text by name. */
async function spreadsheetsAs(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
  language?: string,
): Promise<Record<string, string>> {
  const file = await download(sql, groupId, userId, { format: "csv", language })
  expect(file.contentType).toBe("application/zip")
  expect(file.fileName).toMatch(/^family-\d{4}-\d{2}-\d{2}\.zip$/)
  const pieces: BlobPart[] = []
  for await (const piece of file.chunks) pieces.push(piece as BlobPart)
  const zip = new Uint8Array(await new Blob(pieces).arrayBuffer())
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true })
  return Object.fromEntries(
    Object.entries(unzipSync(zip)).map(([name, bytes]) => [name, decoder.decode(bytes)]),
  )
}

/** What a group holds, in a shape two groups can be compared by: notes with their tags' names. */
async function contents(sql: postgres.Sql, groupId: string) {
  const notes = await sql<{ title: string; body: string; tags: string[] }[]>`
    SELECT n.title, n.body,
      COALESCE(array_agg(t.name ORDER BY t.name) FILTER (WHERE t.id IS NOT NULL), '{}') AS tags
    FROM notes n
    LEFT JOIN note_tags nt ON nt.note_id = n.id
    LEFT JOIN tags t ON t.id = nt.tag_id
    WHERE n.group_id = ${groupId} AND n.deleted_at IS NULL
    GROUP BY n.id ORDER BY n.title
  `
  const tags = await sql<{ name: string; color: string }[]>`
    SELECT name, color FROM tags WHERE group_id = ${groupId} ORDER BY name
  `
  return { notes: [...notes], tags: [...tags] }
}

async function counts(sql: postgres.Sql) {
  const [row] = await sql<{ groups: number; notes: number; tags: number; links: number }[]>`
    SELECT
      (SELECT count(*)::int FROM groups) AS groups,
      (SELECT count(*)::int FROM notes) AS notes,
      (SELECT count(*)::int FROM tags) AS tags,
      (SELECT count(*)::int FROM note_tags) AS links
  `
  return row
}

Deno.test("an export imported by another person gives the same notes and tags under new ids", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    const file = await exportAs(sql, source.groupId, source.owner) as {
      version: number
      aggregates: { notes: unknown[] }
    }
    expect(file.version).toBe(GROUP_EXPORT_VERSION)
    // The deleted note stays behind.
    expect(file.aggregates.notes).toHaveLength(3)

    const importer = await insertUser(sql)
    const result = await new PostgresGroupPorter(sql, PORTABLE_AGGREGATES).importGroup(
      { file, name: null, requestId: "req-import" },
      importer,
      NO_CAP,
    )
    const copy = result.group.id
    expect(copy).not.toBe(source.groupId)
    expect(result.group.role).toBe(GroupRole.OWNER)
    expect(result.parts.map((part) => [part.kind, part.count])).toEqual(seededParts())
    expect(result.skipped).toEqual([])
    expect(await contents(sql, copy)).toEqual(await contents(sql, source.groupId))

    const [group] = await sql<
      { name: string; description: string; color: string; emoji: string; ownerUserId: number }[]
    >`
      SELECT name, description, color, emoji, owner_user_id, created_by_user_id, imported_at
      FROM groups WHERE id = ${copy}
    `
    expect(group).toMatchObject({
      name: "Family",
      description: "Our home",
      color: "#15803d",
      emoji: "🏡",
      ownerUserId: importer,
      createdByUserId: importer,
    })
    expect((group as unknown as { importedAt: Date | null }).importedAt).toBeInstanceOf(Date)
    const members = await sql`SELECT user_id, role FROM group_members WHERE group_id = ${copy}`
    expect([...members]).toEqual([{ userId: importer, role: GroupRole.OWNER }])

    // Every entity has a new id: none of the source's ids is in the copy.
    const ids = await sql<{ id: string }[]>`
      SELECT id FROM notes WHERE group_id = ${copy} UNION ALL SELECT id FROM tags WHERE group_id = ${copy}
    `
    expect(ids).toHaveLength(5)
    for (const { id } of ids) {
      expect([...source.noteIds, ...source.tagIds]).not.toContain(id)
      expect(id[14]).toBe("7")
    }

    // The source is untouched and its log says who exported it; the copy's log says who imported.
    expect((await contents(sql, source.groupId)).notes).toHaveLength(3)
    const exported = await sql`
      SELECT actor_user_id, request_id, details FROM audit_events
      WHERE group_id = ${source.groupId} AND event_kind = 'group.exported'
    `
    expect([...exported]).toEqual([
      { actorUserId: source.owner, requestId: "req-export", details: { format: "json" } },
    ])
    const imported = await sql`
      SELECT actor_user_id, details FROM audit_events
      WHERE group_id = ${copy} AND event_kind = 'group.imported'
    `
    expect([...imported]).toEqual([
      { actorUserId: importer, details: { ...Object.fromEntries(seededParts()), count: 5 } },
    ])
    const outbox = await sql`SELECT 1 FROM outbox_events WHERE group_id = ${copy}`
    expect(outbox.length).toBe(1)

    // The admin panel says the copy was imported, and by whom; the source was created empty.
    expect((await readAdminGroup(sql, copy, DEFAULT_GRACE_DAYS))?.imported?.by?.id).toBe(importer)
    expect((await readAdminGroup(sql, source.groupId, DEFAULT_GRACE_DAYS))?.imported).toBe(null)
  })
})

Deno.test("an export carries the group's time zone, and the import keeps it", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    await new PostgresGroupRepository(sql).updateDetails(
      source.groupId,
      { description: "Our home", color: "#15803d", emoji: "🏡", timeZone: "Asia/Tokyo" },
      source.owner,
    )
    const file = await exportAs(sql, source.groupId, source.owner) as {
      group: { timeZone?: string }
    }
    expect(file.group.timeZone).toBe("Asia/Tokyo")

    const importer = await insertUser(sql)
    await sql`
      INSERT INTO user_preferences (user_id, value)
      VALUES (${importer}, ${sql.json({ timeZone: "Europe/Berlin" })})
    `
    const result = await new PostgresGroupPorter(sql, PORTABLE_AGGREGATES).importGroup(
      { file, name: null },
      importer,
      NO_CAP,
    )
    expect(result.group.timeZone).toBe("Asia/Tokyo")
  })
})

Deno.test("an import takes the name the person gave instead of the file's", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    const file = await exportAs(sql, source.groupId, source.owner)
    const result = await new PostgresGroupPorter(sql, PORTABLE_AGGREGATES).importGroup(
      { file, name: "  Family copy " },
      source.owner,
      NO_CAP,
    )
    expect(result.group.name).toBe("Family copy")
  })
})

Deno.test("only the owner exports, and another tenant's group cannot be exported", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    const admin = await insertUser(sql)
    await sql`
      INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
      VALUES (${source.groupId}, ${admin}, ${GroupRole.ADMIN}, ${source.owner})
    `
    const stranger = await insertUser(sql)
    await new PostgresGroupRepository(sql).create({ id: uuidV7(), name: "Theirs" }, stranger)

    const refused = async (userId: number) => {
      try {
        await exportAs(sql, source.groupId, userId)
      } catch (error) {
        return error instanceof GroupError ? error.code : String(error)
      }
      return "exported"
    }
    expect(await refused(admin)).toBe("ROLE_INSUFFICIENT")
    expect(await refused(stranger)).toBe("GROUP_NOT_FOUND")
    const refusedSpreadsheets = async (userId: number) => {
      try {
        await spreadsheetsAs(sql, source.groupId, userId)
      } catch (error) {
        return error instanceof GroupError ? error.code : String(error)
      }
      return "exported"
    }
    expect(await refusedSpreadsheets(admin)).toBe("ROLE_INSUFFICIENT")
    expect(await refusedSpreadsheets(stranger)).toBe("GROUP_NOT_FOUND")
    const audits = await sql`SELECT 1 FROM audit_events WHERE event_kind = 'group.exported'`
    expect(audits.length).toBe(0)
  })
})

Deno.test("the owner's spreadsheets hold the live notes under headings in the asked language", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    const files = await spreadsheetsAs(sql, source.groupId, source.owner, "ru")
    expect(Object.keys(files).sort()).toEqual(["README.txt", ...spreadsheets()].sort())
    expect(files["README.txt"]).toContain("\n- tags\n")
    expect(files["notes.csv"].startsWith("\uFEFF")).toBe(true)
    const parsed = parseCsv(files["notes.csv"])
    if (!parsed.ok) throw new Error("notes.csv is not a CSV file")
    const [headings, ...rows] = parsed.value
    expect(headings).toEqual(["ID", "Заголовок", "Текст", "ID меток", "Создана", "Изменена"])
    // The deleted note stays out, as it does in the JSON file.
    expect(rows.map((row) => row[1]).sort()).toEqual(["Groceries", "Plain", "Plan"])
    const plan = rows.find((row) => row[1] === "Plan")!
    expect(plan[3].split(" ").sort()).toEqual([...source.tagIds].sort())
    expect(new Date(plan[4]).toISOString()).toBe(plan[4])

    const exported = await sql`
      SELECT actor_user_id, details FROM audit_events
      WHERE group_id = ${source.groupId} AND event_kind = 'group.exported'
    `
    expect([...exported]).toEqual([{ actorUserId: source.owner, details: { format: "csv" } }])
  })
})

Deno.test("a refused file, a file over the plan and a failure halfway write nothing", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    const file = await exportAs(sql, source.groupId, source.owner) as Record<string, unknown>
    const before = await counts(sql)
    const porter = new PostgresGroupPorter(sql, PORTABLE_AGGREGATES)
    const attempt = async (
      run: () => Promise<unknown>,
      // deno-lint-ignore no-explicit-any
      kind: new (...args: any[]) => Error,
    ) => {
      await expect(run()).rejects.toThrow(kind)
      expect(await counts(sql)).toEqual(before)
    }

    await attempt(
      () =>
        porter.importGroup({ file: { ...file, version: 99 }, name: null }, source.owner, NO_CAP),
      GroupImportError,
    )
    await attempt(
      () =>
        porter.importGroup(
          { file: { ...file, aggregates: { notes: [{ title: "No id" }] } }, name: null },
          source.owner,
          NO_CAP,
        ),
      GroupImportError,
    )
    await attempt(
      () => porter.importGroup({ file, name: null }, source.owner, { maxNotes: 2 }),
      PlanError,
    )
    // An aggregate that fails after the group and the tags are written takes them back with it.
    let reached = false
    const failing = portable({
      ...tagPortable,
      kind: "notes",
      check: undefined,
      parse: (value) => value as { id: string },
      write: () => {
        reached = true
        return Promise.reject(new Error("disk full"))
      },
    })
    await attempt(
      () =>
        new PostgresGroupPorter(
          sql,
          PORTABLE_AGGREGATES.map((aggregate) => aggregate.kind === "notes" ? failing : aggregate),
        ).importGroup(
          { file, name: null },
          source.owner,
          NO_CAP,
        ),
      Error,
    )
    expect(reached).toBe(true)
  })
})

Deno.test("under a free plan that allows nothing an export imports, and adding a note is refused", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    const file = await exportAs(sql, source.groupId, source.owner)
    const [free, pro] = TEST_PLANS
    const limits = testLimits(0, { maxMembers: 1 })
    const plans = [{ ...free, entitlements: { ...free.entitlements, limits } }, pro]
    const importer = await insertUser(sql)
    const handler = createGroupImportHandler({
      roleOf: () => Promise.resolve(null),
      porter: new PostgresGroupPorter(sql, PORTABLE_AGGREGATES),
      newGroupAllowances: () => importLimitsOf(true, plans),
      uploads: new PostgresGroupUploads(sql, PORTABLE_AGGREGATES),
      largeImports: () => false,
      freeGroupCap: () => Promise.resolve(),
    })

    const { group } = await handler(
      new GroupImportCommand({
        actor: {
          userId: importer,
          userMfa: UserMFAStatus.NOT_CONFIGURED,
          sessionSecondFactor: SecondFactorStatus.NotRequired,
        },
        file,
        name: null,
        requestId: "req-import",
      }),
    )
    expect(await contents(sql, group.id)).toEqual(await contents(sql, source.groupId))

    const before = await counts(sql)
    await expect(
      new PostgresNoteRepository(sql).create(
        { groupId: group.id, id: uuidV7(), title: "One more", body: "" },
        importer,
        entitlementsOf(FREE_PLAN_ID, true, plans).limits.maxNotes,
      ),
    ).rejects.toThrow(PlanError)
    expect(await counts(sql)).toEqual(before)
  })
})

Deno.test("ten exports whose readers stopped leave the pool free, and a long group pages whole", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    // More notes than one page holds, so each export reads its notes in two queries.
    const extra = Array.from({ length: 600 }, (_, index) => ({
      id: uuidV7(),
      title: `Extra ${index}`,
      body: "",
      tagIds: [],
      createdAt: "2026-10-01T09:00:00.000Z",
      updatedAt: "2026-10-01T09:00:00.000Z",
    }))
    await sql.begin((tx) =>
      notePortable.write(tx, extra, {
        groupId: source.groupId,
        actorId: source.owner,
        changeSequence: "1",
        newIdOf: () => undefined,
      })
    )
    const porter = new PostgresGroupPorter(sql, PORTABLE_AGGREGATES)
    // The pool holds ten connections. Each export is read until its first page of notes, then
    // left hanging, as a download the person stopped.
    for (let reader = 0; reader < 10; reader++) {
      const file = await porter.exportGroup(source.groupId, source.owner)
      const iterator = file.chunks[Symbol.asyncIterator]()
      while (!(await iterator.next()).value?.includes(`"title"`));
    }
    const free = await Promise.race([
      sql`SELECT 1 AS one`.then(() => "free"),
      new Promise((resolve) => setTimeout(() => resolve("exhausted"), 3_000)),
    ])
    expect(free).toBe("free")

    const whole = await exportAs(sql, source.groupId, source.owner) as {
      aggregates: { notes: { id: string }[] }
    }
    const ids = whole.aggregates.notes.map((note) => note.id)
    expect(ids).toHaveLength(603)
    expect(new Set(ids).size).toBe(603)
  })
})

Deno.test("an export read while notes and tags change has no note twice and imports whole", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    const extra = Array.from({ length: 600 }, (_, index) => ({
      id: uuidV7(),
      title: `Extra ${index}`,
      body: "",
      tagIds: [],
      createdAt: "2026-10-01T09:00:00.000Z",
      updatedAt: "2026-10-01T09:00:00.000Z",
    }))
    await sql.begin((tx) =>
      notePortable.write(tx, extra, {
        groupId: source.groupId,
        actorId: source.owner,
        changeSequence: "1",
        newIdOf: () => undefined,
      })
    )
    // The notes page by id, 500 at a time: these are the live ids in page order.
    const live = (await sql<{ id: string }[]>`
      SELECT id FROM notes WHERE group_id = ${source.groupId} AND deleted_at IS NULL ORDER BY id
    `).map(({ id }) => id)
    expect(live).toHaveLength(603)
    const deleted = live[550]
    // A note of the first page, already read: its deletion moves every later row up one place,
    // which an OFFSET read would answer by skipping a note.
    const deletedAfterRead = live[10]
    const edited = live[560]

    const file = await new PostgresGroupPorter(sql, PORTABLE_AGGREGATES).exportGroup(
      source.groupId,
      source.owner,
    )
    let text = ""
    const iterator = file.chunks[Symbol.asyncIterator]()
    while (!text.includes(`"title"`)) text += (await iterator.next()).value
    // The first page of notes is out; the second page is not read yet.
    const notes = new PostgresNoteRepository(sql)
    const tagId = uuidV7()
    const newNoteId = uuidV7()
    await new PostgresTagRepository(sql).create(
      { groupId: source.groupId, id: tagId, name: "Made during", color: "#1d4ed8" },
      source.owner,
    )
    await notes.create(
      { groupId: source.groupId, id: newNoteId, title: "Made during", body: "", tagIds: [tagId] },
      source.owner,
      null,
    )
    await notes.delete({ groupId: source.groupId, id: deleted, expectedVersion: 1 }, source.owner)
    await notes.delete(
      { groupId: source.groupId, id: deletedAfterRead, expectedVersion: 1 },
      source.owner,
    )
    await notes.update(
      { groupId: source.groupId, id: edited, title: "Edited during", body: "", expectedVersion: 1 },
      source.owner,
    )
    for (let next = await iterator.next(); !next.done; next = await iterator.next()) {
      text += next.value
    }

    const exported = JSON.parse(text) as {
      aggregates: {
        notes: { id: string; title: string; tagIds: string[] }[]
        tags: { id: string }[]
      }
    }
    const ids = exported.aggregates.notes.map((note) => note.id)
    expect(new Set(ids).size).toBe(ids.length)
    // Every note is there exactly once, the one deleted after its page was read included; the one
    // deleted before its page is gone, and the new one is in.
    for (const id of live.filter((id) => id !== deleted)) {
      expect(ids.filter((seen) => seen === id)).toHaveLength(1)
    }
    expect(ids).not.toContain(deleted)
    const created = exported.aggregates.notes.find((note) => note.id === newNoteId)
    expect(created?.tagIds).toEqual([tagId])
    expect(exported.aggregates.tags.map((tag) => tag.id)).not.toContain(tagId)

    const result = await new PostgresGroupPorter(sql, PORTABLE_AGGREGATES).importGroup(
      { file: exported, name: null, requestId: "req-import" },
      await insertUser(sql),
      NO_CAP,
    )
    const copied = await sql<{ title: string; tags: number }[]>`
      SELECT n.title, (SELECT count(*)::int FROM note_tags WHERE note_id = n.id) AS tags
      FROM notes n WHERE n.group_id = ${result.group.id} AND n.deleted_at IS NULL
    `
    expect(copied).toHaveLength(ids.length)
    expect(copied.filter((note) => note.title === "Made during")).toEqual([
      { title: "Made during", tags: 0 },
    ])
  })
})

Deno.test("a file carrying another group's real ids leaves that group untouched", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    const file = await exportAs(sql, source.groupId, source.owner) as {
      group: { name: string }
      aggregates: { notes: { title: string }[]; tags: { name: string }[] }
    }
    const rows = async () => ({
      notes: [...await sql`SELECT * FROM notes WHERE group_id = ${source.groupId} ORDER BY id`],
      tags: [...await sql`SELECT * FROM tags WHERE group_id = ${source.groupId} ORDER BY id`],
      links: [
        ...await sql`
        SELECT nt.* FROM note_tags nt JOIN notes n ON n.id = nt.note_id
        WHERE n.group_id = ${source.groupId} ORDER BY nt.note_id, nt.tag_id
      `,
      ],
    })
    const before = await rows()
    // A stranger edits the file, keeping the source's ids, and imports it.
    for (const note of file.aggregates.notes) note.title = `Taken ${note.title}`
    for (const tag of file.aggregates.tags) tag.name = `Taken ${tag.name}`
    const stranger = await insertUser(sql)
    const result = await new PostgresGroupPorter(sql, PORTABLE_AGGREGATES).importGroup(
      { file, name: null },
      stranger,
      NO_CAP,
    )
    expect(await rows()).toEqual(before)
    const titles = await sql<{ title: string }[]>`
      SELECT title FROM notes WHERE group_id = ${result.group.id} ORDER BY title
    `
    expect(titles.map((row) => row.title)).toEqual(["Taken Groceries", "Taken Plain", "Taken Plan"])
  })
})

Deno.test("a former owner who handed the group over and was removed cannot export it", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    const heir = await insertUser(sql)
    await sql`
      INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
      VALUES (${source.groupId}, ${heir}, ${GroupRole.ADMIN}, ${source.owner})
    `
    // The hand-over, then the removal: the person was the owner a moment ago.
    await sql`
      UPDATE group_members SET role = ${GroupRole.ADMIN}
      WHERE group_id = ${source.groupId} AND user_id = ${source.owner}
    `
    await sql`
      UPDATE group_members SET role = ${GroupRole.OWNER}
      WHERE group_id = ${source.groupId} AND user_id = ${heir}
    `
    await sql`UPDATE groups SET owner_user_id = ${heir} WHERE id = ${source.groupId}`
    await sql`
      DELETE FROM group_members WHERE group_id = ${source.groupId} AND user_id = ${source.owner}
    `
    const codeOf = (userId: number) =>
      exportAs(sql, source.groupId, userId).then(
        () => "exported",
        (error) => error instanceof GroupError ? error.code : String(error),
      )
    expect(await codeOf(source.owner)).toBe("GROUP_NOT_FOUND")
    expect(await codeOf(heir)).toBe("exported")
  })
})

/** The group files of an API that runs with `NOTES=false`, as its database service builds them. */
const notesOffPorter = (sql: postgres.Sql) => new AppDbBase({ sql, notes: NOTES_OFF }).groupFiles

Deno.test("the admin page lists a group's newest exports, each format as recorded, and no other group's", async () => {
  await withSchema(async (sql) => {
    const { owner, groupId } = await seed(sql)
    const other = await seed(sql)
    const exported = (groupId: string, actorId: number, details: AuditDetails) =>
      writeAuditEvent(sql, { eventKind: GROUP_FILE_EVENTS.exported, actorId, groupId, details })

    expect(await readAdminGroup(sql, groupId, DEFAULT_GRACE_DAYS)).toMatchObject({
      exports: [],
      exportsMore: false,
    })

    await exported(other.groupId, other.owner, { format: "json" })
    expect((await readAdminGroup(sql, groupId, DEFAULT_GRACE_DAYS))?.exports).toEqual([])

    await exported(groupId, owner, { format: "json" })
    await exported(groupId, owner, { format: "csv" })
    await exported(groupId, owner, {})
    await exported(groupId, owner, { format: "<b>" })
    const formats = await readAdminGroup(sql, groupId, DEFAULT_GRACE_DAYS)
    expect(formats?.exports.map((row) => row.format)).toEqual([null, null, "csv", "json"])
    expect(formats?.exports[0].actor.userId).toBe(owner)

    // Ten fit the list; the eleventh pushes the oldest off and says older ones exist.
    for (let row = 0; row < 6; row++) await exported(groupId, owner, { format: "csv" })
    const ten = await readAdminGroup(sql, groupId, DEFAULT_GRACE_DAYS)
    expect(ten?.exports).toHaveLength(10)
    expect(ten?.exportsMore).toBe(false)

    await exported(groupId, owner, { format: "json" })
    const eleven = await readAdminGroup(sql, groupId, DEFAULT_GRACE_DAYS)
    expect(eleven?.exports).toHaveLength(10)
    expect(eleven?.exportsMore).toBe(true)
    expect(eleven?.exports[0].format).toBe("json")
  })
})

Deno.test("with the notes off, a group's export file holds its tags and no note, and its spreadsheets no note", async () => {
  await withSchema(async (sql) => {
    const { owner, groupId, tagIds } = await seed(sql)
    const porter = notesOffPorter(sql)

    let text = ""
    for await (const piece of (await porter.exportGroup(groupId, owner)).chunks) text += piece
    const file = JSON.parse(text)
    expect(file.group.name).toBe("Family")
    expect(Object.keys(file.aggregates)).toEqual(registered(false).map(({ kind }) => kind))
    expect(file.aggregates.tags.map((tag: { id: string }) => tag.id).sort()).toEqual(
      [...tagIds].sort(),
    )

    const sheets = await porter.exportGroup(groupId, owner, undefined, { format: "csv" })
    const pieces: BlobPart[] = []
    for await (const piece of sheets.chunks) pieces.push(piece as BlobPart)
    const zip = unzipSync(new Uint8Array(await new Blob(pieces).arrayBuffer()))
    expect(Object.keys(zip)).toEqual([...spreadsheets(false), "README.txt"])
  })
})

Deno.test("with the notes off, an import skips a file's notes: it writes the group and its tags, no note, and lists the tags only, its notes as skipped", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    const file = await exportAs(sql, source.groupId, source.owner)
    const before = await counts(sql)
    const porter = notesOffPorter(sql)

    const checked = porter.check(file, NO_CAP)
    expect(checked.name).toBe("Family")
    expect(checked.parts.map((part) => [part.kind, part.count])).toEqual(seededParts(false))
    const skipped = [{ kind: "notes", count: 3, one: "note", other: "notes" }]
    expect(checked.skipped).toEqual(skipped)
    const importer = await insertUser(sql)
    const result = await porter.importGroup(
      { file, name: null, requestId: "req-import" },
      importer,
      NO_CAP,
    )

    expect(result.parts.map((part) => [part.kind, part.count])).toEqual(seededParts(false))
    expect(result.skipped).toEqual(skipped)
    expect(await counts(sql)).toEqual({
      ...before,
      groups: before.groups + 1,
      tags: before.tags + 2,
    })
    expect(await contents(sql, result.group.id)).toEqual({
      notes: [],
      tags: [{ name: "Home", color: "#1d4ed8" }, { name: "Work", color: "#b91c1c" }],
    })
  })
})

Deno.test("with the notes off, an import still refuses a part this app has never known", async () => {
  await withSchema(async (sql) => {
    const source = await seed(sql)
    const file = await exportAs(sql, source.groupId, source.owner) as {
      aggregates: Record<string, unknown>
    }
    file.aggregates.invoices = []

    expect(() => notesOffPorter(sql).check(file, NO_CAP)).toThrow(GroupImportError)
  })
})
