/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { cleanUpGuests, createGuestIdentity } from "../../libs/server/auth/guests.ts"
import { insertUser, withSchema } from "./group-team.ts"

/**
 * The guest clean-up's rule on plain rows: who `cleanUpGuests` keeps. The rest of the guest flow is
 * in guests.integration.test.ts.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md). It fails when
 * they are missing rather than skipping.
 */

const DAY_MS = 24 * 60 * 60 * 1000

Deno.test(`the clean-up keeps an empty guest who is a member of someone else's group`, async () => {
  await withSchema(async (sql) => {
    const guest = async () => {
      const { userId } = await createGuestIdentity(sql)
      await sql`INSERT INTO users (id, guest_since) VALUES (${userId}, ${new Date()})`
      return userId
    }
    const member = await guest()
    await guest()
    const fullId = await insertUser(sql)
    const groupId = uuidV7()
    await sql`INSERT INTO groups (id, name, owner_user_id) VALUES (${groupId}, 'Theirs', ${fullId})`
    await sql`
      INSERT INTO group_members (group_id, user_id, role)
      VALUES (${groupId}, ${fullId}, 4), (${groupId}, ${member}, 1)
    `

    expect(await cleanUpGuests(sql, new Date(Date.now() + 8 * DAY_MS))).toBe(1)
    const left = await sql<{ id: number }[]>`SELECT id FROM users ORDER BY id`
    expect(left.map((row) => row.id)).toEqual([member, fullId].sort((a, b) => a - b))
  })
})
