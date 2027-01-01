/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { GroupRole } from "@domain/groups"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { PostgresGroupDataMover } from "@server/groups/postgres-group-data-mover.ts"
import type { MovableAggregate } from "@server/groups/movable.ts"
import { ImportStatus, ImportUndoCommand } from "@domain/imports"
import { importMovable } from "@server/imports/import-movable.ts"
import { noteMovable } from "@server/notes/note-movable.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { noteAttachmentKind } from "@server/notes/attachment-kind.ts"
import { PostgresAttachmentRepository } from "@server/attachments/postgres-attachment-repository.ts"
import { TAG_MAX_PER_GROUP } from "@domain/tags"
import {
  AppDbBase,
  CHANGES_AGGREGATES,
  MOVABLE_AGGREGATES,
} from "../../apps/api/services/db-base.ts"
import { readGroupChanges } from "@server/groups/group-changes.ts"
import { NOTES_OFF } from "@server/notes/setup.ts"
import { insertUser, runBlockedOnLock, withSchema } from "./group-team.ts"
import { actor, handlers, saved } from "./import-helpers.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

/**
 * Moving all of a group's data against a real Postgres: one transaction, rights in both groups on
 * locked rows, one change and one audit event per group, the target's cap, and nothing moved when
 * anything fails halfway. Needs `DB_*` (`test:integration:throwaway`); it fails when they are
 * missing.
 */

const NO_CAP = { maxNotes: null }

async function seed(sql: postgres.Sql, titles: string[]) {
  const groups = new PostgresGroupRepository(sql)
  const notes = new PostgresNoteRepository(sql)
  const owner = await insertUser(sql)
  const editor = await insertUser(sql)
  const from = uuidV7()
  const to = uuidV7()
  await groups.create({ id: from, name: "Source" }, owner)
  await groups.create({ id: to, name: "Target" }, owner)
  for (const groupId of [from, to]) {
    await sql`
      INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
      VALUES (${groupId}, ${editor}, ${GroupRole.EDITOR}, ${owner})
    `
  }
  const ids: string[] = []
  for (const title of titles) {
    const id = uuidV7()
    await notes.create({ groupId: from, id, title, body: "" }, editor, null)
    ids.push(id)
  }
  return { owner, editor, from, to, ids, notes }
}

async function sequenceOf(sql: postgres.Sql, groupId: string): Promise<bigint> {
  const [row] = await sql<{ next: string }[]>`
    SELECT next_change_sequence::text AS next FROM groups WHERE id = ${groupId}
  `
  return BigInt(row.next)
}

async function eventKinds(sql: postgres.Sql, table: "audit_events" | "outbox_events", id: string) {
  return (await sql<{ eventKind: string }[]>`
    SELECT event_kind FROM ${sql(table)} WHERE group_id = ${id} AND event_kind LIKE 'group.data%'
  `).map((row) => row.eventKind)
}

/** Inserts a tag named `name` into `groupId`, created by `userId`; answers its id. */
async function insertTag(
  sql: postgres.Sql,
  groupId: string,
  name: string,
  userId: number,
): Promise<string> {
  const id = uuidV7()
  await sql`
    INSERT INTO tags (id, group_id, name, change_sequence, created_by_user_id, updated_by_user_id)
    VALUES (${id}, ${groupId}, ${name}, 1, ${userId}, ${userId})
  `
  return id
}

/** Links note `noteId` to tag `tagId`. */
async function link(sql: postgres.Sql, noteId: string, tagId: string): Promise<void> {
  await sql`INSERT INTO note_tags (note_id, tag_id) VALUES (${noteId}, ${tagId})`
}

/** The tags of `groupId`, by name, with their ids and versions. */
async function tagsOf(sql: postgres.Sql, groupId: string) {
  return await sql<{ id: string; name: string; version: number }[]>`
    SELECT id, name, version FROM tags WHERE group_id = ${groupId} ORDER BY lower(name)
  `
}

/** The ids of the tags note `noteId` links to, sorted. */
async function tagIdsOf(sql: postgres.Sql, noteId: string): Promise<string[]> {
  return (await sql<{ tagId: string }[]>`
    SELECT tag_id FROM note_tags WHERE note_id = ${noteId} ORDER BY tag_id
  `).map((row) => row.tagId)
}

/** Every import's group, by import id. */
async function importGroups(sql: postgres.Sql): Promise<Map<string, string>> {
  const rows = await sql<{ id: string; groupId: string }[]>`SELECT id, group_id FROM imports`
  return new Map(rows.map((row) => [row.id, row.groupId]))
}

/** The titles of the live notes of `groupId`, sorted. */
async function liveTitles(sql: postgres.Sql, groupId: string): Promise<string[]> {
  return (await sql<{ title: string }[]>`
    SELECT title FROM notes WHERE group_id = ${groupId} AND deleted_at IS NULL ORDER BY title
  `).map((row) => row.title)
}

async function refusal(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error("expected the move to be refused")
}

Deno.test(`a busy source or target refuses the move promptly and permits a retry`, async () => {
  await withSchema(async (sql) => {
    const { editor, from, to } = await seed(sql, [`stay`])
    const mover = new PostgresGroupDataMover(sql, [noteMovable])
    const move = () => mover.moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP)
    for (const id of [from, to]) {
      const before = await sequenceOf(sql, id)
      await sql.begin(async (holder) => {
        await holder`SELECT id FROM groups WHERE id = ${id} FOR NO KEY UPDATE`
        let timer: ReturnType<typeof setTimeout> | undefined
        try {
          const deadline = new Promise((resolve) => {
            timer = setTimeout(() => resolve(`still waiting after five seconds`), 5000)
          })
          expect(await Promise.race([refusal(move()), deadline])).toMatchObject({
            message: `The group is busy. Try again in a few seconds.`,
          })
        } finally {
          clearTimeout(timer)
        }
      })
      expect(await sequenceOf(sql, id)).toBe(before)
      expect(await liveTitles(sql, from)).toEqual([`stay`])
      expect(await liveTitles(sql, to)).toEqual([])
    }
    expect((await move()).moved).toBe(1)
    expect(await liveTitles(sql, to)).toEqual([`stay`])
  })
})

Deno.test("moving chosen notes leaves the other live notes in the source", async () => {
  await withSchema(async (sql) => {
    const { editor, from, to, ids, notes } = await seed(sql, ["stay", "move"])
    await notes.move({ fromGroupId: from, toGroupId: to, noteIds: [ids[1]] }, editor, null)
    expect(await liveTitles(sql, from)).toEqual(["stay"])
    expect(await liveTitles(sql, to)).toEqual(["move"])
  })
})

Deno.test("moving all of a group's 65,535 notes keeps tags and attachments (#2632)", async () => {
  await withSchema(async (sql) => {
    const { editor, from, to, ids, notes } = await seed(sql, ["tagged"])
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence)
      SELECT uuidv7(), ${from}, 'Note ' || n, '', 1 FROM generate_series(1, 65534) n
    `
    await link(sql, ids[0], await insertTag(sql, from, "Work", editor))
    const tag = await insertTag(sql, to, "Work", editor)
    const file = uuidV7()
    await sql`
      INSERT INTO note_attachments (
        id, note_id, object_key, name, content_type, size_bytes, created_by_user_id
      ) VALUES (
        ${file}, ${ids[0]}, ${`attachments/${file}`}, 'a.pdf', 'application/pdf', 10, ${editor}
      )
    `

    const mover = new PostgresGroupDataMover(sql, [noteMovable])
    const result = await mover.moveAll({ fromGroupId: from, toGroupId: to }, editor, {
      maxNotes: 65_535,
      maxAttachments: 1,
      storageBytes: 10,
    }).catch((error: Error) => error.message)
    expect(result).toEqual({ moved: 65_535, counts: { notes: 65_535 } })
    expect(await notes.count(from)).toBe(0)
    expect(await notes.count(to)).toBe(65_535)
    expect(await tagIdsOf(sql, ids[0])).toEqual([tag])
    const attachments = new PostgresAttachmentRepository(sql, noteAttachmentKind, [
      noteAttachmentKind,
    ])
    expect(await attachments.usage(to)).toEqual({ files: 1, bytes: 10 })
  })
})

/**
 * Inserts `count` notes into `groupId`, each titled with its own old change sequence, `1` to
 * `count`, in an order unlike the order of their ids.
 */
async function insertNotes(sql: postgres.Sql, groupId: string, count: number): Promise<void> {
  await sql`
    INSERT INTO notes (id, group_id, title, body, change_sequence)
    SELECT uuidv7(), ${groupId}, 'Note ' || (n * 7919 % ${count}::int + 1), '',
      n * 7919 % ${count}::int + 1
    FROM generate_series(1, ${count}::int) n
  `
}

/** Every page a device pulls from `after` until `more` is false. */
async function pull(sql: postgres.Sql, groupId: string, after: number, window?: number) {
  const pages: { notes: string[]; tags: number }[] = []
  for (let more = true; more;) {
    const answer = await readGroupChanges(
      sql,
      CHANGES_AGGREGATES,
      groupId,
      after,
      undefined,
      window,
    )
    if (answer?.status !== "changes") throw new Error("expected a page of changes")
    pages.push({
      notes: (answer.upserts.notes as { title: string }[]).map((note) => note.title),
      tags: answer.upserts.tags.length,
    })
    ;({ through: after, more } = answer)
  }
  return pages
}

/** The titles `Note <from>` to `Note <to>`, sorted, as `.sort()` sorts them. */
function noteTitles(from: number, to: number): string[] {
  return Array.from({ length: to - from + 1 }, (_, index) => `Note ${from + index}`).sort()
}

Deno.test("a move of a large group is split into pages (#2684)", async (t) => {
  await withSchema(async (sql) => {
    const app = new PostgresGroupDataMover(sql, MOVABLE_AGGREGATES)
    const { editor, from, to, notes } = await seed(sql, [])
    await notes.create({ groupId: to, id: uuidV7(), title: "Own", body: "" }, editor, null)
    await insertNotes(sql, from, 2_000)
    await insertTag(sql, from, "Work", editor)
    const before = await sequenceOf(sql, to)
    await app.moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP)

    await t.step("stamps each 25 notes, oldest first, with the next sequence", async () => {
      const rows = await sql<{ batch: string; old: number }[]>`
        SELECT (change_sequence - ${before.toString()}::bigint)::text AS batch,
          substr(title, 6)::int AS old
        FROM notes WHERE group_id = ${to} AND title LIKE 'Note %' ORDER BY old
      `
      expect(rows.map((row) => Number(row.batch))).toEqual(
        Array.from({ length: 2_000 }, (_, index) => Math.floor(index / 25)),
      )
      expect(await sequenceOf(sql, to)).toBe(before + 80n)
      expect(await eventKinds(sql, "outbox_events", to)).toEqual(["group.data_moved_in"])
      expect(await eventKinds(sql, "audit_events", to)).toEqual(["group.data_moved_in"])
    })

    await t.step("a device just before the move pulls them over five pages", async () => {
      const pages = await pull(sql, to, Number(before) - 1)
      // The tag takes one of the first page's 500 rows, so the 20th batch starts the second page.
      expect(pages.map((page) => page.notes.length)).toEqual([475, 500, 500, 500, 25])
      expect(pages.map((page) => page.tags)).toEqual([1, 0, 0, 0, 0])
      expect(pages.flatMap((page) => page.notes).sort()).toEqual(noteTitles(1, 2_000))
    })

    await t.step("a full read sends every note once, at most 500 a page", async () => {
      const pages = await pull(sql, to, 0)
      expect(Math.max(...pages.map((page) => page.notes.length))).toBeLessThanOrEqual(500)
      expect(pages.flatMap((page) => page.notes).sort())
        .toEqual(["Own", ...noteTitles(1, 2_000)].sort())
    })

    await t.step("a window of 500 holds the 500 newest of the moved notes", async () => {
      const pages = await pull(sql, to, 0, 500)
      expect(pages.flatMap((page) => page.notes).sort()).toEqual(noteTitles(1_501, 2_000))
    })

    await t.step("the next write in the target is newer than every moved note", async () => {
      const { note } = await notes.create(
        { groupId: to, id: uuidV7(), title: "Later", body: "" },
        editor,
        null,
      )
      const [{ newer }] = await sql<{ newer: boolean }[]>`
        SELECT change_sequence > (
          SELECT max(change_sequence) FROM notes WHERE group_id = ${to} AND id <> ${note.id}
        ) AS newer
        FROM notes WHERE id = ${note.id}
      `
      expect(newer).toBe(true)
      expect(await sequenceOf(sql, to)).toBe(before + 81n)
    })
  })
})

Deno.test("a move takes one sequence for each 25 notes it starts", async (t) => {
  await withSchema(async (sql) => {
    const mover = new PostgresGroupDataMover(sql, [noteMovable])

    for (const [count, sequences] of [[1, 1], [25, 1], [26, 2], [60, 3]]) {
      await t.step(`${count} notes take ${sequences}`, async () => {
        const { editor, from, to } = await seed(sql, [])
        await insertNotes(sql, from, count)
        const before = await sequenceOf(sql, to)

        await mover.moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP)

        const [{ used }] = await sql<{ used: number }[]>`
          SELECT count(DISTINCT change_sequence)::int AS used FROM notes WHERE group_id = ${to}
        `
        expect(used).toBe(sequences)
        expect(await sequenceOf(sql, to)).toBe(before + BigInt(sequences))
      })
    }

    await t.step("a refusal after 26 notes moved changes no note and no counter", async () => {
      const { editor, from, to } = await seed(sql, [])
      await insertNotes(sql, from, 26)
      const before = await sequenceOf(sql, to)
      const state = () => sql`SELECT id, group_id, version, change_sequence FROM notes ORDER BY id`
      const notesBefore = await state()
      const failing: MovableAggregate = {
        kind: "failing",
        moveAll: () => Promise.reject(new Error("later aggregate")),
      }

      const refused = await refusal(
        new PostgresGroupDataMover(sql, [noteMovable, failing])
          .moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP),
      )

      expect(refused).toMatchObject({ message: "later aggregate" })
      expect(await sequenceOf(sql, to)).toBe(before)
      expect(await state()).toEqual(notesBefore)
    })
  })
})

Deno.test("moving all of a group's data", async (t) => {
  await withSchema(async (sql) => {
    const mover = new PostgresGroupDataMover(sql, [noteMovable])

    await t.step(
      "moves every live note, keeps ids and history, and writes one change and one audit event per group",
      async () => {
        const { editor, from, to, ids, notes } = await seed(sql, ["a", "b", "c"])
        await notes.delete({ groupId: from, id: ids[2], expectedVersion: 1 }, editor)
        // The target has changes of its own, so its sequence differs from the source's and a note
        // stamped with the wrong group's number shows.
        for (const title of ["x", "y"]) {
          await notes.create(
            { groupId: to, id: uuidV7(), title, body: "" },
            editor,
            null,
          )
        }
        expect(await sequenceOf(sql, to)).not.toBe(await sequenceOf(sql, from))
        const [fromBefore, toBefore] = [await sequenceOf(sql, from), await sequenceOf(sql, to)]

        const result = await mover.moveAll(
          { fromGroupId: from, toGroupId: to, requestId: "req-1" },
          editor,
          NO_CAP,
        )

        expect(result).toEqual({ moved: 2, counts: { notes: 2 } })
        const moved = await notes.list(to, { limit: 10 })
        expect(
          moved.notes.filter((note) => ids.includes(note.id)).map((note) => [note.id, note.version])
            .sort(),
        ).toEqual([[ids[0], 2], [ids[1], 2]].sort())
        expect(moved.notes).toHaveLength(4)
        expect(await notes.count(from)).toBe(0)
        // The deleted note was not moved: it stays behind with the group.
        const [{ count }] = await sql<{ count: number }[]>`
          SELECT count(*)::int AS count FROM notes WHERE group_id = ${from}
        `
        expect(count).toBe(1)
        expect(await sequenceOf(sql, from)).toBe(fromBefore + 1n)
        expect(await sequenceOf(sql, to)).toBe(toBefore + 1n)
        expect(await eventKinds(sql, "outbox_events", from)).toEqual(["group.data_moved_out"])
        expect(await eventKinds(sql, "outbox_events", to)).toEqual(["group.data_moved_in"])
        expect(await eventKinds(sql, "audit_events", from)).toEqual(["group.data_moved_out"])
        expect(await eventKinds(sql, "audit_events", to)).toEqual(["group.data_moved_in"])
        const [audit] = await sql<{ details: Record<string, unknown>; requestId: string }[]>`
          SELECT details, request_id FROM audit_events
          WHERE group_id = ${from} AND event_kind = 'group.data_moved_out'
        `
        expect(audit.details).toEqual({ notes: 2, count: 2 })
        expect(audit.requestId).toBe("req-1")
        const [stamp] = await sql<{ changeSequence: string }[]>`
          SELECT change_sequence::text AS change_sequence FROM notes WHERE id = ${ids[0]}
        `
        expect(BigInt(stamp.changeSequence)).toBe(toBefore)
      },
    )

    await t.step(
      "is all or nothing: a failure after the notes moved leaves them, the sequences and the logs as they were",
      async () => {
        const { editor, from, to, ids, notes } = await seed(sql, ["a", "b"])
        const failing: MovableAggregate = {
          kind: "failing",
          moveAll: () => Promise.reject(new Error("the second aggregate failed halfway")),
        }
        const halfway = new PostgresGroupDataMover(sql, [noteMovable, failing])
        const [fromBefore, toBefore] = [await sequenceOf(sql, from), await sequenceOf(sql, to)]

        const error = await refusal(
          halfway.moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP),
        )

        expect((error as Error).message).toBe("the second aggregate failed halfway")
        expect(await notes.count(from)).toBe(2)
        expect(await notes.count(to)).toBe(0)
        const versions = await sql<{ version: number }[]>`
          SELECT version FROM notes WHERE id IN ${sql(ids)}
        `
        expect(versions.map((row) => row.version)).toEqual([1, 1])
        expect(await sequenceOf(sql, from)).toBe(fromBefore)
        expect(await sequenceOf(sql, to)).toBe(toBefore)
        for (const groupId of [from, to]) {
          expect(await eventKinds(sql, "audit_events", groupId)).toEqual([])
          expect(await eventKinds(sql, "outbox_events", groupId)).toEqual([])
        }
      },
    )

    await t.step(
      "moves a saved import with the group's data, so its undo trashes the notes in the target and leaves a third group's import alone",
      async () => {
        const app = new PostgresGroupDataMover(sql, MOVABLE_AGGREGATES)
        const { owner, editor, from, to } = await seed(sql, [])
        const third = uuidV7()
        await new PostgresGroupRepository(sql).create({ id: third, name: "Third" }, owner)
        const importId = await saved(sql, from, editor, "Imported A", "Imported B")
        const thirdId = await saved(sql, third, owner, "Third A")

        const result = await app.moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP)

        expect(result).toEqual({ moved: 3, counts: { tags: 0, notes: 2, imports: 1 } })
        expect(await importGroups(sql)).toEqual(
          new Map([[importId, to], [thirdId, third]]),
        )
        const undone = await handlers(sql).undo(
          new ImportUndoCommand({ actor: actor(editor), groupId: to, importId }),
        )
        expect(undone.status).toBe(ImportStatus.UNDONE)
        expect(await liveTitles(sql, to)).toEqual([])
        expect(await liveTitles(sql, third)).toEqual(["Third A"])
      },
    )

    await t.step(
      "is all or nothing for imports too: a failure after they moved leaves them in the source",
      async () => {
        const { editor, from, to } = await seed(sql, [])
        const importId = await saved(sql, from, editor, "Imported A")
        const failing: MovableAggregate = {
          kind: "failing",
          moveAll: () => Promise.reject(new Error("the last aggregate failed")),
        }
        const halfway = new PostgresGroupDataMover(sql, [noteMovable, importMovable, failing])

        await refusal(halfway.moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP))

        expect((await importGroups(sql)).get(importId)).toBe(from)
        expect(await liveTitles(sql, from)).toEqual(["Imported A"])
      },
    )

    await t.step("needs an editor's rights in both groups, on locked rows", async () => {
      const { owner, editor, from, to } = await seed(sql, ["a"])
      const viewer = await insertUser(sql)
      const readsTarget = await insertUser(sql)
      const stranger = await insertUser(sql)
      await sql`
        INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
        VALUES (${from}, ${viewer}, ${GroupRole.VIEWER}, ${owner}),
               (${to}, ${viewer}, ${GroupRole.EDITOR}, ${owner}),
               (${from}, ${readsTarget}, ${GroupRole.EDITOR}, ${owner}),
               (${to}, ${readsTarget}, ${GroupRole.VIEWER}, ${owner})
      `
      const attempt = (userId: number, source = from, target = to) =>
        refusal(mover.moveAll({ fromGroupId: source, toGroupId: target }, userId, NO_CAP))

      expect(await attempt(viewer)).toMatchObject({ code: "ROLE_INSUFFICIENT" })
      expect(await attempt(readsTarget)).toMatchObject({ code: "ROLE_INSUFFICIENT" })
      expect(await attempt(stranger)).toMatchObject({ code: "GROUP_NOT_FOUND" })
      expect(await attempt(editor, from, uuidV7())).toMatchObject({
        code: "GROUP_NOT_FOUND",
      })
      const notes = new PostgresNoteRepository(sql)
      expect(await notes.count(from)).toBe(1)
      expect(await eventKinds(sql, "audit_events", from)).toEqual([])
    })

    await t.step("refuses a group with nothing to move and records nothing", async () => {
      const { editor, from, to } = await seed(sql, [])
      const before = await sequenceOf(sql, to)

      const error = await refusal(
        mover.moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP),
      )

      expect(error).toMatchObject({ code: "NOTHING_TO_MOVE" })
      expect(await sequenceOf(sql, to)).toBe(before)
      expect(await eventKinds(sql, "audit_events", to)).toEqual([])
    })

    await t.step(
      "refuses a move that would take the target over its cap, and moves none",
      async () => {
        const { owner, editor, from, to, notes } = await seed(sql, ["a", "b"])
        await notes.create(
          { groupId: to, id: uuidV7(), title: "x", body: "" },
          owner,
          null,
        )
        const input = { fromGroupId: from, toGroupId: to }

        const over = await refusal(mover.moveAll(input, editor, { maxNotes: 2 }))
        expect(over).toMatchObject({ code: "PLAN_LIMIT_REACHED", limit: 2 })
        expect(await notes.count(from)).toBe(2)
        expect(await notes.count(to)).toBe(1)
        expect(await eventKinds(sql, "audit_events", from)).toEqual([])

        const fits = await mover.moveAll(input, editor, { maxNotes: 3 })

        expect(fits.moved).toBe(2)
        expect(await notes.count(to)).toBe(3)
      },
    )

    await t.step(
      "refuses moving all data when attachments would take the target over its file or byte cap (#1605)",
      async () => {
        const app = new PostgresGroupDataMover(sql, MOVABLE_AGGREGATES)
        const attachments = new PostgresAttachmentRepository(sql, noteAttachmentKind, [
          noteAttachmentKind,
        ])
        const { owner, editor, from, to, ids, notes } = await seed(sql, ["a"])
        const targetNote = (await notes.create(
          { groupId: to, id: uuidV7(), title: "x", body: "" },
          owner,
          null,
        )).note
        const tagId = await insertTag(sql, from, "Work", editor)
        const addFile = async (groupId: string, recordId: string, size: number) => {
          const id = uuidV7()
          await sql`
            INSERT INTO file_uploads (
              id, record_kind, record_id, user_id, staging_key, name, content_type, size_bytes,
              settled_at
            ) VALUES (
              ${id}, 'note', ${recordId}, ${editor}, ${`uploads/tmp/${id}`}, 'scan.pdf',
              'application/pdf', ${size}, now()
            )
          `
          return await attachments.add(
            groupId,
            {
              id,
              recordId,
              userId: editor,
              stagingKey: `uploads/tmp/${id}`,
              name: `scan.pdf`,
              contentType: `application/pdf`,
              size,
            },
            `attachments/${id}`,
            { maxFiles: null, maxBytes: null, maxPerRecord: 10 },
            editor,
          )
        }
        await addFile(from, ids[0], 150)
        await addFile(to, targetNote.id, 100)
        const input = { fromGroupId: from, toGroupId: to }

        const overFiles = await refusal(
          app.moveAll(input, editor, { maxNotes: null, maxAttachments: 1, storageBytes: null }),
        )
        expect(overFiles).toMatchObject({
          code: "PLAN_LIMIT_REACHED",
          entitlement: "maxAttachments",
          limit: 1,
          canUpgrade: false,
        })
        expect(await notes.count(from)).toBe(1)
        expect((await tagsOf(sql, from)).map((tag) => tag.id)).toEqual([tagId])
        expect(await eventKinds(sql, "audit_events", from)).toEqual([])

        const overBytes = await refusal(
          app.moveAll(input, owner, { maxNotes: null, maxAttachments: null, storageBytes: 200 }),
        )
        expect(overBytes).toMatchObject({
          code: "PLAN_LIMIT_REACHED",
          entitlement: "storageBytes",
          limit: 200,
          canUpgrade: true,
        })
        expect(await notes.count(from)).toBe(1)
        expect((await tagsOf(sql, from)).map((tag) => tag.id)).toEqual([tagId])

        const fits = await app.moveAll(input, editor, {
          maxNotes: null,
          maxAttachments: 2,
          storageBytes: 250,
        })
        expect(fits.counts).toEqual({ tags: 1, notes: 1, imports: 0 })
        expect(await attachments.usage(to)).toEqual({ files: 2, bytes: 250 })
        expect(await attachments.usage(from)).toEqual({ files: 0, bytes: 0 })
      },
    )

    await t.step(
      "the registered aggregates move every tag too, unused ones included, and leave the source none",
      async () => {
        const app = new PostgresGroupDataMover(sql, MOVABLE_AGGREGATES)
        const { editor, from, to, ids, notes } = await seed(sql, ["live", "binned"])
        const work = await insertTag(sql, from, "Work", editor)
        const idle = await insertTag(sql, from, "Idle", editor)
        const old = await insertTag(sql, from, "Old", editor)
        const sharedHere = await insertTag(sql, from, "Shared", editor)
        const sharedThere = await insertTag(sql, to, "shared", editor)
        await link(sql, ids[0], work)
        await link(sql, ids[0], sharedHere)
        await link(sql, ids[1], old)
        await notes.delete({ groupId: from, id: ids[1], expectedVersion: 1 }, editor)
        const stampedWith = await sequenceOf(sql, to)

        const result = await app.moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP)

        // Work, Idle and Old changed group; Shared joined the target's "shared".
        expect(result).toEqual({ moved: 5, counts: { tags: 4, notes: 1, imports: 0 } })
        expect(await tagsOf(sql, from)).toEqual([])
        expect(await tagsOf(sql, to)).toEqual([
          { id: idle, name: "Idle", version: 2 },
          { id: old, name: "Old", version: 2 },
          { id: sharedThere, name: "shared", version: 1 },
          { id: work, name: "Work", version: 2 },
        ])
        expect(await tagIdsOf(sql, ids[0])).toEqual([work, sharedThere].sort())
        // The note in the trash stays behind, and a link never crosses groups.
        expect(await tagIdsOf(sql, ids[1])).toEqual([])
        const [stamp] = await sql<{ changeSequence: string }[]>`
          SELECT change_sequence::text AS change_sequence FROM tags WHERE id = ${idle}
        `
        expect(BigInt(stamp.changeSequence)).toBe(stampedWith)
      },
    )

    await t.step(
      "refuses whole when the source's unused tags would take the target over its tag cap",
      async () => {
        const app = new PostgresGroupDataMover(sql, MOVABLE_AGGREGATES)
        const { editor, from, to, ids, notes } = await seed(sql, ["a"])
        for (let index = 0; index < TAG_MAX_PER_GROUP; index++) {
          await insertTag(sql, to, `Full ${index}`, editor)
        }
        const idle = await insertTag(sql, from, "Idle", editor)

        const refused = await refusal(
          app.moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP),
        )

        expect(refused).toMatchObject({ code: "TAG_LIMIT_REACHED" })
        expect((await tagsOf(sql, from)).map((tag) => tag.id)).toEqual([idle])
        expect(await notes.count(from)).toBe(1)
        expect((await notes.list(from, { limit: 10 })).notes.map((note) => note.id)).toEqual(ids)
      },
    )

    await t.step(
      "with the notes off, moving a group's data moves its tags and leaves its notes where they were",
      async () => {
        const off = new AppDbBase({ sql, notes: NOTES_OFF }).groupData
        const { editor, from, to, ids, notes } = await seed(sql, ["a"])
        const tag = await insertTag(sql, from, "Work", editor)

        const result = await off.moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP)

        expect(result.moved).toBe(1)
        expect((await notes.list(from, { limit: 10 })).notes.map((note) => note.id)).toEqual(ids)
        expect(await notes.count(to)).toBe(0)
        expect(await tagsOf(sql, from)).toEqual([])
        expect((await tagsOf(sql, to)).map((row) => row.id)).toEqual([tag])
      },
    )

    await t.step("two moves in opposite directions both finish, none deadlocks", async () => {
      const { editor, from, to, notes } = await seed(sql, ["a"])
      await notes.create(
        { groupId: to, id: uuidV7(), title: "b", body: "" },
        editor,
        null,
      )

      const results = await runBlockedOnLock(sql, from, [
        () => mover.moveAll({ fromGroupId: from, toGroupId: to }, editor, NO_CAP),
        () => mover.moveAll({ fromGroupId: to, toGroupId: from }, editor, NO_CAP),
      ])

      expect(results.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"])
      const moved = results.map((result) =>
        (result as PromiseFulfilledResult<{ moved: number }>).value.moved
      )
      expect(moved.sort()).toEqual([1, 2])
      expect((await notes.count(from)) + (await notes.count(to))).toBe(2)
    })
  })
})
