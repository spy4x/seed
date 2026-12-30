/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { Hono } from "hono"
import { QueryBus } from "@spy4x/platform/cqrs"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { type ChangesAnswer, changesAnswerSchema } from "@spy4x/realtime/changes"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { type Actor, UserMFAStatus } from "@domain/identity"
import { GroupChangesQuery, GroupError, type GroupRepository } from "@domain/groups"
import type { Note } from "@domain/notes"
import type { Tag } from "@domain/tags"
import { GroupRole } from "@domain/groups"
import {
  hardDeleteAccount,
  HardDeleteOutcome,
  recordAccountDeletion,
} from "@server/auth/account-deletion.ts"
import { createGuestIdentity, deleteGuest, moveGuestGroups } from "@server/auth/guests.ts"
import { purgeChangeTombstones, readGroupChanges } from "@server/groups/group-changes.ts"
import { PostgresGroupDataMover } from "@server/groups/postgres-group-data-mover.ts"
import { noteMovable } from "@server/notes/note-movable.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { PostgresTagRepository } from "@server/tags/postgres-tag-repository.ts"
import { tagMovable } from "@server/tags/tag-movable.ts"
import { AppDbBase, CHANGES_AGGREGATES } from "../../apps/api/services/db-base.ts"
import { NOTES_OFF } from "@server/notes/setup.ts"
import { createSessionGate } from "../../apps/api/cqrs/session-gate.ts"
import { createGroupChangesHandler } from "../../apps/api/features/groups/handlers.ts"
import {
  createGroupOperations,
  type GroupOperationDependencies,
} from "../../apps/api/features/groups/operations.ts"
import { createGroupsRoute, type GroupsRouteDependencies } from "../../apps/api/routes/groups.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { buildAuthData } from "../../apps/api/_testing/fake-auth.ts"
import { insertUser, runBlockedOnLock, team, withSchema } from "./group-team.ts"

/**
 * The changes pull of a group (`GET /api/groups/:groupId/changes`, socket `group.changes`) against
 * a real Postgres: what a page holds, where it ends, when a cursor is too old, and that only a
 * member is answered. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME`
 * (`test:integration:throwaway`); it fails when they are missing rather than skipping.
 */

function actor(userId: number): Actor {
  return {
    userId,
    userMfa: UserMFAStatus.NOT_CONFIGURED,
    sessionSecondFactor: SecondFactorStatus.NotRequired,
  }
}

function changesOf(sql: postgres.Sql, groups: GroupRepository) {
  const queries = new QueryBus()
  queries.use(createSessionGate([]))
  queries.register(
    GroupChangesQuery,
    createGroupChangesHandler(groups, new AppDbBase({ sql }).groupChanges),
  )
  const changes = (query: GroupChangesQuery) => queries.execute(query)
  const operations = createGroupOperations({ changes } as unknown as GroupOperationDependencies)
  const call = async (userId: number, payload: unknown): Promise<unknown> =>
    await operations["group.changes"].handle(
      { actor: actor(userId), payload, requestId: "req" } as never,
    )
  const rest = (userId: number, path: string) => {
    const app = new Hono<APIContext>()
    app.use("*", async (c, next) => {
      c.set("requestId", "req-changes")
      c.set("auth", buildAuthData({ user: { id: userId }, session: { userId } }))
      await next()
    })
    app.route(
      "/groups",
      createGroupsRoute(
        { changes, passwordLimit: (_c, next) => next() } as GroupsRouteDependencies,
      ),
    )
    return app.request(`/groups${path}`)
  }
  return { call, rest }
}

/** The answer as a page, checked against the wire shape the device checks it with. */
function page(answer: unknown) {
  const checked = changesAnswerSchema.assert(answer)
  if (checked.status !== "changes") throw new Error(`Expected a page, got ${checked.status}`)
  return checked
}

function ids(rows: unknown[] | undefined): string[] {
  return (rows ?? []).map((row) => (row as { id: string }).id).sort()
}

async function current(sql: postgres.Sql, groupId: string): Promise<number> {
  return Number(
    (await sql<{ current: string }[]>`
      SELECT (next_change_sequence - 1)::text AS current FROM groups WHERE id = ${groupId}
    `)[0].current,
  )
}

async function refusal(promise: Promise<unknown>): Promise<unknown> {
  return await promise.then(() => null, (error) => error)
}

Deno.test("group changes against Postgres", async (t) => {
  await withSchema(async (sql) => {
    const { repository: groups, groupId, owner, editor, viewer, stranger } = await team(sql)
    const notes = new PostgresNoteRepository(sql)
    const tags = new PostgresTagRepository(sql)
    const { call, rest } = changesOf(sql, groups)
    const other = (await groups.create({ id: uuidV7(), name: "Other" }, owner)).group.id
    const create = async (group: string, title: string, tagIds: string[] = []): Promise<Note> =>
      (await notes.create(
        { groupId: group, id: uuidV7(), title, body: `${title} body`, tagIds },
        owner,
        null,
      )).note
    const red = (await tags.create({ groupId, id: uuidV7(), name: "Red", color: "#dc2626" }, owner))
      .tag
    const kept = await create(groupId, "Kept", [red.id])
    const edited = await create(groupId, "Edited")
    const deleted = await create(groupId, "Secret plans")
    const moved = await create(groupId, "Moved")
    const elsewhere = await create(other, "In another group")
    const cursor = await current(sql, groupId)

    await t.step("from 0 a member gets every live row of the group and no tombstones", async () => {
      const answer = page(await call(viewer, { groupId, after: 0 }))
      expect(ids(answer.upserts.notes)).toEqual(ids([kept, edited, deleted, moved]))
      expect(ids(answer.upserts.tags)).toEqual([red.id])
      expect(answer.tombstones).toEqual([])
      expect(answer).toMatchObject({ after: 0, through: cursor, current: cursor, more: false })
      expect(JSON.stringify(answer)).not.toContain(elsewhere.id)
    })

    const blue =
      (await tags.create({ groupId, id: uuidV7(), name: "Blue", color: "#2563eb" }, owner))
        .tag
    await notes.update(
      { groupId, id: edited.id, title: "Edited again", body: "", expectedVersion: edited.version },
      owner,
    )
    await notes.delete({ groupId, id: deleted.id, expectedVersion: deleted.version }, owner)
    await notes.move({ fromGroupId: groupId, toGroupId: other, noteIds: [moved.id] }, owner, null)
    await tags.delete({ groupId, id: red.id, expectedVersion: red.version }, owner)

    await t.step(
      "after a cursor the page holds the rows written since and a tombstone for each row gone",
      async () => {
        const answer = page(await call(viewer, { groupId, after: cursor }))
        expect(ids(answer.upserts.notes)).toEqual([edited.id])
        expect(ids(answer.upserts.tags)).toEqual([blue.id])
        expect(answer.tombstones).toEqual([
          { kind: "notes", id: deleted.id },
          { kind: "notes", id: moved.id },
          { kind: "tags", id: red.id },
        ])
        expect(answer).toMatchObject({ after: cursor, more: false })
        expect(answer.through).toBe(await current(sql, groupId))
      },
    )

    await t.step("a full read shows a note without the id of a deleted tag", async () => {
      const answer = page(await call(viewer, { groupId, after: 0 }))
      const note = (answer.upserts.notes as Note[]).find((row) => row.id === kept.id)
      expect(note?.tagIds).toEqual([])
    })

    await t.step("a deleted note's title and body never reach the page", async () => {
      const answer = await call(viewer, { groupId, after: cursor })
      expect(JSON.stringify(answer)).not.toContain("Secret plans")
    })

    await t.step("another group's tombstones never reach the page or move its end", async () => {
      // Each group counts its own sequences: fill another group up to the cursor, so the tombstone
      // of its last note lands at cursor + 1, inside the window of the team's page.
      const third = (await groups.create({ id: uuidV7(), name: "Third" }, owner)).group.id
      let foreign = await create(third, "Foreign")
      while (await current(sql, third) < cursor) foreign = await create(third, "Foreign")
      await notes.delete(
        { groupId: third, id: foreign.id, expectedVersion: foreign.version },
        owner,
      )
      expect(await current(sql, third)).toBe(cursor + 1)

      const answer = page(await call(viewer, { groupId, after: cursor }))
      expect(JSON.stringify(answer)).not.toContain(foreign.id)
      expect(answer.tombstones).toEqual([
        { kind: "notes", id: deleted.id },
        { kind: "notes", id: moved.id },
        { kind: "tags", id: red.id },
      ])
      // The page's end counts the team's own changes only: the new tag and the edit.
      const first = page(await readGroupChanges(sql, CHANGES_AGGREGATES, groupId, cursor, 2))
      expect(first.through).toBe(cursor + 2)
    })

    await t.step(
      "with the notes off a page holds the tags and their tombstones, and no note or tombstone of one",
      async () => {
        const off = new AppDbBase({ sql, notes: NOTES_OFF }).groupChanges
        const fromZero = page(await off.read(groupId, 0))
        expect(Object.keys(fromZero.upserts)).toEqual(["tags"])
        expect(ids(fromZero.upserts.tags)).toEqual([blue.id])
        expect(fromZero.tombstones).toEqual([])
        expect(fromZero.through).toBe(await current(sql, groupId))

        const afterCursor = page(await off.read(groupId, cursor))
        expect(Object.keys(afterCursor.upserts)).toEqual(["tags"])
        expect(ids(afterCursor.upserts.tags)).toEqual([blue.id])
        expect(afterCursor.tombstones).toEqual([{ kind: "tags", id: red.id }])
        expect(afterCursor.through).toBe(await current(sql, groupId))
      },
    )

    await t.step("the group a note moved into gets it as a row, not a tombstone", async () => {
      const answer = page(await call(owner, { groupId: other, after: 0 }))
      expect(ids(answer.upserts.notes)).toEqual(ids([elsewhere, moved]))
    })

    await t.step(
      "a note restored after its delete comes as a row, without its tombstone",
      async () => {
        await notes.restore({ groupId, id: deleted.id }, owner, null)
        const answer = page(await call(viewer, { groupId, after: cursor }))
        expect(ids(answer.upserts.notes)).toEqual(ids([edited, deleted]))
        expect(answer.tombstones).not.toContainEqual({ kind: "notes", id: deleted.id })
      },
    )

    await t.step("a page ends at the limit and never splits one sequence", async () => {
      const first = page(await readGroupChanges(sql, CHANGES_AGGREGATES, groupId, cursor, 2))
      expect(first.more).toBe(true)
      // The two changes after the cursor are the new tag and the edit, one sequence each.
      expect(first.through).toBe(cursor + 2)
      expect(first.through).toBeLessThan(first.current)
      const rows = first.tombstones.length + ids(first.upserts.notes).length +
        ids(first.upserts.tags).length
      expect(rows).toBeLessThanOrEqual(2)
      let after = first.through
      const seen = [...first.tombstones.map((gone) => gone.id), ...ids(first.upserts.notes)]
      for (let pages = 0; pages < 10 && after < first.current; pages++) {
        const next = page(await readGroupChanges(sql, CHANGES_AGGREGATES, groupId, after, 2))
        expect(next.through).toBeGreaterThan(after)
        seen.push(...next.tombstones.map((gone) => gone.id), ...ids(next.upserts.notes))
        after = next.through
      }
      expect(after).toBe(first.current)
      expect(seen).toContain(edited.id)
      expect(seen).toContain(moved.id)
    })

    await t.step("a page ends where the parts together reach the limit", async () => {
      const mixed = (await groups.create({ id: uuidV7(), name: "Mixed" }, owner)).group.id
      const old = await create(mixed, "Old")
      const start = await current(sql, mixed)
      // One part alone holds more than the limit (3): the boundary is its fourth sequence.
      const sequences: number[] = []
      for (const title of ["A", "B", "C", "D"]) {
        await create(mixed, title)
        sequences.push(await current(sql, mixed))
      }
      await tags.create({ groupId: mixed, id: uuidV7(), name: "T1", color: "#dc2626" }, owner)
      const alone = page(await readGroupChanges(sql, CHANGES_AGGREGATES, mixed, start, 3))
      expect(alone.through).toBe(sequences[2])
      expect(alone.more).toBe(true)
      // Notes, tags and a tombstone interleaved, no part holding four: the fourth change overall.
      const from = await current(sql, mixed)
      await tags.create({ groupId: mixed, id: uuidV7(), name: "T2", color: "#dc2626" }, owner)
      await create(mixed, "E")
      const third = await current(sql, mixed)
      await notes.delete({ groupId: mixed, id: old.id, expectedVersion: old.version }, owner)
      await tags.create({ groupId: mixed, id: uuidV7(), name: "T3", color: "#dc2626" }, owner)
      const combined = page(await readGroupChanges(sql, CHANGES_AGGREGATES, mixed, from, 3))
      expect(combined.through).toBe(third + 1)
      expect(combined.tombstones).toEqual([{ kind: "notes", id: old.id }])
      expect(combined.more).toBe(true)
      // Fewer changes than the limit plus one: the last page.
      const last = page(await readGroupChanges(sql, CHANGES_AGGREGATES, mixed, third, 3))
      expect(last.more).toBe(false)
      expect(last.through).toBe(last.current)
    })

    await t.step("a cursor ahead of the group's sequence is too old", async () => {
      const now = await current(sql, groupId)
      expect(await call(viewer, { groupId, after: now + 1 })).toEqual({
        status: "too-old",
        current: now,
      })
    })

    await t.step("moving all data out makes every older cursor of the source too old", async () => {
      const target = (await groups.create({ id: uuidV7(), name: "Target" }, owner)).group.id
      await new PostgresGroupDataMover(sql, [tagMovable, noteMovable]).moveAll(
        { fromGroupId: groupId, toGroupId: target },
        owner,
        {},
      )
      const now = await current(sql, groupId)
      expect(await call(viewer, { groupId, after: cursor })).toEqual({
        status: "too-old",
        current: now,
      })
      expect(page(await call(viewer, { groupId, after: now })).upserts.notes).toEqual([])
      expect(page(await call(viewer, { groupId, after: 0 })).upserts.notes).toEqual([])
    })

    await t.step("forgetting old tombstones makes the cursors before them too old", async () => {
      const before = await current(sql, other)
      const gone = await create(other, "Gone")
      await notes.delete({ groupId: other, id: gone.id, expectedVersion: gone.version }, owner)
      expect(page(await call(owner, { groupId: other, after: before })).tombstones).toEqual([
        { kind: "notes", id: gone.id },
      ])
      expect(await purgeChangeTombstones(sql, new Date())).toBe(0)
      const later = new Date(Date.now() + 91 * 24 * 60 * 60 * 1000)
      expect(await purgeChangeTombstones(sql, later)).toBeGreaterThanOrEqual(1)
      expect(await call(owner, { groupId: other, after: before })).toMatchObject({
        status: "too-old",
      })
      const now = await current(sql, other)
      expect(page(await call(owner, { groupId: other, after: now })).tombstones).toEqual([])
    })

    await t.step("a person who is not a member is told the group does not exist", async () => {
      const error = await refusal(call(stranger, { groupId, after: 0 }))
      expect(error).toBeInstanceOf(GroupError)
      expect((error as GroupError).code).toBe("GROUP_NOT_FOUND")
      const response = await rest(stranger, `/${groupId}/changes?after=0`)
      expect(response.status).toBe(404)
      expect(await response.text()).not.toContain("Kept")
    })

    await t.step(
      "a removed member and a guest outside the group are told the group does not exist",
      async () => {
        expect(await groups.removeMember(groupId, editor, owner)).toBe(true)
        const guest = await sql.begin(async (tx) => {
          const { userId } = await createGuestIdentity(tx)
          await tx`INSERT INTO users (id, guest_since) VALUES (${userId}, now())`
          return userId
        })
        await groups.ensureFirst({ id: uuidV7(), name: "Guest home" }, guest)
        for (const person of [editor, guest]) {
          for (const after of [0, cursor]) {
            const error = await refusal(call(person, { groupId, after }))
            expect(error).toBeInstanceOf(GroupError)
            expect((error as GroupError).code).toBe("GROUP_NOT_FOUND")
            const response = await rest(person, `/${groupId}/changes?after=${after}`)
            expect(response.status).toBe(404)
            expect(await response.text()).not.toContain("Kept")
          }
        }
      },
    )

    await t.step("over REST a member gets the same page", async () => {
      const response = await rest(owner, `/${other}/changes?after=0`)
      expect(response.status).toBe(200)
      const answer: ChangesAnswer = page(await response.json())
      expect(ids(answer.status === "changes" ? answer.upserts.notes : [])).toContain(elsewhere.id)
    })

    await t.step("an after that is not a non-negative integer is a bad request", async () => {
      for (const after of ["-1", "1.5", "01", "1e3", "abc", ""]) {
        const response = await rest(owner, `/${other}/changes?after=${after}`)
        expect(response.status).toBe(400)
      }
      expect((await rest(owner, `/${other}/changes`)).status).toBe(400)
      for (const after of [-1, 1.5, "3", null, Number.MAX_SAFE_INTEGER + 1]) {
        const error = await refusal(call(owner, { groupId: other, after }))
        expect((error as GroupError).code).toBe("INVALID_REQUEST")
      }
      const extra = await refusal(call(owner, { groupId: other, after: 0, more: true }))
      expect((extra as GroupError).code).toBe("INVALID_REQUEST")
    })
  })
})

Deno.test("a full read finishes after a deletion expired before page one", async () => {
  await withSchema(async (sql) => {
    const { repository: groups, groupId, owner } = await team(sql)
    const { call, rest } = changesOf(sql, groups)
    const notes = Array.from({ length: 600 }, (_, i) => ({
      id: uuidV7(),
      group_id: groupId,
      title: String(i),
      body: "",
      change_sequence: i + 1,
    }))
    await sql`INSERT INTO notes ${sql(notes)}`
    await sql`UPDATE groups SET next_change_sequence = 701 WHERE id = ${groupId}`
    await sql`INSERT INTO group_change_tombstones (group_id, kind, entity_id, change_sequence)
      VALUES (${groupId}, 'notes', ${uuidV7()}, 700)`
    expect(await purgeChangeTombstones(sql, new Date(Date.now() + 91 * 86400000))).toBe(1)

    const first = page(await call(owner, { groupId, after: 0 }))
    expect(first).toMatchObject({ through: 500, current: 700, more: true })
    const after = first.through
    const fullReadSince = first.current
    expect(await call(owner, { groupId, after })).toEqual({ status: "too-old", current: 700 })
    const response = await rest(
      owner,
      `/${groupId}/changes?after=${after}&fullReadSince=${fullReadSince}`,
    )
    const last = page(await response.json())
    expect(last).toMatchObject({ through: 700, more: false })
    expect([...ids(first.upserts.notes), ...ids(last.upserts.notes)].sort()).toEqual(ids(notes))
    const socket = page(await call(owner, { groupId, after, fullReadSince }))
    expect(ids(socket.upserts.notes)).toEqual(ids(last.upserts.notes))
    expect(await call(owner, { groupId, after, fullReadSince: 701 })).toEqual({
      status: "too-old",
      current: 700,
    })

    await sql`UPDATE groups SET next_change_sequence = 702, changes_oldest_sequence = 701 WHERE id = ${groupId}`
    expect(await call(owner, { groupId, after, fullReadSince })).toEqual({
      status: "too-old",
      current: 701,
    })
  })
})

Deno.test("group changes window against Postgres", async (t) => {
  await withSchema(async (sql) => {
    const { repository: groups, groupId, owner } = await team(sql)
    const notes = new PostgresNoteRepository(sql)
    const tags = new PostgresTagRepository(sql)
    const empty = (await groups.create({ id: uuidV7(), name: "Empty" }, owner)).group.id
    const emptyTag = (await tags.create(
      { groupId: empty, id: uuidV7(), name: "Only", color: "#dc2626" },
      owner,
    )).tag
    // The tag is the oldest change, so a floor applied to tags would drop it.
    const red = (await tags.create({ groupId, id: uuidV7(), name: "Red", color: "#dc2626" }, owner))
      .tag
    const made: Note[] = []
    for (const title of ["one", "two", "three", "four", "five"]) {
      made.push(
        (await notes.create(
          { groupId, id: uuidV7(), title, body: title, tagIds: [] },
          owner,
          null,
        )).note,
      )
    }
    const [, , three, four, five] = made
    const read = async (after: number, limit?: number, window?: number) =>
      page(await readGroupChanges(sql, CHANGES_AGGREGATES, groupId, after, limit, window))
    const sequenceOf = async (id: string) =>
      Number(
        (await sql<{ sequence: string }[]>`
          SELECT change_sequence::text AS sequence FROM notes WHERE id = ${id}
        `)[0].sequence,
      )

    await t.step("without a window every live note comes", async () => {
      const answer = await read(0)
      expect(ids(answer.upserts.notes)).toEqual(ids(made))
    })

    await t.step("a window of at least the live notes brings every note", async () => {
      for (const window of [5, 6, 100_000]) {
        expect(ids((await read(0, undefined, window)).upserts.notes)).toEqual(ids(made))
      }
    })

    await t.step("a window of N from 0 brings the N newest notes and every tag", async () => {
      const answer = await read(0, undefined, 2)
      expect(ids(answer.upserts.notes)).toEqual(ids([four, five]))
      expect(ids(answer.upserts.tags)).toEqual([red.id])
      expect(answer.more).toBe(false)
      expect(answer.through).toBe(answer.current)
    })

    await t.step(
      "a windowed read in pages holds only windowed notes and ends at current",
      async () => {
        const seen: string[] = []
        let after = 0
        let pages = 0
        for (; pages < 10; pages++) {
          const next = await read(after, 1, 3)
          seen.push(...ids(next.upserts.notes))
          after = next.through
          if (!next.more) break
        }
        expect(seen.sort()).toEqual(ids([three, four, five]))
        expect(after).toBe(await current(sql, groupId))
        expect(pages).toBeGreaterThan(0)
      },
    )

    await t.step("an after above the floor reads as if there were no window", async () => {
      const after = await sequenceOf(four.id)
      expect(await read(after, undefined, 2)).toEqual(await read(after))
      expect(ids((await read(after, undefined, 2)).upserts.notes)).toEqual([five.id])
    })

    await t.step("a group with no notes brings its tags", async () => {
      const answer = page(await readGroupChanges(sql, CHANGES_AGGREGATES, empty, 0, undefined, 3))
      expect(ids(answer.upserts.notes)).toEqual([])
      expect(ids(answer.upserts.tags)).toEqual([emptyTag.id])
    })

    await t.step("with the notes off the window is ignored", async () => {
      const off = new AppDbBase({ sql, notes: NOTES_OFF }).groupChanges
      const answer = page(await off.read(groupId, 0, 2))
      expect(Object.keys(answer.upserts)).toEqual(["tags"])
      expect(ids(answer.upserts.tags)).toEqual([red.id])
    })

    await t.step("a deleted note does not count toward the window", async () => {
      await notes.delete({ groupId, id: five.id, expectedVersion: five.version }, owner)
      const answer = await read(0, undefined, 2)
      expect(ids(answer.upserts.notes)).toEqual(ids([three, four]))
    })
  })
})

/** Each row of a page as `[id, creator, last editor, version, updatedAt]`, in id order. */
function authors(rows: unknown[] | undefined): unknown[][] {
  return ((rows ?? []) as (Note | Tag)[])
    .map((row) => [row.id, row.createdByUserId, row.updatedByUserId, row.version, row.updatedAt])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
}

/** Writes notes and tags of a group, each as one user and, when `editor` is given, edited by them. */
function writers(sql: postgres.Sql) {
  const notes = new PostgresNoteRepository(sql)
  const tags = new PostgresTagRepository(sql)
  return {
    async note(groupId: string, creator: number, editor?: number): Promise<string> {
      const input = { groupId, id: uuidV7(), title: "Plan", body: "" }
      const { note } = await notes.create(input, creator, null)
      if (editor) await notes.update({ ...input, expectedVersion: note.version }, editor)
      return note.id
    },
    async tag(groupId: string, creator: number, editor?: number): Promise<string> {
      const input = { groupId, id: uuidV7(), name: uuidV7().slice(-12), color: "#dc2626" as const }
      const { tag } = await tags.create(input, creator)
      if (editor) await tags.update({ ...input, expectedVersion: tag.version }, editor)
      return tag.id
    },
  }
}

/** A group of `owner` that `members` may write in. */
async function groupOf(
  sql: postgres.Sql,
  groups: GroupRepository,
  owner: number,
  members: number[] = [],
): Promise<string> {
  const id = (await groups.create({ id: uuidV7(), name: "Shared" }, owner)).group.id
  for (const member of members) {
    await sql`
      INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
      VALUES (${id}, ${member}, ${GroupRole.ADMIN}, ${owner})
    `
  }
  return id
}

Deno.test("a guest merge sends the new author of each note and tag to devices", async () => {
  await withSchema(async (sql) => {
    const { repository: groups, owner: member } = await team(sql)
    const guest = await insertUser(sql)
    const account = await insertUser(sql)
    const write = writers(sql)
    const groupId = await groupOf(sql, groups, guest, [member])
    const bothNote = await write.note(groupId, guest)
    const createdNote = await write.note(groupId, guest, member)
    const editedNote = await write.note(groupId, member, guest)
    await write.note(groupId, member)
    const bothTag = await write.tag(groupId, guest)
    const createdTag = await write.tag(groupId, guest, member)
    const editedTag = await write.tag(groupId, member, guest)
    await write.tag(groupId, member)
    const cursor = await current(sql, groupId)

    await sql.begin((tx) => moveGuestGroups(tx, guest, account))

    const answer = page(await readGroupChanges(sql, CHANGES_AGGREGATES, groupId, cursor))
    const pulled = (rows: unknown[] | undefined) => authors(rows).map((row) => row.slice(0, 3))
    expect(pulled(answer.upserts.notes)).toEqual([
      [bothNote, account, account],
      [createdNote, account, member],
      [editedNote, member, account],
    ])
    expect(pulled(answer.upserts.tags)).toEqual([
      [bothTag, account, account],
      [createdTag, account, member],
      [editedTag, member, account],
    ])
  })
})

Deno.test("an account deletion sends the emptied authors to devices", async (t) => {
  await withSchema(async (sql) => {
    const { repository: groups, owner } = await team(sql)
    const person = await insertUser(sql)
    const write = writers(sql)
    const first = await groupOf(sql, groups, owner, [person])
    const second = await groupOf(sql, groups, owner, [person])
    const untouched = await groupOf(sql, groups, owner, [person])
    // Their own binned group, which the deletion hands to its other admin.
    const binned = await groupOf(sql, groups, person, [owner])

    const bothNote = await write.note(first, person)
    const createdNote = await write.note(first, person, owner)
    const editedNote = await write.note(first, owner, person)
    await write.note(first, owner)
    const bothTag = await write.tag(first, person)
    const createdTag = await write.tag(first, person, owner)
    const editedTag = await write.tag(first, owner, person)
    await write.tag(first, owner)
    const secondNote = await write.note(second, person)
    await write.note(untouched, owner)
    const binnedNote = await write.note(binned, person)
    const all = [first, second, untouched, binned]
    const sequences = () => Promise.all(all.map((id) => current(sql, id)))
    const pull = async (groupId: string, after: number) =>
      page(await readGroupChanges(sql, CHANGES_AGGREGATES, groupId, after))
    const before = await sequences()
    /** The page's rows as they were before the deletion, their authors replaced. */
    const expected = new Map<string, unknown[][]>()
    for (const groupId of [first, second, binned]) {
      const { upserts } = await pull(groupId, 0)
      for (const row of [...authors(upserts.notes), ...authors(upserts.tags)]) {
        const emptied = (id: unknown) => id === person ? null : id
        expected.set(row[0] as string, [[row[0], emptied(row[1]), emptied(row[2]), row[3], row[4]]])
      }
    }
    await sql`UPDATE groups SET deleted_at = now() WHERE id = ${binned}`
    const rowsOf = (...rowIds: string[]) => rowIds.flatMap((id) => expected.get(id)!)

    const blocker = await groupOf(sql, groups, person, [owner])
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${person}`
    const request = await sql.begin((tx) => recordAccountDeletion(tx, person))

    await t.step("a deletion that is not due or is blocked stamps nothing", async () => {
      expect(await hardDeleteAccount(sql, request.id)).toBe(HardDeleteOutcome.NothingDue)
      await sql`UPDATE account_deletions SET delete_after = now() - INTERVAL '1 second'`
      expect(await hardDeleteAccount(sql, request.id)).toBe(HardDeleteOutcome.Blocked)
      expect(await sequences()).toEqual(before)
    })

    await sql`DELETE FROM groups WHERE id = ${blocker}`
    expect(await hardDeleteAccount(sql, request.id)).toBe(HardDeleteOutcome.Deleted)

    await t.step("each group's next pull holds exactly the person's rows", async () => {
      const one = await pull(first, before[0])
      expect(authors(one.upserts.notes)).toEqual(rowsOf(bothNote, createdNote, editedNote))
      expect(authors(one.upserts.tags)).toEqual(rowsOf(bothTag, createdTag, editedTag))
      const two = await pull(second, before[1])
      expect(authors(two.upserts.notes)).toEqual(rowsOf(secondNote))
      expect(two.upserts.tags).toEqual([])
      // A binned group answers no pull: its new owner restores it first.
      await sql`UPDATE groups SET deleted_at = NULL WHERE id = ${binned}`
      const handed = await pull(binned, before[3])
      expect(authors(handed.upserts.notes)).toEqual(rowsOf(binnedNote))
    })

    await t.step("one sequence per group, none for a group without their rows", async () => {
      // The handover of the binned group is a change of its own.
      expect(await sequences()).toEqual([before[0] + 1, before[1] + 1, before[2], before[3] + 2])
    })

    await t.step("running the deletion again changes nothing", async () => {
      const after = await sequences()
      expect(await hardDeleteAccount(sql, request.id)).toBe(HardDeleteOutcome.NothingDue)
      expect(await sequences()).toEqual(after)
    })
  })
})

Deno.test("a guest's deletion sends the emptied authors to devices", async (t) => {
  await withSchema(async (sql) => {
    const { repository: groups, owner } = await team(sql)
    const write = writers(sql)
    const insertGuest = async () => {
      const id = await insertUser(sql)
      await sql`UPDATE users SET guest_since = now() WHERE id = ${id}`
      return id
    }
    const pull = async (groupId: string, after: number) =>
      page(await readGroupChanges(sql, CHANGES_AGGREGATES, groupId, after))

    await t.step("the other group's next pull holds exactly the guest's rows", async () => {
      const guest = await insertGuest()
      const shared = await groupOf(sql, groups, owner, [guest])
      const untouched = await groupOf(sql, groups, owner, [guest])
      const own = await groupOf(sql, groups, guest)
      const note = await write.note(shared, guest)
      const edited = await write.note(shared, owner, guest)
      await write.note(shared, owner)
      const tag = await write.tag(shared, guest)
      await write.note(untouched, owner)
      await write.note(own, guest)
      const { upserts } = await pull(shared, 0)
      const emptied = (id: unknown) => id === guest ? null : id
      const expected = (rows: unknown[] | undefined, ...rowIds: string[]) =>
        authors(rows).filter((row) => rowIds.includes(row[0] as string))
          .map((row) => [row[0], emptied(row[1]), emptied(row[2]), row[3], row[4]])
      const before = [await current(sql, shared), await current(sql, untouched)]

      expect(await sql.begin((tx) => deleteGuest(tx, guest))).toBe(true)

      const next = await pull(shared, before[0])
      expect(authors(next.upserts.notes)).toEqual(expected(upserts.notes, note, edited))
      expect(authors(next.upserts.tags)).toEqual(expected(upserts.tags, tag))
      expect([await current(sql, shared), await current(sql, untouched)])
        .toEqual([before[0] + 1, before[1]])
    })

    for (const present of [false, true]) {
      await t.step(
        `a move updates joined authors when the account is ${present ? "in" : "outside"} the group`,
        async () => {
          const guest = await insertGuest()
          const account = await insertUser(sql)
          const shared = await groupOf(sql, groups, owner, present ? [guest, account] : [guest])
          const note = await write.note(shared, guest)
          const tag = await write.tag(shared, guest)
          const edited = await write.tag(shared, owner, guest)
          const before = await current(sql, shared)

          await sql.begin(async (tx) => {
            await moveGuestGroups(tx, guest, account)
            expect(await deleteGuest(tx, guest)).toBe(true)
          })

          const { upserts } = await pull(shared, before)
          expect(authors(upserts.notes).map((row) => row.slice(0, 3))).toEqual([[
            note,
            account,
            account,
          ]])
          expect(authors(upserts.tags).map((row) => row.slice(0, 3))).toEqual([
            [tag, account, account],
            [edited, owner, account],
          ])
        },
      )
    }

    await t.step("a move leaves a removed guest's work anonymous and access revoked", async () => {
      const guest = await insertGuest()
      const account = await insertUser(sql)
      const shared = await groupOf(sql, groups, owner, [guest])
      const moved = await groupOf(sql, groups, guest)
      const note = await write.note(shared, guest)
      const movedNote = await write.note(moved, guest)
      const before = [await current(sql, shared), await current(sql, moved)]

      // The move sees the membership when it starts waiting. Removal wins the group lock.
      const results = await runBlockedOnLock(sql, shared, [
        () => groups.removeMember(shared, guest, owner),
        () =>
          sql.begin(async (tx) => {
            await moveGuestGroups(tx, guest, account)
            return await deleteGuest(tx, guest)
          }),
      ])
      expect(results).toEqual(Array(2).fill({ status: "fulfilled", value: true }))

      const pulled = async (groupId: string, after: number) =>
        authors((await pull(groupId, after)).upserts.notes).map((row) => row.slice(0, 3))
      expect(await pulled(shared, before[0])).toEqual([[note, null, null]])
      expect(await groups.getForMember(shared, account)).toBeNull()
      expect(await pulled(moved, before[1])).toEqual([[movedNote, account, account]])
      expect([await current(sql, shared), await current(sql, moved)])
        .toEqual([before[0] + 2, before[1] + 1])
    })

    await t.step("a guest whose group has another member stamps nothing", async () => {
      const guest = await insertGuest()
      const shared = await groupOf(sql, groups, owner, [guest])
      const own = await groupOf(sql, groups, guest, [owner])
      await write.note(shared, guest)
      await write.note(own, guest)
      const before = [await current(sql, shared), await current(sql, own)]

      expect(await sql.begin((tx) => deleteGuest(tx, guest))).toBe(false)

      expect([await current(sql, shared), await current(sql, own)]).toEqual(before)
    })
  })
})
