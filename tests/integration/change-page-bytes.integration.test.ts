/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { Note } from "@domain/notes"
import { type ChangesAggregate, readGroupChanges } from "@server/groups/group-changes.ts"
import { PostgresGroupDataMover } from "@server/groups/postgres-group-data-mover.ts"
import { noteMovable } from "@server/notes/note-movable.ts"
import { notePortable } from "@server/notes/note-portable.ts"
import { insertNoteRows } from "@server/notes/note-rows.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { PostgresTagRepository } from "@server/tags/postgres-tag-repository.ts"
import { tagChanges } from "@server/tags/tag-changes.ts"
import { CHANGES_AGGREGATES } from "../../apps/api/services/db-base.ts"
import { team, withSchema } from "./group-team.ts"
import { applyMigrations } from "./migrations.ts"

/**
 * How large one page of a group's changes gets, against a real Postgres: a page ends at 1 MiB of
 * text, and no bulk write gives more than 25 notes one change sequence, which a page never splits.
 * Needs `DB_*` (`test:integration:throwaway`); it fails when they are missing.
 */

const MIB = 1024 * 1024

/** Row counts around the 25 rows one sequence holds, with the rows each of their sequences gets. */
const SPLITS: readonly [number, number[]][] = [
  [0, []],
  [1, [1]],
  [25, [25]],
  [26, [25, 1]],
  [60, [25, 25, 10]],
]

/** Inserts `count` notes titled `1` to `count`: in `sequence`, or each in its own from 1 on. */
async function insertNotes(
  sql: postgres.Sql,
  groupId: string,
  count: number,
  { sequence = null, body = `` }: { sequence?: number | null; body?: string } = {},
): Promise<void> {
  await sql`
    INSERT INTO notes (id, group_id, title, body, change_sequence)
    SELECT uuidv7(), ${groupId}, n::text, ${body}, COALESCE(${sequence}::int, n)
    FROM generate_series(1, ${count}::int) n
  `
  await sql`
    UPDATE groups SET next_change_sequence = GREATEST(
      next_change_sequence,
      (SELECT max(change_sequence) + 1 FROM notes WHERE group_id = ${groupId})
    ) WHERE id = ${groupId}
  `
}

/** An empty group of `owner`, whose counter starts at 1. */
async function emptyGroup(sql: postgres.Sql, owner: number): Promise<string> {
  const id = uuidV7()
  await sql`INSERT INTO groups (id, name, owner_user_id) VALUES (${id}, 'Empty', ${owner})`
  return id
}

/** Every page a device pulls from `after` on; more than 100 means it never ends. */
async function pull(
  sql: postgres.Sql,
  groupId: string,
  after = 0,
  aggregates: readonly ChangesAggregate[] = CHANGES_AGGREGATES,
) {
  const pages: { notes: Note[]; tags: unknown[]; tombstones: unknown[]; through: number }[] = []
  for (let more = true; more;) {
    if (pages.length === 100) throw new Error(`The pull never ends`)
    const answer = await readGroupChanges(sql, aggregates, groupId, after)
    if (answer?.status !== `changes`) throw new Error(`Expected a page of changes`)
    pages.push({
      notes: (answer.upserts.notes ?? []) as Note[],
      tags: answer.upserts.tags,
      tombstones: answer.tombstones,
      through: answer.through,
    })
    ;({ through: after, more } = answer)
  }
  return pages
}

/** The size of the titles and bodies of `notes` as the answer carries them. */
function textBytes(notes: readonly Note[]): number {
  const encoder = new TextEncoder()
  return notes.reduce(
    (sum, { title, body }) =>
      sum + encoder.encode(JSON.stringify(title) + JSON.stringify(body)).length,
    0,
  )
}

const titles = (pages: { notes: Note[] }[]) =>
  pages.flatMap((page) => page.notes).map((note) => Number(note.title)).sort((a, b) => a - b)

const numbers = (count: number) => Array.from({ length: count }, (_, index) => index + 1)

/** How many live notes of the group each sequence holds, oldest sequence first. */
async function perSequence(sql: postgres.Sql, groupId: string) {
  return await sql<{ sequence: number; notes: number }[]>`
    SELECT change_sequence::int AS sequence, count(*)::int AS notes FROM notes
    WHERE group_id = ${groupId} AND deleted_at IS NULL
    GROUP BY change_sequence ORDER BY change_sequence
  `
}

async function nextSequence(sql: postgres.Sql, groupId: string): Promise<number> {
  const [{ next }] = await sql<{ next: number }[]>`
    SELECT next_change_sequence::int AS next FROM groups WHERE id = ${groupId}
  `
  return next
}

Deno.test(`a page of changes ends before the text that takes it past 1 MiB`, async (t) => {
  await withSchema(async (sql) => {
    const { owner } = await team(sql)

    // The note counts are fixed by 1 MiB over the size of one note's text in the answer.
    for (
      const [label, character, perPage] of [
        [`ASCII text`, `x`, 104],
        [`two-byte text`, `é`, 52],
        [`control characters, six bytes each in JSON`, `\u0001`, 17],
      ] as const
    ) {
      await t.step(`${label}: ${perPage} notes a page, every note once`, async () => {
        const groupId = await emptyGroup(sql, owner)
        await insertNotes(sql, groupId, 120, { body: character.repeat(10_000) })

        const pages = await pull(sql, groupId)

        expect(pages[0].notes).toHaveLength(perPage)
        expect(pages[0].through).toBe(perPage)
        for (const { notes } of pages) expect(textBytes(notes)).toBeLessThanOrEqual(MIB)
        expect(titles(pages)).toEqual(numbers(120))
      })
    }

    await t.step(`one sequence over the limit comes whole, and the pull goes on`, async () => {
      const groupId = await emptyGroup(sql, owner)
      await insertNotes(sql, groupId, 60, { sequence: 1, body: `é`.repeat(10_000) })
      await insertNotes(sql, groupId, 1, { sequence: 2 })

      const pages = await pull(sql, groupId)

      expect(pages.map((page) => page.notes.length)).toEqual([60, 1])
    })

    await t.step(`501 small notes: the page still ends at 500`, async () => {
      const groupId = await emptyGroup(sql, owner)
      await insertNotes(sql, groupId, 501)

      expect((await pull(sql, groupId)).map((page) => page.notes.length)).toEqual([500, 1])
    })

    await t.step(`tags and tombstones among large notes add no text`, async () => {
      const groupId = await emptyGroup(sql, owner)
      await insertNotes(sql, groupId, 120, { body: `x`.repeat(10_000) })
      await sql`
        INSERT INTO tags (id, group_id, name, change_sequence)
        SELECT uuidv7(), ${groupId}, 'Tag ' || n, n * 10 FROM generate_series(1, 12) n
      `
      await sql`
        INSERT INTO group_change_tombstones (group_id, kind, entity_id, change_sequence)
        SELECT ${groupId}, 'notes', uuidv7(), n * 10 FROM generate_series(1, 12) n
      `
      // From 1 on: 104 large notes reach sequence 105, with the ten tags and tombstones up to 100.
      const pages = await pull(sql, groupId, 1)
      expect(
        pages.map(({ notes, tags, tombstones }) => [notes, tags, tombstones]).map((kinds) =>
          kinds.map((rows) => rows.length)
        ),
      ).toEqual([[104, 10, 10], [15, 2, 2]])

      const tagsOnly = await pull(sql, groupId, 0, [tagChanges])
      expect(tagsOnly.map((page) => page.tags.length)).toEqual([12])
    })

    await t.step(`700 large notes moved together arrive over pages, none twice`, async () => {
      const from = await emptyGroup(sql, owner)
      const to = await emptyGroup(sql, owner)
      for (const id of [from, to]) {
        await sql`INSERT INTO group_members (group_id, user_id, role) VALUES (${id}, ${owner}, 4)`
      }
      await insertNotes(sql, from, 700, { body: `x`.repeat(10_000) })
      await new PostgresGroupDataMover(sql, [noteMovable])
        .moveAll({ fromGroupId: from, toGroupId: to }, owner, { maxNotes: null })

      const pages = await pull(sql, to)

      expect(pages.map((page) => page.notes.length)).toEqual(Array(7).fill(100))
      expect(titles(pages)).toEqual(numbers(700))
    })
  })
})

Deno.test(`a bulk write gives at most 25 notes one change sequence`, async (t) => {
  await withSchema(async (sql) => {
    const { owner } = await team(sql)
    const notes = new PostgresNoteRepository(sql)
    const entries = (count: number) => numbers(count).map((n) => ({ title: `Row ${n}`, body: `` }))
    const fileEntries = (count: number) =>
      entries(count).map((entry) => ({
        ...entry,
        id: uuidV7(),
        tagIds: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }))
    /** Takes the group's next sequence, as the caller of both writers does. */
    const record = async (tx: postgres.TransactionSql, groupId: string) =>
      (await tx<{ sequence: string }[]>`
        UPDATE groups SET next_change_sequence = next_change_sequence + 1 WHERE id = ${groupId}
        RETURNING (next_change_sequence - 1)::text AS sequence
      `)[0].sequence
    const writeFile = (
      tx: postgres.TransactionSql,
      groupId: string,
      changeSequence: string,
      count: number,
    ) =>
      notePortable.write(tx, fileEntries(count), {
        groupId,
        actorId: owner,
        changeSequence,
        newIdOf: () => undefined,
      })
    const writers = {
      "a CSV import": (
        tx: postgres.TransactionSql,
        groupId: string,
        changeSequence: string,
        count: number,
      ) => insertNoteRows(tx, { groupId, actorId: owner, changeSequence }, entries(count)),
      "a group file import": writeFile,
    }

    for (const [name, write] of Object.entries(writers)) {
      for (const [count, split] of SPLITS) {
        await t.step(`${name} of ${count} notes`, async () => {
          const groupId = await emptyGroup(sql, owner)
          await sql`
            INSERT INTO group_members (group_id, user_id, role) VALUES (${groupId}, ${owner}, 4)
          `
          const before = await nextSequence(sql, groupId)
          await sql.begin(async (tx) => await write(tx, groupId, await record(tx, groupId), count))

          const written = await perSequence(sql, groupId)
          expect(written).toEqual(split.map((rows, n) => ({ sequence: before + n, notes: rows })))
          await notes.create({ groupId, id: uuidV7(), title: `Later`, body: `` }, owner, null)
          expect(await perSequence(sql, groupId)).toEqual([
            ...written,
            { sequence: before + Math.max(split.length, 1), notes: 1 },
          ])
        })
      }

      await t.step(`${name} that fails leaves no note and the counter as it was`, async () => {
        const groupId = await emptyGroup(sql, owner)
        const before = await nextSequence(sql, groupId)
        const failed = sql.begin(async (tx) => {
          await write(tx, groupId, await record(tx, groupId), 60)
          throw new Error(`later step`)
        })
        await expect(failed).rejects.toThrow(`later step`)
        expect(await perSequence(sql, groupId)).toEqual([])
        expect(await nextSequence(sql, groupId)).toBe(before)
      })
    }

    await t.step(`a group file written in two calls shares no sequence between them`, async () => {
      const groupId = await emptyGroup(sql, owner)
      await sql.begin(async (tx) => {
        const sequence = await record(tx, groupId)
        await writeFile(tx, groupId, sequence, 30)
        await writeFile(tx, groupId, sequence, 30)
      })
      expect((await perSequence(sql, groupId)).map((row) => row.notes)).toEqual([25, 5, 25, 5])
    })
  })
})

Deno.test(`the migration splits the sequences that more than 25 live notes share`, async () => {
  await withSchema(async (sql) => {
    const { owner } = await team(sql)
    const tags = new PostgresTagRepository(sql)
    const first = await emptyGroup(sql, owner)
    const second = await emptyGroup(sql, owner)
    const quiet = await emptyGroup(sql, owner)
    await insertNotes(sql, first, 25, { sequence: 3 })
    await insertNotes(sql, first, 60, { sequence: 5 })
    await insertNotes(sql, first, 30, { sequence: 7 })
    await insertNotes(sql, second, 26, { sequence: 5 })
    // Deleted notes reach no page, so they neither count nor move.
    await insertNotes(sql, quiet, 26, { sequence: 5 })
    await sql`
      UPDATE notes SET deleted_at = now()
      WHERE id = (SELECT min(id::text)::uuid FROM notes WHERE group_id = ${quiet})
    `
    await sql`UPDATE groups SET next_change_sequence = 10 WHERE id IN (${first}, ${second})`
    const state = async () => ({
      notes: await sql`SELECT id, change_sequence, version, updated_at FROM notes ORDER BY id`,
      next: await Promise.all([first, second, quiet].map((id) => nextSequence(sql, id))),
    })
    const before = await state()

    const migration = [`2027_02_10_0055_split_shared_note_sequences.sql`]
    await applyMigrations(sql, migration)

    expect(await perSequence(sql, first)).toEqual([
      { sequence: 3, notes: 25 },
      { sequence: 10, notes: 25 },
      { sequence: 11, notes: 25 },
      { sequence: 12, notes: 25 },
      { sequence: 13, notes: 15 },
    ])
    expect(await perSequence(sql, second)).toEqual([
      { sequence: 10, notes: 25 },
      { sequence: 11, notes: 1 },
    ])
    expect(await perSequence(sql, quiet)).toEqual([{ sequence: 5, notes: 25 }])
    const after = await state()
    expect(after.next).toEqual([14, 12, 6])
    const unstamped = (rows: readonly postgres.Row[]) =>
      rows.map(({ id, version, updatedAt }) => ({ id, version, updatedAt }))
    expect(unstamped(after.notes)).toEqual(unstamped(before.notes))

    await applyMigrations(sql, migration)
    expect(await state()).toEqual(after)

    await sql`INSERT INTO group_members (group_id, user_id, role) VALUES (${first}, ${owner}, 4)`
    await tags.create({ groupId: first, id: uuidV7(), name: `Later`, color: `#dc2626` }, owner)
    expect(await nextSequence(sql, first)).toBe(15)
  })
})
