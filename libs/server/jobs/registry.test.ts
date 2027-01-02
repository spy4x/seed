import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type postgres from "postgres"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import {
  BLOG_CROSSPOST_JOB,
  BLOG_INDEXNOW_JOB,
  BLOG_POST_JOBS,
  BLOG_PUBLISH_DUE_JOB,
  BLOG_PUBLISH_JOB,
  BLOG_SHARE_READ_JOB,
  BLOG_SHARE_RESULTS_JOB,
  BLOG_VIDEO_SEND_JOB,
} from "@domain/blog"
import { CATALOG_INDEXNOW_JOB } from "@domain/catalog"
import { BILLING_NOTICE_JOBS } from "../billing/billing-notices.ts"
import { GIFT_ENDING_MAIL_JOB, GIFT_ENDINGS_JOB } from "../billing/billing-gifts.ts"
import { FOUNDING_RELEASES_JOB } from "../billing/founding-releases.ts"
import { REFERRAL_REWARDS_JOB } from "../billing/referral-rewards.ts"
import { SEAT_SYNC_JOB } from "../billing/seat-sync.ts"
import { DISPUTE_ALERT_JOB } from "../billing/dispute-alerts.ts"
import { WITHDRAWAL_ALERT_JOB } from "../billing/withdrawal-alerts.ts"
import { WITHDRAWAL_RECEIPT_MAIL_JOB } from "./withdrawal-receipt-mail.ts"
import { HANDOVER_CANCEL_JOB } from "../billing/handover-cancel.ts"
import { DUPLICATE_SUBSCRIPTION_JOB } from "../billing/duplicate-subscriptions.ts"
import { OWNED_PLAN_CANCEL_JOB } from "../billing/owned-plans.ts"
import { SUBSCRIPTION_REFRESH_JOB } from "../billing/subscription-refresh.ts"
import {
  ACCOUNT_DELETION_MAIL_JOB,
  ACCOUNT_HARD_DELETE_JOB,
  ACCOUNT_RESTORED_MAIL_JOB,
} from "./account-deletion.ts"
import { API_TOKEN_CREATED_MAIL_JOB } from "./api-token-mail.ts"
import { APP_CREDENTIALS_MAIL_JOB } from "./app-credentials-mail.ts"
import {
  DATA_EXPORT_BUILD_JOB,
  DATA_EXPORT_EXPIRE_JOB,
  DATA_EXPORT_MAIL_JOB,
} from "./data-export.ts"
import { EMAIL_CHANGED_MAIL_JOB } from "./email-changed-mail.ts"
import { EMAIL_CODE_MAIL_JOB } from "./email-code-mail.ts"
import { FEEDBACK_REPLY_MAIL_JOB } from "./feedback-reply-mail.ts"
import { OUTBOX_CLEANUP_JOB } from "./jobs.ts"
import { PASSWORD_RESET_MAIL_JOB } from "./password-reset-mail.ts"
import { SITE_INDEXNOW_JOB } from "./site-indexnow-job.ts"
import { SIGN_IN_METHOD_MAIL_JOB } from "./sign-in-method-mail.ts"
import { SIGN_UP_CODE_MAIL_JOB } from "./sign-up-code-mail.ts"
import { SIGN_IN_CODE_MAIL_JOB } from "./sign-in-code-mail.ts"
import { STARTER_DATA_JOB } from "./starter-data.ts"
import { IMAGE_PROCESS_JOB, IMAGE_WIDTHS_JOB } from "../files/images.ts"
import { TELEGRAM_NOTIFICATION_JOB } from "./telegram-notification.ts"
import { PUSH_NOTIFICATION_JOB } from "./push-notification.ts"
import { WEEKLY_DIGEST_MAIL_JOB, WEEKLY_DIGEST_SCHEDULE_JOB } from "./weekly-digest-mail.ts"
import { IMPORT_COMMIT_JOB, IMPORT_READ_JOB } from "../imports/postgres-import-repository.ts"
import {
  SUBSCRIBER_CONFIRM_MAIL_JOB,
  SUBSCRIBER_SEND_ISSUE_JOB,
  SUBSCRIBER_WELCOME_MAIL_JOB,
} from "./subscriber-mail.ts"
import { defineJob, describeRepeat, jobLabel, JOBS } from "./registry.ts"
import { createOutboxProcessor, repeatSchedules } from "./wiring.ts"

/** Every kind the product queues today; a new job adds its kind here and an entry to `JOBS`. */
const QUEUED_KINDS = [
  OUTBOX_CLEANUP_JOB,
  SEAT_SYNC_JOB,
  HANDOVER_CANCEL_JOB,
  DUPLICATE_SUBSCRIPTION_JOB,
  DISPUTE_ALERT_JOB,
  WITHDRAWAL_ALERT_JOB,
  WITHDRAWAL_RECEIPT_MAIL_JOB,
  PASSWORD_RESET_MAIL_JOB,
  EMAIL_CHANGED_MAIL_JOB,
  EMAIL_CODE_MAIL_JOB,
  SIGN_UP_CODE_MAIL_JOB,
  SIGN_IN_CODE_MAIL_JOB,
  SIGN_IN_METHOD_MAIL_JOB,
  API_TOKEN_CREATED_MAIL_JOB,
  APP_CREDENTIALS_MAIL_JOB,
  ACCOUNT_DELETION_MAIL_JOB,
  ACCOUNT_RESTORED_MAIL_JOB,
  ACCOUNT_HARD_DELETE_JOB,
  STARTER_DATA_JOB,
  IMAGE_PROCESS_JOB,
  IMAGE_WIDTHS_JOB,
  DATA_EXPORT_BUILD_JOB,
  DATA_EXPORT_MAIL_JOB,
  DATA_EXPORT_EXPIRE_JOB,
  TELEGRAM_NOTIFICATION_JOB,
  PUSH_NOTIFICATION_JOB,
  WEEKLY_DIGEST_SCHEDULE_JOB,
  WEEKLY_DIGEST_MAIL_JOB,
  ...Object.values(BILLING_NOTICE_JOBS),
  GIFT_ENDINGS_JOB,
  SUBSCRIPTION_REFRESH_JOB,
  FOUNDING_RELEASES_JOB,
  GIFT_ENDING_MAIL_JOB,
  REFERRAL_REWARDS_JOB,
  OWNED_PLAN_CANCEL_JOB,
  FEEDBACK_REPLY_MAIL_JOB,
  SUBSCRIBER_CONFIRM_MAIL_JOB,
  SUBSCRIBER_WELCOME_MAIL_JOB,
  SUBSCRIBER_SEND_ISSUE_JOB,
  BLOG_PUBLISH_JOB,
  BLOG_PUBLISH_DUE_JOB,
  BLOG_INDEXNOW_JOB,
  CATALOG_INDEXNOW_JOB,
  SITE_INDEXNOW_JOB,
  BLOG_CROSSPOST_JOB,
  BLOG_VIDEO_SEND_JOB,
  BLOG_SHARE_RESULTS_JOB,
  BLOG_SHARE_READ_JOB,
  ...Object.values(BLOG_POST_JOBS),
  IMPORT_READ_JOB,
  IMPORT_COMMIT_JOB,
]

const noop = () => async () => {}

describe(`job registry`, () => {
  it(`registers every kind the product queues, once, each with a label`, () => {
    const kinds = JOBS.map((job) => job.kind)
    expect(new Set(kinds).size).toBe(kinds.length)
    expect([...kinds].sort()).toEqual([...QUEUED_KINDS].sort())
    for (const job of JOBS) expect(job.label.trim()).not.toBe(``)
  })

  it(`marks every job whose kind ends in "-mail" as one that sends mail`, () => {
    for (const job of JOBS) {
      expect({ kind: job.kind, sendsMail: job.sendsMail === true }).toEqual({
        kind: job.kind,
        sendsMail: job.kind.endsWith(`-mail`) || job.kind === SUBSCRIBER_SEND_ISSUE_JOB,
      })
    }
  })

  it(`repeats the nightly cleanup at 03:00 UTC, gift endings at 03:30 UTC, subscription refresh at 04:15 UTC, and founding releases, referral rewards, sharing results read, weekly digest queue, due blog posts and the website's IndexNow check on their schedules`, () => {
    expect(repeatSchedules(JOBS)).toEqual({
      repeatEveryMs: {},
      repeatCron: {
        [OUTBOX_CLEANUP_JOB]: `0 3 * * *`,
        [GIFT_ENDINGS_JOB]: `30 3 * * *`,
        [SUBSCRIPTION_REFRESH_JOB]: `15 4 * * *`,
        [FOUNDING_RELEASES_JOB]: `*/5 * * * *`,
        [REFERRAL_REWARDS_JOB]: `41 * * * *`,
        [BLOG_PUBLISH_DUE_JOB]: `29 * * * *`,
        [BLOG_SHARE_RESULTS_JOB]: `17 * * * *`,
        [SITE_INDEXNOW_JOB]: `53 * * * *`,
        [WEEKLY_DIGEST_SCHEDULE_JOB]: `5 * * * *`,
      },
    })
    expect(describeRepeat({ cron: `17 * * * *` })).toBe(`Every hour at minute 17`)
  })

  it(`names a kind by its label, and an unknown kind by itself`, () => {
    expect(jobLabel(PASSWORD_RESET_MAIL_JOB)).toBe(`Password reset email`)
    expect(jobLabel(`group.changed`)).toBe(`group.changed`)
  })
})

describe(`defineJob`, () => {
  it(`refuses a kind that is not dotted lowercase words of at most 64 characters`, () => {
    for (const kind of [`cleanup`, `Mail.send`, `a.b c`, `a.${`b`.repeat(63)}`]) {
      expect(() => defineJob({ kind, label: `Job`, handler: noop })).toThrow(RangeError)
    }
    expect(defineJob({ kind: `blog.publish`, label: `Publish`, handler: noop }).kind)
      .toBe(`blog.publish`)
  })

  it(`refuses a blank label, a repeat under a second, a cron it cannot read and a bad table`, () => {
    const base = { kind: `a.b`, handler: noop }
    expect(() => defineJob({ ...base, label: `  ` })).toThrow(`needs a label`)
    expect(() => defineJob({ ...base, label: `Job`, repeat: { everyMs: 999 } })).toThrow(`everyMs`)
    expect(() => defineJob({ ...base, label: `Job`, repeat: { cron: ` ` } })).toThrow(`a.b`)
    expect(() => defineJob({ ...base, label: `Job`, repeat: { cron: `0 24 * * *` } }))
      .toThrow(`hour`)
    expect(defineJob({ ...base, label: `Job`, repeat: { cron: `@weekly` } }).repeat)
      .toEqual({ cron: `@weekly` })
    expect(() => defineJob({ ...base, label: `Job`, about: { userIn: `users; DROP` } }))
      .toThrow(`userIn`)
  })
})

describe(`describeRepeat`, () => {
  it(`says the interval in the largest whole unit`, () => {
    expect(describeRepeat({ everyMs: ONE_DAY_IN_MILLISECONDS })).toBe(`Every day`)
    expect(describeRepeat({ everyMs: 2 * ONE_DAY_IN_MILLISECONDS })).toBe(`Every 2 days`)
    expect(describeRepeat({ everyMs: 3_600_000 })).toBe(`Every hour`)
    expect(describeRepeat({ everyMs: 90 * 60_000 })).toBe(`Every 90 minutes`)
    expect(describeRepeat({ everyMs: 30_000 })).toBe(`Every 30 seconds`)
  })

  it(`says a cron schedule in words`, () => {
    expect(describeRepeat({ cron: `0 3 * * *` })).toBe(`Every day at 03:00 UTC`)
  })
})

describe(`createOutboxProcessor`, () => {
  it(`refuses two jobs of one kind, naming the kind`, () => {
    const job = defineJob({ kind: `reports.daily`, label: `Daily report`, handler: noop })
    const sql = {} as postgres.Sql
    const mail = { store: {} as never, sender: null, brand: { webAppUrl: `` }, log: () => {} }
    expect(() => createOutboxProcessor({ sql, mail, jobs: [job, job] }))
      .toThrow(`Two jobs share a kind: reports.daily`)
  })
})
