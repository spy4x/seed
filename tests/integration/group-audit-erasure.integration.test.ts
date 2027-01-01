/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { GroupRole } from "@domain/groups"
import { hardDeleteAccount, HardDeleteOutcome } from "@server/auth/account-deletion.ts"
import { deleteGuest } from "@server/auth/guests.ts"
import { purgeDeletedGroups } from "@server/groups/purge-deleted-groups.ts"
import { PostgresGroupDataMover } from "@server/groups/postgres-group-data-mover.ts"
import { noteMovable } from "@server/notes/note-movable.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { insertUser, team, withSchema } from "./group-team.ts"
import { applyMigrations } from "./migrations.ts"

for (const kind of ["note.moved_out", "group.data_moved_out"]) {
  Deno.test(`${kind} keeps no private destination in source history after owner deletion`, async () => {
    await withSchema(async (sql) => {
      // Exercise the writer independently of the safeguard for older API versions.
      await sql`DROP TRIGGER IF EXISTS omit_move_destination ON audit_events`
      const { repository, groupId, onlyHere } = await team(sql)
      const toGroupId = uuidV7()
      await repository.create({ id: toGroupId, name: "Private" }, onlyHere)
      const notes = new PostgresNoteRepository(sql)
      const id = uuidV7()
      await notes.create({ groupId, id, title: "Plan", body: "" }, onlyHere, null)
      const move = { fromGroupId: groupId, toGroupId }
      if (kind === "note.moved_out") {
        await notes.move({ ...move, noteIds: [id] }, onlyHere, null)
      } else {
        await new PostgresGroupDataMover(sql, [noteMovable]).moveAll(move, onlyHere, {
          maxNotes: null,
        })
      }
      const deletion = uuidV7()
      await sql`UPDATE users SET deleted_at = now() WHERE id = ${onlyHere}`
      await sql`INSERT INTO account_deletions (id, user_id, delete_after)
        VALUES (${deletion}, ${onlyHere}, now() - interval '1 second')`
      expect(await hardDeleteAccount(sql, deletion)).toBe(HardDeleteOutcome.Deleted)
      expect(await sql`SELECT id FROM groups WHERE id = ${toGroupId}`).toHaveLength(0)
      const rows = await sql`SELECT details FROM audit_events
        WHERE group_id = ${groupId} AND event_kind = ${kind}`
      expect(rows.map((row) => row.details)).toEqual([
        kind === "note.moved_out" ? { count: 1 } : { count: 1, notes: 1 },
      ])
    })
  })
}

Deno.test("move cleanup removes only destination names and covers older writers", async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    await sql`DROP TRIGGER IF EXISTS omit_move_destination ON audit_events`
    const write = () =>
      sql`INSERT INTO audit_events (group_id, event_kind, details) VALUES
      (${groupId}, 'note.moved_out', '{"groupName":"Private","count":2}'),
      (${groupId}, 'group.data_moved_out', '{"groupName":"Home","count":3,"notes":2,"tags":1}'),
      (${groupId}, 'note.moved_out', '{"count":4}'),
      (${groupId}, 'note.created', '{"title":"Plan","groupName":"Other"}')`
    await write()
    const migration = "2027_02_10_0010_move_destinations.sql"
    await applyMigrations(sql, [migration, migration])
    await write()
    const rows = await sql`SELECT details FROM audit_events
      WHERE group_id = ${groupId} AND event_kind <> 'group.created' ORDER BY id`
    const expected = [
      { count: 2 },
      { count: 3, notes: 2, tags: 1 },
      { count: 4 },
      { title: "Plan", groupName: "Other" },
    ]
    expect(rows.map((row) => row.details)).toEqual([...expected, ...expected])
  })
})

Deno.test(`account deletion clears private audit details except in the group handed over until purge`, async () => {
  await withSchema(async (sql) => {
    const owner = await insertUser(sql)
    const heir = await insertUser(sql)
    const solo = uuidV7()
    const shared = uuidV7()
    await sql`INSERT INTO groups (id, name, owner_user_id, deleted_at) VALUES
      (${solo}, 'Solo', ${owner}, NULL), (${shared}, 'Team', ${owner}, now())`
    await sql`INSERT INTO group_members (group_id, user_id, role) VALUES
      (${shared}, ${owner}, ${GroupRole.OWNER}), (${shared}, ${heir}, ${GroupRole.ADMIN})`
    await sql`INSERT INTO audit_events (group_id, event_kind, details) VALUES
      (${solo}, 'group.renamed', '{"from":"Home","to":"Solo"}'),
      (${solo}, 'note.created', '{"title":"Trip"}'),
      (${solo}, 'tag.created', '{"name":"Family"}'),
      (${solo}, 'note.attachment.added', '{"name":"visa.pdf","title":"Trip"}'),
      (${solo}, 'operator.file_opened', '{"name":"visa.pdf","operator":1}'),
      (${solo}, 'group.member_removed', '{"role":1,"operator":1}'),
      (${solo}, 'note.attachment.removed', '{"name":"visa.pdf","title":"Trip","operator":1}'),
      (${solo}, 'group.deleted', '{}'),
      (${shared}, 'note.created', '{"title":"Keep"}')`
    const deletion = uuidV7()
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${owner}`
    await sql`INSERT INTO account_deletions (id, user_id, delete_after)
      VALUES (${deletion}, ${owner}, now() - interval '1 second')`
    expect(await hardDeleteAccount(sql, deletion)).toBe(HardDeleteOutcome.Deleted)
    const cleared = await sql`SELECT details FROM audit_events WHERE group_id IS NULL ORDER BY id`
    expect(cleared.map((row) => row.details)).toEqual([
      {},
      {},
      {},
      {},
      { operator: 1 },
      { role: 1, operator: 1 },
      { operator: 1 },
      {},
    ])
    expect((await purgeDeletedGroups(sql)).removed).toBe(0)
    const note = () =>
      sql`SELECT group_id, details FROM audit_events
      WHERE event_kind = 'note.created' ORDER BY id DESC LIMIT 1`
    expect([...(await note())]).toEqual([{ groupId: shared, details: { title: "Keep" } }])
    await sql`UPDATE groups SET deleted_at = now() - interval '60 days' WHERE id = ${shared}`
    expect((await purgeDeletedGroups(sql)).removed).toBe(1)
    expect([...(await note())]).toEqual([{ groupId: null, details: {} }])
    expect((await purgeDeletedGroups(sql)).removed).toBe(0)
  })
})

Deno.test(`guest audit details disappear only when the deletion commits`, async () => {
  await withSchema(async (sql) => {
    const guest = await insertUser(sql)
    const group = uuidV7()
    await sql`UPDATE users SET guest_since = now() WHERE id = ${guest}`
    await sql`INSERT INTO groups (id, name, owner_user_id) VALUES (${group}, 'Home', ${guest})`
    await sql`INSERT INTO audit_events (group_id, event_kind, details)
      VALUES (${group}, 'note.created', '{"title":"Draft"}')`
    await expect(sql.begin(async (tx) => {
      expect(await deleteGuest(tx, guest)).toBe(true)
      throw new Error("cancel deletion")
    })).rejects.toThrow("cancel deletion")
    const events = () => sql`SELECT group_id, details FROM audit_events`
    expect([...(await events())]).toEqual([{ groupId: group, details: { title: "Draft" } }])
    expect(await sql.begin((tx) => deleteGuest(tx, guest))).toBe(true)
    expect([...(await events())]).toEqual([{ groupId: null, details: {} }])
  })
})

Deno.test(`purge clears a last audit write committed while the delete waits`, async () => {
  await withSchema(async (sql) => {
    const group = uuidV7()
    const owner = await insertUser(sql)
    await sql`INSERT INTO groups (id, name, owner_user_id, deleted_at)
      VALUES (${group}, 'Home', ${owner}, now() - interval '60 days')`
    let purge: Promise<unknown> | undefined
    let failure: unknown
    try {
      await sql.begin(async (tx) => {
        await tx`INSERT INTO audit_events (group_id, event_kind, details)
          VALUES (${group}, 'note.created', '{"title":"Last"}')`
        purge = purgeDeletedGroups(sql).catch((error) => failure = error)
        const deadline = Date.now() + 15000
        while (Date.now() < deadline) {
          if (failure) throw failure
          const [waiting] = await tx`SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`
          if (waiting) return
          await tx`SELECT pg_stat_clear_snapshot(), pg_sleep(0.05)`
        }
        throw new Error("Purge did not wait for the audit writer")
      })
    } finally {
      await purge
    }
    if (failure) throw failure
    const rows = await sql`SELECT group_id, details FROM audit_events`
    expect([...rows]).toEqual([{ groupId: null, details: {} }])
  })
})

Deno.test(`earlier deletions lose private details but live groups and unrelated logs keep theirs`, async () => {
  await withSchema(async (sql) => {
    const group = uuidV7()
    const owner = await insertUser(sql)
    await sql`INSERT INTO groups (id, name, owner_user_id) VALUES (${group}, 'Home', ${owner})`
    await sql`INSERT INTO audit_events (group_id, event_kind, details) VALUES
      (NULL, 'group.renamed', '{"from":"Family"}'),
      (NULL, 'note.created', '{"title":"Plan"}'),
      (NULL, 'note.attachment.added', '{"name":"visa.pdf"}'),
      (NULL, 'tag.updated', '{"name":"Personal"}'),
      (NULL, 'operator.file_downloaded', '{"operator":1,"name":"visa.pdf"}'),
      (NULL, 'note.attachment.removed', '{"operator":1,"name":"visa.pdf","title":"Plan"}'),
      (NULL, 'group.member_removed', '{"operator":1,"role":1}'),
      (NULL, 'operator.other', '{"name":"Other"}'),
      (NULL, 'catalog.updated', '{"name":"Catalog"}'),
      (NULL, 'product.created', '{"name":"Product"}'),
      (${group}, 'note.created', '{"title":"Live"}')`

    const migration = "2027_02_08_0002_group_audit_erasure.sql"
    await applyMigrations(sql, [migration, migration])
    const rows = await sql`SELECT details FROM audit_events ORDER BY id`
    expect(rows.map((row) => row.details)).toEqual([
      {},
      {},
      {},
      {},
      { operator: 1 },
      { operator: 1 },
      { operator: 1, role: 1 },
      { name: "Other" },
      { name: "Catalog" },
      { name: "Product" },
      { title: "Live" },
    ])
  })
})
