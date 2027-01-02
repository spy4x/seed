import type postgres from "postgres"
import { JOB_AGGREGATE } from "@server/jobs/jobs.ts"
import { SUBSCRIBER_SEND_ISSUE_JOB } from "@server/jobs/subscriber-mail.ts"

/**
 * The tables the nightly wipe keeps: the migration history, so the schema is not migrated again,
 * the backup service's last good backup (`infra/backup/backup.sh`), which is about the server, not
 * the demo, the blog's posts, their old addresses, videos, images and the contact links, which
 * are the product's website's own, not demo data, the newsletter's subscribers, the replay guard of those
 * who left and the send log, because the website's sign-up is real too (the seed replaces only its
 * own fake rows on domains reserved for examples), and the queue of stored files to delete, which
 * the wipe fills with every attachment's object and profile picture so the nightly clean-up empties
 * the file store too. Every other table in the schema is emptied, a new one included, so a table
 * added later needs no change here unless it must survive the wipe (docs/demo.md). A kept table
 * must not reference an emptied one: `TRUNCATE ... CASCADE` would empty it too.
 */
export const KEPT_TABLES: readonly string[] = [
  `migrations`,
  `backup_status`,
  `blog_posts`,
  `blog_slug_redirects`,
  // The posts stay, so the record of the deleted ones that were mailed stays too.
  `blog_mailed_slugs`,
  `blog_post_revisions`,
  `blog_channels`,
  `blog_post_shares`,
  `blog_share_results`,
  // A post's video and Short, an upload of one in progress, and where a video was sent: the
  // website's, like its posts. None references `users` or `blog_upload_tokens`, which the wipe
  // empties.
  `post_videos`,
  `post_video_uploads`,
  `post_video_sends`,
  // An image uploaded from the editor, and its widths: a post's body names them. The wipe deletes
  // every other image itself (below). `blog_images.created_by` is no reference to `users`.
  `images`,
  `image_variants`,
  `blog_images`,
  `contact_links`,
  // The website's own addresses, already told to IndexNow: emptied, a deploy's changes are missed.
  `site_indexnow_pages`,
  `subscribers`,
  `subscriber_unsubscribes`,
  `subscriber_sends`,
  `subscriber_send_recipients`,
  `subscriber_issue_content`,
  `subscriber_send_failures`,
  `file_deletions`,
]

/**
 * How long the wipe waits for a lock before it gives up. `TRUNCATE` takes an exclusive lock, and
 * every API query on those tables queues behind a waiting one, so a short wait keeps the API
 * moving; the worker tries the reset again a minute later.
 */
const LOCK_TIMEOUT = `2s`

/**
 * Empties every table of the current schema except {@link KEPT_TABLES}, in one transaction, and
 * answers the tables it emptied. Identities are not restarted: a new row never gets an id an old
 * row had, so nothing cached under an old id (the API caches users by id) can describe a new one.
 * Restores pending website jobs after truncation, including their claims and retry times.
 */
export async function wipeDatabase(sql: postgres.Sql): Promise<string[]> {
  return await sql.begin(async (tx) => {
    await tx.unsafe(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`)
    const rows = await tx<{ name: string; target: string }[]>`
      SELECT tablename AS name, format('%I.%I', schemaname, tablename) AS target FROM pg_tables
      WHERE schemaname = current_schema() AND tablename NOT IN ${tx(KEPT_TABLES)}
      ORDER BY tablename
    `
    const names = rows.map((row) => row.name)
    // TRUNCATE fires no row trigger, so the attachments' objects, the profile pictures and their
    // processed widths are queued here, in the same transaction, for the clean-up to delete.
    // Every attachment table, of every kind, is found by its deletion trigger.
    const attachmentTables = await tx<{ name: string }[]>`
      SELECT DISTINCT c.relname AS name FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_proc p ON p.oid = t.tgfoid
      WHERE n.nspname = current_schema() AND p.proname = 'queue_attachment_deletion'
        AND NOT t.tgisinternal
      ORDER BY c.relname
    `
    for (const { name } of attachmentTables) {
      await tx`
        INSERT INTO file_deletions (object_key) SELECT object_key FROM ${tx(name)}
        ON CONFLICT DO NOTHING
      `
    }
    await tx`
      INSERT INTO file_deletions (object_key)
      SELECT 'pictures/' || picture_id FROM users WHERE picture_id IS NOT NULL
      ON CONFLICT DO NOTHING
    `
    // A confirmed upload may have left its file with no row, and the ledger is emptied too.
    await tx`
      INSERT INTO file_deletions (object_key)
      SELECT CASE WHEN record_kind IS NULL THEN 'pictures/' ELSE 'attachments/' END || id
      FROM file_uploads WHERE settled_at IS NOT NULL
      ON CONFLICT DO NOTHING
    `
    if (names.length > 0) {
      // CASCADE reaches the outbox through users and groups. Take TRUNCATE's lock before
      // copying so no enqueue, claim or completion can slip between the copy and the wipe.
      await tx`LOCK TABLE outbox_events IN ACCESS EXCLUSIVE MODE`
      await tx`
        CREATE TEMP TABLE demo_website_jobs ON COMMIT DROP AS
        SELECT * FROM outbox_events
        WHERE aggregate_type = ${JOB_AGGREGATE} AND group_id IS NULL
          AND processed_at IS NULL AND cancelled_at IS NULL
          AND (event_kind LIKE 'blog.%' OR event_kind = ${SUBSCRIBER_SEND_ISSUE_JOB})
      `
      await tx.unsafe(`TRUNCATE ${rows.map((row) => row.target).join(`, `)} CASCADE`)
      await tx`INSERT INTO outbox_events SELECT * FROM pg_temp.demo_website_jobs`
    }
    // Every image but the blog's (profile pictures, catalog photos) goes row by row, so the
    // deletion triggers of `images` and `image_variants` queue its original and its widths.
    await tx`DELETE FROM images WHERE id NOT IN (SELECT id FROM blog_images)`
    return names
  })
}
