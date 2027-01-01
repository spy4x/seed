/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { attachmentKinds } from "@server/attachments/registry.ts"
import { NOTES_ON } from "@server/notes/setup.ts"

/**
 * Every table in `libs/server/db/schema.sql` that references `users` or `auth_users` must either
 * be read by `libs/server/jobs/data-export-sections.ts` (including registered attachment kind
 * tables) or be listed in {@link EXCLUDED_FROM_DATA_EXPORT} with a reason.
 *
 * When this test fails, either add the table to `DATA_EXPORT_SECTIONS` in
 * `libs/server/jobs/data-export-sections.ts` or add it to `EXCLUDED_FROM_DATA_EXPORT` here with a
 * concise reason.
 */
const EXCLUDED_FROM_DATA_EXPORT: Record<string, string> = {
  account_restorations: `Transient queue of unsent account restoration mails.`,
  billing_duplicate_subscriptions:
    `Internal worker log for duplicate provider subscriptions to cancel and refund.`,
  billing_handed_over_customers:
    `Provider customer handover record holding Stripe customer ids and previous owner id only.`,
  billing_replaced_subscriptions:
    `Internal record of canceled provider subscriptions for late webhooks and dashboard counts.`,
  blog_upload_tokens: `Operator script upload tokens holding keyed SHA-256 hashes.`,
  email_change_notices: `Transient queue of email change notices for the previous address.`,
  email_code_failures: `Rate-limit counter for wrong email verification codes.`,
  email_code_requests: `Transient queue of unsent email verification codes.`,
  file_uploads: `Transient signed upload staging rows deleted after a day.`,
  group_import_uploads:
    `Transient multipart upload state and staging rows for large group imports.`,
  guest_reminders: `Internal marker of which guest reminder mails were already sent.`,
  guest_switches: `Transient handoff state when a guest switches to an existing account.`,
  idempotency_keys:
    `Short-lived request replay cache with request hashes (swept after seven days).`,
  operator_tokens: `Operator area agent access tokens holding hashes.`,
  outbox_events: `Internal domain event outbox used for background job dispatch.`,
  password_check_failures: `Rate-limit counter for wrong password re-checks.`,
  push_messages: `Transient delivery queue deleted once the web push is sent.`,
  sign_in_code_requests: `Transient queue of unsent sign-in email codes.`,
  sign_in_method_changes: `Transient queue of unsent sign-in method change mails.`,
  sign_up_requests:
    `Transient pending sign-up waiting for email code verification; holds a secret.`,
  starter_data_requests: `Internal idempotency marker for onboarding welcome note creation.`,
  telegram_messages: `Transient delivery queue deleted once the Telegram message is sent.`,
  user_billing_customers: `Internal mapping from user id to Stripe provider customer id.`,
  view_as_sessions: `Operator read-only view-as session markers referencing operator_id.`,
}

const USER_FK_PATTERN = /\bREFERENCES\s+(?:public\.)?(?:users|auth_users)\b/i
const CREATE_TABLE_PATTERN =
  /^\s*CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-z_][a-z0-9_]*)\s*\(([\s\S]*?)^\s*\)\s*;/gim
const ALTER_TABLE_PATTERN =
  /^\s*ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:public\.)?([a-z_][a-z0-9_]*)\b([\s\S]*?);/gim
const SQL_TABLE_REF_PATTERN = /\b(?:FROM|JOIN)\s+(?:public\.)?([a-z_][a-z0-9_]*)\b/gi

/** Strips SQL line comments (`-- ...`) so comments never cause false matches. */
function stripSqlComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, ``)
}

/** Returns sorted unique table names in `sql` that reference `users` or `auth_users`. */
export function userReferencingTables(sql: string): string[] {
  const clean = stripSqlComments(sql)
  const found = new Set<string>()
  for (const match of clean.matchAll(CREATE_TABLE_PATTERN)) {
    const [, table, body] = match
    if (USER_FK_PATTERN.test(body)) found.add(table.toLowerCase())
  }
  for (const match of clean.matchAll(ALTER_TABLE_PATTERN)) {
    const [, table, body] = match
    if (USER_FK_PATTERN.test(body)) found.add(table.toLowerCase())
  }
  return [...found].sort()
}

/** Returns sorted unique table names read in `source` plus `extraTables`. */
export function exportedTables(source: string, extraTables: readonly string[] = []): string[] {
  const found = new Set<string>(extraTables.map((table) => table.toLowerCase()))
  for (const match of source.matchAll(SQL_TABLE_REF_PATTERN)) {
    found.add(match[1].toLowerCase())
  }
  return [...found].sort()
}

/**
 * Checks that every user-referencing table in `schemaSql` is either read by `exportSource` (or in
 * `extraTables`) or listed in `excluded` with a non-empty reason, and that `excluded` has no stale
 * entries. Returns human-readable error sentences naming each problem and how to fix it.
 */
export function checkDataExportTables(
  schemaSql: string,
  exportSource: string,
  excluded: Record<string, string>,
  extraTables: readonly string[] = [],
): string[] {
  const referencing = userReferencingTables(schemaSql)
  const referencingSet = new Set(referencing)
  const exported = new Set(exportedTables(exportSource, extraTables))
  const problems: string[] = []

  const missing = referencing.filter((table) => !exported.has(table) && !(table in excluded))
  if (missing.length > 0) {
    problems.push(
      `Every table referencing users or auth_users must be exported or excluded with a reason; missing from libs/server/jobs/data-export-sections.ts and EXCLUDED_FROM_DATA_EXPORT: ${
        missing.join(`, `)
      }. Add each table to DATA_EXPORT_SECTIONS or list it with a reason in tests/data-export-tables.test.ts.`,
    )
  }

  for (const [table, reason] of Object.entries(excluded)) {
    if (!reason.trim()) {
      problems.push(
        `EXCLUDED_FROM_DATA_EXPORT entry "${table}" has no reason; explain why it is omitted in tests/data-export-tables.test.ts.`,
      )
    }
    if (!referencingSet.has(table)) {
      problems.push(
        `EXCLUDED_FROM_DATA_EXPORT entry "${table}" does not reference users or auth_users in libs/server/db/schema.sql; remove the stale entry from tests/data-export-tables.test.ts.`,
      )
    }
    if (exported.has(table)) {
      problems.push(
        `EXCLUDED_FROM_DATA_EXPORT entry "${table}" is already read by libs/server/jobs/data-export-sections.ts; remove it from EXCLUDED_FROM_DATA_EXPORT in tests/data-export-tables.test.ts.`,
      )
    }
  }

  return problems
}

Deno.test("data export tables guard: reports a newly added user-referencing table as missing", () => {
  const syntheticSql = `
CREATE TABLE widget_notes (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL
);
`
  const problems = checkDataExportTables(syntheticSql, ``, {})
  expect(problems).toHaveLength(1)
  expect(problems[0]).toContain(`widget_notes`)
  expect(problems[0]).toContain(`DATA_EXPORT_SECTIONS`)
  expect(problems[0]).toContain(`EXCLUDED_FROM_DATA_EXPORT`)
})

Deno.test("data export tables guard: reports stale and already-exported exclusions", () => {
  const syntheticSql = `
CREATE TABLE exported_items (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
`
  const problems = checkDataExportTables(
    syntheticSql,
    `sql\`SELECT id FROM exported_items WHERE user_id = 1\``,
    { exported_items: `old reason`, vanished_table: `old reason` },
  )
  expect(problems.some((p) => p.includes(`vanished_table`) && p.includes(`does not reference`)))
    .toBe(true)
  expect(problems.some((p) => p.includes(`exported_items`) && p.includes(`already read`))).toBe(
    true,
  )
})

Deno.test("data export tables guard: every user-referencing table in schema.sql is exported or excluded", async () => {
  const schemaSql = await Deno.readTextFile(`libs/server/db/schema.sql`)
  const exportSource = await Deno.readTextFile(`libs/server/jobs/data-export-sections.ts`)
  const attachmentTables = attachmentKinds(NOTES_ON).map((kind) => kind.table)
  const problems = checkDataExportTables(
    schemaSql,
    exportSource,
    EXCLUDED_FROM_DATA_EXPORT,
    attachmentTables,
  )
  expect(problems).toEqual([])
})
