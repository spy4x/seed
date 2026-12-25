/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { buildDataExport } from "@server/jobs/data-export.ts"
import { unzip } from "./data-export-zip.ts"
import { team, withSchema } from "./group-team.ts"

/**
 * The gifted plans in a person's data export, against a real Postgres built from schema.sql. Needs
 * "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME" (`test:integration:throwaway`); it fails when they
 * are missing.
 */

Deno.test("data export: lists the plans an operator gave the person's own groups, never the reason, the note or another group's", async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, admin, editor, stranger } = await team(sql)
    const [strangers] = await sql<{ groupId: string }[]>`
      SELECT group_id FROM group_members WHERE user_id = ${stranger}
    `
    await sql`
      INSERT INTO billing_gifts (id, group_id, plan_id, reason, given_by, given_at, ends_at,
        ended_at, ended_by, end_note)
      VALUES
        (${uuidV7()}, ${groupId}, 'team', 'open-gift-reason', ${stranger},
          '2026-11-01T10:00:00Z', NULL, NULL, NULL, NULL),
        (${uuidV7()}, ${groupId}, 'pro', 'ended-gift-reason', ${stranger},
          '2026-09-01T10:00:00Z', '2026-12-01T10:00:00Z', '2026-10-01T10:00:00Z', ${stranger},
          'ended-gift-note'),
        (${uuidV7()}, ${strangers.groupId}, 'pro', 'strangers-gift-reason', ${owner},
          '2026-10-01T10:00:00Z', NULL, NULL, NULL, NULL)
    `

    const files = unzip(await buildDataExport(sql, owner, new Date()))

    expect(JSON.parse(files[`data.json`]).sections.gifted_plans).toEqual([
      {
        groupId,
        planId: `pro`,
        givenAt: `2026-09-01T10:00:00.000Z`,
        endsAt: `2026-12-01T10:00:00.000Z`,
        endedAt: `2026-10-01T10:00:00.000Z`,
      },
      {
        groupId,
        planId: `team`,
        givenAt: `2026-11-01T10:00:00.000Z`,
        endsAt: null,
        endedAt: null,
      },
    ])
    expect(files[`gifted_plans.csv`].split(`\r\n`)[0])
      .toBe(`\uFEFFgroupId,planId,givenAt,endsAt,endedAt`)
    const text = Object.values(files).join(`\n`)
    expect(text).not.toContain(`gift-reason`)
    expect(text).not.toContain(`ended-gift-note`)
    expect(text).not.toContain(strangers.groupId)
    for (const member of [admin, editor]) {
      const theirs = unzip(await buildDataExport(sql, member, new Date()))
      expect(JSON.parse(theirs[`data.json`]).sections.gifted_plans).toEqual([])
    }
  })
})
