/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { buildDataExport } from "@server/jobs/data-export.ts"
import { unzip } from "./data-export-zip.ts"
import { team, withSchema } from "./group-team.ts"

/**
 * Blog comments and one-time purchases in a person's data export, against a real Postgres built
 * from schema.sql. Needs "DB_HOST", "DB_USER", "DB_PASS" and "DB_NAME"
 * (`test:integration:throwaway`); it fails when they are missing.
 */

Deno.test("data export: lists the person's blog comments across all statuses in chronological order without the moderator", async () => {
  await withSchema(async (sql) => {
    const { owner, admin, stranger } = await team(sql)
    const postId = uuidV7()
    await sql`
      INSERT INTO blog_posts (
        id, slug, title, description, body_md, status, publish_at, published_at, author_id, language
      )
      VALUES (
        ${postId}, 'export-post', 'Export post', 'Description', 'Body', 'published',
        '2026-10-01T10:00:00Z', '2026-10-01T10:00:00Z', ${owner}, 'en'
      )
    `
    const firstId = uuidV7()
    const secondId = uuidV7()
    const thirdId = uuidV7()
    const otherId = uuidV7()
    await sql`
      INSERT INTO blog_comments (id, post_id, user_id, body, status, created_at, moderated_at, moderated_by)
      VALUES
        (${thirdId}, ${postId}, ${owner}, 'Pending comment', 'pending',
          '2026-11-03T10:00:00Z', NULL, NULL),
        (${firstId}, ${postId}, ${owner}, 'Approved comment', 'approved',
          '2026-11-01T10:00:00Z', '2026-11-01T12:00:00Z', ${stranger}),
        (${secondId}, ${postId}, ${owner}, 'Removed comment', 'removed',
          '2026-11-02T10:00:00Z', '2026-11-02T12:00:00Z', ${stranger}),
        (${otherId}, ${postId}, ${stranger}, 'Stranger comment', 'approved',
          '2026-11-01T09:00:00Z', '2026-11-01T11:00:00Z', ${owner})
    `

    const files = unzip(await buildDataExport(sql, owner, new Date()))
    expect(JSON.parse(files[`data.json`]).sections.blog_comments).toEqual([
      {
        id: firstId,
        postId,
        body: `Approved comment`,
        status: `approved`,
        createdAt: `2026-11-01T10:00:00.000Z`,
        moderatedAt: `2026-11-01T12:00:00.000Z`,
      },
      {
        id: secondId,
        postId,
        body: `Removed comment`,
        status: `removed`,
        createdAt: `2026-11-02T10:00:00.000Z`,
        moderatedAt: `2026-11-02T12:00:00.000Z`,
      },
      {
        id: thirdId,
        postId,
        body: `Pending comment`,
        status: `pending`,
        createdAt: `2026-11-03T10:00:00.000Z`,
        moderatedAt: null,
      },
    ])
    expect(files[`blog_comments.csv`].split(`\r\n`)[0])
      .toBe(`\uFEFFid,postId,body,status,createdAt,moderatedAt`)
    const text = Object.values(files).join(`\n`)
    expect(text).not.toContain(`Stranger comment`)
    expect(text).not.toContain(otherId)
    expect(text).not.toContain(`moderatedBy`)
    expect(text).not.toContain(`moderated_by`)

    const empty = unzip(await buildDataExport(sql, admin, new Date()))
    expect(JSON.parse(empty[`data.json`]).sections.blog_comments).toEqual([])
    expect(empty[`blog_comments.csv`])
      .toBe(`\uFEFFid,postId,body,status,createdAt,moderatedAt\r\n`)
  })
})

Deno.test("data export: lists one-time purchases of owned groups with refund dates and without provider ids", async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, admin, editor, stranger } = await team(sql)
    const [strangers] = await sql<{ groupId: string }[]>`
      SELECT group_id FROM group_members WHERE user_id = ${stranger}
    `
    const firstId = uuidV7()
    const secondId = uuidV7()
    const strangerPurchaseId = uuidV7()
    await sql`
      INSERT INTO billing_purchases (
        id, group_id, checkout_id, product_id, quantity, customer_id, payment_id,
        amount, currency, decimals, purchased_at
      )
      VALUES
        (${secondId}, ${groupId}, 'cs_owner_2', 'pack_pro', 2, 'cus_owner_secret', NULL,
          5000, 'usd', 2, '2026-11-02T10:00:00Z'),
        (${firstId}, ${groupId}, 'cs_owner_1', 'pack_starter', 1, 'cus_owner_secret', 'pi_refunded_secret',
          1900, 'eur', 2, '2026-11-01T10:00:00Z'),
        (${strangerPurchaseId}, ${strangers.groupId}, 'cs_stranger_1', 'pack_pro', 1,
          'cus_stranger_secret', 'pi_stranger_secret', 9900, 'usd', 2, '2026-11-01T08:00:00Z')
    `
    await sql`
      INSERT INTO billing_refunds (payment_id, refunded_at)
      VALUES ('pi_refunded_secret', '2026-11-05T15:00:00Z')
    `

    const files = unzip(await buildDataExport(sql, owner, new Date()))
    expect(JSON.parse(files[`data.json`]).sections.purchases).toEqual([
      {
        id: firstId,
        groupId,
        productId: `pack_starter`,
        quantity: 1,
        amount: `1900`,
        currency: `eur`,
        decimals: 2,
        purchasedAt: `2026-11-01T10:00:00.000Z`,
        refundedAt: `2026-11-05T15:00:00.000Z`,
      },
      {
        id: secondId,
        groupId,
        productId: `pack_pro`,
        quantity: 2,
        amount: `5000`,
        currency: `usd`,
        decimals: 2,
        purchasedAt: `2026-11-02T10:00:00.000Z`,
        refundedAt: null,
      },
    ])
    expect(files[`purchases.csv`].split(`\r\n`)[0])
      .toBe(`\uFEFFid,groupId,productId,quantity,amount,currency,decimals,purchasedAt,refundedAt`)
    const text = Object.values(files).join(`\n`)
    expect(text).not.toContain(`cs_owner_1`)
    expect(text).not.toContain(`cs_owner_2`)
    expect(text).not.toContain(`cus_owner_secret`)
    expect(text).not.toContain(`pi_refunded_secret`)
    expect(text).not.toContain(`cs_stranger_1`)
    expect(text).not.toContain(`cus_stranger_secret`)
    expect(text).not.toContain(`pi_stranger_secret`)
    expect(text).not.toContain(strangerPurchaseId)
    expect(text).not.toContain(strangers.groupId)

    for (const member of [admin, editor]) {
      const theirs = unzip(await buildDataExport(sql, member, new Date()))
      expect(JSON.parse(theirs[`data.json`]).sections.purchases).toEqual([])
      expect(theirs[`purchases.csv`])
        .toBe(
          `\uFEFFid,groupId,productId,quantity,amount,currency,decimals,purchasedAt,refundedAt\r\n`,
        )
    }
  })
})
