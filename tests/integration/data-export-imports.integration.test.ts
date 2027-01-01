/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { buildDataExport } from "@server/jobs/data-export.ts"
import { unzip } from "./data-export-zip.ts"
import { team, withSchema } from "./group-team.ts"

Deno.test("data export: lists the imports the person started, never the file or another person's", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor, owner, stranger } = await team(sql)
    const mine = uuidV7()
    const file = new TextEncoder().encode(`file-secret-row`)
    await sql`
      INSERT INTO imports (id, group_id, user_id, kind, status, file_name, file_size, file, sample,
        mapping, options, choices, keep, skipped_count)
      VALUES
        (${mine}, ${groupId}, ${editor}, 'notes', 1, 'mine.csv', 15, ${file}, '[["sample-secret"]]',
          '{"item_id":0,"itemId":1}', '{"has_header":"true"}', '{"2":{"pick_colour":"red"}}',
          '[3,4]', 1),
        (${uuidV7()}, ${groupId}, ${editor}, 'notes', 1, 'empty.csv', 3, NULL, NULL,
          '{}', '{}', '{}', '[]', 0),
        (${uuidV7()}, ${groupId}, ${editor}, 'notes', 1, 'new.csv', 3, NULL, NULL,
          NULL, NULL, NULL, NULL, NULL),
        (${uuidV7()}, ${groupId}, ${owner}, 'notes', 1, 'owners.csv', 3, NULL, NULL,
          NULL, NULL, NULL, NULL, NULL),
        (${uuidV7()}, (SELECT group_id FROM group_members WHERE user_id = ${stranger}),
          ${editor}, 'notes', 1, 'former.csv', 3, NULL, NULL, NULL, NULL, NULL, NULL, NULL)
    `

    const files = unzip(await buildDataExport(sql, editor, new Date()))
    const { imports } = JSON.parse(files[`data.json`]).sections
    expect(imports).toHaveLength(3)
    expect(imports[0]).not.toHaveProperty(`file`)
    expect(imports).toMatchObject([{
      id: mine,
      groupId,
      kind: `notes`,
      fileName: `mine.csv`,
      fileSize: 15,
      mapping: { item_id: 0, itemId: 1 },
      options: { has_header: `true` },
      choices: { 2: { pick_colour: `red` } },
      keep: [3, 4],
      skippedCount: 1,
    }, {
      fileName: `empty.csv`,
      mapping: {},
      options: {},
      choices: {},
      keep: [],
      skippedCount: 0,
    }, {
      fileName: `new.csv`,
      mapping: null,
      options: null,
      choices: null,
      keep: null,
      skippedCount: null,
    }])
    const [header, populated, empty, pending] = files[`imports.csv`].split(`\r\n`)
    expect(header).toMatch(/,mapping,options,choices,keep,skippedCount$/)
    expect(populated).toContain(
      `,"{""itemId"":1,""item_id"":0}","{""has_header"":""true""}",` +
        `"{""2"":{""pick_colour"":""red""}}","[3,4]",1`,
    )
    expect(empty.endsWith(`,{},{},{},[],0`)).toBe(true)
    expect(pending.endsWith(`,,,,,`)).toBe(true)
    const text = Object.values(files).join(`\n`)
    expect(text).not.toContain(`owners.csv`)
    expect(text).not.toContain(`former.csv`)
    expect(text).not.toContain(`file-secret-row`)
    expect(text).not.toContain(`sample-secret`)
  })
})
