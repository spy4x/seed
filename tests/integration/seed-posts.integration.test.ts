/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { createLogger } from "@spy4x/platform/universal/logger"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { BLOG_INDEXNOW_JOB, BLOG_PUBLISH_JOB, type BlogPostFields } from "@domain/blog"
import { isSiteLanguage } from "@domain/identity"
import { queueDueBlogJobs } from "@server/blog/blog-publish-job.ts"
import { runJobNow } from "@server/jobs/admin-jobs.ts"
import { enqueueJob } from "@server/jobs/jobs.ts"
import { type BlogActor, PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { readMovedPost } from "@server/blog/public-blog.ts"
import { type SeedPost, upsertSeedPosts } from "@server/blog/seed-posts.ts"
import { drainJobs } from "./demo.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Seed's own post files against a real Postgres with every migration applied, after an operator
 * changed a post's address in the admin panel.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `seed_posts_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 5,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

/** A new operator, as the actor of the admin writes. */
async function operator(sql: postgres.Sql): Promise<BlogActor> {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, last_name, role)
    SELECT id, 'Maya', 'Chen', 3 FROM auth_user RETURNING id
  `
  return { userId: id, requestId: `req-${id}` }
}

/** One time for every file, so a load of the same files sees no change. */
const YESTERDAY = new Date(Date.now() - 86_400_000)

/** A post file as `readSeedPosts` answers it: published a day ago, not mailed. */
function seedPost(
  slug: string,
  extra: Partial<BlogPostFields> = {},
  translationOf: string | null = null,
): SeedPost {
  return {
    file: `${slug}.md`,
    fields: {
      title: `Post ${slug}`,
      slug,
      description: `About ${slug}.`,
      seoTitle: null,
      tldr: [`First point`],
      topic: `Product`,
      coverUrl: null,
      coverAlt: null,
      authorUrl: null,
      intro: null,
      relatedFeature: null,
      bodyMd: `Hello.`,
      language: `en`,
      translationOf: null,
      ...extra,
    },
    translationOf,
    author: `Anton Shubin`,
    publishAt: YESTERDAY,
    newsletter: false,
    devto: false,
    coverFile: null,
  }
}

interface Row {
  id: string
  slug: string
  title: string
  language: string
  translationOf: string | null
  version: number
}

async function posts(sql: postgres.Sql): Promise<Row[]> {
  return await sql<Row[]>`
    SELECT id, slug, title, language, translation_of, version FROM blog_posts ORDER BY slug
  `
}

Deno.test(`seed posts: two workers inserting the same slug write and announce it once (#2126)`, async () => {
  await withSchema(async (sql) => {
    const files = [seedPost(`hello`)]
    let workers: Promise<PromiseSettledResult<number>[]>
    await sql.begin(async (tx) => {
      // Allow both lookups, but hold both INSERTs until neither worker can see the other's post.
      await tx`LOCK TABLE blog_posts IN SHARE MODE`
      workers = Promise.allSettled([upsertSeedPosts(sql, files), upsertSeedPosts(sql, files)])
      for (let attempt = 0; attempt < 200; attempt++) {
        const waiting = await tx`
          SELECT pid FROM pg_locks WHERE relation = 'blog_posts'::regclass
            AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
            AND mode = 'RowExclusiveLock' AND NOT granted
        `
        if (waiting.length === 2) return
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      throw new Error(`Both seed workers did not reach INSERT within 10 seconds`)
    })
    const counts = (await workers!).map((result) => {
      if (result.status === `rejected`) throw result.reason
      return result.value
    })
    expect(counts.sort()).toEqual([0, 1])
    const rows = await posts(sql)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ slug: `hello`, version: 1 })
    const jobs =
      await sql`SELECT aggregate_id FROM outbox_events WHERE event_kind = 'blog.indexnow'`
    expect(jobs.map((job) => job.aggregateId)).toEqual([rows[0].id])
  })
})

Deno.test(`seed posts: an unrelated translation conflict rolls back the load (#2126)`, async () => {
  await withSchema(async (sql) => {
    expect(await upsertSeedPosts(sql, [])).toBe(0)
    await expect(upsertSeedPosts(sql, [
      seedPost(`hello`),
      seedPost(`hallo`, { language: `de` }, `hello`),
      seedPost(`guten-tag`, { language: `de` }, `hello`),
    ])).rejects.toThrow(`blog_posts_translation_language_unique`)
    expect(await posts(sql)).toHaveLength(0)
  })
})

Deno.test(`seed posts: only live originals take their creation date from publication (#2315)`, async () => {
  await withSchema(async (sql) => {
    const published = new Date(`2025-01-01`)
    const imported = new Date(`2025-02-01`)
    const edited = new Date(`2025-03-01`)
    const future = new Date(`2025-04-01`)
    const files = [
      { ...seedPost(`hello`), publishAt: published },
      { ...seedPost(`hallo`, { language: `de` }, `hello`), publishAt: published },
      { ...seedPost(`later`), publishAt: future },
      { ...seedPost(`spaeter`, { language: `de` }, `later`), publishAt: future },
    ]
    const dates = () =>
      sql`SELECT slug, created_at, updated_at, published_at FROM blog_posts ORDER BY slug`.values()
    const initial = [
      [`hallo`, imported, imported, published],
      [`hello`, published, published, published],
      [`later`, imported, imported, null],
      [`spaeter`, imported, imported, null],
    ]
    await upsertSeedPosts(sql, files, imported)
    expect(await dates()).toEqual(initial)
    expect(await upsertSeedPosts(sql, files, new Date(`2025-02-02`))).toBe(0)
    expect(await dates()).toEqual(initial)
    files[1].fields.title = `Guten Tag`
    expect(await upsertSeedPosts(sql, files, edited)).toBe(1)
    expect(await dates()).toEqual([[`hallo`, imported, edited, published], ...initial.slice(1)])
  })
})

Deno.test(`seed posts: a post file whose post moved with Change URL updates that post, and its old address still redirects (#758)`, async (t) => {
  await withSchema(async (sql) => {
    const blog = new PostgresBlogRepository(sql)
    const maya = await operator(sql)
    const files = (title = `Post hello`) => [
      seedPost(`hello`, { title }),
      seedPost(`hallo`, { language: `de` }, `hello`),
    ]
    await upsertSeedPosts(sql, files())
    for (const { id, version, slug } of await posts(sql)) {
      await blog.changeUrl(id, version, `${slug}-moved`, maya)
    }
    const [translation, original] = await posts(sql)

    await t.step(
      `a load with a changed file updates the moved post instead of adding a copy`,
      async () => {
        expect(await upsertSeedPosts(sql, files(`A new title`))).toBe(1)
        const rows = await posts(sql)
        expect(rows.map(({ id, slug }) => [id, slug])).toEqual([
          [translation.id, `hallo-moved`],
          [original.id, `hello-moved`],
        ])
        expect(rows[1].title).toBe(`A new title`)
      },
    )

    await t.step(`the translation keeps its own row, language and original`, async () => {
      const [hallo] = await posts(sql)
      expect(hallo.language).toBe(`de`)
      expect(hallo.translationOf).toBe(original.id)
    })

    await t.step(`only served languages redirect to the post's new address`, async () => {
      expect(await readMovedPost(sql, `hello`)).toEqual({ language: `en`, slug: `hello-moved` })
      expect(await readMovedPost(sql, `hallo`)).toEqual(
        isSiteLanguage(`de`) ? { language: `de`, slug: `hallo-moved` } : null,
      )
    })

    await t.step(`a second load of the same files writes nothing`, async () => {
      expect(await upsertSeedPosts(sql, files(`A new title`))).toBe(0)
    })
  })
})

Deno.test(`seed posts: a new file at the old slug of an operator's own moved post leaves that post as it is (#758)`, async () => {
  await withSchema(async (sql) => {
    const blog = new PostgresBlogRepository(sql)
    const maya = await operator(sql)
    const own = uuidV7()
    await blog.create(
      own,
      { ...seedPost(`launch`).fields, title: `Our launch`, bodyMd: `Ours.` },
      maya,
    )
    await blog.publish(own, 1, null, null, maya)
    await blog.changeUrl(own, 2, `our-launch`, maya)

    expect(await upsertSeedPosts(sql, [seedPost(`launch`)])).toBe(1)

    const [ours] = await sql<{ title: string; bodyMd: string; version: number }[]>`
      SELECT title, body_md, version FROM blog_posts WHERE id = ${own}
    `
    expect(ours).toEqual({ title: `Our launch`, bodyMd: `Ours.`, version: 3 })
    expect((await posts(sql)).map(({ slug }) => slug)).toEqual([`launch`, `our-launch`])
  })
})

/** Loads `files` while recording each `warn` line of its logger, and answers both. */
async function loadLogged(
  sql: postgres.Sql,
  files: SeedPost[],
): Promise<{ written: number; warnings: string[] }> {
  const warnings: string[] = []
  const log = createLogger({
    write: (line, level) => void (level === `warn` && warnings.push(line)),
  })
  const written = await upsertSeedPosts(sql, files, new Date(), log)
  return { written, warnings }
}

/** Creates an operator's own published post at `slug`, and answers its id. */
async function operatorPost(sql: postgres.Sql, slug: string): Promise<string> {
  const blog = new PostgresBlogRepository(sql)
  const id = uuidV7()
  await blog.create(
    id,
    { ...seedPost(slug).fields, title: `Our ${slug}`, bodyMd: `Ours.` },
    await operator(sql),
  )
  return id
}

Deno.test(`seed posts: a file at the slug of an operator's own post skips that file and leaves the post as it is (#1247)`, async (t) => {
  await withSchema(async (sql) => {
    const own = await operatorPost(sql, `launch`)
    const [before] = await posts(sql)

    await t.step(`the load writes nothing and logs the skipped file`, async () => {
      const { written, warnings } = await loadLogged(sql, [seedPost(`launch`)])
      expect(written).toBe(0)
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toContain(`launch.md`)
    })

    await t.step(
      `the operator's post keeps its title, body and version, and gains no copy`,
      async () => {
        const [ours] = await sql<{ title: string; bodyMd: string; version: number }[]>`
        SELECT title, body_md, version FROM blog_posts WHERE id = ${own}
      `
        expect(ours).toEqual({ title: `Our launch`, bodyMd: `Ours.`, version: before.version })
        expect((await posts(sql)).map(({ id }) => id)).toEqual([own])
      },
    )

    await t.step(`a translation file at the operator's slug is skipped the same way`, async () => {
      const { written } = await loadLogged(sql, [
        seedPost(`hello`),
        seedPost(`launch`, { language: `de` }, `hello`),
      ])
      expect(written).toBe(1)
      const rows = await posts(sql)
      expect(rows.map(({ slug, title }) => [slug, title])).toEqual([
        [`hello`, `Post hello`],
        [`launch`, `Our launch`],
      ])
    })
  })
})

Deno.test(`seed posts: two files that resolve to one renamed post write it at most once per load (#1247)`, async (t) => {
  await withSchema(async (sql) => {
    const blog = new PostgresBlogRepository(sql)
    await upsertSeedPosts(sql, [seedPost(`hello`)])
    const [moved] = await posts(sql)
    await blog.changeUrl(moved.id, moved.version, `hello-new`, await operator(sql))
    const [renamed] = await posts(sql)
    const files = [
      seedPost(`hello`, { title: `Old file` }),
      seedPost(`hello-new`, { title: `New file` }),
    ]

    await t.step(
      `the file at the post's current slug owns it; the old one is skipped and logged`,
      async () => {
        const { written, warnings } = await loadLogged(sql, files)
        expect(written).toBe(1)
        expect(warnings).toHaveLength(1)
        expect(warnings[0]).toContain(`hello.md`)
        const rows = await posts(sql)
        expect(rows.map(({ id, slug, title }) => [id, slug, title])).toEqual([
          [moved.id, `hello-new`, `New file`],
        ])
        expect(rows[0].version).toBe(renamed.version + 1)
      },
    )

    await t.step(`a second load of the same files writes nothing`, async () => {
      expect((await loadLogged(sql, files)).written).toBe(0)
    })

    await t.step(`a translation of the skipped file is skipped too`, async () => {
      const { written, warnings } = await loadLogged(sql, [
        ...files,
        seedPost(`hallo`, { language: `de` }, `hello`),
      ])
      expect(written).toBe(0)
      expect(warnings.at(-1)).toContain(`hallo.md`)
      expect((await posts(sql)).map(({ slug }) => slug)).toEqual([`hello-new`])
    })
  })
})

Deno.test(`seed posts: a translation whose original is skipped or missing is skipped, not linked or thrown on (#1247)`, async (t) => {
  await withSchema(async (sql) => {
    const own = await operatorPost(sql, `launch`)

    await t.step(`an operator's post at the original's slug skips both files`, async () => {
      const { written, warnings } = await loadLogged(sql, [
        seedPost(`launch`),
        seedPost(`start`, { language: `de` }, `launch`),
      ])
      expect(written).toBe(0)
      expect(warnings).toHaveLength(2)
      expect(warnings[1]).toContain(`start.md`)
      expect((await posts(sql)).map(({ id }) => id)).toEqual([own])
    })

    await t.step(`a translation of a post that does not exist is skipped`, async () => {
      const { written, warnings } = await loadLogged(sql, [
        seedPost(`hallo`, { language: `de` }, `nowhere`),
      ])
      expect(written).toBe(0)
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toContain(`hallo.md`)
      expect((await posts(sql)).map(({ id }) => id)).toEqual([own])
    })
  })
})

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** A `blog.publish` job waiting for a post, and what a worker has done with it. */
interface Waiting {
  /** When it was queued to run, from the post's time (`post`) or from now. */
  at: { post: number } | { now: number }
  /** A worker took it, failed and set its retry for later. */
  retrying?: boolean
  /** A worker took it and released it while shutting down. */
  released?: boolean
}

/** When each unprocessed `blog.publish` job of post `id` runs, earliest first. */
async function publishTimes(sql: postgres.Sql, id: string): Promise<Date[]> {
  const rows = await sql<{ availableAt: Date }[]>`
    SELECT available_at FROM outbox_events
    WHERE aggregate_id = ${id} AND event_kind = ${BLOG_PUBLISH_JOB} AND processed_at IS NULL
    ORDER BY available_at
  `
  return rows.map((row) => row.availableAt)
}

const WAITING_STATES: {
  name: string
  /** `due` is still scheduled although its time passed; `live` still has its newsletter ahead. */
  post: `scheduled` | `due` | `live`
  job: Waiting
  queued: `none` | `at the post's time` | `now`
}[] = [
  {
    name: `a job at the post's time is enough`,
    post: `scheduled`,
    job: { at: { post: 0 } },
    queued: `none`,
  },
  {
    name: `a job before the post's time is enough, as that run queues the later one`,
    post: `scheduled`,
    job: { at: { post: -DAY } },
    queued: `none`,
  },
  {
    name: `a job after the post's time gets an earlier one beside it, once`,
    post: `scheduled`,
    job: { at: { post: 2 * DAY } },
    queued: `at the post's time`,
  },
  {
    name: `a retry's delay past the post's time is kept`,
    post: `due`,
    job: { at: { post: 0 }, retrying: true },
    queued: `none`,
  },
  {
    name: `a job released by a stopping worker is enough`,
    post: `due`,
    job: { at: { post: 0 }, released: true },
    queued: `none`,
  },
  {
    name: `a live post's unsent newsletter does not wait for a future job`,
    post: `live`,
    job: { at: { now: 2 * DAY } },
    queued: `now`,
  },
  {
    name: `a live post's unsent newsletter waits for its retry`,
    post: `live`,
    job: { at: { now: 0 }, retrying: true },
    queued: `none`,
  },
]

for (const state of WAITING_STATES) {
  Deno.test(`seed posts: lost jobs, ${state.name} (#3191)`, async () => {
    await withSchema(async (sql) => {
      const publishAt = new Date(Date.now() + (state.post === `scheduled` ? 2 * DAY : -HOUR))
      const file = { ...seedPost(`later`), publishAt, newsletter: true }
      // A clock before the file's date leaves a due post scheduled.
      const clock = state.post === `due` ? new Date(+publishAt - HOUR) : new Date()
      await upsertSeedPosts(sql, [file], clock)
      const [{ id }] = await posts(sql)
      await sql`DELETE FROM outbox_events`
      const { at, retrying, released } = state.job
      const jobAt = new Date(`post` in at ? +publishAt + at.post : Date.now() + at.now)
      await enqueueJob(sql, BLOG_PUBLISH_JOB, id, { at: jobAt })
      if (retrying) {
        await sql`
          UPDATE outbox_events
          SET claimed_at = now(), attempt_count = 1, available_at = now() + interval '1 hour'
        `
      }
      if (released) {
        // The release gives the attempt back and leaves the row due since its claim.
        const claimedAt = new Date(+jobAt + 5)
        await sql`
          UPDATE outbox_events
          SET claimed_at = ${claimedAt}, attempt_count = 0, available_at = ${claimedAt}
        `
      }
      const before = await publishTimes(sql, id)

      const count = state.queued === `none` ? 0 : 1
      expect(await queueDueBlogJobs(sql)).toBe(count)
      expect(await queueDueBlogJobs(sql)).toBe(0)

      const after = await publishTimes(sql, id)
      expect(after).toHaveLength(before.length + count)
      if (state.queued === `at the post's time`) expect(after).toEqual([publishAt, ...before])
      if (state.queued === `now`) expect(+after[0]).toBeLessThanOrEqual(Date.now())
    })
  })
}

Deno.test(`seed posts: Run now after a file moved its post earlier still queues the earlier time (#3191)`, async () => {
  await withSchema(async (sql) => {
    const wednesday = new Date(Date.now() + DAY)
    const friday = new Date(+wednesday + 2 * DAY)
    await upsertSeedPosts(sql, [{ ...seedPost(`moved`), publishAt: wednesday }])
    const [{ id }] = await posts(sql)
    const [wednesdayJob] = await sql<{ id: string }[]>`
      SELECT id FROM outbox_events WHERE event_kind = ${BLOG_PUBLISH_JOB}
    `
    await enqueueJob(sql, BLOG_PUBLISH_JOB, id, { at: friday })
    const maya = await operator(sql)

    await sql.begin((tx) => runJobNow(tx, wednesdayJob.id, maya.userId, null))
    await drainJobs(sql)

    const [post] = await sql`SELECT status FROM blog_posts WHERE id = ${id}`
    expect(post.status).toBe(`scheduled`)
    expect(await publishTimes(sql, id)).toEqual([wednesday, friday])
  })
})

Deno.test(`seed posts: after a late publish an unchanged file writes nothing and a correction keeps the date (#3191)`, async () => {
  await withSchema(async (sql) => {
    const publishAt = new Date(Date.now() - DAY)
    const original = { ...seedPost(`hello`), publishAt }
    const translation = { ...seedPost(`hallo`, { language: `de` }, `hello`), publishAt }
    await upsertSeedPosts(sql, [original, translation], new Date(+publishAt - HOUR))
    await drainJobs(sql)
    const stored = () =>
      sql<{ slug: string; bodyMd: string; publishedAt: Date; version: number }[]>`
        SELECT slug, body_md, published_at, version FROM blog_posts ORDER BY slug
      `
    const published = await stored()
    expect(published.map((post) => +post.publishedAt > +publishAt)).toEqual([true, true])
    const announced = () =>
      sql`SELECT id FROM outbox_events WHERE event_kind = ${BLOG_INDEXNOW_JOB} ORDER BY id`
    const before = await announced()

    expect(await upsertSeedPosts(sql, [original, translation])).toBe(0)
    expect(await stored()).toEqual(published)
    expect(await announced()).toEqual(before)

    const corrected = [original, translation].map((file) => ({
      ...file,
      fields: { ...file.fields, bodyMd: `Corrected.` },
    }))
    expect(await upsertSeedPosts(sql, corrected)).toBe(2)
    expect(await stored()).toEqual(
      published.map((post) => ({ ...post, bodyMd: `Corrected.`, version: post.version + 1 })),
    )
  })
})
