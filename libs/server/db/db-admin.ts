/**
 * Operator-area database accessors built per access from a `Sql` handle, used by
 * {@link AppDbBase} so every call inside `begin()` shares its transaction.
 *
 * @module
 */

import type { Sql } from "@spy4x/server/db"
import type { AdminApiTokenFilter } from "@domain/api-tokens"
import type { AdminAuditFilter, AdminJobFilter, AdminUserFilter, UserRole } from "@domain/identity"
import { attachmentKinds } from "@server/attachments/registry.ts"
import type { NotesSetup } from "@server/notes/setup.ts"
import {
  exportAdminUsers,
  isUserBlocked,
  listAdminUsers,
  lockAdminTarget,
  readAdminUser,
  readAdminUserParts,
  readPasswordResetAddress,
  setUserBlocked,
  setUserRole,
  setUserRoleByAddress,
} from "@server/auth/admin-users.ts"
import { readAdminStats } from "@server/auth/admin-stats.ts"
import { linkStrategyIssue, readStrategyReports } from "@server/signals/strategy.ts"
import type { StrategyReport } from "@domain/identity"
import {
  type AdminAuditPageKey,
  listAdminAudit,
  listAdminAuditOperators,
  recordAuditExport,
} from "@server/auth/admin-audit.ts"
import { adminGroupRows } from "@server/groups/admin-groups.ts"
import {
  listAdminApiTokens,
  listAdminUserApiTokens,
  readApiTokenOwner,
} from "@server/api-tokens/admin-api-tokens.ts"
import {
  listAdminNotifications,
  listAdminPushDevices,
  removeAdminPushDevice,
} from "@server/notifications/admin-notifications.ts"
import { enqueuePasswordResetMail } from "@server/jobs/password-reset-mail.ts"
import { requestTrace } from "@server/http/request-trace.ts"
import {
  readDatabaseFacts,
  readLastBackup,
  readMigrations,
  readQueueCounts,
} from "@server/jobs/admin-system.ts"
import {
  type AdminJobMatch,
  cancelJob,
  listJobs,
  readJob,
  readJobGroup,
  readJobPhotos,
  readJobUser,
  readRepeatingRuns,
  retryFailedJobs,
  retryJob,
  runJobNow,
  runRepeatingNow,
} from "@server/jobs/admin-jobs.ts"

/**
 * The operator area's user reads and writes (`@server/auth/admin-users.ts`). Built per access:
 * `lockTarget`, `setBlocked` and the audit row of an action share its `begin()`.
 */
export function adminUsersAccess(sql: Sql) {
  return {
    /** One page of the people who are not deleted, newest first, and how many match in all. */
    list: (filter: AdminUserFilter, pageSize: number) => listAdminUsers(sql, filter, pageSize),
    /** The person as the list shows them, or `null` when there is no live one. */
    find: (userId: number) => readAdminUser(sql, userId),
    /** How the person signs in, their groups and their newest audit rows. */
    parts: (userId: number) => readAdminUserParts(sql, userId),
    /** Locks the live person and reads their role and block. Inside `begin()` only. */
    lockTarget: (userId: number) => lockAdminTarget(sql, userId),
    /** Blocks the person as of `at`, or unblocks them with `null`. */
    setBlocked: (userId: number, at: Date | null) => setUserBlocked(sql, userId, at),
    /** Whether the person is blocked, deleted or not. */
    isBlocked: (userId: number) => isUserBlocked(sql, userId),
    /**
     * Gives the person who signs in with `address` the role, with an audit row naming `actor`,
     * and answers their id and former role, or `null`. Outside `begin()`: it opens its own.
     */
    setRoleByAddress: (address: string, role: UserRole, actor: string) =>
      setUserRoleByAddress(sql, address, role, actor),
    /** Gives the live person `userId` the role. Inside the action's `begin()`. */
    setRole: (userId: number, role: UserRole) => setUserRole(sql, userId, role),
    /** The address a reset mail for `userId` goes to, or `null` when none can reach them. */
    resetAddress: (userId: number) => readPasswordResetAddress(sql, userId),
    /**
     * Queues an operator's reset mail to `email`, in the caller's transaction: it tells the
     * person to ask for a code on the "Forgot password" page.
     */
    queuePasswordReset: (email: string) => enqueuePasswordResetMail(sql, email, requestTrace()),
    /** Every person `filter` matches, `batchSize` rows at a time, for the CSV export. */
    export: (filter: AdminUserFilter, batchSize: number) =>
      exportAdminUsers(sql, filter, batchSize),
    /** The dashboard's counts and 30-day series as of `now`. */
    stats: (now: Date) => readAdminStats(sql, now),
    reports: () => readStrategyReports(sql),
    linkIssue: (cadence: StrategyReport["cadence"], start: string, issue: number) =>
      linkStrategyIssue(sql, cadence, start, issue),
  }
}

/** The operator area's group reads and actions (`@server/groups/admin-groups.ts`). */
export function adminGroupsAccess(sql: Sql, notes: NotesSetup): ReturnType<typeof adminGroupRows> {
  return adminGroupRows(sql, attachmentKinds(notes))
}

/** The operator area's audit log (`@server/auth/admin-audit.ts`). Built per access. */
export function adminAuditAccess(sql: Sql) {
  return {
    /** Up to `limit` entries after `after` that match `filter`, newest first, and the next key. */
    list: (filter: AdminAuditFilter, limit: number, after: AdminAuditPageKey | null) =>
      listAdminAudit(sql, filter, limit, after),
    /** Everyone with the operator role or above, for the operator filter. */
    operators: () => listAdminAuditOperators(sql),
    /** Records that the operator downloaded `rows` entries as a file. */
    recordExport: (operatorId: number, rows: number, requestId: string | null) =>
      recordAuditExport(sql, operatorId, rows, requestId),
  }
}

/** The operator area's System page (`@server/jobs/admin-system.ts`). */
export function adminSystemAccess(sql: Sql) {
  return {
    database: () => readDatabaseFacts(sql),
    queue: () => readQueueCounts(sql),
    lastBackup: () => readLastBackup(sql),
    migrations: () => readMigrations(sql),
  }
}

/**
 * The operator area's Jobs module (`@server/jobs/admin-jobs.ts`). Built per access: each action
 * belongs inside `begin()`, beside its audit row.
 */
export function adminJobsAccess(sql: Sql) {
  return {
    list: (filter: AdminJobFilter, match: AdminJobMatch | null) => listJobs(sql, filter, match),
    job: (id: string) => readJob(sql, id),
    user: (table: string, aggregateId: string) => readJobUser(sql, table, aggregateId),
    group: (groupId: string) => readJobGroup(sql, groupId),
    photos: (imageIds: readonly string[], languages: readonly string[]) =>
      readJobPhotos(sql, imageIds, languages),
    repeating: (kinds: readonly string[]) => readRepeatingRuns(sql, kinds),
    /** Inside `begin()` only, as every action below. */
    retry: (id: string, operatorId: number, requestId: string | null) =>
      retryJob(sql, id, operatorId, requestId),
    retryAll: (
      operatorId: number,
      requestId: string | null,
      limit: number,
      match: AdminJobMatch | null = null,
    ) => retryFailedJobs(sql, operatorId, requestId, limit, match),
    runNow: (id: string, operatorId: number, requestId: string | null) =>
      runJobNow(sql, id, operatorId, requestId),
    runRepeatingNow: (kind: string, operatorId: number, requestId: string | null) =>
      runRepeatingNow(sql, kind, operatorId, requestId),
    cancel: (id: string, operatorId: number, requestId: string | null) =>
      cancelJob(sql, id, operatorId, requestId),
  }
}

/**
 * The operator area's API tokens, push devices and notifications of people. Built per access, so
 * inside `begin()` a remove and its audit row share the transaction.
 */
export function adminApiTokensAccess(sql: Sql) {
  return {
    /** One page of every live person's tokens in the filter's state, with the counts. */
    list: (filter: AdminApiTokenFilter, pageSize: number, now: Date) =>
      listAdminApiTokens(sql, filter, pageSize, now),
    /** The person's newest tokens, revoked and expired ones among them. */
    listForUser: (userId: number, limit: number, now: Date) =>
      listAdminUserApiTokens(sql, userId, limit, now),
    /** Whose the token is, or `null` when there is no such token. */
    owner: (tokenId: string) => readApiTokenOwner(sql, tokenId),
    /** The person's live push devices, without what can push to them. */
    devices: (userId: number) => listAdminPushDevices(sql, userId),
    /** Removes the person's device and answers the devices left, or `null` for no such device. */
    removeDevice: (userId: number, deviceRowId: number) =>
      removeAdminPushDevice(sql, userId, deviceRowId),
    /** The person's newest notifications, kind and read state only, and their counts. */
    notifications: (userId: number, limit: number) => listAdminNotifications(sql, userId, limit),
  }
}
