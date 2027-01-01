/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { OutboxEvent } from "@spy4x/server/outbox"
import {
  BLOG_CROSSPOST_JOB,
  type BlogChannelFields,
  type BlogPostFields,
  BlogSharingError,
  parseBlogChannelFields,
} from "@domain/blog"
import { PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { SAMPLE_CHANNELS, seedSampleSharing } from "@server/blog/sample-sharing.ts"
import {
  PostgresSharingRepository,
  type SharingActor,
} from "@server/blog/postgres-sharing-repository.ts"
import {
  blogCrosspostJob,
  type BlogCrosspostSetup,
  DEVTO_KEY_MISSING,
  DevtoCrosspostError,
} from "@server/blog/blog-crosspost-job.ts"
import { applyMigrations, migrationNames } from "./migrations.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Sharing channels against a real Postgres: the migration that turns Dev.to cross-posts into
 * shares, the Dev.to job's share row, the channel writes and the gap counts. Needs `DB_HOST`,
 * `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); it fails when they are missing
 * rather than skipping.
 */

const SHARING_MIGRATION = `2026_12_15_0002_blog_sharing_channels.sql`
const DELAY_MIGRATION = `2027_02_10_0026_blog_copy_delay.sql`
const AUTO_POST_MIGRATION = `2026_12_16_0002_blog_auto_post.sql`
const YOUTUBE_MIGRATION = `2027_01_28_0005_blog_youtube_channel.sql`

/** Runs `body` against a copy of the migrated database, and drops the copy after. */
async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `sharing_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 5,
    transform: postgres.camel,
    database,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, database)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
}

/** Runs `body` against a fresh schema with only `migrations` applied, and drops the schema after. */
async function withMigrations(
  body: (sql: postgres.Sql) => Promise<void>,
  migrations: readonly string[],
): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `sharing_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 5,
    transform: postgres.camel,
    connection: { options: `-c search_path=${schema}` },
    onnotice: () => {},
  })
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    await applyMigrations(sql, migrations)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end({ timeout: 5 })
  }
}

async function operator(sql: postgres.Sql): Promise<SharingActor> {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, last_name, role)
    SELECT id, 'Maya', 'Chen', 3 FROM auth_user RETURNING id
  `
  return { userId: id, requestId: `req-${id}` }
}

function post(slug: string, extra: Partial<BlogPostFields> = {}): BlogPostFields {
  return {
    title: `Post ${slug}`,
    slug,
    description: `About ${slug}.`,
    seoTitle: null,
    tldr: [],
    topic: null,
    coverUrl: null,
    coverAlt: null,
    authorUrl: null,
    intro: null,
    relatedFeature: null,
    bodyMd: `Hello.`,
    language: `en`,
    translationOf: null,
    ...extra,
  }
}

function channel(name: string, extra: Partial<BlogChannelFields> = {}): BlogChannelFields {
  return {
    name,
    kind: `other`,
    address: `https://example.com/${name}`,
    utmSource: name,
    addUtm: true,
    autoPost: false,
    languages: [`en`, `de`],
    startsAt: null,
    ...extra,
  }
}

/** A live post, published now, or at `at` when given. */
async function livePost(
  sql: postgres.Sql,
  actor: SharingActor,
  fields: BlogPostFields,
  at?: string,
): Promise<string> {
  const blog = new PostgresBlogRepository(sql)
  const id = uuidV7()
  await blog.create(id, fields, actor)
  await blog.publish(id, 1, null, null, actor)
  if (at) await sql`UPDATE blog_posts SET published_at = ${at} WHERE id = ${id}`
  return id
}

const shareOf = async (sql: postgres.Sql, postId: string) =>
  await sql<{ status: string; url: string | null; automatic: boolean; error: string | null }[]>`
    SELECT status, url, automatic, error FROM blog_post_shares WHERE post_id = ${postId}
  `

const crosspostEvent = (id: string) =>
  ({ id: uuidV7(), aggregateId: id, eventKind: BLOG_CROSSPOST_JOB }) as OutboxEvent

function devto(create: BlogCrosspostSetup[`client`][`create`]): BlogCrosspostSetup {
  return {
    siteUrl: `https://www.example.com`,
    client: {
      find: () => Promise.resolve({ success: true as const, output: null, error: `` as const }),
      create,
    },
  }
}

Deno.test(`sharing: the migration turns Dev.to cross-posts into one channel and posted shares, and adds nothing when run again`, async () => {
  const names = migrationNames()
  const at = names.indexOf(SHARING_MIGRATION)
  expect(at).toBeGreaterThan(0)
  await withMigrations(async (sql) => {
    for (const [slug, url] of [[`crossed`, `https://dev.to/a/1`], [`plain`, null]] as const) {
      await sql`
        INSERT INTO blog_posts (
          id, slug, title, description, status, publish_at, published_at, language,
          crossposted_at, devto_url
        ) VALUES (
          ${uuidV7()}, ${slug}, ${slug}, 'About.', 'published', now(), now(), 'en', now(), ${url}
        )
      `
    }
    await applyMigrations(sql, names.slice(at))
    await applyMigrations(sql, [SHARING_MIGRATION])

    const channels = await sql`SELECT kind, utm_source, languages, auto_post FROM blog_channels`
    expect(channels).toEqual([
      { kind: `devto`, utmSource: `devto`, languages: [`en`], autoPost: true },
    ])
    const shares = await sql`
      SELECT post.slug, share.status, share.url, share.automatic
      FROM blog_post_shares share JOIN blog_posts post ON post.id = share.post_id
    `
    expect(shares).toEqual([
      { slug: `crossed`, status: `posted`, url: `https://dev.to/a/1`, automatic: true },
    ])
    const [{ devtoUrl }] = await sql`SELECT devto_url FROM blog_posts WHERE slug = 'crossed'`
    expect(devtoUrl).toBe(`https://dev.to/a/1`)
  }, names.slice(0, at))
})

Deno.test(`sharing: the auto-post migration turns on only Dev.to channels, and a second run turns nothing back on`, async () => {
  const names = migrationNames()
  const at = names.indexOf(AUTO_POST_MIGRATION)
  expect(at).toBeGreaterThan(0)
  await withMigrations(async (sql) => {
    for (const kind of [`devto`, `telegram`]) {
      await sql`
        INSERT INTO blog_channels (id, name, kind, address, utm_source, languages)
        VALUES (${uuidV7()}, ${kind}, ${kind}, ${`https://example.com/${kind}`}, ${kind}, '{en}')
      `
    }
    await applyMigrations(sql, names.slice(at))
    const autoPost = async () => await sql`SELECT kind, auto_post FROM blog_channels ORDER BY kind`
    expect(await autoPost()).toEqual([
      { kind: `devto`, autoPost: true },
      { kind: `telegram`, autoPost: false },
    ])

    await sql`UPDATE blog_channels SET auto_post = false`
    await applyMigrations(sql, [AUTO_POST_MIGRATION])
    expect(await autoPost()).toEqual([
      { kind: `devto`, autoPost: false },
      { kind: `telegram`, autoPost: false },
    ])
  }, names.slice(0, at))
})

Deno.test(`sharing: the copy delay migration starts at zero and preserves edits on replay`, async () => {
  const names = migrationNames()
  const at = names.indexOf(DELAY_MIGRATION)
  expect(at).toBeGreaterThan(0)
  await withMigrations(async (sql) => {
    await sql`
      INSERT INTO blog_channels (id, name, kind, address, utm_source, languages)
      VALUES (${uuidV7()}, 'Copy', 'devto', 'https://example.com', 'copy', '{en}')
    `
    await applyMigrations(sql, [DELAY_MIGRATION])
    expect(await sql`SELECT copy_delay_days FROM blog_channels`).toEqual([{ copyDelayDays: 0 }])
    await sql`UPDATE blog_channels SET copy_delay_days = 365`
    await applyMigrations(sql, [DELAY_MIGRATION])
    expect(await sql`SELECT copy_delay_days FROM blog_channels`).toEqual([{ copyDelayDays: 365 }])
    for (const days of [-1, 366]) {
      await expect(sql`UPDATE blog_channels SET copy_delay_days = ${days}`).rejects.toThrow(
        /check constraint/,
      )
    }
    await expect(sql`UPDATE blog_channels SET kind = 'telegram'`).rejects.toThrow(
      /check constraint/,
    )
  }, names.slice(0, at))
})

Deno.test(`sharing: copy delays survive old clients, repeated creates and stale edits independently`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    await seedSampleSharing(sql)
    const samples = (await sharing.channels()).channels
    expect(samples.map((row) => row.copyDelayDays)).toEqual([0, 0, 0, 0])
    const postId = await livePost(sql, maya, post(`copies`))
    for (const kind of [`devto`, `hashnode`] as const) {
      const id = uuidV7()
      const fields = channel(kind, { kind })
      const delayed = { ...fields, copyDelayDays: 3 }
      const made = await sharing.createChannel(id, delayed, maya)
      expect(made).toMatchObject({ copyDelayDays: 3 })
      expect(await sharing.createChannel(id, fields, maya)).toEqual(made)
      expect(await sharing.updateChannel(id, 1, fields, maya)).toMatchObject({ copyDelayDays: 3 })
      await expect(sharing.updateChannel(id, 1, { ...fields, copyDelayDays: 9 }, maya))
        .rejects.toThrow(BlogSharingError)
      expect((await sharing.channels()).channels.find((row) => row.id === id))
        .toMatchObject({ copyDelayDays: 3, version: 2 })
      expect(await sharing.updateChannel(id, 2, { ...fields, copyDelayDays: 0 }, maya))
        .toMatchObject({ copyDelayDays: 0 })
      await sharing.updateChannel(id, 3, delayed, maya)
      expect((await sharing.postSharing(postId))?.channels.find((row) => row.id === id))
        .toMatchObject({ copyDelayDays: 3 })
      const link = parseBlogChannelFields(channel(kind))
      expect(await sharing.updateChannel(id, 4, link, maya)).toMatchObject({ copyDelayDays: 0 })
    }
    const fresh = await sharing.createChannel(uuidV7(), channel(`fresh`, { kind: `devto` }), maya)
    expect(fresh).toMatchObject({ copyDelayDays: 0 })
  })
})

Deno.test(`sharing: the migration makes no channel when nothing was cross-posted`, async () => {
  await withSchema(async (sql) => {
    expect(await sql`SELECT id FROM blog_channels`).toEqual([])
  })
})

Deno.test(`sharing: the Dev.to job writes the post's share row: posted, failed, or waiting for its key, never over a skip`, async (t) => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    await sharing.createChannel(uuidV7(), channel(`devto`, { kind: `devto`, autoPost: true }), maya)

    await t.step(
      `a cross-post records a posted, automatic row with the article's address`,
      async () => {
        const id = await livePost(sql, maya, post(`posted`))
        const setup = devto(() =>
          Promise.resolve({
            success: true as const,
            output: { id: 1, url: `https://dev.to/seed/posted` },
            error: `` as const,
          })
        )
        await blogCrosspostJob({ sql, setup, log: () => {} })(crosspostEvent(id))
        expect(await shareOf(sql, id)).toEqual([
          { status: `posted`, url: `https://dev.to/seed/posted`, automatic: true, error: null },
        ])
      },
    )

    await t.step(
      `a Dev.to error keeps the row to do and says why, while the job still fails`,
      async () => {
        const id = await livePost(sql, maya, post(`failed`))
        const setup = devto(() =>
          Promise.resolve({ success: false as const, output: null, error: `Dev.to answered 503` })
        )
        await expect(blogCrosspostJob({ sql, setup, log: () => {} })(crosspostEvent(id)))
          .rejects.toThrow(DevtoCrosspostError)
        expect(await shareOf(sql, id)).toEqual([
          { status: `todo`, url: null, automatic: true, error: `Dev.to answered 503` },
        ])
      },
    )

    await t.step(`without the key, the row waits for it; a translation gets none`, async () => {
      const id = await livePost(sql, maya, post(`no-key`))
      const german = await livePost(
        sql,
        maya,
        post(`kein-key`, { language: `de`, translationOf: id }),
      )
      for (const each of [id, german]) {
        await blogCrosspostJob({ sql, setup: null, log: () => {} })(crosspostEvent(each))
      }
      expect(await shareOf(sql, id)).toEqual([
        { status: `todo`, url: null, automatic: true, error: DEVTO_KEY_MISSING },
      ])
      expect(await shareOf(sql, german)).toEqual([])
    })

    await t.step(`a later error leaves a row the operator skipped as it was`, async () => {
      const id = await livePost(sql, maya, post(`skipped`))
      const [{ id: channelId }] = await sql`SELECT id FROM blog_channels WHERE kind = 'devto'`
      await sql`
        INSERT INTO blog_post_shares (id, post_id, channel_id, status, skip_reason)
        VALUES (${uuidV7()}, ${id}, ${channelId}, 'skipped', 'Not for Dev.to')
      `
      await blogCrosspostJob({ sql, setup: null, log: () => {} })(crosspostEvent(id))
      expect(await shareOf(sql, id)).toEqual([
        { status: `skipped`, url: null, automatic: false, error: null },
      ])
    })
  })
})

Deno.test(`sharing: channel writes check names, source tags and versions, and a used channel is only archived`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const id = uuidV7()
    const made = await sharing.createChannel(id, channel(`reddit`), maya)
    expect(await sharing.createChannel(id, channel(`reddit`), maya)).toEqual(made)

    const refusal = async (promise: Promise<unknown>) => {
      try {
        await promise
      } catch (error) {
        if (error instanceof BlogSharingError) return [error.code, error.field]
        throw error
      }
      return null
    }
    expect(
      await refusal(sharing.createChannel(uuidV7(), channel(`REDDIT`, { utmSource: `x` }), maya)),
    )
      .toEqual([`NAME_TAKEN`, `name`])
    expect(
      await refusal(sharing.createChannel(uuidV7(), channel(`hn`, { utmSource: `reddit` }), maya)),
    )
      .toEqual([`UTM_SOURCE_TAKEN`, `utmSource`])
    expect(await refusal(sharing.updateChannel(id, 7, channel(`reddit`), maya)))
      .toEqual([`VERSION_CONFLICT`, null])

    const postId = await livePost(sql, maya, post(`shared`))
    await sharing.setShares(postId, [id], {
      status: `posted`,
      url: `https://reddit.com/1`,
      skipReason: null,
      sharedAt: null,
      restore: null,
    }, maya)
    expect(await refusal(sharing.deleteChannel(id, 1, maya))).toEqual([`HAS_SHARES`, null])
    const archived = await sharing.archiveChannel(id, 1, true, maya)
    expect(archived.archivedAt).not.toBeNull()

    const unused = await sharing.createChannel(uuidV7(), channel(`unused`), maya)
    await sharing.deleteChannel(unused.id, 1, maya)
    const kinds = await sql<{ eventKind: string }[]>`
      SELECT event_kind FROM audit_events WHERE entity_type = 'blog_channel' ORDER BY id
    `
    expect(kinds.map((row) => row.eventKind)).toEqual([
      `blog.channel_created`,
      `blog.channel_archived`,
      `blog.channel_created`,
      `blog.channel_deleted`,
    ])
  })
})

Deno.test(`sharing: channel audit records copyDelayDays only for full-copy kinds`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const devtoId = uuidV7()
    const hashnodeId = uuidV7()
    const telegramId = uuidV7()
    await sharing.createChannel(
      devtoId,
      channel(`devto-delayed`, {
        kind: `devto`,
        address: `https://dev.to/seed`,
        copyDelayDays: 3,
      }),
      maya,
    )
    await sharing.updateChannel(
      devtoId,
      1,
      channel(`devto-delayed`, {
        kind: `devto`,
        address: `https://dev.to/seed`,
        copyDelayDays: 5,
      }),
      maya,
    )
    await sharing.createChannel(
      hashnodeId,
      channel(`hashnode-delayed`, {
        kind: `hashnode`,
        address: `https://hashnode.com/@seed`,
        copyDelayDays: 0,
      }),
      maya,
    )
    await sharing.createChannel(
      telegramId,
      channel(`telegram-link`, {
        kind: `telegram`,
        address: `https://t.me/seed`,
        copyDelayDays: 0,
      }),
      maya,
    )
    const rows = await sql<
      { eventKind: string; entityId: string; details: Record<string, unknown> }[]
    >`
      SELECT event_kind, entity_id, details FROM audit_events
      WHERE entity_type = 'blog_channel'
      ORDER BY id
    `
    expect(rows.map((row) => [row.eventKind, row.entityId, row.details])).toEqual([
      [`blog.channel_created`, devtoId, { name: `devto-delayed`, kind: `devto`, copyDelayDays: 3 }],
      [`blog.channel_updated`, devtoId, { name: `devto-delayed`, kind: `devto`, copyDelayDays: 5 }],
      [
        `blog.channel_created`,
        hashnodeId,
        { name: `hashnode-delayed`, kind: `hashnode`, copyDelayDays: 0 },
      ],
      [`blog.channel_created`, telegramId, { name: `telegram-link`, kind: `telegram` }],
    ])
  })
})

Deno.test(`sharing: the database takes a YouTube channel, whose row is marked posted by hand, and still refuses an unknown kind`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const id = uuidV7()
    const address = `https://www.youtube.com/@seed`
    await sharing.createChannel(id, channel(`video`, { kind: `youtube`, address }), maya)
    const postId = await livePost(sql, maya, post(`filmed`))
    const url = `https://youtu.be/abc`
    await sharing.setShares(postId, [id], {
      status: `posted`,
      url,
      skipReason: null,
      sharedAt: null,
      restore: null,
    }, maya)
    expect(await shareOf(sql, postId))
      .toEqual([{ status: `posted`, url, automatic: false, error: null }])

    await expect(sql`UPDATE blog_channels SET kind = 'myspace' WHERE id = ${id}`)
      .rejects.toThrow(`blog_channels_kind_check`)
  })
})

Deno.test(`sharing: the YouTube migration keeps the channels there, adds the kind, and can run again`, async () => {
  const names = migrationNames()
  const at = names.indexOf(YOUTUBE_MIGRATION)
  expect(at).toBeGreaterThan(0)
  await withMigrations(async (sql) => {
    const add = (kind: string) =>
      sql`
        INSERT INTO blog_channels (id, name, kind, address, utm_source, languages)
        VALUES (${uuidV7()}, ${kind}, ${kind}, 'https://example.com', ${kind}, '{en}')
      `
    await add(`linkedin`)
    await expect(add(`youtube`)).rejects.toThrow(`blog_channels_kind_check`)
    await applyMigrations(sql, [YOUTUBE_MIGRATION])
    await add(`youtube`)
    await applyMigrations(sql, [YOUTUBE_MIGRATION])
    await add(`other`)
    await expect(add(`myspace`)).rejects.toThrow(`blog_channels_kind_check`)
    expect(await sql`SELECT kind FROM blog_channels ORDER BY kind`)
      .toEqual([{ kind: `linkedin` }, { kind: `other` }, { kind: `youtube` }])
  }, names.slice(0, at))
})

Deno.test(`sharing: the gaps count old posts, cover translations, respect start dates and drop archived channels`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const all = await sharing.createChannel(uuidV7(), channel(`all`), maya)
    const later = await sharing.createChannel(
      uuidV7(),
      channel(`later`, { startsAt: `2026-06-01T00:00:00.000Z` }),
      maya,
    )
    const old = await livePost(sql, maya, post(`old`), `2020-01-01T00:00:00.000Z`)
    const recent = await livePost(sql, maya, post(`recent`))
    const german = await livePost(sql, maya, post(`neu`, { language: `de`, translationOf: recent }))

    expect((await sharing.gaps()).toDo).toEqual({ [old]: 1, [recent]: 2, [german]: 2 })

    const none = { url: null, skipReason: null, sharedAt: null, restore: null }
    await sharing.setShares(recent, [all.id], { ...none, status: `posted` }, maya)
    await sharing.setShares(recent, [later.id], { ...none, status: `suggested` }, maya)
    expect((await sharing.gaps()).toDo).toEqual({ [old]: 1 })

    await sharing.setShares(german, [all.id], { ...none, status: `todo` }, maya)
    expect((await sharing.gaps()).toDo).toEqual({ [old]: 1, [german]: 1 })
    await sharing.setShares(german, [all.id], { ...none, status: `none` }, maya)

    await sharing.setShares(old, [all.id], { ...none, status: `skipped`, skipReason: `Old` }, maya)
    expect((await sharing.gaps()).toDo).toEqual({})

    const third = await sharing.createChannel(uuidV7(), channel(`third`), maya)
    expect(Object.keys((await sharing.gaps()).toDo)).toHaveLength(3)
    await sharing.archiveChannel(third.id, 1, true, maya)
    expect(await sharing.gaps()).toEqual({ activeChannels: 2, toDo: {} })
  })
})

Deno.test(`sharing: a pending publish excludes suggested rows and Dev.to translations`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const devto = await sharing.createChannel(
      uuidV7(),
      channel(`devto`, { kind: `devto`, autoPost: true }),
      maya,
    )
    const telegram = await sharing.createChannel(
      uuidV7(),
      channel(`telegram`, { kind: `telegram`, autoPost: true }),
      maya,
    )
    const original = await livePost(sql, maya, post(`original`))
    const german = await livePost(
      sql,
      maya,
      post(`german`, { language: `de`, translationOf: original }),
    )
    expect((await sharing.postSharing(german))?.posting).toEqual(new Set([telegram.id]))

    const change = { url: null, skipReason: null, sharedAt: null, restore: null }
    await sharing.setShares(original, [telegram.id], { ...change, status: `suggested` }, maya)
    expect((await sharing.postSharing(original))?.posting).toEqual(new Set([devto.id]))
    expect((await sharing.postSharing(german))?.posting).toEqual(new Set())
    await sharing.setShares(german, [telegram.id], { ...change, status: `todo` }, maya)
    expect((await sharing.postSharing(german))?.posting).toEqual(new Set([telegram.id]))
  })
})

Deno.test(`sharing: none deletes only rows without results`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const first = await sharing.createChannel(uuidV7(), channel(`first`), maya)
    const second = await sharing.createChannel(uuidV7(), channel(`second`), maya)
    const postId = await livePost(sql, maya, post(`results`))
    const ids = [first.id, second.id]
    const change = { url: null, skipReason: null, sharedAt: null, restore: null }
    await sharing.setShares(postId, ids, { ...change, status: `posted` }, maya)
    await sharing.enterResults(postId, first.id, {
      views: 12,
      reactions: null,
      comments: null,
      score: null,
    }, maya)
    await sharing.setShares(postId, ids, { ...change, status: `none` }, maya)
    const read = await sharing.postSharing(postId)
    expect([...read!.own.keys()]).toEqual([first.id])
    expect(read!.results.get(read!.own.get(first.id)!.id)?.views).toBe(12)
  })
})

Deno.test(`sharing: setShares rejects a draft without writing a row`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const { id } = await sharing.createChannel(uuidV7(), channel(`manual`), maya)
    const draft = uuidV7()
    await new PostgresBlogRepository(sql).create(draft, post(`draft`), maya)
    await expect(sharing.setShares(draft, [id], {
      status: `todo`,
      url: null,
      skipReason: null,
      sharedAt: null,
      restore: null,
    }, maya)).rejects.toMatchObject({ code: `NOT_PUBLISHED` })
    expect(await shareOf(sql, draft)).toEqual([])
  })
})

Deno.test(`sharing: a manual edit clears the automatic flag on an existing share`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const { id } = await sharing.createChannel(uuidV7(), channel(`devto`, { kind: `devto` }), maya)
    const postId = await livePost(sql, maya, post(`manual`))
    const posted = { status: `posted`, url: null, skipReason: null, sharedAt: null } as const
    await sharing.setShares(postId, [id], {
      ...posted,
      restore: { automatic: true, error: null },
    }, maya)
    expect((await shareOf(sql, postId))[0].automatic).toBe(true)
    await sharing.setShares(postId, [id], { ...posted, restore: null }, maya)
    expect((await shareOf(sql, postId))[0].automatic).toBe(false)
  })
})

Deno.test(`sharing: Undo puts an automatic posted row back with its date, flag and error`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const devto = await sharing.createChannel(uuidV7(), channel(`devto`, { kind: `devto` }), maya)
    const postId = await livePost(sql, maya, post(`undone`))
    const sharedAt = `2026-11-02T09:30:00.000Z`
    await sql`
      INSERT INTO blog_post_shares
        (id, post_id, channel_id, status, url, shared_at, automatic, error)
      VALUES (
        ${uuidV7()}, ${postId}, ${devto.id}, 'posted', 'https://dev.to/seed/undone', ${sharedAt},
        true, 'Dev.to answered 503 once'
      )
    `
    const none = { url: null, skipReason: null, sharedAt: null, restore: null }
    await sharing.setShares(postId, [devto.id], { ...none, status: `todo` }, maya)
    await sharing.setShares(postId, [devto.id], {
      status: `posted`,
      url: `https://dev.to/seed/undone`,
      skipReason: null,
      sharedAt,
      restore: { automatic: true, error: `Dev.to answered 503 once` },
    }, maya)
    const [row] = await sql`
      SELECT status, url, shared_at, automatic, error FROM blog_post_shares
      WHERE post_id = ${postId}
    `
    expect(row).toEqual({
      status: `posted`,
      url: `https://dev.to/seed/undone`,
      sharedAt: new Date(sharedAt),
      automatic: true,
      error: `Dev.to answered 503 once`,
    })
  })
})

Deno.test(`sharing: numbers typed by hand are kept per share, the latest first`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const hn = await sharing.createChannel(uuidV7(), channel(`hn`, { kind: `hackernews` }), maya)
    const postId = await livePost(sql, maya, post(`numbers`))
    const counts = { views: null, reactions: null, comments: 4, score: 12 }
    const none = { url: null, skipReason: null, sharedAt: null, restore: null }
    await expect(sharing.enterResults(postId, hn.id, counts, maya)).rejects.toThrow(
      BlogSharingError,
    )
    await sharing.setShares(postId, [hn.id], { ...none, status: `posted` }, maya)
    await sharing.enterResults(postId, hn.id, counts, maya)
    await sharing.enterResults(postId, hn.id, { ...counts, score: 30 }, maya)
    const read = await sharing.postSharing(postId)
    const share = read!.own.get(hn.id)!
    expect(read!.results.get(share.id)).toMatchObject({ source: `hand`, score: 30, comments: 4 })
  })
})

Deno.test(`sharing: postSharing returns shortUrls only for SENT Shorts`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const yt = await sharing.createChannel(
      uuidV7(),
      channel(`youtube`, { kind: `youtube`, address: `https://www.youtube.com/@seed` }),
      maya,
    )
    const postId = await livePost(sql, maya, post(`short-link`))
    const shortId = uuidV7()
    await sql`
      INSERT INTO post_videos
        (id, post_id, kind, file_key, content_type, size, status, cut_version, approved_at)
      VALUES (${shortId}, ${postId}, 2, 'blog/videos/s.mp4', 'video/mp4', 100, 2, 1,
        CURRENT_TIMESTAMP)
    `
    const sendId = uuidV7()
    await sql`
      INSERT INTO post_video_sends (id, video_id, channel_id, cut_version, status, url)
      VALUES (${sendId}, ${shortId}, ${yt.id}, 1, 1, NULL)
    `
    expect((await sharing.postSharing(postId))!.shortUrls.size).toBe(0)

    const shortUrl = `https://www.youtube.com/watch?v=shortSent01`
    await sql`
      UPDATE post_video_sends SET status = 2, url = ${shortUrl} WHERE id = ${sendId}
    `
    expect((await sharing.postSharing(postId))!.shortUrls.get(yt.id)).toBe(shortUrl)

    await sql`UPDATE post_video_sends SET status = 4 WHERE id = ${sendId}`
    expect((await sharing.postSharing(postId))!.shortUrls.size).toBe(0)
  })
})

Deno.test(`sharing: seedSampleSharing reruns idempotently after a newer English post`, async () => {
  await withSchema(async (sql) => {
    const maya = await operator(sql)
    const sharing = new PostgresSharingRepository(sql)
    const sampleIds = SAMPLE_CHANNELS.map((row) => row.id)
    const counts = async () => ({
      channels: (await sql`SELECT id FROM blog_channels WHERE id IN ${sql(sampleIds)}`).length,
      shares: (await sql`SELECT id FROM blog_post_shares WHERE channel_id IN ${sql(sampleIds)}`)
        .length,
      results: (await sql`SELECT id FROM blog_share_results`).length,
    })

    // No published English posts: creates sample channels, no shares or results.
    await seedSampleSharing(sql)
    expect(await counts()).toEqual({ channels: 4, shares: 0, results: 0 })

    // A non-sample channel share must not block the first sample seed.
    const other = await sharing.createChannel(uuidV7(), channel(`own`), maya)
    const first = await livePost(sql, maya, post(`first`), `2026-01-01T00:00:00Z`)
    await sql`
      INSERT INTO blog_post_shares (id, post_id, channel_id, status)
      VALUES (${uuidV7()}, ${first}, ${other.id}, 'posted')
    `
    await seedSampleSharing(sql)
    expect(await counts()).toEqual({ channels: 4, shares: 2, results: 1 })
    const firstSampleShares = await sql<{ id: string }[]>`
      SELECT id FROM blog_post_shares WHERE post_id = ${first} AND channel_id IN ${sql(sampleIds)}
    `
    expect(firstSampleShares.length).toBe(2)

    // Repeat run with no new posts adds nothing.
    await seedSampleSharing(sql)
    expect(await counts()).toEqual({ channels: 4, shares: 2, results: 1 })

    // Publishing a newer English post and rerunning adds no shares or results.
    const newer = await livePost(sql, maya, post(`newer`), `2026-01-02T00:00:00Z`)
    await seedSampleSharing(sql)
    expect(await counts()).toEqual({ channels: 4, shares: 2, results: 1 })
    expect((await sql`SELECT id FROM blog_post_shares WHERE post_id = ${newer}`).length).toBe(0)

    // Even with only one sample channel share left, rerunning skips adding more.
    const [, , hackerNews] = SAMPLE_CHANNELS
    await sql`DELETE FROM blog_post_shares WHERE channel_id != ${hackerNews.id}`
    await seedSampleSharing(sql)
    expect(await counts()).toEqual({ channels: 4, shares: 1, results: 0 })
  })
})
