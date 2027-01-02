import type postgres from "postgres"
import { GROUP_FILE_EVENTS, GroupRole } from "@domain/groups"
import { UserRole } from "@domain/identity"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { createPasswordHasher, type PasswordHasher } from "@spy4x/server/sign-in"
import { randomBase64Url, sha256Hex } from "@spy4x/platform/tokens"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { DEV_ADMIN_EMAIL } from "@server/auth/demo-accounts.ts"
import { type AuditEventInput, writeAuditEvent } from "@server/groups/audit.ts"
import { PostgresInvitationRepository } from "@server/groups/postgres-invitation-repository.ts"
import type { SubscribersSetup } from "@server/subscribers/subscribers.ts"
import { asPool } from "../../../libs/server/db/as-pool.ts"
import { AppDbBase } from "@server/db/db-base.ts"
import type { ServerFiles } from "@server/files/files.ts"
import { attachmentObjectKey } from "@domain/attachments"
import { NOTES_ON, type NotesSetup } from "@server/notes/setup.ts"
import { announceNotificationChange } from "@server/notifications/notification-hint.ts"
import { noteAttachmentKind } from "@server/notes/attachment-kind.ts"
import { ImportStatus } from "@domain/imports"
import { seedBlogComments } from "./blog-comments.ts"
import { seedSearchCounts } from "./search-counts.ts"
import { sampleFile } from "./sample-files.ts"
import { writeFeedback } from "./feedback.ts"
import { prove, signUp, SignUpRefusedError as SeedRefusedError } from "../sign-up.ts"
import { saveStrategyReports } from "@server/signals/strategy.ts"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import {
  DAY,
  fakeDemoData,
  type FakeGroup,
  type FakeMember,
  fakePeople,
  fakeWorkspace,
  withStandIns,
} from "./fake-data.ts"
import {
  type At,
  lastId,
  orderIdsByTime,
  writeBilling,
  writeDevelopmentBackup,
  writeNewsletter,
  writeOperator,
  writePeople,
} from "./history.ts"
import { writeReferrals } from "./referrals.ts"
import { writePurchases } from "./purchases.ts"
import { seedSampleCatalog } from "@server/catalog/sample-catalog.ts"
import { fakeApiCalls, writeApiCalls } from "./api-calls.ts"

/** Who the audit rows of the seeded roles name. */
export const SEED_ACTOR = `development seed`

/** What the demo seed needs besides the database. */
export interface DemoSeedOptions {
  /** Part of every password hash; the API's `AUTH_PEPPER` when someone must sign in. */
  pepper: string
  /**
   * The password of {@link DEV_ADMIN_EMAIL}, an administrator: development only. `null` seeds no
   * administrator, as on the public demo.
   */
  adminPassword: string | null
  /** Picks the fake data; the same seed gives the same data. */
  dataSeed: number
  /** Signs the subscriber keys; `null` seeds no subscribers. */
  subscribers: SubscribersSetup | null
  /** The moment every time of the fake data counts back from; the current time by default. */
  now?: Date
  /** Off (`NOTES=false`), the seed writes no notes, tags or attachments; on by default. */
  notes?: NotesSetup
}

/**
 * A hasher that hashes one random password, once, and gives that hash to every fake person: nobody
 * knows the password, and one hash instead of one per person keeps the seed fast.
 */
function oneUnknownPassword(pepper: string): PasswordHasher {
  const real = createPasswordHasher({ pepper })
  let hashed: Promise<string> | null = null
  return { ...real, hash: () => hashed ??= real.hash(randomBase64Url(24)) }
}

/**
 * Raised when sign-up refuses an account the seed creates although no such account exists, or
 * when an administrator's promotion reaches an account other than the one just created.
 */
export { SeedRefusedError }

/**
 * The address of the population's first fake person for `dataSeed`: once it has an account, the
 * population is seeded.
 */
export function populationMarker(dataSeed: number): string {
  return fakePeople(dataSeed)[0].email
}

/**
 * Creates the public demo's population, the fake data of {@link fakeDemoData}, with its history
 * counted back from `options.now`. Every person is created through the shared password sign-up, so their
 * rows are what a real sign-up writes, then moved to the day they joined. With `adminPassword`
 * (development), the administrator is created first, or put right when it exists, and the seed
 * adds what an operator did and a finished backup. With `notes` off, nobody gets notes, tags or
 * attachments.
 *
 * `false` when the population exists already ({@link populationMarker}): then nothing else is
 * written, so a second run adds no second copy.
 *
 * @throws {SeedRefusedError} When sign-up refuses an account that does not exist.
 */
export async function seedDemo(pool: postgres.Sql, options: DemoSeedOptions): Promise<boolean> {
  // Publish only the final ids. A fixed snapshot keeps concurrent writers' rows out of
  // both sorts even when their ids are above our starting cutoffs.
  return await pool.begin("isolation level repeatable read", (tx) => populate(asPool(tx), options))
}

/** Write and date the population through the same transaction as its repositories. */
async function populate(sql: postgres.Sql, options: DemoSeedOptions): Promise<boolean> {
  const now = options.now ?? new Date()
  const notes = options.notes ?? NOTES_ON
  const db = new AppDbBase({ sql })
  const at: At = (ago) => new Date(now.getTime() - ago * 60_000)
  const firstAudit = await lastId(sql, `audit_events`)
  const firstSignInAudit = await lastId(sql, `auth_audits`)
  const admin = options.adminPassword === null
    ? null
    : await ensureAdmin(db, sql, options.pepper, options.adminPassword)
  // Sign-up answers `null` for a taken address and for a refused one alike, so "exists already"
  // is decided here, not from its answer.
  if (await db.authStore.findKey(PASSWORD_METHOD, populationMarker(options.dataSeed))) return false

  const data = fakeDemoData(options.dataSeed, now)
  const hasher = oneUnknownPassword(options.pepper)
  const userIds: number[] = []
  for (const user of data.users) {
    // A password nobody knows: the fake people never sign in.
    const id = await signUp(db, options.pepper, user.email, randomBase64Url(24), hasher)
    if (user.verified) await prove(db, user.email)
    await setName(sql, id, user.firstName, user.lastName)
    userIds.push(id)
  }
  await writePeople(sql, data.users, userIds, at, now, notes)
  const groupIds = await seedGroups(
    db,
    sql,
    data.groups,
    (member) => member === `you` ? null : userIds[member],
    at,
    true,
    notes,
  )
  await writeApiCalls(sql, fakeApiCalls(options.dataSeed, data.groups.length), groupIds, now)
  const subscriptions = await writeBilling(sql, data, groupIds, at)
  const paid = subscriptions.find((row, i) => row && data.subscriptions[i].paymentsAgo.length > 0)
  if (paid) {
    const id = uuidV7()
    const disputeId = `du_fake_${id}`
    const [invoice] = await sql<
      { amount: string; currency: string; decimals: number; occurredAt: Date }[]
    >`
      SELECT amount, currency, decimals, occurred_at FROM billing_invoices
      WHERE subscription_id = ${paid.subscriptionId} ORDER BY occurred_at DESC LIMIT 1
    `
    await db.billing.applyDispute({
      id: `evt_fake_${id}`,
      disputeId,
      chargeId: `ch_fake_${id}`,
      paymentIntentId: `pi_fake_${paid.subscriptionId}`,
      phase: `created`,
      status: `needs_response`,
      occurredAt: at(0),
      evidenceDueBy: at(-7 * DAY),
      disputedAmount: { ...invoice, amount: Number(invoice.amount) },
    }, { alert: false })
    await db.billing.applyDisputeCharge(disputeId, {
      customerId: paid.customerId,
      createdAt: invoice.occurredAt,
    })
  }
  await writeReferrals(sql, data, groupIds, subscriptions, admin?.id ?? null, at)
  await writePurchases(sql, data, groupIds, at)
  if (options.subscribers) await writeNewsletter(sql, data, options.subscribers, at)
  await writeFeedback(sql, userIds, admin?.id ?? null, at)
  // The shop's sample items, for a product that turns the catalog on (docs/catalog.md).
  await seedSampleCatalog(sql, at(0))
  await seedBlogComments(sql, userIds, now)
  await seedSearchCounts(sql)
  if (admin) {
    await writeOperator(sql, admin.id, admin.created, data, userIds, subscriptions, at, notes)
    await writeDevelopmentBackup(sql, at)
  }
  await orderIdsByTime(sql, `audit_events`, firstAudit)
  await orderIdsByTime(sql, `auth_audits`, firstSignInAudit)
  // Use only the demo's own dated events and build comparisons in chronological order.
  for (let day = 13; day >= 0; day--) {
    await saveStrategyReports(sql, new Date(now.getTime() - day * ONE_DAY_IN_MILLISECONDS), true)
  }
  return true
}

/**
 * Gives the new account `userId` its sample groups ({@link fakeWorkspace}) and opens the one it
 * owns, so its first screen is a busy group whose activity goes back weeks. The members are the
 * population's fake people of `dataSeed`, found by address: one without an account is left out,
 * and a group whose owner has none is skipped.
 *
 * Everything is written in one transaction. A guest waits for this, and hundreds of small writes
 * that each wait for the disk take seconds; and a failed try leaves no rows behind, so the next
 * one writes it all. The commit also tells the person's open pages to read their selected group
 * again, so one that opened before the groups were there moves to them.
 *
 * Runs once per account: one that is in any group besides its first has its sample groups
 * already and gets nothing more. A fake person gets none. With `notes` off, the groups get no
 * notes, tags or attachments, and `files` stores nothing.
 */
export async function seedWorkspace(
  pool: postgres.Sql,
  userId: number,
  dataSeed: number,
  now = new Date(),
  files: Pick<ServerFiles, "put" | "delete"> | null = null,
  notes: NotesSetup = NOTES_ON,
): Promise<void> {
  await pool.begin(async (tx) => {
    // Keep every repository and nested savepoint on this connection, even when other
    // deliveries are waiting on the same visitor and occupy the rest of the pool.
    const sql = asPool(tx)
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`demo/workspace/${userId}`}, 0))`
    const [{ groups }] = await sql<{ groups: number }[]>`
      SELECT COUNT(*)::int AS groups FROM group_members WHERE user_id = ${userId}
    `
    if (groups > 1) return
    const people = fakePeople(dataSeed).map((user) => user.email)
    const keys = await sql<{ userId: number; subject: string }[]>`
      SELECT user_id, subject FROM auth_keys
      WHERE method = ${PASSWORD_METHOD} AND subject IN ${sql(people)}
    `
    const ids = new Map(keys.map((key) => [key.subject, key.userId]))
    // The population signs up like anyone else, but a fake person gets no sample groups.
    if ([...ids.values()].includes(userId)) return
    const idOf = (member: FakeMember) => member === `you` ? userId : ids.get(people[member]) ?? null
    const at: At = (ago) => new Date(now.getTime() - ago * 60_000)
    const db = new AppDbBase({ sql, notes })
    const firstAudit = await lastId(sql, `audit_events`)
    const uploads: string[] = []
    try {
      const groupIds = await seedGroups(
        db,
        sql,
        fakeWorkspace(dataSeed),
        idOf,
        at,
        false,
        notes,
        files && {
          put(key, bytes) {
            uploads.push(key)
            return files.put(key, bytes)
          },
        },
      )
      await orderIdsByTime(
        sql,
        `audit_events`,
        firstAudit,
        groupIds.filter((id): id is string => id !== null),
      )
      const owned = fakeWorkspace(dataSeed).findIndex((group) => group.owner === `you`)
      const ownedId = groupIds[owned]
      if (ownedId) await db.group.select(userId, ownedId)
      // A page the person opened meanwhile hears of it on commit. The groups' own hints wait in the
      // job queue behind this job's other events, which takes seconds.
      await announceNotificationChange(sql, userId)
    } catch (error) {
      // Only a known rollback is safe to clean up. A lost commit response may mean success.
      if (files) await Promise.allSettled(uploads.map((key) => files.delete(key)))
      throw error
    }
  })
}

/** Creates {@link DEV_ADMIN_EMAIL} when it has no account yet, proves it and makes it an admin. */
async function ensureAdmin(
  db: AppDbBase,
  sql: postgres.Sql,
  pepper: string,
  password: string,
): Promise<{ id: number; created: boolean }> {
  const key = await db.authStore.findKey(PASSWORD_METHOD, DEV_ADMIN_EMAIL)
  if (!key) return { id: await createAdmin(db, sql, pepper, password), created: true }
  await prove(db, DEV_ADMIN_EMAIL)
  await db.admin.setRoleByAddress(DEV_ADMIN_EMAIL, UserRole.ADMIN, SEED_ACTOR)
  return { id: key.userId, created: false }
}

/** An administrator the seed creates: its address and name. */
export interface SeedAdmin {
  email: string
  firstName: string
  lastName: string
}

/** The development administrator, and the owner's private one on the public demo. */
const DEV_ADMIN: SeedAdmin = { email: DEV_ADMIN_EMAIL, firstName: `Emma`, lastName: `Walsh` }

/**
 * Signs `admin` up ({@link DEV_ADMIN_EMAIL} unless named), names, proves and makes it an admin.
 * Answers its user id. The public demo's reset calls it right after the wipe, for each of its
 * administrators. An account that holds the address already is refused, never promoted.
 *
 * @throws {SeedRefusedError} When the address has an account already, or the promotion reaches
 * another account or none.
 */
export async function createAdmin(
  db: AppDbBase,
  sql: postgres.Sql,
  pepper: string,
  password: string,
  admin: SeedAdmin = DEV_ADMIN,
): Promise<number> {
  const id = await signUp(db, pepper, admin.email, password)
  await setName(sql, id, admin.firstName, admin.lastName)
  await prove(db, admin.email)
  const promoted = await db.admin.setRoleByAddress(admin.email, UserRole.ADMIN, SEED_ACTOR)
  if (promoted?.id !== id) {
    throw new SeedRefusedError(`the admin role for "${admin.email}" did not reach its new account`)
  }
  return id
}

/**
 * One saved notes import, as the flow leaves it (docs/imports.md): its file gone, its batch the
 * notes it made, read and saved a minute after the upload.
 */
async function seedImport(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
  noteIds: readonly string[],
  savedAt: Date,
): Promise<void> {
  const id = uuidV7()
  const uploadedAt = new Date(savedAt.getTime() - 60_000)
  await sql`
    INSERT INTO imports (
      id, group_id, user_id, kind, status, file_name, file_size, columns, sample, mapping,
      row_count, saved_count, error_count, created_at, read_at, commit_requested_at, committed_at
    ) VALUES (
      ${id}, ${groupId}, ${userId}, 'notes', ${ImportStatus.COMMITTED}, 'notes.csv',
      ${noteIds.length * 120}, ${sql.json([`title`, `body`])}, ${sql.json([])},
      ${sql.json({ title: 0, body: 1 })}, ${noteIds.length}, ${noteIds.length}, 0,
      ${uploadedAt}, ${uploadedAt}, ${savedAt}, ${savedAt}
    )
  `
  await sql`
    INSERT INTO import_records ${sql(noteIds.map((recordId) => ({ importId: id, recordId })))}
  `
}

/**
 * Groups, their members, tags, notes, promotions and pending invitations, each at its time; with
 * `notes` off, no tags, notes, attachments or notes import, and an imported group's import counts
 * none. `idOf` answers `null` for someone without an account: such a member is left out, a row
 * they wrote goes to a stand-in ({@link withStandIns}), and a group with such an owner is skipped.
 * Answers each group's id, or `null` for a skipped one.
 *
 * Every row is written by the app's own repositories, then given its time, with its audit row.
 * With `backdateGroups`, the group, its creation or import log row and its import time move to its
 * creation time. A new account's sample groups keep the real time for all three: the starter-data
 * job puts the welcome note in the oldest group the account owns.
 *
 * The content of the group `you` own is written by its made-up members, never by `you`: the
 * "Get started" checklist counts the notes and invitations a person made.
 */
async function seedGroups(
  db: AppDbBase,
  sql: postgres.Sql,
  groups: readonly FakeGroup[],
  idOf: (member: FakeMember) => number | null,
  at: At,
  backdateGroups: boolean,
  notes: NotesSetup,
  files: Pick<ServerFiles, "put"> | null = null,
): Promise<(string | null)[]> {
  const invitations = new PostgresInvitationRepository(sql)
  const ids: (string | null)[] = []
  for (const group of groups) {
    const ownerId = idOf(group.owner)
    if (ownerId === null) {
      ids.push(null)
      continue
    }
    const groupId = uuidV7()
    ids.push(groupId)
    await db.group.create({ id: groupId, name: group.name, timeZone: group.timeZone }, ownerId)
    // A new account's sample group keeps its real creation time, so its first log row does too.
    const created = backdateGroups ? at(group.createdAgo) : (await sql<{ createdAt: Date }[]>`
      SELECT created_at FROM groups WHERE id = ${groupId}
    `)[0].createdAt
    await sql`
      UPDATE audit_events SET created_at = ${created}
      WHERE group_id = ${groupId} AND event_kind = ${GROUP_CREATED}
    `
    // An imported group's log starts with the import, as a real one does.
    if (group.imported) {
      const items = notes.on
        ? { notes: group.notes.length, tags: group.tags.length }
        : { notes: 0, tags: 0 }
      await sql`UPDATE groups SET imported_at = ${created} WHERE id = ${groupId}`
      await sql`
        UPDATE audit_events SET event_kind = ${GROUP_FILE_EVENTS.imported},
          details = ${sql.json({ ...items, count: items.notes + items.tags })}
        WHERE group_id = ${groupId} AND event_kind = ${GROUP_CREATED}
      `
    }
    if (backdateGroups) {
      await sql`
        UPDATE groups SET created_at = ${created}, updated_at = ${created} WHERE id = ${groupId}
      `
      await sql`UPDATE group_members SET created_at = ${created} WHERE group_id = ${groupId}`
    }
    for (const { member, role, joinedAgo } of group.members) {
      const memberId = idOf(member)
      if (memberId === null) continue
      const joined = at(joinedAgo)
      await sql`
        INSERT INTO group_members (group_id, user_id, role, added_by_user_id, created_at, updated_at)
        VALUES (${groupId}, ${memberId}, ${role}, ${ownerId}, ${joined}, ${joined})
        ON CONFLICT DO NOTHING
      `
      // The new account joins now, by the sample data itself, so its log says nothing about it.
      if (member !== `you`) {
        await writeAuditAt(sql, joined, {
          eventKind: MEMBER_JOINED,
          actorId: memberId,
          groupId,
          details: { role },
        })
      }
    }
    for (const { member, ago } of group.promotions) {
      const memberId = idOf(member)
      if (memberId === null) continue
      await writeAuditAt(sql, at(ago), {
        eventKind: MEMBER_ROLE_CHANGED,
        actorId: ownerId,
        groupId,
        targetUserId: memberId,
        details: { from: GroupRole.EDITOR, to: GroupRole.ADMIN },
      })
    }
    const content = withStandIns(group, (member) => idOf(member) !== null)
    if (content === null) continue
    const writer = (member: FakeMember) => idOf(member)!
    const tagIds = new Map<string, string>()
    for (const tag of notes.on ? content.tags : []) {
      const id = uuidV7()
      const when = at(tag.createdAgo)
      await db.tag.create({ id, groupId, name: tag.name, color: tag.color }, writer(tag.author))
      await sql`UPDATE tags SET created_at = ${when}, updated_at = ${when} WHERE id = ${id}`
      await dateAudit(sql, id, when)
      tagIds.set(tag.name, id)
    }
    const fromFile: string[] = []
    for (const note of notes.on ? content.notes : []) {
      const id = uuidV7()
      if (note.fromFile) fromFile.push(id)
      const when = at(note.createdAgo)
      const author = writer(note.author)
      await db.note.create(
        {
          id,
          groupId,
          title: note.title,
          body: note.body,
          tagIds: note.tags.map((name) => tagIds.get(name)!),
        },
        author,
        null,
      )
      await sql`
        UPDATE notes SET created_at = ${when},
          updated_at = ${note.edit ? at(note.edit.ago) : when},
          updated_by_user_id = ${note.edit ? writer(note.edit.by) : author}
        WHERE id = ${id}
      `
      // A note's sample files: stored, then added as its author confirmed them.
      for (const file of files ? note.files ?? [] : []) {
        const fileId = uuidV7()
        const key = attachmentObjectKey(fileId)
        const sample = sampleFile(file.kind, note.title)
        await files!.put(key, sample.bytes)
        await sql`
          INSERT INTO file_uploads (
            id, record_kind, record_id, user_id, staging_key, name, content_type, size_bytes,
            created_at, settled_at
          ) VALUES (
            ${fileId}, ${noteAttachmentKind.name}, ${id}, ${author}, ${key}, ${file.name},
            ${sample.contentType}, ${sample.bytes.length}, ${when}, ${when}
          )
        `
        // No caps, so the other kinds' files need not be counted.
        await db.attachments([noteAttachmentKind], noteAttachmentKind.name).add(
          groupId,
          {
            id: fileId,
            recordId: id,
            userId: author,
            stagingKey: key,
            name: file.name,
            contentType: sample.contentType,
            size: sample.bytes.length,
          },
          key,
          { maxFiles: null, maxBytes: null, maxPerRecord: Infinity },
          author,
        )
        await sql`UPDATE note_attachments SET created_at = ${when} WHERE id = ${fileId}`
      }
      await dateAudit(sql, id, when)
    }
    const imported = notes.on ? content.notes.find((note) => note.fromFile) : undefined
    if (imported) {
      await seedImport(sql, groupId, writer(imported.author), fromFile, at(imported.createdAgo))
    }
    for (const invitation of content.invitations) {
      const made = await invitations.create(
        {
          groupId,
          role: invitation.role,
          expiresInDays: 30,
          maxUses: invitation.email ? 1 : 10,
          email: invitation.email,
          // Nobody holds the token: the invitation only shows as pending.
          tokenHash: await sha256Hex(randomBase64Url(32)),
        },
        writer(invitation.author),
        { maxMembers: null, memberRoles: true },
      )
      if (!made) continue
      const when = at(invitation.createdAgo)
      await sql`UPDATE group_invitations SET created_at = ${when} WHERE id = ${made.invitation.id}`
      await dateAudit(sql, made.invitation.id, when)
    }
  }
  return ids
}

/** The audit kinds the seed writes or dates itself, as the group repositories name them. */
const GROUP_CREATED = `group.created`
const MEMBER_JOINED = `group.invitation_accepted`
const MEMBER_ROLE_CHANGED = `group.member_role_changed`

/** Moves the audit rows about `entityId` to `when`, after the code that wrote them dated them now. */
async function dateAudit(sql: postgres.Sql, entityId: string, when: Date): Promise<void> {
  await sql`UPDATE audit_events SET created_at = ${when} WHERE entity_id = ${entityId}`
}

/** One group audit row, written as the group repositories write it, at `when`. */
async function writeAuditAt(sql: postgres.Sql, when: Date, event: AuditEventInput): Promise<void> {
  await writeAuditEvent(sql, event)
  await sql`
    UPDATE audit_events SET created_at = ${when}
    WHERE id = (SELECT max(id) FROM audit_events WHERE group_id = ${event.groupId})
  `
}

async function setName(
  sql: postgres.Sql,
  userId: number,
  firstName: string,
  lastName: string,
): Promise<void> {
  await sql`UPDATE users SET first_name = ${firstName}, last_name = ${lastName} WHERE id = ${userId}`
}
