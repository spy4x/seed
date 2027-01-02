/// <reference lib="deno.ns" />
/**
 * A restore ends every session, token, code and open request the backup holds
 * (infra/backup/end-access.sql, docs/restore.md). Only a person can tell whether a new table lets
 * someone in, so every table of the schema is either ended there or named below.
 */

import { expect } from "@std/expect"

const read = (path: string) => Deno.readTextFile(new URL(`../${path}`, import.meta.url))

/**
 * Tables with no row that lets anyone in by itself. The ways to sign in (`auth_keys`,
 * `auth_passkeys`, `auth_email_owners`, `user_totp`), the roles, the memberships and the
 * registered apps stay: nobody could sign in without them. docs/restore.md says how to check them.
 */
const GIVES_NO_ACCESS = new Set(
  `
  auth_users auth_email_owners auth_keys auth_passkeys user_totp users groups group_members
  app_credentials
  account_deletions account_restorations admin_billing_actions api_calls_daily audit_events
  auth_audits backup_status billing_customers billing_dispute_events billing_duplicate_subscriptions
  billing_events
  billing_founding_places billing_gifts billing_handed_over_customers billing_invoices
  billing_purchases billing_refunds
  billing_replaced_subscriptions billing_withdrawals blog_channels blog_comments blog_images blog_mailed_slugs
  blog_post_revisions blog_post_shares blog_posts blog_share_results blog_slug_redirects catalog_ai_quota
  catalog_categories catalog_item_colours catalog_item_sizes catalog_items catalog_link_sources
  catalog_photos catalog_sold_out catalog_tracking_links contact_links data_exports demo_seeds
  departed_group_cohorts dev_mail email_change_notices email_code_failures feedback feedback_replies file_deletions
  file_uploads group_change_tombstones group_import_upload_parts group_import_uploads
  group_invitation_acceptances guest_events guest_reminders
  idempotency_keys image_variants images import_records imports migrations note_attachments
  note_tags notes notifications outbox_events password_check_failures password_failures
  post_video_sends post_video_uploads post_videos push_messages referral_credits referral_links
  referrals search_counts sign_in_method_changes site_indexnow_pages starter_data_requests strategy_reports subscriber_issue_content
  subscriber_send_failures subscriber_send_locks subscriber_send_recipients subscriber_sends
  subscriber_unsubscribes subscribers subscription_requests subscriptions tags telegram_messages
  user_billing_customers user_preferences user_settings user_subscriptions weekly_digests
  `.trim().split(/\s+/),
)

const tablesIn = (sql: string, pattern: RegExp) =>
  new Set([...sql.matchAll(pattern)].map(([, table]) => table!))

Deno.test("a restore ends the access in every table that gives any", async () => {
  const schema = tablesIn(
    await read(`libs/server/db/schema.sql`),
    /^CREATE TABLE (?:IF NOT EXISTS )?(\w+)/gm,
  )
  const ended = tablesIn(
    await read(`infra/backup/end-access.sql`),
    /'(?:UPDATE|DELETE FROM) (\w+)/g,
  )
  expect(
    [...schema].filter((table) => !ended.has(table) && !GIVES_NO_ACCESS.has(table)),
    `A restore must not bring back access: add each table below to infra/backup/end-access.sql when a row of it lets someone in (a session, a token, a code, an open request), else to GIVES_NO_ACCESS in tests/restore-access.test.ts.`,
  ).toEqual([])
  expect(
    [...ended, ...GIVES_NO_ACCESS].filter((table) => !schema.has(table)),
    `infra/backup/end-access.sql and GIVES_NO_ACCESS in tests/restore-access.test.ts name only tables of libs/server/db/schema.sql: rename or remove each one below.`,
  ).toEqual([])
  expect(
    [...ended].filter((table) => GIVES_NO_ACCESS.has(table)),
    `infra/backup/end-access.sql ends the access in each table below: remove it from GIVES_NO_ACCESS in tests/restore-access.test.ts.`,
  ).toEqual([])
})
