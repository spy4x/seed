import type { GroupChangesReader } from "@domain/groups"
import { DbServiceBase, type RowCache, type Sql } from "@spy4x/server/db"
import type { AuthSessionRecord, AuthStore } from "@spy4x/server/auth"
import { createPostgresAuthStore, createPostgresSessionStore } from "@spy4x/server/auth/postgres"
import type { SessionStore } from "@spy4x/server/sign-in"
import { type Language, type User, type UserBase, UserMFAStatus } from "@domain/identity"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { PostgresInvitationRepository } from "@server/groups/postgres-invitation-repository.ts"
import { PostgresNotificationRepository } from "@server/notifications/postgres-notification-repository.ts"
import { PostgresGroupActivityRepository } from "@server/groups/postgres-activity-repository.ts"
import { PostgresGroupDataMover } from "@server/groups/postgres-group-data-mover.ts"
import { type ChangesAggregate, readGroupChanges } from "@server/groups/group-changes.ts"
import { noteChanges } from "@server/notes/note-changes.ts"
import { NOTES_ON, type NotesSetup } from "@server/notes/setup.ts"
import { tagChanges } from "@server/tags/tag-changes.ts"
import { revokeAllInvitationsOf } from "@server/groups/invitation-revocation.ts"
import type { MovableAggregate } from "@server/groups/movable.ts"
import type { PortableAggregate } from "@server/groups/portable.ts"
import { PostgresGroupPorter } from "@server/groups/postgres-group-porter.ts"
import { PostgresGroupUploads } from "@server/groups/postgres-group-uploads.ts"
import { notePortable } from "@server/notes/note-portable.ts"
import { PostgresFoundingPlaces } from "@server/billing/founding-places.ts"
import { tagPortable } from "@server/tags/tag-portable.ts"
import { importMovable } from "@server/imports/import-movable.ts"
import { noteMovable } from "@server/notes/note-movable.ts"
import { tagMovable } from "@server/tags/tag-movable.ts"
import { PostgresTagRepository } from "@server/tags/postgres-tag-repository.ts"
import { PostgresAttachmentRepository } from "@server/attachments/postgres-attachment-repository.ts"
import type { AttachmentKind } from "@server/attachments/kind.ts"
import type { GuestClientUploadBudget } from "@server/files/guest-upload-budget.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { PostgresNoteOverview } from "@server/notes/note-overview.ts"
import { PostgresPersonalBillingRepository } from "@server/billing/personal-billing.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { emailChanges } from "@server/auth/email-verification.ts"
import type { Lockout } from "@spy4x/server/lockout"
import { createPasswordCheckFailures } from "@server/auth/password-locked.ts"
import { createTotpFailures } from "@server/auth/totp-failures.ts"
import { DemoResetError } from "./demo-reset-error.ts"
import { scheduleStarterData } from "@server/jobs/starter-data.ts"
import { enqueueApiTokenCreatedMail } from "@server/jobs/api-token-mail.ts"
import { enqueueAppCredentialsMail } from "@server/jobs/app-credentials-mail.ts"
import { requestTrace } from "@server/http/request-trace.ts"
import { scheduleEmailChangedMail } from "@server/jobs/email-changed-mail.ts"
import {
  scheduleSignInMethodMail,
  type SignInMethodChange,
} from "@server/jobs/sign-in-method-mail.ts"
import { touchUserSeen } from "@server/auth/sessions.ts"
import { lockAuthUserRow } from "@server/auth/lock-auth-user.ts"
import { type ViewAsRows, viewAsRows } from "@server/auth/view-as.ts"
import { PostgresFeedback } from "@server/feedback/postgres-feedback.ts"
import { type ApiTokenRows, apiTokenRows } from "@server/api-tokens/api-tokens.ts"
import { type AppCredentialsRows, appCredentialsRows } from "@server/api-tokens/app-credentials.ts"
import { type BlogUploadTokenRows, blogUploadTokenRows } from "@server/blog/upload-tokens.ts"
import { type OperatorTokenRows, operatorTokenRows } from "@server/api-tokens/operator-tokens.ts"
import { type PostVideoRows, postVideoRows } from "@server/blog/post-videos.ts"
import { type PostVideoSendRows, postVideoSendRows } from "@server/blog/post-video-sends.ts"
import { type TelegramLinks, telegramLinks } from "@server/auth/telegram.ts"
import {
  accountDeletionAccess,
  authAuditAccess,
  guestsAccess,
  lockPasswordKeyRow,
  lockUserRow,
  onboardingAccess,
  passkeysAccess,
  passwordResetAccess,
  picturesAccess,
  preferencesAccess,
  pushTokensAccess,
  signInCodeAccess,
  signInReviewAccess,
  signUpRequestAccess,
  type UserTotp,
  userTotpAccess,
  weeklyDigestAccess,
  withoutReviewTime,
} from "./db-account.ts"
import {
  adminApiTokensAccess,
  adminAuditAccess,
  adminGroupsAccess,
  adminJobsAccess,
  adminSystemAccess,
  adminUsersAccess,
} from "./db-admin.ts"

export type { UserTotp }

/**
 * The aggregates "move all of a group's data" moves, in the order it moves them. A new aggregate
 * joins here (`docs/aggregate-lifecycle.md`, "Make it movable"): put one that other aggregates
 * point at before the ones that point at it.
 */
export const MOVABLE_AGGREGATES: readonly MovableAggregate[] = [
  tagMovable,
  noteMovable,
  importMovable,
]

/**
 * The aggregates a group's export file holds, in the order an import writes them. A new aggregate
 * joins here (`docs/aggregate-lifecycle.md`, "Make it exportable"): put one that other
 * aggregates point at before the ones that point at it.
 */
export const PORTABLE_AGGREGATES: readonly PortableAggregate[] = [tagPortable, notePortable]

/** `aggregates` as the notes switch leaves them: with the notes off, without `notesOwn`. */
function switched<T>(notes: NotesSetup, aggregates: readonly T[], notesOwn: readonly T[]) {
  return notes.on ? aggregates : aggregates.filter((aggregate) => !notesOwn.includes(aggregate))
}

/**
 * The aggregates a group's export file holds and an import writes: with the notes off
 * (`NOTES=false`), not notes; tags stay. An import skips the parts of the ones left out and lists
 * their counts under `skipped`.
 */
export function portableAggregatesOf(notes: NotesSetup): readonly PortableAggregate[] {
  return switched(notes, PORTABLE_AGGREGATES, [notePortable])
}

/**
 * The aggregates a device pulls the changes of, by group (`docs/aggregate-offline.md`, "Take part
 * in the changes pull"). Their `kind`s are the keys of the answer's `upserts`.
 */
export const CHANGES_AGGREGATES: readonly ChangesAggregate[] = [tagChanges, noteChanges]

/** The aggregates the changes pull reads: with the notes off (`NOTES=false`), tags but no notes. */
export function changesAggregatesOf(notes: NotesSetup): readonly ChangesAggregate[] {
  return switched(notes, CHANGES_AGGREGATES, [noteChanges])
}

/** The aggregates a group's data move moves: with the notes off, not notes; tags stay. */
export function movableAggregatesOf(notes: NotesSetup): readonly MovableAggregate[] {
  return switched(notes, MOVABLE_AGGREGATES, [noteMovable])
}

/** A cache that stores nothing: every read goes to the database. */
const noCache: RowCache<User> = {
  wrap: (_key, compute) => compute(),
  set: () => Promise.resolve(),
  delete: () => Promise.resolve(),
}

/** Options for {@link AppDbBase}. */
export interface AppDbBaseOptions {
  sql: Sql
  /** Only the public API waits for the demo seed. The worker creates accounts during it. */
  demo?: boolean
  /**
   * Cache for `users` rows, read only through `user.findOneCached` (display data). Defaults to
   * none. Nothing that decides authentication or a role reads it: see `user.findOne`.
   */
  userCache?: RowCache<User>
  /**
   * The notes switch (`NOTES`). Off, the changes pull, the group data move and a group's export
   * and import leave notes and tags out, and sign-up queues no starter data. Defaults to on.
   */
  notes?: NotesSetup
}

/**
 * The part of `DbService` that needs nothing but a `sql` client and an optional user cache - no
 * config, no `Deno.env` read. Split out so the integration tests can construct the exact class
 * `apps/api/services/db.ts` uses for `db.group`, `db.user` and the sign-in stores, instead of a
 * lookalike copy that only guards itself: a copy caught nothing when a reviewer cached `group` in
 * the real `DbService` and left the test's own `TestDb` untouched.
 *
 * Account/sign-in table accessors live in `db-account.ts` and operator-area accessors in
 * `db-admin.ts`; every getter here builds them fresh per access from `this.sql`.
 */
export class AppDbBase extends DbServiceBase {
  /**
   * Not a `#private` field: `begin()` hands its callback an `Object.create(this)` clone, and a
   * `#private` field cannot be read through a clone's prototype chain.
   */
  private readonly userCache: RowCache<User>
  /** Not `#private` either, for the same reason. */
  private readonly notes: NotesSetup
  private readonly demo: boolean

  constructor(options: AppDbBaseOptions) {
    super({ sql: options.sql })
    this.userCache = options.userCache ?? noCache
    this.notes = options.notes ?? NOTES_ON
    this.demo = options.demo ?? false
  }

  /**
   * Built per access on purpose. `DbServiceBase.begin()` derives the transactional
   * service with `Object.create(this)` and rebinds `sql`, so a cached repository
   * would keep the pool connection and silently escape the transaction.
   */
  get group(): PostgresGroupRepository {
    return new PostgresGroupRepository(this.sql)
  }

  /** Group invitations; here for the sign-up gate (`sign-up-gate.ts`). Built per access, like `group`. */
  get invitations(): PostgresInvitationRepository {
    return new PostgresInvitationRepository(this.sql)
  }

  /** Revokes every pending invitation a person made. Built per access, like `group`. */
  get invitationRevocation() {
    const sql = this.sql
    return {
      allOf: (creatorId: number): Promise<number> => revokeAllInvitationsOf(sql, creatorId),
    }
  }

  /**
   * A person's stored push subscriptions. Built per access, like `group`, so a reset's
   * transaction removes them inside it.
   */
  get pushTokens() {
    return pushTokensAccess(this.sql)
  }

  /** The read side of a group's activity log. Built per access, like `group`. */
  get groupActivity(): PostgresGroupActivityRepository {
    return new PostgresGroupActivityRepository(this.sql)
  }

  /** A person's inbox. Built per access, like `group`. */
  get notification(): PostgresNotificationRepository {
    return new PostgresNotificationRepository(this.sql)
  }

  /** Moves all of a group's data to another group. Built per access, like `group`. */
  get groupData(): PostgresGroupDataMover {
    return new PostgresGroupDataMover(this.sql, movableAggregatesOf(this.notes))
  }

  /** Pages of a group's changes for the changes pull. Built per access, like `group`. */
  get groupChanges(): GroupChangesReader {
    const { sql } = this
    const changes = changesAggregatesOf(this.notes)
    return {
      read: (groupId, after, window, fullReadSince) =>
        readGroupChanges(sql, changes, groupId, after, undefined, window, fullReadSince),
    }
  }

  /** A group's export file and the import of one. Built per access, like `group`. */
  get groupFiles(): PostgresGroupPorter {
    // The registered aggregates switched off: an import skips their parts instead of refusing them,
    // and says how many entries it skipped.
    const portable = portableAggregatesOf(this.notes)
    const ignored = PORTABLE_AGGREGATES.filter((aggregate) => !portable.includes(aggregate))
    return new PostgresGroupPorter(this.sql, portable, ignored)
  }

  /** The files of large imports and their import. Built per access, like `groupFiles`. */
  get groupUploads(): PostgresGroupUploads {
    const portable = portableAggregatesOf(this.notes)
    const ignored = PORTABLE_AGGREGATES.filter((aggregate) => !portable.includes(aggregate))
    return new PostgresGroupUploads(this.sql, portable, ignored)
  }

  /** The notes repository. Built per access, like `group`, so inside `begin()` it uses the transaction. */
  get note(): PostgresNoteRepository {
    return new PostgresNoteRepository(this.sql)
  }

  /** The numbers behind the notes' overview widgets. Built per access, like `note`. */
  get noteOverview(): PostgresNoteOverview {
    return new PostgresNoteOverview(this.sql)
  }

  /** The tags repository. Built per access, like `note`. */
  get tag(): PostgresTagRepository {
    return new PostgresTagRepository(this.sql)
  }

  /**
   * The attachments of the kind named `name`, one of `kinds` (`attachmentKinds`), whose files the
   * group's caps count together. Built per access, like `note`. Throws for a kind not in `kinds`.
   */
  attachments(
    kinds: readonly AttachmentKind[],
    name: string,
    guestClientBudget?: GuestClientUploadBudget,
  ): PostgresAttachmentRepository {
    const kind = kinds.find((candidate) => candidate.name === name)
    if (!kind) throw new Error(`No attachment kind ${name}`)
    return new PostgresAttachmentRepository(this.sql, kind, kinds, guestClientBudget)
  }

  /** Each group's subscription and customer. Built per access, like `group`. */
  get billing(): PostgresBillingRepository {
    return new PostgresBillingRepository(this.sql)
  }

  /** The founding rate's places. Built per access, like `group`. */
  get founding(): PostgresFoundingPlaces {
    return new PostgresFoundingPlaces(this.sql)
  }

  /** Each person's own subscription and customer. Built per access, like `group`. */
  get personalBilling(): PostgresPersonalBillingRepository {
    return new PostgresPersonalBillingRepository(this.sql)
  }

  /**
   * The `@spy4x/server` auth store over `auth_users` and `auth_keys`. Built per access, like
   * `group`, so inside `begin()` it writes through the transaction: given a transaction handle, the
   * store runs its multi-statement writes in a savepoint of it.
   */
  get authStore(): AuthStore {
    return createPostgresAuthStore(this.sql)
  }

  /**
   * The `@spy4x/server` session store over `auth_sessions`: sessions, what the devices list shows
   * about them, and ending them. Built per access, like `group`, so inside `begin()` it writes
   * through the transaction.
   */
  get sessionStore(): Required<SessionStore<AuthSessionRecord>> {
    return createPostgresSessionStore(this.sql)
  }

  /**
   * When each person was last active (`users.last_seen_at`, `@server/auth/sessions.ts`). Built per
   * access, like `group`.
   */
  get userSeen() {
    const sql = this.sql
    return {
      /** Records that the user was active at `now`, at most every five minutes. */
      touch: (userId: number, now?: Date) => touchUserSeen(sql, userId, now),
    }
  }

  /**
   * The "view as" sessions of operators (`@server/auth/view-as.ts`). Built per access, like
   * `group`, so a view's row shares the transaction that creates its session.
   */
  get viewAs(): ViewAsRows {
    return viewAsRows(this.sql)
  }

  /**
   * Personal API tokens (`@server/api-tokens/api-tokens.ts`). Built per access, like `group`, so
   * inside `begin()` a create and its audit row share the transaction.
   */
  get apiTokens(): ApiTokenRows {
    return apiTokenRows(this.sql)
  }

  /** App credentials (`@server/api-tokens/app-credentials.ts`). Built per access, like `apiTokens`. */
  get appCredentials(): AppCredentialsRows {
    return appCredentialsRows(this.sql)
  }

  /**
   * Blog upload tokens (`@server/blog/upload-tokens.ts`). Built per access, like `apiTokens`, so a
   * password change revokes them in its own transaction.
   */
  get blogUploadTokens(): BlogUploadTokenRows {
    return blogUploadTokenRows(this.sql)
  }

  /**
   * Operator tokens (`@server/api-tokens/operator-tokens.ts`). Built per access, like
   * `blogUploadTokens`, so a password change revokes them in its own transaction.
   */
  get operatorTokens(): OperatorTokenRows {
    return operatorTokenRows(this.sql)
  }

  /** A blog post's video and Short and their uploads (`@server/blog/post-videos.ts`). */
  get postVideos(): PostVideoRows {
    return postVideoRows(this.sql)
  }

  /**
   * A video's approval and its sends (`@server/blog/post-video-sends.ts`). Its writes lock rows,
   * so call them inside `begin()`.
   */
  get postVideoSends(): PostVideoSendRows {
    return postVideoSendRows(this.sql)
  }

  /**
   * The mail that tells a person a token was created (`@server/jobs/api-token-mail.ts`). Built per
   * access, like `group`: `queue` belongs inside the create's `begin()`.
   */
  get apiTokenMail() {
    const sql = this.sql
    return {
      /** Queues the worker job that mails the owner of token `tokenId`. */
      queue: (tokenId: string): Promise<void> =>
        enqueueApiTokenCreatedMail(sql, tokenId, requestTrace()),
    }
  }

  /** The mail that tells a person app credentials were created. Built like `apiTokenMail`. */
  get appCredentialsMail() {
    const sql = this.sql
    return {
      /** Queues the worker job that mails the owner of the credentials `id`. */
      queue: (id: string): Promise<void> => enqueueAppCredentialsMail(sql, id, requestTrace()),
    }
  }

  /** The passkey part of `passkey` keys. Built per access, like `group`. */
  get passkeys() {
    return passkeysAccess(this.sql)
  }

  /** The review of a person's other ways in after a password reset. Built per access, like `group`. */
  get signInReview() {
    return signInReviewAccess(this.sql)
  }

  /**
   * The mail that tells a person a sign-in method was linked or unlinked
   * (`@server/jobs/sign-in-method-mail.ts`). Built per access, like `group`: `queue` belongs inside
   * the change's `begin()`, beside its audit row.
   */
  get signInMethodMail() {
    const sql = this.sql
    return {
      /** Records the change of `method` on user `userId` and queues the worker job that mails it. */
      queue: (userId: number, change: SignInMethodChange, method: string): Promise<void> =>
        scheduleSignInMethodMail(sql, userId, change, method),
    }
  }

  /**
   * The mail that tells a person's old proven address their sign-in email changed
   * (`@server/jobs/email-changed-mail.ts`). Built per access, like `group`: `queue` belongs inside
   * the change's `begin()`, beside its audit row.
   */
  get emailChangedMail() {
    const sql = this.sql
    return {
      /** Stores `oldEmail` for user `userId` and queues the worker job that mails it. */
      queue: (userId: number, oldEmail: string): Promise<void> =>
        scheduleEmailChangedMail(sql, userId, oldEmail, requestTrace()),
    }
  }

  /**
   * Locks the user's row until the transaction ends. A token create, a password change and a
   * password reset all take it, so a create cannot commit a token made with the old
   * password after the change revoked the others. Inside `begin()` only.
   */
  lockUser(userId: number): Promise<void> {
    return lockUserRow(this.sql, userId)
  }

  /** Before taking key, address or profile locks in an account change. Inside `begin()` only. */
  lockAuthUser(userId: number): Promise<void> {
    return lockAuthUserRow(this.sql, userId)
  }

  /** Lock the password key after the auth user. Inside `begin()` only. */
  lockPasswordKey(where: { userId: number } | { keyId: number }): Promise<void> {
    return lockPasswordKeyRow(this.sql, where)
  }

  /**
   * The `auth_audits` rows. Built per access, like `group`: each row is written inside the
   * transaction of the action it records, so the action and its row are kept or undone together.
   */
  get authAudit() {
    return authAuditAccess(this.sql)
  }

  /**
   * Queues and checks the starter data a new account is owed (`@server/jobs/starter-data.ts`).
   * Built per access, like `group`: `queue` belongs inside the sign-up's `begin()`.
   */
  get starterData() {
    const sql = this.sql
    return {
      /**
       * Writes the marker row and queues the worker job that writes the starter data, with the
       * notes on or off: the job reads `NOTES` itself and skips only the welcome note.
       */
      queue: (userId: number, language?: Language): Promise<void> =>
        scheduleStarterData(sql, userId, language),
      /** Whether `userId` has a starter-data request the worker has not finished yet. */
      pending: async (userId: number): Promise<boolean> => {
        const rows = await sql`
          SELECT 1 FROM starter_data_requests WHERE user_id = ${userId} AND done_at IS NULL LIMIT 1
        `
        return rows.length > 0
      },
    }
  }

  /**
   * Deleting one's own account (`@server/auth/account-deletion.ts`). Built per access, like
   * `group`: `lock`, `request` and `cancel` belong inside `begin()`.
   */
  get accountDeletion() {
    return accountDeletionAccess(this.sql)
  }

  /**
   * Guest accounts (`@server/auth/guests.ts`). Built per access, like `group`, so inside
   * `begin()` every write joins the transaction. Keeping a guest also drops the cached `users` row,
   * whose `guestSince` the profile shows.
   */
  get guests() {
    return guestsAccess(this.sql, this.userCache)
  }

  /**
   * The first-steps checklist and the tour (`@server/auth/onboarding.ts`). Built per access, like
   * `group`.
   */
  get onboarding() {
    return onboardingAccess(this.sql)
  }

  /**
   * A person's display preferences (`@server/auth/preferences.ts`). Built per access, like
   * `group`.
   */
  get preferences() {
    return preferencesAccess(this.sql)
  }

  /** A person's weekly digest setting (`@server/notifications/weekly-digest.ts`). Built per access. */
  get weeklyDigest() {
    return weeklyDigestAccess(this.sql)
  }

  /** In-app feedback (`@server/feedback/postgres-feedback.ts`). Built per access. */
  get feedback(): PostgresFeedback {
    return new PostgresFeedback(this.sql)
  }

  /**
   * Profile pictures (`@server/auth/profile-pictures.ts`) and their signed uploads in the
   * ledger every feature shares (`@server/files/upload-ledger.ts`). Built per access, like `group`,
   * so inside `begin()` every write joins the transaction. A change of picture also drops the
   * cached `users` row.
   */
  get pictures() {
    return picturesAccess(this.sql, this.userCache)
  }

  /**
   * The operator area's reads and writes (`@server/auth/admin-users.ts`). Built per access,
   * like `group`: `lockTarget`, `setBlocked` and the audit row of an action share its `begin()`.
   */
  get admin() {
    return adminUsersAccess(this.sql)
  }

  /**
   * Linked Telegram accounts (`@server/auth/telegram.ts`). Built per access, like `group`,
   * so inside `begin()` it uses the transaction.
   */
  get telegram(): TelegramLinks {
    return telegramLinks(this.sql)
  }

  /** The operator area's group reads and actions (`@server/groups/admin-groups.ts`). */
  get adminGroups() {
    return adminGroupsAccess(this.sql, this.notes)
  }

  /**
   * The count of wrong passwords a signed-in account types. Only the pool's is used: each
   * update runs in a transaction of its own. Built per access, like `group`.
   */
  get passwordCheckFailures(): Lockout {
    return createPasswordCheckFailures({ sql: this.sql })
  }

  /**
   * The count of wrong one-time codes per user (`@server/auth/totp-failures.ts`). Only the pool's is
   * used, like {@link passwordCheckFailures}. Built per access, like `group`.
   */
  get totpFailures(): Lockout {
    return createTotpFailures({ sql: this.sql })
  }

  /** The address change waiting for its code. Built per access, like `group`. */
  get emailChange(): ReturnType<typeof emailChanges> {
    return emailChanges(this.sql)
  }

  /**
   * Sign-ups waiting for their code, and the code mails they ask for. Built per access,
   * like `group`, so a transaction's copy writes inside the transaction.
   */
  get signUpRequest() {
    return signUpRequestAccess(this.sql)
  }

  /**
   * Sign-in codes: the requests, and queueing a code's mail. Built per access, like
   * `group`, so a transaction's copy writes inside the transaction.
   */
  get signInCode() {
    return signInCodeAccess(this.sql)
  }

  /**
   * Password resets waiting for their code, and the code mails they ask for. Built per
   * access, like `group`, so a transaction's copy writes inside the transaction.
   */
  get passwordReset() {
    return passwordResetAccess(this.sql)
  }

  get user() {
    const cache: RowCache<User> = {
      wrap: (id, compute) =>
        this.userCache.wrap(id, async () => withoutReviewTime(await compute())),
      set: (id, row) => this.userCache.set(id, withoutReviewTime(row)),
      delete: (id) => this.userCache.delete(id),
    }
    const cached = this.buildMethods<User, UserBase, Partial<UserBase>>(`users`, cache)
    const fresh = this.buildMethods<User, UserBase, Partial<UserBase>>(`users`, noCache)
    /** The row methods answer every column; this one takes the time of the last reset off. */
    const shown =
      <P, R extends User | null | undefined>(run: (params: P) => Promise<R>) =>
      async (params: P): Promise<R> => withoutReviewTime(await run(params))
    return {
      updateOne: shown(cached.updateOne),
      deleteOne: shown(cached.deleteOne),
      undeleteOne: shown(cached.undeleteOne),
      /**
       * One row straight from Postgres. Everything that decides authentication or a role reads
       * through this (`mfa`, `role`): Valkey is a separate service that another process may be able
       * to write to, so what it holds must never decide who is allowed in. It costs one indexed
       * query by primary key per call.
       */
      findOne: shown(fresh.findOne),
      /**
       * The same row through the Valkey cache, up to 30 days old or forged. For display only:
       * never let `mfa` or `role` from this row decide anything.
       */
      findOneCached: shown(cached.findOne),
      /**
       * Turns two-factor off, on a row waiting to be deleted too: `updateOne` skips a deleted row,
       * and a password reset during the wait must still reach it, or no sign-in could restore it.
       * `mfa` from the cache decides nothing (see `findOneCached`), so it is not refreshed here.
       */
      clearSecondFactor: async (id: number): Promise<void> => {
        await this.sql`
          UPDATE users SET mfa = ${UserMFAStatus.NOT_CONFIGURED}, updated_at = now() WHERE id = ${id}
        `
      },
      /** Creates the profile row of a new auth user; `users.id` is the auth user's id. */
      createForAuthUser: async (id: number, data: UserBase): Promise<User> => {
        // The wipe truncates demo_seeds and auth_users together. Check in the transaction
        // that inserted the auth user, so a failed reset's retry cannot erase a new visitor.
        if (this.demo && !(await this.sql`SELECT 1 FROM demo_seeds LIMIT 1`).length) {
          throw new DemoResetError()
        }
        return withoutReviewTime(
          await this.createOne<User>(
            cache,
            this.sql<User[]>`
              INSERT INTO users ${this.sql(this.sanitize({ id, ...data }))}
              RETURNING *
            `,
          ),
        )
      },
    }
  }

  get userTotp() {
    return userTotpAccess(this.sql)
  }

  /** The operator area's audit log (`@server/auth/admin-audit.ts`). Built per access. */
  get adminAudit() {
    return adminAuditAccess(this.sql)
  }

  /** The operator area's System page (`@server/jobs/admin-system.ts`). */
  get adminSystem() {
    return adminSystemAccess(this.sql)
  }

  /**
   * The operator area's Jobs module (`@server/jobs/admin-jobs.ts`). Built per access, like
   * `group`: each action belongs inside `begin()`, beside its audit row.
   */
  get adminJobs() {
    return adminJobsAccess(this.sql)
  }

  /**
   * The operator area's API tokens, push devices and notifications of people. Built per
   * access, like `group`, so inside `begin()` a remove and its audit row share the transaction.
   */
  get adminApiTokens() {
    return adminApiTokensAccess(this.sql)
  }
}
