/// <reference lib="deno.ns" />
/** What the mail subscription suites share: a database of their own, a sender and its links. */
import postgres from "postgres"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import type { SubscribersSetup } from "@server/subscribers/subscribers.ts"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/** A throwaway secret for these tests only. */
export const SETUP: SubscribersSetup = {
  secret: `integration-subscribers-secret-0123456789abcdef`,
  previousSecrets: [],
}
/** HTTPS, so the mails keep their `List-Unsubscribe` header. */
export const BRAND = { webAppUrl: `https://app.example.com` }

/** Runs `body` on a fresh database built from schema.sql. */
export async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const connection = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...connection, max: 1 })
  const schema = `subscribers_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...connection,
    // The send log holds a session lock on one connection while it writes on another.
    max: 5,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema, "schema.sql")
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

/** A sender that keeps what it is given, and refuses every address in `refuse`. */
export function recordingSender(): EmailSender & { sent: EmailMessage[]; refuse: Set<string> } {
  const sender = {
    sent: [] as EmailMessage[],
    refuse: new Set<string>(),
    send(message: EmailMessage) {
      if (sender.refuse.has(String(message.to))) {
        return Promise.resolve({ ok: false as const, error: `refused ${message.to}` })
      }
      sender.sent.push(message)
      return Promise.resolve({ ok: true as const, id: String(sender.sent.length) })
    },
  }
  return sender as unknown as EmailSender & { sent: EmailMessage[]; refuse: Set<string> }
}

/** The one link in a mail's text that starts with `prefix`. */
export function linkIn(mail: EmailMessage, prefix: string): URL {
  const found = mail.text!.split(/\s+/).find((word) => word.startsWith(prefix))
  if (!found) throw new Error(`no ${prefix} link in the mail`)
  return new URL(found)
}
