/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { GROUP_EXPORT_FORMAT, GROUP_EXPORT_VERSION, GroupImportError } from "@domain/groups"
import { PostgresGroupPorter } from "@server/groups/postgres-group-porter.ts"
import { tagPortable } from "@server/tags/tag-portable.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { insertUser, withSchema } from "./group-team.ts"

/**
 * Verifies `tagPortable.write` against real Postgres when two tags differ only in case and
 * bypass the JS pre-check, so `idx_tags_group_name` raises `23505` and the import rolls back.
 */

const NO_CAP = { maxNotes: null }

async function counts(sql: postgres.Sql) {
  const [row] = await sql<{ groups: number; notes: number; tags: number; links: number }[]>`
    SELECT
      (SELECT count(*)::int FROM groups) AS groups,
      (SELECT count(*)::int FROM notes) AS notes,
      (SELECT count(*)::int FROM tags) AS tags,
      (SELECT count(*)::int FROM note_tags) AS links
  `
  return row
}

Deno.test("a duplicate tag name bypassing the JS check fails on Postgres and rolls back", async () => {
  await withSchema(async (sql) => {
    const before = await counts(sql)
    const importer = await insertUser(sql)
    const at = "2026-10-01T09:00:00.000Z"
    const tag = (name: string) => ({
      id: uuidV7(),
      name,
      color: "#1d4ed8",
      createdAt: at,
      updatedAt: at,
    })
    const file = {
      format: GROUP_EXPORT_FORMAT,
      version: GROUP_EXPORT_VERSION,
      exportedAt: at,
      group: { name: "Dup", description: "", color: null, emoji: null },
      aggregates: { tags: [tag("Home"), tag("home")] },
    }
    const porter = new PostgresGroupPorter(sql, [{ ...tagPortable, check: undefined }])
    const error = await porter.importGroup({ file, name: null }, importer, NO_CAP).catch((e) => e)
    expect(error).toBeInstanceOf(GroupImportError)
    expect((error as GroupImportError).problems).toEqual([{
      kind: "invalid",
      where: "Tags",
      problem: "another tag in the file is called this",
      place: { part: "tags" },
      issue: { code: "duplicateTagName" },
    }])
    expect(await counts(sql)).toEqual(before)
  })
})
