/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { BLOG_PUBLISH_JOB } from "@domain/blog"
import { UserRole } from "@domain/identity"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { DEV_ADMIN_EMAIL } from "@server/auth/demo-accounts.ts"
import { enqueueJob, OUTBOX_CLEANUP_JOB } from "@server/jobs/jobs.ts"
import { queueSubscriberIssue } from "@server/jobs/subscriber-issue.ts"
import { IMAGE_PROCESS_JOB, IMAGE_WIDTHS_JOB } from "@server/files/images.ts"
import { PostgresCatalog } from "@server/catalog/postgres-catalog.ts"
import { SAMPLE_CATALOG_ITEMS, seedSampleCatalog } from "@server/catalog/sample-catalog.ts"
import { seedCatalogPhotos } from "../../apps/worker/demo/catalog-photos.ts"
import { createListCrypto } from "@server/subscribers/subscribers.ts"
import { createPostgresSubscriberStore } from "@spy4x/server/subscribers/postgres"
import { AppDbBase } from "@server/db/db-base.ts"
import { FAKE_COUNTS } from "../../apps/worker/demo/fake-data.ts"
import { createAdmin, seedDemo } from "../../apps/worker/demo/seed.ts"
import { KEPT_TABLES, wipeDatabase } from "../../apps/worker/demo/wipe.ts"
import { readSeedPosts, upsertSeedPosts } from "@server/blog/seed-posts.ts"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { SAMPLE_CONTACT_LINKS, seedSampleContactLinks } from "@server/contact-links/sample-links.ts"
import { SAMPLE_CHANNELS, seedSampleSharing } from "@server/blog/sample-sharing.ts"
import { isDemoSeeded, resetDemo } from "../../apps/worker/demo/run.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { DEFAULT_SUBSCRIBER_LIST } from "@domain/subscribers"
import { isExampleAddress } from "@spy4x/email/address"
import { SENT_ISSUES } from "../../apps/worker/demo/fake-content.ts"
import {
  count,
  DAY,
  DEV_OPTIONS,
  drainJobs,
  fakeFiles,
  OPTIONS,
  PASSWORD,
  signUpVisitor,
  SUBSCRIBERS,
  withSchema,
} from "./demo.ts"
import { approveOAuthClient } from "./oauth-approval.ts"

/** The public demo's wipe and reset (docs/demo.md), against a real Postgres. */

const DAY_MS = 86_400_000

Deno.test("the wipe empties every table but the kept ones, keeps the blog, its old addresses, its earlier versions, where it was shared and the contact links, queues every stored file for deletion, and never reuses an id", async () => {
  await withSchema(async (sql) => {
    await seedDemo(sql, OPTIONS)
    await sql`INSERT INTO backup_status (target, succeeded_at) VALUES ('database', now())`
    await sql`
      INSERT INTO site_indexnow_pages (url, lastmod) VALUES ('https://www.example.com/', '2027-01-01')
    `
    const [{ before }] = await sql<{ before: number }[]>`SELECT max(id) AS before FROM users`
    // The website's real posts, loaded from their files.
    const seedPosts = await readSeedPosts(denoFileSystem)
    await upsertSeedPosts(sql, seedPosts)
    // A live post moved with "Change URL": its old address is the website's too.
    await sql`
      UPDATE blog_posts SET slug = slug || '-moved'
      WHERE id = (SELECT id FROM blog_posts WHERE published_at IS NOT NULL ORDER BY id LIMIT 1)
    `
    // An operator's earlier version of a post, which History brings back.
    await sql`
      INSERT INTO blog_post_revisions (
        id, post_id, slug, title, description, body_md, language, saved_by_id, saved_by_name
      )
      SELECT ${uuidV7()}, id, slug, title, description, body_md, language, ${before}, 'Maya Chen'
      FROM blog_posts ORDER BY id LIMIT 1
    `
    // A post's draft video and a Short upload in progress: the website's, not demo data.
    await sql`
      INSERT INTO post_videos (id, post_id, kind, file_key, content_type, size)
      SELECT ${uuidV7()}, id, 1, 'blog/videos/' || id || '/v.mp4', 'video/mp4', 1000
      FROM blog_posts ORDER BY id LIMIT 1
    `
    await sql`
      INSERT INTO post_video_uploads
        (post_id, kind, upload_id, object_key, content_type, size, part_size, token_id)
      SELECT id, 2, 'upload-1', 'blog/videos/' || id || '/s.mp4', 'video/mp4', 1000, 8388608,
        ${uuidV7()}
      FROM blog_posts ORDER BY id LIMIT 1
    `
    await seedSampleContactLinks(sql)
    // Where the posts were shared, seeded twice: the second run adds nothing.
    await seedSampleSharing(sql)
    await seedSampleSharing(sql)
    const delayedChannelId = uuidV7()
    await sql`
      INSERT INTO blog_channels
        (id, name, kind, address, utm_source, add_utm, languages, auto_post, copy_delay_days)
      VALUES (
        ${delayedChannelId}, 'Dev.to delayed', 'devto', 'https://dev.to/seed', 'devto-delayed',
        true, ${[`en`]}, false, 3
      )
    `
    // Where that video was sent: the website's too.
    await sql`
      INSERT INTO post_video_sends (id, video_id, channel_id, cut_version, status)
      SELECT ${uuidV7()}, v.id, c.id, 1, 3
      FROM post_videos v, blog_channels c ORDER BY c.id LIMIT 1
    `
    // The record of a deleted mailed post: the seed writes none.
    await sql`INSERT INTO blog_mailed_slugs (slug, sent_at) VALUES ('deleted-post', now())`
    // A website reader who left: the seed writes no unsubscribes, so this is the kept row.
    await websiteReader(sql, `left@seed.test`, { leaves: true })
    // An address the mail server refused for an issue: the seed writes none.
    await sql`
      INSERT INTO subscriber_send_failures (list_id, issue, mark, kind)
      SELECT list_id, issue, 'refused-mark', 'permanent' FROM subscriber_sends LIMIT 1
    `
    // A visitor's sample groups, whose files' objects the wipe queues for deletion.
    await signUpVisitor(sql, "wiped@example.net")
    await drainJobs(sql)
    // Scheduled seed posts leave pending website publish jobs that the wipe keeps.
    const [{ scheduledPosts }] = await sql<{ scheduledPosts: number }[]>`
      SELECT COUNT(*)::int AS scheduled_posts FROM blog_posts WHERE status = 'scheduled'
    `
    const scheduledJobs = await sql<{ id: string }[]>`
      SELECT id FROM outbox_events
      WHERE aggregate_type = 'job' AND group_id IS NULL
        AND processed_at IS NULL AND cancelled_at IS NULL
        AND event_kind = ${BLOG_PUBLISH_JOB}
      ORDER BY id
    `
    expect(scheduledJobs).toHaveLength(scheduledPosts)
    await sql`
      INSERT INTO subscriber_issue_content (id, list_id, issue_id, subject, html, text)
      VALUES (${uuidV7()}, 'news', 'past', 'Past issue', '<p>Past</p>', 'Past')
    `
    await sql`
      INSERT INTO outbox_events
        (id, event_kind, aggregate_type, aggregate_id, aggregate_version, group_id, actor_user_id)
      SELECT ${uuidV7()}, 'blog.publish', 'job', ${uuidV7()}, 1, group_id, user_id
      FROM group_members LIMIT 1
    `
    const keys = await sql<{ objectKey: string }[]>`SELECT object_key FROM note_attachments`
    expect(keys.length).toBeGreaterThan(0)
    // A profile picture's object is queued too; the seed gives nobody one.
    const picture = uuidV7()
    await sql`
      UPDATE users SET picture_id = ${picture}, picture_type = 'image/webp', picture_state = 2
      WHERE id = (SELECT min(id) FROM users)
    `
    keys.push({ objectKey: `pictures/${picture}` })
    // And its processed width.
    await sql`
      INSERT INTO images (id, object_key, processed_at) VALUES (${picture}, ${`pictures/${picture}`}, now())
    `
    await sql`
      INSERT INTO image_variants (object_key, image_id, content_type, width, height)
      VALUES (${`pictures/${picture}/480.webp`}, ${picture}, 'image/webp', 480, 480)
    `
    keys.push({ objectKey: `pictures/${picture}/480.webp` })
    // An image a post's body shows stays, with its width, and nothing of it is queued.
    const blogImage = await insertBlogImage(sql)
    // A picture with no images row, as one not yet processed: only the user's own row names it.
    const unprocessed = uuidV7()
    await sql`
      UPDATE users SET picture_id = ${unprocessed}, picture_type = 'image/webp', picture_state = 2
      WHERE id = (SELECT max(id) FROM users)
    `
    keys.push({ objectKey: `pictures/${unprocessed}` })

    const wiped = await wipeDatabase(sql)
    const queued = await sql<{ objectKey: string }[]>`SELECT object_key FROM file_deletions`
    expect(queued.map((row) => row.objectKey).sort()).toEqual(
      keys.map((row) => row.objectKey).sort(),
    )

    const tables = await sql<{ name: string }[]>`
      SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema()
    `
    for (const { name } of tables) {
      const [{ rows }] = await sql.unsafe<{ rows: number }[]>(
        `SELECT COUNT(*)::int AS rows FROM "${name}"`,
      )
      if (KEPT_TABLES.includes(name)) {
        expect({ name, kept: rows > 0 }).toEqual({ name, kept: true })
        expect(wiped).not.toContain(name)
      } else if (name === `outbox_events`) {
        expect(await sql<{ id: string }[]>`SELECT id FROM outbox_events ORDER BY id`)
          .toEqual(scheduledJobs)
      } else {
        expect({ name, rows }).toEqual({ name, rows: 0 })
      }
    }

    const [{ posts }] = await sql<
      { posts: number }[]
    >`SELECT COUNT(*)::int AS posts FROM blog_posts`
    expect(posts).toBe(seedPosts.length)
    // Without the record, a deleted post's file would be mailed again after the night's wipe.
    expect(wiped).not.toContain(`blog_mailed_slugs`)
    const [{ redirects }] = await sql<
      { redirects: number }[]
    >`SELECT COUNT(*)::int AS redirects FROM blog_slug_redirects`
    expect(redirects).toBe(1)
    const [{ revisions }] = await sql<
      { revisions: number }[]
    >`SELECT COUNT(*)::int AS revisions FROM blog_post_revisions`
    expect(revisions).toBe(1)
    const [{ links }] = await sql<
      { links: number }[]
    >`SELECT COUNT(*)::int AS links FROM contact_links`
    expect(links).toBe(SAMPLE_CONTACT_LINKS.length)
    const [shared] = await sql<{ channels: number; shares: number; results: number }[]>`
      SELECT (SELECT COUNT(*)::int FROM blog_channels) AS channels,
        (SELECT COUNT(*)::int FROM blog_post_shares) AS shares,
        (SELECT COUNT(*)::int FROM blog_share_results) AS results
    `
    expect(shared).toEqual({ channels: SAMPLE_CHANNELS.length + 1, shares: 2, results: 1 })
    const [keptDelay] = await sql<{ copyDelayDays: number }[]>`
      SELECT copy_delay_days FROM blog_channels WHERE id = ${delayedChannelId}
    `
    expect(keptDelay?.copyDelayDays).toBe(3)
    const images = await sql<{ id: string }[]>`SELECT id FROM images`
    expect(images.map((row) => row.id)).toEqual([blogImage])

    await seedDemo(sql, OPTIONS)
    const [{ after }] = await sql<{ after: number }[]>`SELECT min(id) AS after FROM users`
    expect(after).toBeGreaterThan(before)
  })
})

Deno.test("the wipe keeps only pending website jobs with their schedules, claims and retries (#2723)", async () => {
  await withSchema(async (sql) => {
    const jobs = () => sql`SELECT * FROM outbox_events ORDER BY id`
    await wipeDatabase(sql)
    expect(await jobs()).toHaveLength(0)

    await enqueueJob(sql, `blog.video-send`, uuidV7(), { inMs: 86_400_000 })
    const retry = await enqueueJob(sql, `blog.post-telegram`, uuidV7(), { inMs: 60_000 })
    await sql`
      UPDATE outbox_events SET attempt_count = 2, last_error_code = 'timeout' WHERE id = ${retry}
    `
    await queueSubscriberIssue(sql, `news`, {
      id: `partial`,
      subject: `Update`,
      letter: { html: `<p>News</p>`, text: `News` },
      language: null,
    })
    await sql`UPDATE outbox_events SET claimed_at = now() WHERE event_kind = 'subscribers.send-issue'`
    await sql`
      INSERT INTO subscriber_sends (list_id, issue, subject, started_at)
      VALUES ('news', 'partial', 'Update', now())
    `
    await sql`INSERT INTO subscriber_send_recipients VALUES ('news', 'partial', 'already-sent')`
    const expected = await jobs()
    expect(expected).toHaveLength(3)
    const content = await sql`SELECT * FROM subscriber_issue_content`

    await sql`
      INSERT INTO outbox_events
        (id, event_kind, aggregate_type, aggregate_id, aggregate_version, processed_at, cancelled_at)
      VALUES
        (${uuidV7()}, 'blog.publish', 'job', ${uuidV7()}, 1, now(), NULL),
        (${uuidV7()}, 'blog.publish', 'job', ${uuidV7()}, 1, NULL, now()),
        (${uuidV7()}, 'blog.publish', 'post', ${uuidV7()}, 1, NULL, NULL),
        (${uuidV7()}, 'subscribers.confirm-mail', 'job', ${uuidV7()}, 1, NULL, NULL)
    `
    await sql`CREATE TABLE demo_website_jobs (id int)`
    await sql`INSERT INTO demo_website_jobs VALUES (1)`
    await wipeDatabase(sql)
    expect(await sql`SELECT * FROM demo_website_jobs`).toHaveLength(0)
    await wipeDatabase(sql)
    expect(await jobs()).toEqual(expected)
    expect(await sql`SELECT * FROM subscriber_issue_content`).toEqual(content)
    const sent = await sql`
      SELECT mark FROM subscriber_send_recipients WHERE list_id = 'news' AND issue = 'partial'
    `
    expect(sent).toEqual([{ mark: `already-sent` }])
  })
})

Deno.test("a failed wipe rolls back the job queue (#2723)", async () => {
  await withSchema(async (sql) => {
    await enqueueJob(sql, `blog.video-send`, uuidV7(), { inMs: 0 })
    await enqueueJob(sql, OUTBOX_CLEANUP_JOB, uuidV7(), { inMs: 0 })
    const before = await sql`SELECT * FROM outbox_events ORDER BY id`
    await sql`
      CREATE FUNCTION fail_wipe() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'wipe interrupted'; END $$
    `
    await sql`
      CREATE TRIGGER fail_wipe AFTER TRUNCATE ON outbox_events
      FOR EACH STATEMENT EXECUTE FUNCTION fail_wipe()
    `
    await expect(wipeDatabase(sql)).rejects.toThrow("wipe interrupted")
    expect(await sql`SELECT * FROM outbox_events ORDER BY id`).toEqual(before)
  })
})

/** A blog image the worker made only its first width of, as an upload leaves it; answers its id. */
async function insertBlogImage(sql: postgres.Sql): Promise<string> {
  const id = uuidV7()
  await sql`INSERT INTO images (id, object_key) VALUES (${id}, ${`blog/${id}`})`
  await sql`
    INSERT INTO image_variants (object_key, image_id, content_type, width, height)
    VALUES (${`blog/${id}/480.webp`}, ${id}, 'image/webp', 480, 320)
  `
  await sql`INSERT INTO blog_images (id, created_by) VALUES (${id}, 1)`
  return id
}

/** Subscribes `email` to the newsletter as the website's confirm link does, and unsubscribes it. */
async function websiteReader(sql: postgres.Sql, email: string, { leaves = false } = {}) {
  const list = DEFAULT_SUBSCRIBER_LIST
  const crypto = await createListCrypto(SUBSCRIBERS, list)
  const store = createPostgresSubscriberStore(sql, { listId: list })
  const mark = await crypto.unsubscribeMark(email)
  const at = new Date()
  await store.add({
    email,
    key: await crypto.subscriberKey(email),
    mark,
    issuedAt: at.getTime(),
    at,
  })
  if (leaves) await store.remove({ email, mark, at, pruneBefore: new Date(0) })
  return mark
}

Deno.test("a real newsletter subscriber survives two nightly resets, which leave the same 90 fake subscribers", async () => {
  await withSchema(async (sql) => {
    const list = DEFAULT_SUBSCRIBER_LIST
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)
    await websiteReader(sql, `reader@seed.test`)
    const left = await websiteReader(sql, `left@seed.test`, { leaves: true })
    await sql`
      INSERT INTO subscriber_sends (list_id, issue, subject, started_at)
      VALUES (${list}, 'welcome-post', 'Welcome', now())
    `

    await sql`
      INSERT INTO subscriber_send_recipients (list_id, issue, mark)
      VALUES (${list}, 'welcome-post', 'reader-mark')
    `
    await sql`
      INSERT INTO subscriber_send_failures (list_id, issue, mark, kind)
      VALUES (${list}, 'welcome-post', 'refused-mark', 'permanent')
    `

    // Two nights: the second day's fake people are others, so yesterday's must go.
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)
    await resetDemo(
      sql,
      { subscribers: SUBSCRIBERS, admins: null },
      new Date("2026-10-21T12:00:00Z"),
    )

    const emails = (await sql<{ email: string }[]>`
      SELECT email FROM subscribers WHERE list_id = ${list}
    `).map((row) => row.email)
    expect(emails.filter((email) => !isExampleAddress(email))).toEqual([`reader@seed.test`])
    expect(emails.filter(isExampleAddress).length).toBe(FAKE_COUNTS.subscribers)
    const marks = await sql<{ mark: string }[]>`SELECT mark FROM subscriber_unsubscribes`
    expect(marks.map((row) => row.mark)).toEqual([left])
    const deliveries = await sql`
      SELECT mark FROM subscriber_send_recipients WHERE list_id = ${list} AND issue = 'welcome-post'
    `
    expect(deliveries).toEqual([{ mark: `reader-mark` }])
    const refusals = await sql`SELECT mark FROM subscriber_send_failures WHERE list_id = ${list}`
    expect(refusals).toEqual([{ mark: `refused-mark` }])
    const mismatches = await sql`
      SELECT issue FROM subscriber_sends s WHERE list_id = ${list} AND sent > 0
        AND sent <> (SELECT count(*) FROM subscriber_send_recipients r
                     WHERE r.list_id = s.list_id AND r.issue = s.issue)
    `
    expect(mismatches).toEqual([])
    const sends = await sql<{ issue: string }[]>`SELECT issue FROM subscriber_sends ORDER BY issue`
    expect(sends.map((row) => row.issue)).toEqual(
      [`welcome-post`, ...SENT_ISSUES.map((sent) => sent.issue)].sort(),
    )
  })
})

Deno.test("an operator account left in the demo makes the worker seed it again", async () => {
  await withSchema(async (sql) => {
    // What a development seed of the same day leaves: the population and an administrator.
    await seedDemo(sql, { ...DEV_OPTIONS, dataSeed: 20261020 })
    expect(await isDemoSeeded(sql, DAY)).toBe(false)

    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)
    expect(await isDemoSeeded(sql, DAY)).toBe(true)
    expect(await sql`SELECT 1 FROM auth_keys WHERE email = ${DEV_ADMIN_EMAIL}`).toHaveLength(0)
  })
})

Deno.test("the reset wipes, seeds again and schedules the nightly cleanup", async () => {
  await withSchema(async (sql) => {
    expect(await isDemoSeeded(sql, DAY)).toBe(false)
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)
    const first = await count(sql)
    expect(await isDemoSeeded(sql, DAY)).toBe(true)
    // The next day's population is not there yet, so a start then seeds at once.
    expect(await isDemoSeeded(sql, new Date("2026-10-21T12:00:00Z"))).toBe(false)
    expect(await sql`SELECT 1 FROM users WHERE role >= ${UserRole.OPERATOR}`).toHaveLength(0)

    const userId = await signUpVisitor(sql, "visitor@example.net")
    const [{ groupId }] = await sql<{ groupId: string }[]>`
      SELECT group_id FROM group_members WHERE user_id = ${userId}
    `
    // What a visitor who let an assistant in leaves: the approval, and its grant and tokens.
    const { id } = await approveOAuthClient(sql, { userId, groupId })
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)

    expect(await sql`SELECT 1 FROM api_tokens WHERE id = ${id}`).toHaveLength(0)
    expect(await sql`SELECT 1 FROM mcp_oauth`).toHaveLength(0)
    expect(await count(sql)).toEqual(first)
    const cleanup = await sql`SELECT 1 FROM outbox_events WHERE event_kind = ${OUTBOX_CLEANUP_JOB}`
    expect(cleanup.length).toBe(1)
  })
})

Deno.test("the reset gives a blog image the worker had not finished its widths job back, once", async () => {
  await withSchema(async (sql) => {
    const id = await insertBlogImage(sql)
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)

    const jobs = await sql<{ kind: string }[]>`
      SELECT event_kind AS kind FROM outbox_events
      WHERE aggregate_id = ${id} AND processed_at IS NULL
    `
    expect(jobs.map((job) => job.kind)).toEqual([IMAGE_WIDTHS_JOB])
  })
})

Deno.test("a fresh schema holds no account, so the reset may wipe it (#1727)", async () => {
  await withSchema(async (sql) => {
    expect(await sql`SELECT 1 FROM users`).toHaveLength(0)
    expect(await sql`SELECT 1 FROM auth_users`).toHaveLength(0)
  })
})

Deno.test("the reset refuses to wipe a database with a real account and no fake person (#1727)", async () => {
  await withSchema(async (sql) => {
    const id = await signUpVisitor(sql, "owner@seed.test")
    const before = await count(sql)

    await expect(resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)).rejects
      .toThrow("Refusing to wipe the database")

    expect(await sql`SELECT 1 FROM users WHERE id = ${id}`).toHaveLength(1)
    expect(await count(sql)).toEqual(before)
  })
})

Deno.test("the development administrator is no demo marker: the reset refuses (#1727)", async () => {
  await withSchema(async (sql) => {
    const db = new AppDbBase({ sql })
    await createAdmin(db, sql, OPTIONS.pepper, PASSWORD)
    const id = await signUpVisitor(sql, "owner@seed.test")

    await expect(resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)).rejects
      .toThrow("Refusing to wipe the database")

    expect(await sql`SELECT 1 FROM users WHERE id = ${id}`).toHaveLength(1)
  })
})

Deno.test("an existing demo with a real visitor resets again (#1727)", async () => {
  await withSchema(async (sql) => {
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)
    const id = await signUpVisitor(sql, "visitor@seed.test")

    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)

    expect(await sql`SELECT 1 FROM users WHERE id = ${id}`).toHaveLength(0)
  })
})

Deno.test("the reset gives the demo post one video and one Short, and a second reset keeps the same two rows", async () => {
  await withSchema(async (sql) => {
    await upsertSeedPosts(sql, await readSeedPosts(denoFileSystem))
    const files = fakeFiles()
    const options = { subscribers: SUBSCRIBERS, admins: null, files, fs: denoFileSystem }

    await resetDemo(sql, options, DAY)
    const first = await sql`SELECT id, kind, file_key FROM post_videos ORDER BY kind`
    expect(first).toHaveLength(2)

    await resetDemo(sql, options, DAY)
    expect(await sql`SELECT id, kind, file_key FROM post_videos ORDER BY kind`).toEqual(first)
    expect([...files.stored.keys()].filter((key) => key.startsWith(`blog/videos/`))).toHaveLength(2)
  })
})

Deno.test("a post a file moved earlier publishes and mails on the new day, once, across a reset (#3191)", async () => {
  await withSchema(async (sql) => {
    const wednesday = new Date(Date.now() + 2 * DAY_MS)
    const friday = new Date(+wednesday + 2 * DAY_MS)
    const [seed] = await readSeedPosts(denoFileSystem)
    const file = (publishAt: Date) => ({
      ...seed,
      fields: { ...seed.fields, slug: "weekly", title: "Weekly", translationOf: null },
      translationOf: null,
      publishAt,
      newsletter: true,
      devto: false,
    })
    await upsertSeedPosts(sql, [file(friday)])
    await upsertSeedPosts(sql, [file(wednesday)])
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null }, DAY)

    const processor = createOutboxProcessor({
      sql,
      mail: {
        store: createPostgresAuthStore(sql),
        sender: null,
        brand: { webAppUrl: "http://app.localhost" },
        log: () => {},
      },
      subscribers: { ...SUBSCRIBERS, siteUrl: "https://www.example.com" },
      fetcher: () => Promise.resolve(new Response("<h1>Weekly</h1>")),
      lane: { only: [BLOG_PUBLISH_JOB] },
    })
    const state = async () => {
      const [post] = await sql<{ id: string }[]>`
        SELECT id, status, version, published_at FROM blog_posts WHERE slug = 'weekly'
      `
      const [{ issues }] = await sql<{ issues: number }[]>`
        SELECT COUNT(*)::int AS issues FROM subscriber_issue_content WHERE issue_id = ${post.id}
      `
      return { ...post, issues }
    }
    const { id } = await state()
    // Reaching Wednesday: every time of the post moves back by the same interval.
    const shift = +wednesday - Date.now() + 1000
    await sql`
      UPDATE blog_posts SET publish_at = publish_at - ${shift} * interval '1 millisecond'
      WHERE id = ${id}
    `
    await sql`
      UPDATE outbox_events SET available_at = available_at - ${shift} * interval '1 millisecond'
      WHERE aggregate_id = ${id} AND processed_at IS NULL
    `
    await processor.drainOnce()
    const published = await state()
    expect(published).toMatchObject({ status: "published", issues: 1 })

    // Friday: the job of the old date runs and finds the post settled.
    const fridayJobs = await sql`
      UPDATE outbox_events SET available_at = now() - interval '1 second'
      WHERE aggregate_id = ${id} AND event_kind = ${BLOG_PUBLISH_JOB} AND processed_at IS NULL
      RETURNING id
    `
    expect(fridayJobs).toHaveLength(1)
    expect(await processor.drainOnce()).toMatchObject({ claimed: 1, failed: 0 })
    expect(await state()).toEqual(published)
  })
})

/** Each sample item's photos, with the image row behind each one. */
async function catalogPhotos(sql: postgres.Sql) {
  return await sql<
    { itemId: string; id: string; objectKey: string; alt: string; colourId: string | null }[]
  >`
    SELECT p.item_id, p.id, im.object_key, p.alt->>'en' AS alt, p.colour_id
    FROM catalog_photos p JOIN images im ON im.id = p.id ORDER BY p.item_id, p.position
  `
}

const SAMPLE_IDS = SAMPLE_CATALOG_ITEMS.map((item) => item.id)

Deno.test("a reset gives each sample catalog item one photo with a file store, and none without (#1350)", async () => {
  await withSchema(async (sql) => {
    const options = { subscribers: SUBSCRIBERS, admins: null }
    await resetDemo(sql, options, DAY)
    expect(await catalogPhotos(sql)).toHaveLength(0)

    const files = fakeFiles()
    await resetDemo(sql, { ...options, files }, DAY)

    const photos = await catalogPhotos(sql)
    expect(photos.map((photo) => photo.itemId)).toEqual(SAMPLE_IDS)
    expect(photos.map((photo) => photo.colourId)).toEqual(
      SAMPLE_CATALOG_ITEMS.map((item) => item.fields.colours[0]?.id ?? null),
    )
    for (const photo of photos) expect(photo.alt).toBeTruthy()
    expect([...files.stored.keys()].sort()).toEqual(photos.map((photo) => photo.objectKey).sort())
    const jobs = await sql<{ id: string }[]>`
      SELECT aggregate_id AS id FROM outbox_events
      WHERE event_kind = ${IMAGE_PROCESS_JOB} AND processed_at IS NULL
    `
    expect(jobs.map((job) => job.id).sort()).toEqual(photos.map((photo) => photo.id).sort())
  })
})

Deno.test("a second reset queues the old catalog photos' originals and widths for deletion, and no new one", async () => {
  await withSchema(async (sql) => {
    const options = { subscribers: SUBSCRIBERS, admins: null, files: fakeFiles() }
    await resetDemo(sql, options, DAY)
    const old = await catalogPhotos(sql)
    expect(old).toHaveLength(SAMPLE_IDS.length)
    // The width the worker's job would have made of each original.
    for (const photo of old) {
      await sql`
        INSERT INTO image_variants (object_key, image_id, content_type, width, height)
        VALUES (${`${photo.objectKey}/480.webp`}, ${photo.id}, 'image/webp', 480, 640)
      `
    }

    await resetDemo(sql, options, DAY)

    const queued = (await sql<{ objectKey: string }[]>`SELECT object_key FROM file_deletions`)
      .map((row) => row.objectKey)
    for (const photo of old) {
      expect(queued).toContain(photo.objectKey)
      expect(queued).toContain(`${photo.objectKey}/480.webp`)
    }
    const fresh = await catalogPhotos(sql)
    expect(fresh).toHaveLength(SAMPLE_IDS.length)
    for (const photo of fresh) expect(queued).not.toContain(photo.objectKey)
    const images = await sql<{ id: string }[]>`SELECT id FROM images`
    expect(images.map((image) => image.id).sort()).toEqual(fresh.map((photo) => photo.id).sort())
  })
})

Deno.test("seeding the catalog photos again adds nothing", async () => {
  await withSchema(async (sql) => {
    await seedSampleCatalog(sql)
    const files = fakeFiles()
    await seedCatalogPhotos(sql, files)
    const first = await catalogPhotos(sql)
    expect(first).toHaveLength(SAMPLE_IDS.length)

    await seedCatalogPhotos(sql, files)

    expect(await catalogPhotos(sql)).toEqual(first)
    expect(files.stored.size).toBe(SAMPLE_IDS.length)
  })
})

Deno.test("the catalog photo seed leaves an operator's photo alone and skips a deleted item", async () => {
  await withSchema(async (sql) => {
    await seedSampleCatalog(sql)
    const catalog = new PostgresCatalog(sql)
    const actor = { userId: null, requestId: null }
    const [own, deleted, vanishing, ...others] = SAMPLE_IDS
    const ownPhoto = uuidV7()
    await catalog.addPhoto(own, ownPhoto, `catalog/${ownPhoto}/own`, actor)
    const remove = async (id: string) =>
      await catalog.deleteItem(id, (await catalog.getItem(id))!.version, actor)
    await remove(deleted)
    const files = fakeFiles()
    // The third item goes away while its picture is being stored.
    let puts = 0
    const put = async (key: string, bytes: Uint8Array) => {
      if (++puts === 1) await remove(vanishing)
      await files.put(key, bytes)
    }

    await seedCatalogPhotos(sql, { put, delete: files.delete })

    const photos = await catalogPhotos(sql)
    expect(photos.map((photo) => photo.itemId)).toEqual([own, ...others])
    expect(photos[0].id).toBe(ownPhoto)
    expect([...files.stored.keys()].sort()).toEqual(
      photos.slice(1).map((photo) => photo.objectKey).sort(),
    )
  })
})

Deno.test("a catalog photo the store fails to take leaves no stored file, and a retry gives all six", async () => {
  await withSchema(async (sql) => {
    await seedSampleCatalog(sql)
    const files = fakeFiles()
    // The store keeps the third file and then loses its answer.
    let puts = 0
    const put = async (key: string, bytes: Uint8Array) => {
      await files.put(key, bytes)
      if (++puts === 3) throw new Error(`the store did not answer`)
    }
    const flaky = { put, delete: files.delete }
    const keys = async () => (await catalogPhotos(sql)).map((photo) => photo.objectKey).sort()

    await expect(seedCatalogPhotos(sql, flaky)).rejects.toThrow(`the store did not answer`)
    expect([...files.stored.keys()].sort()).toEqual(await keys())

    await seedCatalogPhotos(sql, flaky)
    expect(await keys()).toHaveLength(SAMPLE_IDS.length)
    expect([...files.stored.keys()].sort()).toEqual(await keys())
  })
})

Deno.test("a catalog photo the database refuses has its stored bytes deleted or queued", async () => {
  await withSchema(async (sql) => {
    await seedSampleCatalog(sql)
    await sql.unsafe(`
      CREATE FUNCTION refuse_photo() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'no photo today'; END; $$;
      CREATE TRIGGER refuse_photo BEFORE INSERT ON catalog_photos
      FOR EACH ROW EXECUTE FUNCTION refuse_photo();
    `)
    const files = fakeFiles()

    await expect(seedCatalogPhotos(sql, files)).rejects.toThrow(`no photo today`)
    expect(files.stored.size).toBe(0)

    const refusing = { put: files.put, delete: () => Promise.reject(new Error(`store down`)) }
    await expect(seedCatalogPhotos(sql, refusing)).rejects.toThrow(`no photo today`)
    const queued = await sql<{ objectKey: string }[]>`SELECT object_key FROM file_deletions`
    expect(queued.map((row) => row.objectKey)).toEqual([...files.stored.keys()])
    expect(files.stored.size).toBe(1)
  })
})
