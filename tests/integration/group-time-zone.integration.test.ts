/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { recordFirstDevice } from "@server/auth/preferences.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { insertUser, team, withSchema } from "./group-team.ts"
import { applyMigrations } from "./migrations.ts"

/**
 * A group's time zone against a real Postgres built from schema.sql: a new group takes its
 * creator's zone, a zone change writes its own audit row, and the migration gives every existing
 * group its owner's zone. Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME"
 * (`test:integration:throwaway`); it fails when they are missing.
 */

const MIGRATION = "2026_12_14_0003_group_time_zone.sql"

async function prefer(
  sql: postgres.Sql,
  userId: number,
  saved: string | null,
  first: string | null,
): Promise<void> {
  const value = saved === null ? {} : { timeZone: saved }
  await sql`
    INSERT INTO user_preferences (user_id, value, first_time_zone)
    VALUES (${userId}, ${sql.json(value)}, ${first})
  `
}

async function zoneOf(sql: postgres.Sql, groupId: string): Promise<string | null> {
  return (await sql<{ timeZone: string | null }[]>`
    SELECT time_zone FROM groups WHERE id = ${groupId}
  `)[0].timeZone
}

Deno.test("time zone: a new group takes its creator's saved zone, then the first one, then UTC", async () => {
  await withSchema(async (sql) => {
    const repository = new PostgresGroupRepository(sql)
    const saved = await insertUser(sql)
    const firstOnly = await insertUser(sql)
    const unknownSaved = await insertUser(sql)
    const nothing = await insertUser(sql)
    await prefer(sql, saved, "Asia/Tokyo", "Europe/Berlin")
    await prefer(sql, firstOnly, null, "Europe/Berlin")
    await prefer(sql, unknownSaved, "Mars/Olympus", "America/New_York")

    const zones = []
    for (const user of [saved, firstOnly, unknownSaved, nothing]) {
      zones.push((await repository.create({ id: uuidV7(), name: "Home" }, user)).group.timeZone)
    }
    const picked = await repository.create(
      { id: uuidV7(), name: "Trip", timeZone: "Asia/Bangkok" },
      saved,
    )

    expect(zones).toEqual(["Asia/Tokyo", "Europe/Berlin", "America/New_York", "UTC"])
    expect(picked.group.timeZone).toBe("Asia/Bangkok")
    expect(await zoneOf(sql, picked.group.id)).toBe("Asia/Bangkok")
  })
})

Deno.test("time zone: a zone change writes its own activity row with both zones", async () => {
  await withSchema(async (sql) => {
    const repository = new PostgresGroupRepository(sql)
    const owner = await insertUser(sql)
    const { group } = await repository.create({ id: uuidV7(), name: "Home" }, owner)
    await repository.updateDetails(group.id, { timeZone: "Europe/Berlin" }, owner)
    await repository.updateDetails(group.id, { description: "Ours" }, owner)
    await repository.updateDetails(group.id, { description: "Ours" }, owner)
    await repository.updateDetails(group.id, { timeZone: "UTC", description: "" }, owner)

    const rows = await sql<{ eventKind: string; details: Record<string, unknown> }[]>`
      SELECT event_kind, details FROM audit_events
      WHERE group_id = ${group.id} AND event_kind LIKE 'group.%' AND event_kind <> 'group.created'
      ORDER BY id
    `
    expect(rows).toEqual([
      { eventKind: "group.time_zone_changed", details: { from: "UTC", to: "Europe/Berlin" } },
      { eventKind: "group.details_updated", details: {} },
      { eventKind: "group.details_updated", details: {} },
      { eventKind: "group.details_updated", details: {} },
      { eventKind: "group.time_zone_changed", details: { from: "Europe/Berlin", to: "UTC" } },
    ])
    expect(await zoneOf(sql, group.id)).toBe("UTC")
  })
})

/** The zone changes in `groupId`'s activity, oldest first. */
async function zoneChanges(sql: postgres.Sql, groupId: string): Promise<unknown[]> {
  return (await sql<{ details: unknown }[]>`
    SELECT details FROM audit_events
    WHERE group_id = ${groupId} AND event_kind = 'group.time_zone_changed'
    ORDER BY id
  `).map((row) => row.details)
}

/** A person as sign-up leaves them: an account with its Personal group, and no zone yet. */
async function signUp(sql: postgres.Sql): Promise<{ userId: number; groupId: string }> {
  const userId = await insertUser(sql)
  const id = uuidV7()
  // Sign-up makes the group inside its own transaction, as `createFirst` needs.
  await sql.begin((transaction: postgres.TransactionSql) =>
    new PostgresGroupRepository(transaction).createFirst({ id, name: "Personal" }, userId)
  )
  await age(sql)
  return { userId, groupId: id }
}

/**
 * Moves every group's creation a minute back, so an edit right after it never lands in the same
 * millisecond and looks like no edit.
 */
async function age(sql: postgres.Sql): Promise<void> {
  await sql`
    UPDATE groups
    SET created_at = created_at - interval '1 minute', updated_at = updated_at - interval '1 minute'
  `
}

const BERLIN_DEVICE = { timeZone: "Europe/Berlin", locale: "de-DE" }

Deno.test("time zone: a new account's Personal group takes the zone its first device reports", async () => {
  await withSchema(async (sql) => {
    const { userId, groupId } = await signUp(sql)
    expect(await zoneOf(sql, groupId)).toBe("UTC")

    await recordFirstDevice(sql, userId, BERLIN_DEVICE)

    expect(await zoneOf(sql, groupId)).toBe("Europe/Berlin")
    expect(await zoneChanges(sql, groupId)).toEqual([{ from: "UTC", to: "Europe/Berlin" }])
  })
})

Deno.test("time zone: a zone a group admin already saved, UTC included, is kept on a later report", async () => {
  await withSchema(async (sql) => {
    const repository = new PostgresGroupRepository(sql)
    const { userId, groupId: personal } = await signUp(sql)
    const { group: team } = await repository.create({ id: uuidV7(), name: "Team" }, userId)
    await age(sql)
    const details = { description: "", color: null, emoji: null }
    await repository.updateDetails(personal, { ...details, timeZone: "Asia/Tokyo" }, userId)
    await repository.updateDetails(team.id, { ...details, timeZone: "UTC" }, userId)

    await recordFirstDevice(sql, userId, BERLIN_DEVICE)

    expect(await zoneOf(sql, personal)).toBe("Asia/Tokyo")
    expect(await zoneOf(sql, team.id)).toBe("UTC")
  })
})

Deno.test("time zone: a second report of the zone changes nothing", async () => {
  await withSchema(async (sql) => {
    const { userId, groupId } = await signUp(sql)
    await recordFirstDevice(sql, userId, BERLIN_DEVICE)
    const sequenceOf = async () =>
      (await sql<{ next: string }[]>`
        SELECT next_change_sequence::text AS next FROM groups WHERE id = ${groupId}
      `)[0].next
    const sequence = await sequenceOf()
    // A zone saved since would be the one a new group takes, so a repeated move would show it.
    await sql`
      UPDATE user_preferences SET value = ${sql.json({ timeZone: "Asia/Tokyo" })}
      WHERE user_id = ${userId}
    `

    await recordFirstDevice(sql, userId, BERLIN_DEVICE)

    expect(await zoneOf(sql, groupId)).toBe("Europe/Berlin")
    expect(await zoneChanges(sql, groupId)).toEqual([{ from: "UTC", to: "Europe/Berlin" }])
    expect(await sequenceOf()).toBe(sequence)
  })
})

Deno.test("time zone: filling in a missing locale leaves a new UTC group in UTC", async () => {
  await withSchema(async (sql) => {
    const { userId, groupId } = await signUp(sql)
    await recordFirstDevice(sql, userId, { ...BERLIN_DEVICE, locale: "xx-YY" })
    expect(await zoneOf(sql, groupId)).toBe("Europe/Berlin")

    const { group } = await new PostgresGroupRepository(sql).create(
      { id: uuidV7(), name: "Ops", timeZone: "UTC" },
      userId,
    )
    await recordFirstDevice(sql, userId, { timeZone: "Asia/Bangkok", locale: "th-TH" })

    expect(await zoneOf(sql, group.id)).toBe("UTC")
  })
})

Deno.test("time zone: a group made or imported in UTC after the first report keeps UTC on the next one", async () => {
  await withSchema(async (sql) => {
    const repository = new PostgresGroupRepository(sql)
    const { userId } = await signUp(sql)
    await recordFirstDevice(sql, userId, BERLIN_DEVICE)
    const { group: ops } = await repository.create(
      { id: uuidV7(), name: "Ops", timeZone: "UTC" },
      userId,
    )
    // The porter creates an imported group this way, with the file's settings.
    const { group: imported } = await sql.begin((transaction: postgres.TransactionSql) =>
      new PostgresGroupRepository(transaction).createImported(
        { id: uuidV7(), name: "From a file", timeZone: "UTC" },
        userId,
      )
    )
    await age(sql)

    await recordFirstDevice(sql, userId, BERLIN_DEVICE)

    expect(await zoneOf(sql, ops.id)).toBe("UTC")
    expect(await zoneOf(sql, imported.id)).toBe("UTC")
  })
})

Deno.test("time zone: a group its creator gave away before the first report keeps its zone", async () => {
  await withSchema(async (sql) => {
    const { repository, groupId, owner, admin } = await team(sql)
    await age(sql)
    expect(await repository.transferOwnership(groupId, admin, owner)).toBe(true)

    await recordFirstDevice(sql, owner, BERLIN_DEVICE)

    expect(await zoneOf(sql, groupId)).toBe("UTC")
    const [home] = await sql<{ timeZone: string }[]>`
      SELECT time_zone FROM groups WHERE owner_user_id = ${owner}
    `
    expect(home.timeZone).toBe("Europe/Berlin")
  })
})

Deno.test("time zone: the migration gives every group its owner's zone, and runs twice", async () => {
  await withSchema(async (sql) => {
    const repository = new PostgresGroupRepository(sql)
    const owners = [await insertUser(sql), await insertUser(sql), await insertUser(sql)]
    const ids = []
    for (const owner of owners) {
      ids.push((await repository.create({ id: uuidV7(), name: "Home" }, owner)).group.id)
    }
    // As before the migration: no column value, and preferences saved later.
    await sql`ALTER TABLE groups ALTER COLUMN time_zone DROP NOT NULL`
    await sql`ALTER TABLE groups ALTER COLUMN time_zone DROP DEFAULT`
    await sql`UPDATE groups SET time_zone = NULL`
    await prefer(sql, owners[0], "Asia/Tokyo", "Europe/Berlin")
    await prefer(sql, owners[1], "Mars/Olympus", "Europe/Berlin")

    await applyMigrations(sql, [MIGRATION, MIGRATION])

    const zones = []
    for (const id of ids) zones.push(await zoneOf(sql, id))
    expect(zones).toEqual(["Asia/Tokyo", "Europe/Berlin", "UTC"])
    const column = await sql<{ isNullable: string; columnDefault: string }[]>`
      SELECT is_nullable, column_default FROM information_schema.columns
      WHERE table_name = 'groups' AND column_name = 'time_zone'
    `
    expect(column[0].isNullable).toBe("NO")
    expect(column[0].columnDefault).toContain("UTC")
  })
})
