/// <reference lib="deno.ns" />
import type postgres from "postgres"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

/**
 * A person who only fills a list or is only acted upon: the user, their address and their first
 * group, written directly. There is no password hash, session, audit row or queued starter-data
 * job, so the person cannot sign in. Use a real sign-up for anyone who makes a request, signs in,
 * or whose sessions or credentials the test looks at. `email` is already lower case.
 */
export async function insertAccount(sql: postgres.Sql, email: string): Promise<{ id: number }> {
  return await sql.begin(async (tx) => {
    const [user] = await tx<{ id: number }[]>`
      WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
      INSERT INTO users (id, first_name, last_name, last_login_at)
      SELECT id, '', '', ${new Date()} FROM auth_user
      RETURNING id
    `
    await tx`
      INSERT INTO auth_keys (user_id, method, subject, email)
      VALUES (${user.id}, 'password', ${email}, ${email})
    `
    await new PostgresGroupRepository(tx).createFirst({ id: uuidV7(), name: "Home" }, user.id)
    return { id: user.id }
  })
}
