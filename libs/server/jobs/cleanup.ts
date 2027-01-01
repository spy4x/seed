import type postgres from "postgres"
import { type JobStep, PostgresOutboxRepository } from "@spy4x/server/outbox"
import type { BillingProvider } from "@spy4x/billing"
import type { Plan, Product } from "@domain/billing"
import { cleanUpAttachments } from "../attachments/cleanup.ts"
import { queueMissedOwnedPlanCancels } from "../billing/owned-plans.ts"
import { queueSeatDrift } from "../billing/seat-sync.ts"
import { removeOldGroupImportUploads } from "../groups/purge-import-uploads.ts"
import { purgeDeadInvitations } from "../groups/purge-dead-invitations.ts"
import { purgeDeletedNotes } from "../notes/purge-deleted-notes.ts"
import { purgeDeletedGroups } from "../groups/purge-deleted-groups.ts"
import { purgeNotifications } from "../notifications/purge-notifications.ts"
import { purgeSearchCounts } from "../search-insights/search-counts.ts"
import { purgeOldAuditEvents } from "../groups/purge-audit-events.ts"
import { purgeChangeTombstones } from "../groups/group-changes.ts"
import { purgeExpiredApiTokens } from "../api-tokens/purge-expired-api-tokens.ts"
import { purgeOldApiCallCounts } from "../api-tokens/api-call-counts.ts"
import { hardDeleteDueAccounts } from "../auth/account-deletion.ts"
import { cleanUpGuests } from "../auth/guests.ts"
import { removeStaleEmailCodeRequests } from "./email-code-mail.ts"
import { removeExpiredAuthChallenges } from "./auth-challenges.ts"
import { removeEndedSessions } from "./ended-sessions.ts"
import { removeExpiredSignUps } from "./sign-up-code-mail.ts"
import { removeStaleSignInCodeRequests } from "./sign-in-code-mail.ts"
import { removeStalePasswordResetRequests } from "./password-reset-mail.ts"
import { removeStaleSubscriptionRequests } from "./subscriber-mail.ts"
import { removeStaleTelegramMessages } from "./telegram-notification.ts"
import { removeStalePushMessages } from "./push-notification.ts"
import { clearOldJobTraceAddresses, OUTBOX_RETENTION_DAYS } from "./jobs.ts"
import type { ServerFiles } from "../files/files.ts"
import { removeExpiredDataExports } from "./data-export.ts"
import { deleteStaleImports } from "../imports/import-jobs.ts"

/**
 * The parts of the nightly cleanup, in the order they run. Each removes only what is due, so one
 * that ran again finds nothing.
 */
export function cleanupSteps(
  sql: postgres.Sql,
  provider: BillingProvider | null,
  log: (line: string) => void,
  files: ServerFiles | null = null,
  plans?: readonly Plan[],
  products?: readonly Product[],
): JobStep[] {
  return [
    ["remove old processed outbox rows", async () => {
      const removed = await new PostgresOutboxRepository(sql).removeProcessed(OUTBOX_RETENTION_DAYS)
      if (removed > 0) log(`Removed ${removed} old processed outbox row(s)`)
      const cleared = await clearOldJobTraceAddresses(sql)
      if (cleared > 0) log(`Cleared the client address of ${cleared} old outbox row(s)`)
    }],
    ["remove old password reset requests", async () => {
      const stale = await removeStalePasswordResetRequests(sql)
      if (stale > 0) log(`Removed ${stale} old password reset request(s)`)
    }],
    ["remove unsent e-mail code requests", async () => {
      const staleCodes = await removeStaleEmailCodeRequests(sql)
      if (staleCodes > 0) log(`Removed ${staleCodes} unsent e-mail code request(s)`)
    }],
    ["remove unused sign-in code requests", async () => {
      const requests = await removeStaleSignInCodeRequests(sql)
      if (requests > 0) log(`Removed ${requests} unused sign-in code request(s)`)
    }],
    ["remove unsent Telegram messages", async () => {
      const messages = await removeStaleTelegramMessages(sql)
      if (messages > 0) log(`Removed ${messages} unsent Telegram message(s)`)
    }],
    ["remove unsent web pushes", async () => {
      const pushes = await removeStalePushMessages(sql)
      if (pushes > 0) log(`Removed ${pushes} unsent web push(es)`)
    }],
    ["remove imports left unsaved", async () => {
      const imports = await deleteStaleImports(sql)
      if (imports > 0) log(`Removed ${imports} import(s) left unsaved for a day`)
    }],
    ["remove old group import uploads", async () => {
      const uploads = await removeOldGroupImportUploads(sql)
      if (uploads > 0) log(`Removed ${uploads} group import upload(s) older than a day`)
    }],
    ["remove expired sign-ups", async () => {
      const signUps = await removeExpiredSignUps(sql)
      if (signUps > 0) log(`Removed ${signUps} expired sign-up(s)`)
    }],
    // Guest accounts: empty ones a week on, and any unused for a year.
    ["remove empty and idle guest accounts", async () => {
      const guests = await cleanUpGuests(sql)
      if (guests > 0) log(`Removed ${guests} empty or idle guest account(s)`)
    }],
    ["remove expired codes", async () => {
      const codes = await removeExpiredAuthChallenges(sql)
      if (codes > 0) log(`Removed ${codes} expired code(s)`)
    }],
    ["remove old ended sessions", async () => {
      const sessions = await removeEndedSessions(sql)
      if (sessions > 0) log(`Removed ${sessions} old ended session(s)`)
    }],
    ["remove unsent subscription requests", async () => {
      const staleSubs = await removeStaleSubscriptionRequests(sql)
      if (staleSubs > 0) log(`Removed ${staleSubs} unsent subscription request(s)`)
    }],
    ["purge deleted groups", async () => {
      const groups = await purgeDeletedGroups(sql)
      if (groups.removed > 0) log(`Removed ${groups.removed} deleted group(s) for good`)
      if (groups.kept > 0) {
        log(
          `warn: Kept ${groups.kept} deleted group(s) with a live subscription; cancel it in Stripe`,
        )
      }
    }],
    ["purge deleted notes", async () => {
      const notes = await purgeDeletedNotes(sql)
      if (notes.removed > 0) log(`Removed ${notes.removed} deleted note(s) for good`)
    }],
    // After the purges above, so the files of notes and groups they removed go tonight.
    ["clean up attachments", async () => {
      if (!files) return
      const done = await cleanUpAttachments(sql, files)
      if (done.uploads + done.staging + done.deleted > 0) {
        log(
          `Forgot ${done.uploads} upload(s), deleted ${done.staging} staging ` +
            `object(s) and ${done.deleted} queued file(s)`,
        )
      }
    }],
    ["purge dead invitations", async () => {
      const invitations = await purgeDeadInvitations(sql)
      if (invitations > 0) log(`Removed ${invitations} dead group invitation(s)`)
    }],
    ["purge expired API tokens", async () => {
      const tokens = await purgeExpiredApiTokens(sql)
      if (tokens > 0) log(`Removed ${tokens} expired or revoked API token(s) for good`)
    }],
    ["purge old API call counts", async () => {
      const days = await purgeOldApiCallCounts(sql)
      if (days > 0) log(`Removed ${days} API call count(s) past their retention`)
    }],
    ["purge old audit events", async () => {
      const audit = await purgeOldAuditEvents(sql)
      if (audit > 0) log(`Removed ${audit} audit event(s) past their retention`)
    }],
    ["forget old change tombstones", async () => {
      const tombstones = await purgeChangeTombstones(sql, new Date())
      if (tombstones > 0) {
        log(`Forgot ${tombstones} change tombstone(s) past their retention`)
      }
    }],
    ["purge old notifications", async () => {
      const inbox = await purgeNotifications(sql)
      if (inbox > 0) log(`Removed ${inbox} notification(s) past their retention`)
    }],
    ["purge old search counts", async () => {
      const searches = await purgeSearchCounts(sql)
      if (searches > 0) log(`Removed ${searches} search count row(s) past their retention`)
    }],
    ["delete accounts whose wait is over", async () => {
      const accounts = await hardDeleteDueAccounts(sql, log)
      if (accounts.deleted > 0) log(`Deleted ${accounts.deleted} account(s) for good`)
      if (accounts.blocked > 0) {
        log(
          `warn: Kept ${accounts.blocked} account(s) due for deletion because of a shared group or a subscription`,
        )
      }
      if (accounts.failed > 0) {
        throw new Error(`${accounts.failed} account(s) due for deletion were not deleted`)
      }
    }],
    ["delete data export files past their days", async () => {
      const removed = await removeExpiredDataExports(sql, files)
      if (removed > 0) log(`Deleted ${removed} data export file(s) a lost job left`)
    }],
    ["queue seat syncs for drifted groups", async () => {
      if (!provider) return
      const drifted = await queueSeatDrift(sql, undefined, plans)
      if (drifted > 0) log(`Queued a seat sync for ${drifted} group(s)`)
    }],
    ["queue cancels of replaced subscriptions", async () => {
      if (!provider) return
      const missed = await queueMissedOwnedPlanCancels(sql, undefined, plans, products)
      if (missed > 0) log(`Queued a cancel of a replaced subscription for ${missed} group(s)`)
    }],
  ]
}
