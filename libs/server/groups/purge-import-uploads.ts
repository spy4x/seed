import type postgres from "postgres"

/** Deletes uploads idle for over a day and their parts, skipping work in progress. */
export async function removeOldGroupImportUploads(sql: postgres.Sql): Promise<number> {
  const result = await sql`
    DELETE FROM group_import_uploads WHERE id IN (
      SELECT id FROM group_import_uploads WHERE updated_at < now() - interval '1 day'
      FOR UPDATE SKIP LOCKED
    )
  `
  return result.count
}
