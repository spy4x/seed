/**
 * Every background job the worker runs, in one list (docs/jobs.md). A job is one `defineJob` entry
 * in {@link JOBS}: its kind (the code the outbox row carries), the name the admin's Jobs module
 * shows, the handler, and optionally whether it sends mail, how it repeats and what its row is
 * about. The worker builds its handlers and repeating schedules from this list
 * (`createOutboxProcessor` in `wiring.ts`), and the operator area reads names and schedules from it.
 *
 * @module
 */

import {
  IMAGE_PROCESS_JOB,
  IMAGE_WIDTHS_JOB,
  imageProcessJob,
  type ImageScratch,
  imageWidthsJob,
} from "../files/images.ts"
import type postgres from "postgres"
import type { Logger } from "@spy4x/platform/universal/logger"
import { stepsJob } from "@spy4x/server/outbox"
import { describeCron, parseCron } from "@spy4x/time/cron"
import type { BillingProvider } from "@spy4x/billing"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { BillingNoticeKind, type Plan, type Product } from "@domain/billing"
import {
  BLOG_CROSSPOST_JOB,
  BLOG_INDEXNOW_JOB,
  BLOG_POST_JOBS,
  BLOG_PUBLISH_DUE_JOB,
  BLOG_PUBLISH_JOB,
  BLOG_SHARE_READ_JOB,
  BLOG_SHARE_RESULTS_JOB,
  BLOG_VIDEO_SEND_JOB,
  type BlogChannelKind,
  type BlogPostJobKind,
} from "@domain/blog"
import { BILLING_NOTICE_JOBS, PERSONAL_BILLING_NOTICE_JOBS } from "../billing/billing-notices.ts"
import { DISPUTE_ALERT_JOB, disputeAlertJob } from "../billing/dispute-alerts.ts"
import { GIFT_ENDING_MAIL_JOB, GIFT_ENDINGS_JOB } from "../billing/billing-gifts.ts"
import { REFERRAL_REWARDS_JOB, referralRewardsJob } from "../billing/referral-rewards.ts"
import { SEAT_SYNC_JOB, seatSyncJob } from "../billing/seat-sync.ts"
import { FOUNDING_RELEASES_JOB, releaseFoundingPlaces } from "../billing/founding-releases.ts"
import { HANDOVER_CANCEL_JOB, handoverCancelJob } from "../billing/handover-cancel.ts"
import {
  DUPLICATE_SUBSCRIPTION_JOB,
  duplicateSubscriptionJob,
} from "../billing/duplicate-subscriptions.ts"
import { OWNED_PLAN_CANCEL_JOB, ownedPlanCancelJob } from "../billing/owned-plans.ts"
import {
  SUBSCRIPTION_REFRESH_JOB,
  subscriptionRefreshJob,
} from "../billing/subscription-refresh.ts"
import type { Notifier } from "../signals/notify.ts"
import { blogPublishJob, queueDueBlogJobs } from "../blog/blog-publish-job.ts"
import { blogIndexNowJob } from "../blog/blog-indexnow-job.ts"
import type { IndexNowSetup } from "./indexnow.ts"
import { SITE_INDEXNOW_JOB, siteIndexNowJob } from "./site-indexnow-job.ts"
import { CATALOG_DEFAULT_SETTINGS, CATALOG_INDEXNOW_JOB } from "@domain/catalog"
import { catalogIndexNowJob, type CatalogPages } from "../catalog/catalog-indexnow-job.ts"
import { DEFAULT_ITEM_PATH } from "../catalog/tracking.ts"
import { blogCrosspostJob, type BlogCrosspostSetup } from "../blog/blog-crosspost-job.ts"
import { blogVideoSendJob, type VideoSender } from "../blog/blog-video-send-job.ts"
import {
  blogShareReadJob,
  blogShareResultsJob,
  type ShareResultsSetup,
} from "../blog/blog-share-results-job.ts"
import { autoPostJob, type AutoPostSetup } from "../blog/auto-post.ts"
import type { SubscribersSetup } from "../subscribers/subscribers.ts"
import { dataExportSectionsOf } from "./data-export-sections.ts"
import {
  ACCOUNT_DELETION_MAIL_JOB,
  ACCOUNT_HARD_DELETE_JOB,
  ACCOUNT_RESTORED_MAIL_JOB,
  accountDeletionMailJob,
  accountHardDeleteJob,
  accountRestoredMailJob,
} from "./account-deletion.ts"
import { API_TOKEN_CREATED_MAIL_JOB, apiTokenCreatedMailJob } from "./api-token-mail.ts"
import { APP_CREDENTIALS_MAIL_JOB, appCredentialsMailJob } from "./app-credentials-mail.ts"
import type { ServerFiles } from "../files/files.ts"
import {
  DATA_EXPORT_BUILD_JOB,
  DATA_EXPORT_EXPIRE_JOB,
  DATA_EXPORT_MAIL_JOB,
  dataExportBuildJob,
  dataExportExpireJob,
  dataExportMailJob,
} from "./data-export.ts"
import {
  billingNoticeMailJob,
  giftEndingMailJob,
  giftEndingsJob,
  personalBillingNoticeMailJob,
} from "./billing-notice-mail.ts"
import { cleanupSteps } from "./cleanup.ts"
import { EMAIL_CHANGED_MAIL_JOB, emailChangedMailJob } from "./email-changed-mail.ts"
import { EMAIL_CODE_MAIL_JOB, emailCodeMailJob } from "./email-code-mail.ts"
import { FEEDBACK_REPLY_MAIL_JOB, feedbackReplyMailJob } from "./feedback-reply-mail.ts"
import { type JobHandler, OUTBOX_CLEANUP_JOB } from "./jobs.ts"
import {
  PASSWORD_RESET_MAIL_JOB,
  type PasswordResetMailDeps,
  passwordResetMailJob,
} from "./password-reset-mail.ts"
import { SIGN_IN_METHOD_MAIL_JOB, signInMethodMailJob } from "./sign-in-method-mail.ts"
import { SIGN_UP_CODE_MAIL_JOB, signUpCodeMailJob } from "./sign-up-code-mail.ts"
import { SIGN_IN_CODE_MAIL_JOB, signInCodeMailJob } from "./sign-in-code-mail.ts"
import { importKinds } from "../imports/registry.ts"
import { NOTES_ON, type NotesSetup } from "../notes/setup.ts"
import { importCommitJob, importReadJob } from "../imports/import-jobs.ts"
import { IMPORT_COMMIT_JOB, IMPORT_READ_JOB } from "../imports/postgres-import-repository.ts"
import { STARTER_DATA_JOB, starterDataJob, type StarterDataPlan } from "./starter-data.ts"
import {
  TELEGRAM_NOTIFICATION_JOB,
  type TelegramNotificationDeps,
  telegramNotificationJob,
} from "./telegram-notification.ts"
import {
  PUSH_NOTIFICATION_JOB,
  type PushNotificationDeps,
  pushNotificationJob,
} from "./push-notification.ts"
import {
  WEEKLY_DIGEST_MAIL_JOB,
  WEEKLY_DIGEST_SCHEDULE_JOB,
  weeklyDigestMailJob,
  weeklyDigestScheduleJob,
} from "./weekly-digest-mail.ts"
import {
  SUBSCRIBER_CONFIRM_MAIL_JOB,
  SUBSCRIBER_SEND_ISSUE_JOB,
  SUBSCRIBER_WELCOME_MAIL_JOB,
  subscriberConfirmMailJob,
  subscriberSendIssueJob,
  subscriberWelcomeMailJob,
} from "./subscriber-mail.ts"

/**
 * What a job's handler may use. The worker builds it for every run (`createOutboxProcessor`), so
 * a handler built from it sees that run's `log`.
 */
export interface JobDeps {
  sql: postgres.Sql
  /**
   * This run's logger: every line carries the job's `jobId` and `kind`, and the `requestId` of the
   * request that queued it when there was one, so one query on the id from an error body finds the
   * job's lines too.
   */
  log: Logger
  /** The one sender, brand and log every mail job shares. */
  mail: Omit<PasswordResetMailDeps, "sql">
  /** The billing provider, or `null` with billing off. */
  provider: BillingProvider | null
  /** The newsletter's setup, or `null` with no list configured. */
  subscribers: SubscribersSetup | null
  graceDays: number
  trialRequiresCard: boolean
  sampleData: StarterDataPlan["sampleData"]
  /** Where the worker keeps the files it makes, or `null` without file store settings. */
  files: ServerFiles | null
  /** Sends to Telegram, or `null` while the bot is off. */
  telegram: TelegramNotificationDeps["client"]
  /** Sends the operators' alerts, or `null` while `SIGNALS_NOTIFY` is empty. */
  operatorNotifier: Notifier | null
  /** Sends web pushes, or `null` without a push service. */
  push: PushNotificationDeps["push"]
  /** Where image processing works on disk, or `null` when the worker has none. */
  imageScratch: ImageScratch | null
  /** IndexNow's key and the website's origin, or `null` while IndexNow is off. */
  indexNow: IndexNowSetup | null
  /**
   * How the website names an item's pages, for the IndexNow jobs; the defaults
   * (`/{category}/{slug}`, English) when left out.
   */
  catalogPages?: CatalogPages
  /** The website's origin and a Dev.to client, or `null` while the cross-post is off. */
  crosspost: BlogCrosspostSetup | null
  /** The readers of each channel's numbers, or `null` to read none (tests of other jobs). */
  shareResults: ShareResultsSetup | null
  /** The posters of the automatic posts whose keys are set; none when left out. */
  autoPost?: AutoPostSetup
  /**
   * The sender of each channel kind that takes a post's video (`blog.video-send`); none when left
   * out, so every send fails with a clear error. The worker adds Telegram and YouTube when their
   * keys, file storage and the website's address are set (spy4x/seed#1134, spy4x/seed#1778).
   */
  videoSenders?: Partial<Record<BlogChannelKind, VideoSender>>
  /** How jobs ask the public website something, such as whether a post is live. */
  fetch: typeof fetch
  /** The plan catalog the billing jobs read, `PLANS` unless a test passes its own. */
  plans?: readonly Plan[]
  /** The products that say what a group bought, `PRODUCTS` unless a test passes its own. */
  products?: readonly Product[]
  /**
   * The notes example's switch (`readNotesSetup`), left out on. Off, a data export holds no notes,
   * the imports offer no notes kind, and a new account gets no welcome note.
   */
  notes?: NotesSetup
  /** Whether referrals are on (`BILLING_REFERRALS`); left out, no referral is rewarded. */
  referrals?: boolean
}

/**
 * How a job repeats. `everyMs`: each run, once it succeeded or was given up, writes the next one
 * that long after; the first run is at once. `cron`: five fields in UTC or an alias such as
 * `@daily` (docs/jobs.md); each run is at the next matching minute. Either way the worker starts
 * the chain once, at start-up, and a restart adds no second one.
 */
export type JobRepeat =
  | { everyMs: number }
  | { cron: string }

/**
 * What a job's `aboutId` names, so the admin can link it: a group, a row of a table whose
 * `user_id` is a person, or an `images` row, which the admin shows with the catalog item its photo
 * belongs to. A job about none of these leaves it out.
 */
export type JobAbout = { group: true } | { userIn: string } | { image: true }

/** One background job: see {@link defineJob}. */
export interface JobDefinition {
  /** The code on the outbox row, such as `auth.password-reset-mail`. At most 64 characters. */
  kind: string
  /** What the admin's Jobs module calls it, such as "Password reset email". */
  label: string
  /** Builds the handler from the worker's dependencies. */
  handler: (deps: JobDeps) => JobHandler
  /** The job sends mail: running it again may mail someone twice, so the admin asks first. */
  sendsMail?: boolean
  /**
   * Set when an operator must not cancel a waiting run: why, and what to do instead. The admin's
   * Jobs module then hides Cancel, and the API refuses it with this text.
   */
  cannotCancel?: string
  repeat?: JobRepeat
  about?: JobAbout
}

const KIND = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/
const TABLE = /^[a-z][a-z0-9_]*$/

/**
 * A job definition, checked: the kind is dotted lowercase words of at most 64 characters, the label
 * is not blank, `everyMs` is a whole number of at least one second and `userIn` names a table.
 *
 * ```ts
 * defineJob({
 *   kind: `invoices.reminder-mail`,
 *   label: `Invoice reminder email`,
 *   sendsMail: true,
 *   handler: ({ sql, mail }) => invoiceReminderMailJob({ sql, ...mail }),
 * })
 * ```
 *
 * @throws RangeError naming the field that is wrong.
 */
export function defineJob(definition: JobDefinition): JobDefinition {
  const { kind, label, repeat, about } = definition
  if (kind.length > 64 || !KIND.test(kind)) {
    throw new RangeError(
      `job kind must be dotted lowercase words of at most 64 characters: ${kind}`,
    )
  }
  if (label.trim() === ``) throw new RangeError(`job ${kind} needs a label`)
  if (
    repeat && `everyMs` in repeat &&
    !(Number.isSafeInteger(repeat.everyMs) && repeat.everyMs >= 1_000)
  ) {
    throw new RangeError(`job ${kind}: everyMs must be a whole number of at least 1000`)
  }
  if (repeat && `cron` in repeat) {
    try {
      parseCron(repeat.cron)
    } catch (error) {
      throw new RangeError(`job ${kind}: ${(error as Error).message}`)
    }
  }
  if (about && `userIn` in about && !TABLE.test(about.userIn)) {
    throw new RangeError(`job ${kind}: userIn must be a table name`)
  }
  return Object.freeze({ ...definition })
}

/** How the website names an item's pages when `JobDeps.catalogPages` is left out. */
const DEFAULT_CATALOG_PAGES: CatalogPages = {
  itemPath: DEFAULT_ITEM_PATH,
  languages: CATALOG_DEFAULT_SETTINGS.languages,
}

/** The mail dependencies every mail job takes, with the pool. */
function mailDeps({ sql, mail }: JobDeps) {
  return { sql, ...mail }
}

/** One mail job per billing notice, each about a group. */
const BILLING_NOTICE_LABELS: Record<BillingNoticeKind, string> = {
  [BillingNoticeKind.TrialEnding]: `Trial ending email`,
  [BillingNoticeKind.PaymentFailed]: `Payment failed email`,
  [BillingNoticeKind.PlanEnding]: `Plan ending email`,
}

const PERSONAL_BILLING_NOTICE_LABELS: Record<BillingNoticeKind, string> = {
  [BillingNoticeKind.TrialEnding]: `Personal trial ending email`,
  [BillingNoticeKind.PaymentFailed]: `Personal payment failed email`,
  [BillingNoticeKind.PlanEnding]: `Personal plan ending email`,
}

/** What the admin's Jobs module calls each automatic post job. */
const AUTO_POST_LABELS: Record<BlogPostJobKind, string> = {
  telegram: `Post a blog post to Telegram`,
  mastodon: `Post a blog post to Mastodon`,
  bluesky: `Post a blog post to Bluesky`,
  hashnode: `Post a blog post to Hashnode`,
  linkedin: `Post a blog post to LinkedIn`,
}

/**
 * Every job, in the order the admin's Repeating tab and the docs list them. A new job is one entry
 * here; nothing else registers it.
 */
export const JOBS: readonly JobDefinition[] = [
  defineJob({
    kind: OUTBOX_CLEANUP_JOB,
    label: `Nightly cleanup`,
    repeat: { cron: `0 3 * * *` },
    handler: ({ sql, provider, mail, files, plans, products }) =>
      stepsJob(
        `nightly cleanup`,
        cleanupSteps(sql, provider, mail.log, files, plans, products),
        mail.log,
      ),
  }),
  defineJob({
    kind: SEAT_SYNC_JOB,
    label: `Seat count sync`,
    about: { group: true },
    handler: ({ sql, provider, plans, products }) =>
      provider ? seatSyncJob({ sql, provider, plans, products }) : async () => {},
  }),
  defineJob({
    kind: HANDOVER_CANCEL_JOB,
    label: `Transferred subscription cancel`,
    about: { group: true },
    cannotCancel: `Cancelling it would leave the previous owner paying for a group they gave ` +
      `away. Cancel their subscription at its period's end in Stripe first.`,
    handler: ({ sql, provider, mail }) => handoverCancelJob({ sql, provider, log: mail.log }),
  }),
  defineJob({
    kind: DUPLICATE_SUBSCRIPTION_JOB,
    label: `Duplicate subscription refund`,
    cannotCancel: `Cancelling it would leave the owner paying for a second subscription. ` +
      `Cancel and refund it in Stripe first.`,
    handler: ({ sql, provider, mail }) =>
      provider ? duplicateSubscriptionJob({ sql, provider, log: mail.log }) : async () => {},
  }),
  defineJob({
    kind: DISPUTE_ALERT_JOB,
    label: `Chargeback alert`,
    handler: ({ sql, operatorNotifier, mail }) =>
      disputeAlertJob({ sql, notifier: operatorNotifier, log: mail.log }),
  }),
  defineJob({
    kind: OWNED_PLAN_CANCEL_JOB,
    label: `Owned plan subscription cancel`,
    about: { group: true },
    cannotCancel: `Cancelling it would leave the owner paying for a plan they bought. ` +
      `Cancel their subscription at its period's end in Stripe first.`,
    handler: ({ sql, provider, mail, plans, products }) =>
      provider
        ? ownedPlanCancelJob({ sql, provider, plans, products, log: mail.log })
        : async () => {},
  }),
  defineJob({
    kind: PASSWORD_RESET_MAIL_JOB,
    label: `Password reset email`,
    sendsMail: true,
    handler: (deps) => passwordResetMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: EMAIL_CODE_MAIL_JOB,
    label: `Email address code`,
    sendsMail: true,
    about: { userIn: `email_code_requests` },
    handler: (deps) => emailCodeMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: SIGN_UP_CODE_MAIL_JOB,
    label: `Sign-up code email`,
    sendsMail: true,
    handler: (deps) => signUpCodeMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: SIGN_IN_CODE_MAIL_JOB,
    label: `Sign-in code email`,
    sendsMail: true,
    handler: (deps) => signInCodeMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: SIGN_IN_METHOD_MAIL_JOB,
    label: `Sign-in method change email`,
    sendsMail: true,
    about: { userIn: `sign_in_method_changes` },
    handler: (deps) => signInMethodMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: EMAIL_CHANGED_MAIL_JOB,
    label: `Sign-in email change email`,
    sendsMail: true,
    about: { userIn: `email_change_notices` },
    handler: (deps) => emailChangedMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: API_TOKEN_CREATED_MAIL_JOB,
    label: `New API token email`,
    sendsMail: true,
    about: { userIn: `api_tokens` },
    handler: (deps) => apiTokenCreatedMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: APP_CREDENTIALS_MAIL_JOB,
    label: `New app credentials email`,
    sendsMail: true,
    about: { userIn: `app_credentials` },
    handler: (deps) => appCredentialsMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: ACCOUNT_DELETION_MAIL_JOB,
    label: `Account deletion email`,
    sendsMail: true,
    about: { userIn: `account_deletions` },
    handler: (deps) => accountDeletionMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: ACCOUNT_RESTORED_MAIL_JOB,
    label: `Account restored email`,
    sendsMail: true,
    about: { userIn: `account_restorations` },
    handler: (deps) => accountRestoredMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: ACCOUNT_HARD_DELETE_JOB,
    label: `Account deletion for good`,
    about: { userIn: `account_deletions` },
    handler: ({ sql, mail }) => accountHardDeleteJob({ sql, log: mail.log }),
  }),
  defineJob({
    kind: IMAGE_PROCESS_JOB,
    label: `Image processing: preview`,
    about: { image: true },
    handler: ({ sql, files, imageScratch, log }) =>
      imageProcessJob({ sql, files, scratch: imageScratch, log }),
  }),
  defineJob({
    kind: IMAGE_WIDTHS_JOB,
    label: `Image processing: larger sizes`,
    about: { image: true },
    handler: ({ sql, files, imageScratch, log }) =>
      imageWidthsJob({ sql, files, scratch: imageScratch, log }),
  }),
  defineJob({
    kind: DATA_EXPORT_BUILD_JOB,
    label: `Data export`,
    about: { userIn: `data_exports` },
    handler: ({ sql, files, notes = NOTES_ON }) =>
      dataExportBuildJob({ sql, files, sections: dataExportSectionsOf(notes) }),
  }),
  defineJob({
    kind: DATA_EXPORT_MAIL_JOB,
    label: `Data export ready email`,
    sendsMail: true,
    about: { userIn: `data_exports` },
    handler: (deps) => dataExportMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: DATA_EXPORT_EXPIRE_JOB,
    label: `Data export expiry`,
    about: { userIn: `data_exports` },
    cannotCancel: `Cancelling it would keep the person's file past its days. ` +
      `The nightly cleanup deletes it a day later anyway.`,
    handler: ({ sql, files }) => dataExportExpireJob({ sql, files }),
  }),
  defineJob({
    kind: STARTER_DATA_JOB,
    label: `Starter data for a new account`,
    about: { userIn: `starter_data_requests` },
    handler: ({ sql, provider, graceDays, sampleData, notes = NOTES_ON }) =>
      starterDataJob(sql, { billingEnabled: provider !== null, graceDays, sampleData, notes }),
  }),
  defineJob({
    kind: TELEGRAM_NOTIFICATION_JOB,
    label: `Telegram notification`,
    about: { userIn: `telegram_messages` },
    handler: ({ sql, mail, telegram }) =>
      telegramNotificationJob({
        sql,
        client: telegram,
        webAppUrl: mail.brand.webAppUrl,
        log: mail.log,
      }),
  }),
  defineJob({
    kind: PUSH_NOTIFICATION_JOB,
    label: `Web push notification`,
    about: { userIn: `push_messages` },
    handler: ({ sql, mail, push }) => pushNotificationJob({ sql, push, log: mail.log }),
  }),
  // Claims each due digest and moves it a week on in one transaction: a rerun queues nothing.
  defineJob({
    kind: WEEKLY_DIGEST_SCHEDULE_JOB,
    label: `Queue due weekly digests`,
    repeat: { cron: `5 * * * *` },
    handler: ({ sql }) => weeklyDigestScheduleJob({ sql }),
  }),
  defineJob({
    kind: WEEKLY_DIGEST_MAIL_JOB,
    label: `Weekly digest email`,
    sendsMail: true,
    about: { userIn: `weekly_digests` },
    handler: ({ sql, mail, subscribers }) => weeklyDigestMailJob({ sql, ...mail, subscribers }),
  }),
  ...[BillingNoticeKind.TrialEnding, BillingNoticeKind.PaymentFailed, BillingNoticeKind.PlanEnding]
    .map((notice) =>
      defineJob({
        kind: BILLING_NOTICE_JOBS[notice],
        label: BILLING_NOTICE_LABELS[notice],
        sendsMail: true,
        about: { group: true },
        handler: ({ sql, mail, graceDays, trialRequiresCard, plans, products }) =>
          billingNoticeMailJob(notice, {
            sql,
            ...mail,
            graceDays,
            trialRequiresCard,
            plans,
            products,
          }),
      })
    ),
  ...[BillingNoticeKind.TrialEnding, BillingNoticeKind.PaymentFailed, BillingNoticeKind.PlanEnding]
    .map((notice) =>
      defineJob({
        kind: PERSONAL_BILLING_NOTICE_JOBS[notice],
        label: PERSONAL_BILLING_NOTICE_LABELS[notice],
        sendsMail: true,
        about: { userIn: `user_subscriptions` },
        handler: ({ sql, mail, graceDays, trialRequiresCard, plans }) =>
          personalBillingNoticeMailJob(notice, {
            sql,
            ...mail,
            graceDays,
            trialRequiresCard,
            plans,
          }),
      })
    ),
  // Marks each gift it warns or closes in the same transaction: a rerun does nothing twice.
  defineJob({
    kind: GIFT_ENDINGS_JOB,
    label: `Gift endings`,
    repeat: { cron: `30 3 * * *` },
    handler: ({ sql }) => giftEndingsJob({ sql }),
  }),
  // Frees only a place whose checkouts were never paid, on a condition: a rerun changes nothing.
  defineJob({
    kind: FOUNDING_RELEASES_JOB,
    label: `Founding place releases`,
    repeat: { cron: `*/5 * * * *` },
    handler: ({ sql, provider, mail }) => async () => {
      if (provider) await releaseFoundingPlaces(sql, provider, { log: mail.log })
    },
  }),
  // Reads stored non-canceled subscriptions and applies changes via webhook rules: a rerun skips unchanged rows.
  defineJob({
    kind: SUBSCRIPTION_REFRESH_JOB,
    label: `Subscription refresh`,
    repeat: { cron: `15 4 * * *` },
    handler: ({ sql, provider, plans, products, log }) =>
      subscriptionRefreshJob({ sql, provider, plans, products, log }),
  }),
  // Each reward has a row and an idempotency key of its own: a rerun credits nobody twice.
  defineJob({
    kind: REFERRAL_REWARDS_JOB,
    label: `Referral rewards`,
    repeat: { cron: `41 * * * *` },
    handler: ({ sql, provider, referrals, log, plans }) =>
      referralRewardsJob({ sql, provider, referrals, log, plans }),
  }),
  defineJob({
    kind: GIFT_ENDING_MAIL_JOB,
    label: `Gift ending email`,
    sendsMail: true,
    about: { group: true },
    handler: ({ sql, mail, plans, products }) =>
      giftEndingMailJob({ sql, ...mail, plans, products }),
  }),
  defineJob({
    kind: FEEDBACK_REPLY_MAIL_JOB,
    label: `Feedback reply email`,
    sendsMail: true,
    handler: (deps) => feedbackReplyMailJob(mailDeps(deps)),
  }),
  defineJob({
    kind: SUBSCRIBER_CONFIRM_MAIL_JOB,
    label: `Newsletter confirmation email`,
    sendsMail: true,
    handler: (deps) => subscriberConfirmMailJob({ ...mailDeps(deps), setup: deps.subscribers }),
  }),
  defineJob({
    kind: SUBSCRIBER_WELCOME_MAIL_JOB,
    label: `Newsletter welcome email`,
    sendsMail: true,
    handler: (deps) => subscriberWelcomeMailJob({ ...mailDeps(deps), setup: deps.subscribers }),
  }),
  defineJob({
    kind: SUBSCRIBER_SEND_ISSUE_JOB,
    label: `Newsletter issue`,
    sendsMail: true,
    handler: (deps) => subscriberSendIssueJob({ ...mailDeps(deps), setup: deps.subscribers }),
  }),
  // Queues the newsletter issue but mails no one itself, and a second run queues nothing more.
  defineJob({
    kind: BLOG_PUBLISH_JOB,
    label: `Publish a blog post`,
    cannotCancel: `To stop a scheduled post, unschedule it on the Blog page. ` +
      `Cancelling its job would leave the post scheduled with nothing to publish it.`,
    handler: (deps) =>
      blogPublishJob({
        ...mailDeps(deps),
        setup: deps.subscribers,
        crosspost: deps.crosspost,
        siteUrl: deps.autoPost?.siteUrl ?? null,
        fetch: deps.fetch,
      }),
  }),
  // Posts once ever: a run that is retried or repeated finds the article it made and posts nothing.
  defineJob({
    kind: BLOG_CROSSPOST_JOB,
    label: `Cross-post a blog post to Dev.to`,
    handler: ({ sql, mail, crosspost }) =>
      blogCrosspostJob({ sql, setup: crosspost, log: mail.log }),
  }),
  // Sends once for non-resumable senders; resumable senders (YouTube) save session progress and
  // resume on retry (libs/server/blog/blog-video-send-job.ts).
  defineJob({
    kind: BLOG_VIDEO_SEND_JOB,
    label: `Send an approved blog video to a channel`,
    handler: ({ sql, videoSenders }) => blogVideoSendJob({ sql, senders: videoSenders ?? {} }),
  }),
  // Posts once: a run after one that may have posted asks the channel first, sends the same
  // idempotency key, or leaves the row to the operator (libs/server/blog/auto-post.ts).
  ...(Object.entries(AUTO_POST_LABELS) as [BlogPostJobKind, string][]).map(([kind, label]) =>
    defineJob({
      kind: BLOG_POST_JOBS[kind],
      label,
      handler: ({ sql, mail, autoPost }) =>
        autoPostJob(kind, {
          sql,
          siteUrl: autoPost?.siteUrl ?? null,
          poster: autoPost?.posters[kind] ?? null,
          log: mail.log,
        }),
    })
  ),
  // Monitoring-grade: a failed ping is logged and never retried, so running it again sends once more.
  defineJob({
    kind: BLOG_INDEXNOW_JOB,
    label: `Tell search engines a blog post changed`,
    handler: ({ sql, mail, indexNow }) => blogIndexNowJob({ sql, setup: indexNow, log: mail.log }),
  }),
  // Monitoring-grade, as above.
  defineJob({
    kind: CATALOG_INDEXNOW_JOB,
    label: `Tell search engines a catalog item changed`,
    handler: ({ sql, mail, indexNow, catalogPages }) =>
      catalogIndexNowJob({
        sql,
        setup: indexNow,
        pages: catalogPages ?? DEFAULT_CATALOG_PAGES,
        log: mail.log,
      }),
  }),
  // A page is remembered once IndexNow took it, so a rerun sends only what the last one did not.
  defineJob({
    kind: SITE_INDEXNOW_JOB,
    label: `Tell search engines which website pages changed`,
    repeat: { cron: `53 * * * *` },
    handler: ({ sql, mail, indexNow, catalogPages, fetch }) =>
      siteIndexNowJob({
        sql,
        setup: indexNow,
        catalogPages: catalogPages ?? DEFAULT_CATALOG_PAGES,
        log: mail.log,
        fetch,
      }),
  }),
  // Mails no one itself, and a second run queues nothing while the first one's jobs wait.
  defineJob({
    kind: BLOG_PUBLISH_DUE_JOB,
    label: `Queue due blog posts`,
    repeat: { cron: `29 * * * *` },
    handler: ({ sql }) => async () => {
      await queueDueBlogJobs(sql, { givenUpOnly: true })
    },
  }),
  // Reads only: a run that is repeated or retried stores one more reading, never a second post.
  defineJob({
    kind: BLOG_SHARE_RESULTS_JOB,
    label: `Read blog sharing results`,
    repeat: { cron: `17 * * * *` },
    handler: ({ sql, mail, shareResults }) =>
      blogShareResultsJob({ sql, setup: shareResults, log: mail.log }),
  }),
  // Not repeating: a repeating kind would start a second hourly chain for every row of it.
  defineJob({
    kind: BLOG_SHARE_READ_JOB,
    label: `Read one shared copy's numbers`,
    handler: ({ sql, mail, shareResults }) =>
      blogShareReadJob({ sql, setup: shareResults, log: mail.log }),
  }),
  // Both run only on an import in the step they finish, so a rerun changes nothing.
  defineJob({
    kind: IMPORT_READ_JOB,
    label: `Read an imported file`,
    about: { userIn: `imports` },
    handler: ({ sql, notes = NOTES_ON }) => importReadJob(sql, importKinds(notes)),
  }),
  defineJob({
    kind: IMPORT_COMMIT_JOB,
    label: `Save an import`,
    about: { userIn: `imports` },
    handler: ({ sql, provider, graceDays, plans, notes = NOTES_ON }) =>
      importCommitJob(sql, {
        kinds: importKinds(notes),
        billingEnabled: provider !== null,
        graceDays,
        plans,
      }),
  }),
]

/**
 * The image job kinds, which the worker runs in the image lane beside every other row
 * (docs/jobs.md, "Lanes"): an image takes about ten seconds, and a batch of them would hold up a
 * sign-in code queued after it. A new job that processes images belongs here.
 */
export const SLOW_JOB_KINDS: readonly string[] = [IMAGE_PROCESS_JOB, IMAGE_WIDTHS_JOB]

/**
 * The bulk lane (docs/jobs.md, "Lanes") keeps long jobs, batches of mail such as weekly digests
 * and jobs that wait for other websites from delaying sign-in codes. Image jobs have their own
 * lane.
 */
export const BULK_JOB_KINDS: readonly string[] = [
  SUBSCRIBER_SEND_ISSUE_JOB,
  WEEKLY_DIGEST_MAIL_JOB,
  DATA_EXPORT_BUILD_JOB,
  IMPORT_READ_JOB,
  IMPORT_COMMIT_JOB,
  BLOG_SHARE_RESULTS_JOB,
  BLOG_SHARE_READ_JOB,
  BLOG_VIDEO_SEND_JOB,
  REFERRAL_REWARDS_JOB,
  SUBSCRIPTION_REFRESH_JOB,
  OUTBOX_CLEANUP_JOB,
  BLOG_PUBLISH_JOB,
  BLOG_CROSSPOST_JOB,
  ...Object.values(BLOG_POST_JOBS),
  BLOG_INDEXNOW_JOB,
  CATALOG_INDEXNOW_JOB,
  SITE_INDEXNOW_JOB,
]

/** The job of `kind`, or `undefined` for a kind no entry has (an old row, a group change). */
export function jobDefinition(
  kind: string,
  jobs: readonly JobDefinition[] = JOBS,
): JobDefinition | undefined {
  return jobs.find((job) => job.kind === kind)
}

/** What the admin calls a kind: its label, or the kind itself for one no entry has. */
export function jobLabel(kind: string, jobs: readonly JobDefinition[] = JOBS): string {
  return jobDefinition(kind, jobs)?.label ?? kind
}

const UNITS: [ms: number, one: string, many: string][] = [
  [ONE_DAY_IN_MILLISECONDS, `day`, `days`],
  [3_600_000, `hour`, `hours`],
  [60_000, `minute`, `minutes`],
  [1_000, `second`, `seconds`],
]

/**
 * A schedule in words: `Every day`, `Every 15 minutes`, or for a cron schedule
 * `Every day at 03:00 UTC` (`describeCron`).
 */
export function describeRepeat(repeat: JobRepeat): string {
  if (`cron` in repeat) return describeCron(repeat.cron)
  const [ms, one, many] = UNITS.find(([unit]) => repeat.everyMs % unit === 0) ??
    UNITS[UNITS.length - 1]
  const count = Math.round(repeat.everyMs / ms)
  return count === 1 ? `Every ${one}` : `Every ${count} ${many}`
}
