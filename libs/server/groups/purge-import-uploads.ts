import type postgres from "postgres"

/** Deletes the uploads of large imports started over a day ago, their parts with them. */
export async function removeOldGroupImportUploads(sql: postgres.Sql): Promise<number> {
  const result = await sql`
    DELETE FROM group_import_uploads WHERE created_at < now() - interval '1 day'
  `
  return result.count
}
