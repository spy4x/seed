/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { hardDeleteAccount, HardDeleteOutcome } from "../../libs/server/auth/account-deletion.ts"
import { AUTHORED_TABLES, type AuthoredTable } from "../../libs/server/auth/authored-tables.ts"
import {
  cleanUpGuests,
  createGuestIdentity,
  deleteGuest,
  moveGuestGroups,
} from "../../libs/server/auth/guests.ts"
import { insertUser, withSchema } from "./group-team.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The list of authored tables, with three tables added the way a product would add its own, and the
 * guard that keeps the list complete.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md). It fails when
 * they are missing rather than skipping.
 */

const DAY_MS = 24 * 60 * 60 * 1000

/** A sequenced table, one without a sequence and one whose rows go with their user. */
const PRODUCT_TABLES: readonly AuthoredTable[] = [
  ...AUTHORED_TABLES,
  {
    table: `widgets`,
    authorColumns: [`created_by_user_id`, `updated_by_user_id`],
    hasChangeSequence: true,
    keepsGuest: (sql) => sql`widgets.starter AND widgets.version = 1`,
  },
  {
    table: `markers`,
    authorColumns: [`user_id`],
    hasChangeSequence: false,
    keepsGuest: true,
  },
  {
    table: `bookmarks`,
    authorColumns: [`user_id`],
    hasChangeSequence: false,
    keepsGuest: false,
    deletedWithUser: true,
  },
]

async function withProductTables(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  await withSchema(async (sql) => {
    await sql.unsafe(`
      CREATE TABLE widgets (
        id UUID PRIMARY KEY,
        group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        starter BOOLEAN,
        version INT4 DEFAULT 1 NOT NULL,
        change_sequence BIGINT DEFAULT 1 NOT NULL,
        created_by_user_id INT4 REFERENCES users(id) ON DELETE SET NULL,
        updated_by_user_id INT4 REFERENCES users(id) ON DELETE SET NULL
      );
      CREATE TABLE markers (
        id UUID PRIMARY KEY,
        group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        user_id INT4 REFERENCES users(id) ON DELETE SET NULL
      );
      CREATE TABLE bookmarks (
        id UUID PRIMARY KEY,
        group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE
      );
    `)
    await body(sql)
  })
}

async function guest(sql: postgres.Sql): Promise<number> {
  const { userId } = await createGuestIdentity(sql)
  await sql`INSERT INTO users (id, guest_since) VALUES (${userId}, ${new Date()})`
  return userId
}

async function ownGroup(sql: postgres.Sql, userId: number): Promise<string> {
  const id = uuidV7()
  // Far from a new row's sequence of 1, so a stamped row is told apart from an untouched one.
  await sql`
    INSERT INTO groups (id, name, owner_user_id, next_change_sequence)
    VALUES (${id}, 'Home', ${userId}, 10)
  `
  await sql`INSERT INTO group_members (group_id, user_id, role) VALUES (${id}, ${userId}, 4)`
  return id
}

async function addWidget(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
  starter: boolean | null = false,
): Promise<void> {
  await sql`
    INSERT INTO widgets (id, group_id, starter, created_by_user_id, updated_by_user_id)
    VALUES (${uuidV7()}, ${groupId}, ${starter}, ${userId}, ${userId})
  `
}

async function addPlainRow(
  sql: postgres.Sql,
  table: `markers` | `bookmarks`,
  groupId: string,
  userId: number,
): Promise<void> {
  await sql`
    INSERT INTO ${sql(table)} (id, group_id, user_id)
    VALUES (${uuidV7()}, ${groupId}, ${userId})
  `
}

function cleanUpAfter(sql: postgres.Sql, days: number): Promise<number> {
  return cleanUpGuests(sql, new Date(Date.now() + days * DAY_MS), 500, PRODUCT_TABLES)
}

async function userIds(sql: postgres.Sql): Promise<number[]> {
  return (await sql<{ id: number }[]>`SELECT id FROM users ORDER BY id`).map((row) => row.id)
}

Deno.test(`the clean-up keeps a guest whose only rows are in a product's tables`, async () => {
  await withProductTables(async (sql) => {
    const withWidget = await guest(sql)
    await addWidget(sql, await ownGroup(sql, withWidget), withWidget)
    const withMarker = await guest(sql)
    await addPlainRow(sql, `markers`, await ownGroup(sql, withMarker), withMarker)
    // A condition that answers NULL for a row must not count it out.
    const unsure = await guest(sql)
    await addWidget(sql, await ownGroup(sql, unsure), unsure, null)

    expect(await cleanUpAfter(sql, 8)).toBe(0)
    expect(await userIds(sql)).toEqual([withWidget, withMarker, unsure])
  })
})

Deno.test(`the clean-up removes a guest with only starter rows or rows that keep nobody`, async () => {
  await withProductTables(async (sql) => {
    const starterOnly = await guest(sql)
    await addWidget(sql, await ownGroup(sql, starterOnly), starterOnly, true)
    const bookmarkOnly = await guest(sql)
    await addPlainRow(sql, `bookmarks`, await ownGroup(sql, bookmarkOnly), bookmarkOnly)
    const edited = await guest(sql)
    await addWidget(sql, await ownGroup(sql, edited), edited, true)
    await sql`UPDATE widgets SET version = 2 WHERE created_by_user_id = ${edited}`

    expect(await cleanUpAfter(sql, 8)).toBe(2)
    expect(await userIds(sql)).toEqual([edited])
  })
})

Deno.test(`the clean-up removes an idle guest who has rows in a product's tables`, async () => {
  await withProductTables(async (sql) => {
    const idle = await guest(sql)
    await addWidget(sql, await ownGroup(sql, idle), idle)

    expect(await cleanUpAfter(sql, 366)).toBe(1)
    expect(await userIds(sql)).toEqual([])
  })
})

Deno.test(`a guest's move gives the account the rows of a product's tables`, async () => {
  await withProductTables(async (sql) => {
    const from = await guest(sql)
    const groupId = await ownGroup(sql, from)
    await addWidget(sql, groupId, from)
    await addPlainRow(sql, `markers`, groupId, from)
    await addPlainRow(sql, `bookmarks`, groupId, from)
    const account = await insertUser(sql)

    await sql.begin(async (tx) => {
      await moveGuestGroups(tx, from, account, [], PRODUCT_TABLES)
      expect(await deleteGuest(tx, from, PRODUCT_TABLES)).toBe(true)
    })

    const widgets = await sql`
      SELECT created_by_user_id, updated_by_user_id, change_sequence FROM widgets
    `
    expect(widgets).toEqual([{
      createdByUserId: account,
      updatedByUserId: account,
      changeSequence: `10`,
    }])
    expect(await sql`SELECT user_id FROM markers`).toEqual([{ userId: account }])
    expect(await sql`SELECT user_id FROM bookmarks`).toEqual([{ userId: account }])
  })
})

Deno.test(`deleting an account clears and stamps its product rows in a surviving group`, async () => {
  await withProductTables(async (sql) => {
    const owner = await insertUser(sql)
    const leaving = await insertUser(sql)
    const groupId = await ownGroup(sql, owner)
    await sql`
      INSERT INTO group_members (group_id, user_id, role) VALUES (${groupId}, ${leaving}, 2)
    `
    await addWidget(sql, groupId, leaving)
    await addPlainRow(sql, `markers`, groupId, leaving)
    await addPlainRow(sql, `bookmarks`, groupId, leaving)
    const requestId = uuidV7()
    await sql`
      INSERT INTO account_deletions (id, user_id, delete_after)
      VALUES (${requestId}, ${leaving}, now() - interval '1 second')
    `
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${leaving}`

    expect(await hardDeleteAccount(sql, requestId, PRODUCT_TABLES))
      .toBe(HardDeleteOutcome.Deleted)

    const widgets = await sql`
      SELECT created_by_user_id, updated_by_user_id, change_sequence FROM widgets
    `
    expect(widgets).toEqual([{
      createdByUserId: null,
      updatedByUserId: null,
      changeSequence: `10`,
    }])
    expect(await sql`SELECT user_id FROM markers`).toEqual([{ userId: null }])
    expect(await sql`SELECT user_id FROM bookmarks`).toEqual([])
  })
})

/**
 * Group tables deliberately outside the authored list. Each needs its reason.
 */
const NOT_AUTHORED = [
  // Memberships: the move and the deletion handle them themselves.
  `group_members`,
  // History: the move renames the actor, the foreign key empties it on deletion.
  `audit_events`,
  // Group change rows: the move renames the actor, deletion removes them.
  `outbox_events`,
  // A person's own settings, which name the group they selected.
  `user_settings`,
  // A person's own access to a group, which must not pass to another account.
  `api_tokens`,
  // Invitations a person made: deletion revokes them.
  `group_invitations`,
  // One person's import job, which goes with them.
  `imports`,
  // Billing records about who paid or owned before, not content somebody wrote.
  `billing_handed_over_customers`,
  `billing_duplicate_subscriptions`,
  `billing_replaced_subscriptions`,
  // The group's billing account, plan, gifts, purchases and reserved plan places.
  `billing_customers`,
  `subscriptions`,
  `billing_gifts`,
  `billing_purchases`,
  `billing_founding_places`,
  // Retry records for an operator's billing actions.
  `admin_billing_actions`,
  // Daily usage counters for the group.
  `api_calls_daily`,
  // Sync markers for rows already removed.
  `group_change_tombstones`,
  // The group's referral code.
  `referral_links`,
]

Deno.test(`group tables are registered and user references allow account deletion`, async () => {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `authored_tables_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({ ...settings, database, max: 1, onnotice: () => {} })
  try {
    await createTestDatabase(admin, database)
    const grouped = await sql<{ table: string }[]>`
      SELECT source.relname AS "table"
      FROM pg_class source
      JOIN pg_attribute ON attrelid = source.oid
      WHERE source.relnamespace = current_schema()::regnamespace
        AND source.relkind IN ('r', 'p') AND attname = 'group_id' AND NOT attisdropped
      ORDER BY 1
    `
    const groupTables = new Set(grouped.map((row) => row.table))
    const unlisted = [...groupTables].filter((table) =>
      !NOT_AUTHORED.includes(table) && !AUTHORED_TABLES.some((entry) => entry.table === table)
    )
    expect(
      unlisted,
      `Register these group_id tables in libs/server/auth/authored-tables.ts or explain why ` +
        `they belong in NOT_AUTHORED in this test: ${unlisted.join(`, `)}.`,
    ).toEqual([])
    const found = await sql<{
      table: string
      column: string
      target: string
      action: string
      referencesGroup: boolean
    }[]>`
      SELECT source.relname AS "table", source_column.attname AS "column",
        target.relname AS target, pg_constraint.confdeltype AS action,
        EXISTS (
          SELECT 1 FROM pg_constraint grouped
          WHERE grouped.conrelid = source.oid AND grouped.confrelid = 'groups'::regclass
        ) AS "referencesGroup"
      FROM pg_constraint
      INNER JOIN pg_class source ON source.oid = pg_constraint.conrelid
      INNER JOIN pg_class target ON target.oid = pg_constraint.confrelid
      INNER JOIN pg_namespace ON pg_namespace.oid = source.relnamespace
      CROSS JOIN LATERAL unnest(pg_constraint.conkey) AS pairs(source_attnum)
      INNER JOIN pg_attribute source_column
        ON source_column.attrelid = source.oid AND source_column.attnum = pairs.source_attnum
      WHERE pg_constraint.contype = 'f'
        AND pg_namespace.nspname = current_schema()
        AND target.relname IN ('users', 'auth_users')
      ORDER BY 1, 2
    `
    const blockers = found.filter(({ table, column, target, action }) => {
      if (action !== `r` && action !== `a`) return false
      if (target === `users` && action === `r`) {
        // hardDeleteAccount transfers or removes owned groups before deleting the user.
        if (table === `groups` && column === `owner_user_id`) return false
        // It also deletes the actor's outbox rows first, even in other groups.
        if (table === `outbox_events` && column === `actor_user_id`) return false
      }
      return true
    }).map(({ table, column, action }) =>
      `${table}.${column} (${action === `r` ? `RESTRICT` : `NO ACTION`})`
    )
    expect(
      blockers,
      `These references block account deletion: ${blockers.join(`, `)}. Use a nullable column ` +
        `with ON DELETE SET NULL or ON DELETE CASCADE in the migration.`,
    ).toEqual([])
    const missing = found.filter(({ table, column, referencesGroup }) => {
      if (!groupTables.has(table) && !referencesGroup) return false
      if (NOT_AUTHORED.includes(table)) return false
      const listed = AUTHORED_TABLES.find((entry) => entry.table === table)
      return !listed?.authorColumns.includes(column)
    }).map(({ table, column }) => `${table}.${column}`)
    expect(
      missing,
      `These columns name a user in a group's table: ${missing.join(`, `)}. Add each table and ` +
        `column to AUTHORED_TABLES in libs/server/auth/authored-tables.ts, so a guest's rows ` +
        `survive the clean-up and move with them. A table that holds nothing a person wrote ` +
        `goes into NOT_AUTHORED in this test, with its reason.`,
    ).toEqual([])
    // The query found the list's own tables, so it is looking at the schema.
    expect([...groupTables]).toEqual(expect.arrayContaining([`notes`, `tags`]))
    expect(found.map((row) => row.table)).toEqual(expect.arrayContaining([`notes`, `tags`]))
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
})
