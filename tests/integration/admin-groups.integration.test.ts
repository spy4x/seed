/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { BillingStatus, effectivePlanId, type StoredSubscription } from "@domain/billing"
import { ADMIN_GROUP_NO_FILTER, GroupRole } from "@domain/groups"
import {
  ADMIN_AUDIT_NO_FILTER,
  ADMIN_FILE_DOWNLOADED_KIND,
  ADMIN_FILE_OPENED_KIND,
  PictureState,
  UserRole,
} from "@domain/identity"
import { listAdminAudit } from "@server/auth/admin-audit.ts"
import { setUserPicture } from "@server/auth/profile-pictures.ts"
import { writeAuditEvent } from "@server/groups/audit.ts"
import { PostgresGroupActivityRepository } from "@server/groups/postgres-activity-repository.ts"
import { apiTokenRows } from "@server/api-tokens/api-tokens.ts"
import {
  AdminGroupActOutcome,
  adminGroupRows,
  OPERATOR_DETAIL,
} from "@server/groups/admin-groups.ts"
import { auditRows, insertUser, operatorUser, team, withSchema } from "./group-team.ts"

/**
 * The operator area's groups module (#426) against a real Postgres built from schema.sql: the
 * list's search, sort and paging, a group's page that carries counts and never content, and the
 * three operator actions with their audit rows and refusals.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

/** Text that must never leave the API: every string written inside the group carries it. */
const SECRET = `TOP-SECRET`

/** The grace days of a past-due subscription the plan reads pass in. */
const GRACE_DAYS = 3

async function name(sql: postgres.Sql, userId: number, first: string, email: string) {
  await sql`UPDATE users SET first_name = ${first} WHERE id = ${userId}`
  await sql`
    INSERT INTO auth_keys (user_id, method, subject, email)
    VALUES (${userId}, 'email', ${email}, ${email})
  `
}

/** A token hash unique to the invitation `id`: 64 hex characters, as the column requires. */
function tokenHashOf(id: string): string {
  return `${id}${id}`.replaceAll(`-`, ``)
}

async function insertInvitation(
  sql: postgres.Sql,
  groupId: string,
  creatorId: number,
  facts: { role?: GroupRole; revoked?: boolean; expired?: boolean } = {},
): Promise<string> {
  const id = uuidV7()
  await sql`
    INSERT INTO group_invitations (
      id, group_id, token_hash, role, created_by_user_id, expires_at, revoked_at
    ) VALUES (
      ${id}, ${groupId}, ${tokenHashOf(id)}, ${facts.role ?? GroupRole.VIEWER}, ${creatorId},
      ${facts.expired ? sql`now() - interval '1 day'` : sql`now() + interval '7 days'`},
      ${facts.revoked ? sql`now()` : null}
    )
  `
  return id
}

Deno.test(`the group list searches names and owners, sorts, pages and counts`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, editor } = await team(sql)
    await name(sql, owner, `Ada`, `countess@example.com`)
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence) VALUES
        (${uuidV7()}, ${groupId}, 'one', '', 1),
        (${uuidV7()}, ${groupId}, 'two', '', 2)
    `
    await sql`
      INSERT INTO subscriptions (group_id, provider_subscription_id, plan_id, status,
        provider_event_at, provider_event_rank)
      VALUES (${groupId}, 'sub_1', 'pro', ${BillingStatus.Active}, now(), 1)
    `
    const rows = adminGroupRows(sql)

    const all = await rows.list(ADMIN_GROUP_NO_FILTER, 25, GRACE_DAYS)
    // The owner's Home and Team, and one group of each of the other four members.
    expect(all.total).toBe(6)

    // Each word matches the group name, the owner's name or one of the owner's addresses.
    const byName = await rows.list({ ...ADMIN_GROUP_NO_FILTER, query: `ADA team` }, 25, GRACE_DAYS)
    expect(byName.groups.map((group) => group.id)).toEqual([groupId])
    const byOwner = await rows.list(
      { ...ADMIN_GROUP_NO_FILTER, query: `COUNTESS@example team` },
      25,
      GRACE_DAYS,
    )
    expect(byOwner.groups.map((group) => group.id)).toEqual([groupId])
    const [found] = byOwner.groups
    expect(found.owner).toEqual({ id: owner, name: `Ada`, email: `countess@example.com` })
    expect(found.memberCount).toBe(5)
    expect(found.noteCount).toBe(2)
    expect(found.planId).toBe(`pro`)
    expect(found.lastActivityAt).not.toBe(null)

    // A pattern character matches itself, not anything.
    expect((await rows.list({ ...ADMIN_GROUP_NO_FILTER, query: `%` }, 25, GRACE_DAYS)).total).toBe(
      0,
    )
    // A group's id finds that group.
    expect((await rows.list({ ...ADMIN_GROUP_NO_FILTER, query: groupId }, 25, GRACE_DAYS)).total)
      .toBe(1)

    const bySize = await rows.list(
      { ...ADMIN_GROUP_NO_FILTER, sort: [{ key: `memberCount`, direction: `desc` }] },
      2,
      GRACE_DAYS,
    )
    expect(bySize.groups[0].id).toBe(groupId)
    expect(bySize.groups.length).toBe(2)
    const page3 = await rows.list(
      { ...ADMIN_GROUP_NO_FILTER, sort: [{ key: `memberCount`, direction: `desc` }], page: 3 },
      2,
      GRACE_DAYS,
    )
    const seen = new Set([...bySize.groups, ...page3.groups].map((group) => group.id))
    expect(seen.size).toBe(4)

    await sql`
      UPDATE groups SET deleted_at = now()
      WHERE owner_user_id = ${editor} AND id <> ${groupId}
    `
    expect((await rows.list({ ...ADMIN_GROUP_NO_FILTER, status: `deleted` }, 25, GRACE_DAYS)).total)
      .toBe(1)
    expect((await rows.list({ ...ADMIN_GROUP_NO_FILTER, status: `active` }, 25, GRACE_DAYS)).total)
      .toBe(5)
  })
})

Deno.test(`the group list and page show a gifted plan over the subscription's, and free once the gift ends`, async () => {
  await withSchema(async (sql) => {
    const { repository, owner } = await team(sql)
    const group = async (name: string) =>
      (await repository.create({ id: uuidV7(), name }, owner)).group.id
    const subscribe = (groupId: string, planId: string) =>
      sql`
        INSERT INTO subscriptions (group_id, provider_subscription_id, plan_id, status,
          provider_event_at, provider_event_rank)
        VALUES (${groupId}, ${`sub_${groupId}`}, ${planId}, ${BillingStatus.Active}, now(), 1)
      `
    const gift = (
      groupId: string,
      planId: string,
      ends: { givenAt?: string; endsAt?: string | null; endedAt?: string | null } = {},
    ) =>
      sql`
        INSERT INTO billing_gifts (id, group_id, plan_id, reason, given_by, given_at, ends_at,
          ended_at)
        VALUES (
          ${uuidV7()}, ${groupId}, ${planId}, 'a partner', ${owner},
          now() - ${ends.givenAt ?? `2 days`}::interval,
          now() + ${ends.endsAt ?? null}::interval, now() - ${ends.endedAt ?? null}::interval
        )
      `
    const none = await group(`None`)
    const paying = await group(`Paying`)
    await subscribe(paying, `pro`)
    const gifted = await group(`Gifted`)
    await gift(gifted, `pro`)
    const expired = await group(`Expired`)
    await gift(expired, `pro`, { endsAt: `-1 day` })
    const ended = await group(`Ended`)
    await gift(ended, `pro`, { endedAt: `1 day` })
    // `team` is not in the catalog: the subscription gives no plan, the gift's alone shows.
    const both = await group(`Both`)
    await gift(both, `pro`, { endsAt: `1 day` })
    await subscribe(both, `team`)
    const retired = await group(`Retired`)
    await gift(retired, `retired`)
    const rows = adminGroupRows(sql)

    const { groups } = await rows.list(ADMIN_GROUP_NO_FILTER, 50, GRACE_DAYS)
    const planOf = (id: string) => groups.find((row) => row.id === id)?.planId

    expect([none, paying, gifted, expired, ended, both, retired].map(planOf))
      .toEqual([`free`, `pro`, `pro`, `free`, `free`, `pro`, `free`])
    expect((await rows.find(gifted, GRACE_DAYS))?.group.planId).toBe(`pro`)
  })
})

Deno.test(`the group list and page show a subscription's plan only while effectivePlanId gives it`, async () => {
  await withSchema(async (sql) => {
    const { repository, owner } = await team(sql)
    const now = Date.now()
    const at = (hours: number) => new Date(now + hours * 60 * 60 * 1000)
    const base: Omit<StoredSubscription, `groupId` | `providerSubscriptionId`> = {
      planId: `pro`,
      status: BillingStatus.Active,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      pastDueSince: null,
      trialEnd: null,
      quantity: null,
      period: null,
      everActive: true,
    }
    const states: [string, Partial<StoredSubscription> | null, string][] = [
      [`no subscription`, null, `free`],
      [`active`, {}, `pro`],
      [`active on a retired plan`, { planId: `retired` }, `free`],
      [`trialing`, { status: BillingStatus.Trialing, trialEnd: at(24) }, `pro`],
      [`trial ended`, { status: BillingStatus.Trialing, trialEnd: at(-24) }, `free`],
      [
        `cancelled at period end, ahead`,
        { cancelAtPeriodEnd: true, currentPeriodEnd: at(24) },
        `pro`,
      ],
      [`cancelled at period end, passed`, {
        cancelAtPeriodEnd: true,
        currentPeriodEnd: at(-24),
      }, `free`],
      [`past due within grace`, { status: BillingStatus.PastDue, pastDueSince: at(-24) }, `pro`],
      [`past due past grace`, { status: BillingStatus.PastDue, pastDueSince: at(-5 * 24) }, `free`],
      [`past due, never active`, {
        status: BillingStatus.PastDue,
        pastDueSince: at(-1),
        everActive: false,
      }, `free`],
      [`canceled`, { status: BillingStatus.Canceled }, `free`],
    ]
    const groups: { label: string; id: string; stored: StoredSubscription | null; plan: string }[] =
      []
    for (const [label, facts, plan] of states) {
      const id = (await repository.create({ id: uuidV7(), name: label }, owner)).group.id
      const stored = facts &&
        { ...base, ...facts, groupId: id, providerSubscriptionId: `sub_${id}` }
      if (stored) {
        await sql`
          INSERT INTO subscriptions (group_id, provider_subscription_id, plan_id, status,
            current_period_end, cancel_at_period_end, past_due_since, trial_end, ever_active,
            provider_event_at, provider_event_rank)
          VALUES (${id}, ${stored.providerSubscriptionId}, ${stored.planId}, ${stored.status},
            ${stored.currentPeriodEnd}, ${stored.cancelAtPeriodEnd}, ${stored.pastDueSince},
            ${stored.trialEnd}, ${stored.everActive}, now(), 1)
        `
      }
      groups.push({ label, id, stored, plan })
    }
    const rows = adminGroupRows(sql)

    const { groups: listed } = await rows.list(ADMIN_GROUP_NO_FILTER, 50, GRACE_DAYS)
    for (const { label, id, stored, plan } of groups) {
      const found = (await rows.find(id, GRACE_DAYS))?.group.planId
      const shown = listed.find((row) => row.id === id)?.planId
      expect([label, shown, found]).toEqual([label, plan, plan])
      expect([label, effectivePlanId(stored, new Date(), GRACE_DAYS)]).toEqual([label, plan])
    }
  })
})

Deno.test(`a group's page carries counts, members, invitations and activity but no content`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, admin } = await team(sql)
    await sql`UPDATE groups SET description = ${`${SECRET} description`} WHERE id = ${groupId}`
    const noteId = uuidV7()
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence) VALUES
        (${noteId}, ${groupId}, ${`${SECRET} title`}, ${`${SECRET} body`}, 1)
    `
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence, deleted_at) VALUES
        (${uuidV7()}, ${groupId}, 'gone', '', 2, now())
    `
    await sql`
      INSERT INTO tags (id, group_id, name, change_sequence) VALUES
        (${uuidV7()}, ${groupId}, ${`${SECRET} tag`}, 3)
    `
    await sql`
      INSERT INTO audit_events (event_kind, actor_user_id, group_id, entity_type, entity_id, details)
      VALUES
        ('note.created', ${admin}, ${groupId}, 'note', ${noteId}, ${
      sql.json({ title: `${SECRET} title` })
    }),
        ('note.moved_out', ${admin}, ${groupId}, NULL, NULL, ${
      sql.json({ count: 3, groupName: `${SECRET} group` })
    })
    `
    const pending = await insertInvitation(sql, groupId, owner, { role: GroupRole.EDITOR })
    await insertInvitation(sql, groupId, owner, { revoked: true })
    await insertInvitation(sql, groupId, owner, { expired: true })

    const detail = await adminGroupRows(sql).find(groupId, GRACE_DAYS)
    if (!detail) throw new Error(`The group's page is missing`)

    expect(JSON.stringify(detail)).not.toContain(SECRET)
    expect(JSON.stringify(detail)).not.toContain(tokenHashOf(pending))
    expect(JSON.stringify(detail)).not.toContain(noteId)
    expect(detail.counts).toEqual({
      notes: 1,
      deletedNotes: 1,
      tags: 1,
      pendingInvitations: 1,
      files: 0,
      fileBytes: 0,
    })
    expect(detail.members.map((member) => member.role)).toEqual([
      GroupRole.OWNER,
      GroupRole.ADMIN,
      GroupRole.EDITOR,
      GroupRole.EDITOR,
      GroupRole.VIEWER,
    ])
    expect(detail.invitations.map((invitation) => invitation.state).sort()).toEqual([
      `expired`,
      `pending`,
      `revoked`,
    ])
    expect(detail.invitations.find((invitation) => invitation.id === pending)?.role).toBe(
      GroupRole.EDITOR,
    )
    const moved = detail.activity.find((event) => event.kind === `note.moved_out`)
    expect(moved?.details).toEqual({ count: 3 })
    expect(moved?.actor.userId).toBe(admin)
    expect(await adminGroupRows(sql).find(uuidV7(), GRACE_DAYS)).toBe(null)
  })
})

Deno.test(`a group's page marks a guest member and no one else`, async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    await sql`UPDATE users SET guest_since = now() WHERE id = ${editor}`

    const members = (await adminGroupRows(sql).find(groupId, GRACE_DAYS))?.members ?? []
    expect(members.filter((member) => member.guest).map((member) => member.id)).toEqual([editor])
  })
})

Deno.test(`a group's page shows a member's picture only once it is ready`, async () => {
  await withSchema(async (sql) => {
    const { groupId, admin, editor, viewer, onlyHere } = await team(sql)
    const ready = { id: uuidV7(), contentType: `image/webp` }
    await sql.begin((tx) => setUserPicture(tx, admin, ready))
    await sql.begin((tx) => setUserPicture(tx, editor, { ...ready, id: uuidV7() }))
    await sql.begin((tx) => setUserPicture(tx, viewer, { ...ready, id: uuidV7() }))
    await sql`UPDATE users SET picture_state = ${PictureState.Ready} WHERE id = ${admin}`
    await sql`UPDATE users SET picture_state = ${PictureState.Refused} WHERE id = ${viewer}`

    const members = (await adminGroupRows(sql).find(groupId, GRACE_DAYS))?.members ?? []
    const pictureOf = (id: number) => members.find((member) => member.id === id)?.pictureId
    expect([admin, editor, viewer, onlyHere].map(pictureOf)).toEqual([ready.id, null, null, null])
  })
})

Deno.test(`an operator revokes a pending invitation, and the group's log names them`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const invitation = await insertInvitation(sql, groupId, owner, { role: GroupRole.EDITOR })
    const rows = adminGroupRows(sql)

    expect(await rows.revokeInvitation(operator, groupId, invitation)).toBe(
      AdminGroupActOutcome.Done,
    )
    const [revoked] = await sql<{ revokedAt: Date | null }[]>`
      SELECT revoked_at FROM group_invitations WHERE id = ${invitation}
    `
    expect(revoked.revokedAt).not.toBe(null)
    expect(await auditRows(sql, groupId, `group.invitation_revoked`)).toEqual([{
      actorUserId: operator.id,
      targetUserId: null,
      entityId: invitation,
      details: { role: GroupRole.EDITOR, [OPERATOR_DETAIL]: 1 },
    }])
    const event = (await rows.find(groupId, GRACE_DAYS))!.activity[0]
    expect(event.byOperator).toBe(true)
    expect(event.details).toEqual({ role: GroupRole.EDITOR })

    // A second revoke changes nothing and writes no second row.
    expect(await rows.revokeInvitation(operator, groupId, invitation)).toBe(
      AdminGroupActOutcome.Unchanged,
    )
    expect((await auditRows(sql, groupId, `group.invitation_revoked`)).length).toBe(1)
    // Another group's invitation is not found through this one.
    const { groupId: other, owner: otherOwner } = await team(sql)
    const elsewhere = await insertInvitation(sql, other, otherOwner)
    expect(await rows.revokeInvitation(operator, groupId, elsewhere)).toBe(
      AdminGroupActOutcome.NotFound,
    )
  })
})

Deno.test(`an operator removes a member, who loses tokens and invitations, with an audit row`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, admin, editor, onlyHere } = await team(sql)
    const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const hash = `b`.repeat(64)
    await sql`INSERT INTO api_tokens (id, user_id, group_id, name, token_hash, access)
      VALUES (${uuidV7()}, ${admin}, ${groupId}, 'script', ${hash}, 1)`
    const link = await insertInvitation(sql, groupId, admin)
    const rows = adminGroupRows(sql)

    expect(await rows.removeMember(operator, groupId, admin)).toBe(AdminGroupActOutcome.Done)
    const [member] = await sql`
      SELECT 1 FROM group_members WHERE group_id = ${groupId} AND user_id = ${admin}
    `
    expect(member).toBe(undefined)
    expect(await apiTokenRows(sql).find(hash)).toMatchObject({ refused: `revoked` })
    const [invitation] = await sql<{ revokedAt: Date | null }[]>`
      SELECT revoked_at FROM group_invitations WHERE id = ${link}
    `
    expect(invitation.revokedAt).not.toBe(null)
    // The revocation the removal causes is marked as the operator's too.
    expect(await auditRows(sql, groupId, `group.invitation_revoked`)).toEqual([{
      actorUserId: operator.id,
      targetUserId: null,
      entityId: link,
      details: { [OPERATOR_DETAIL]: 1 },
    }])
    expect(await auditRows(sql, groupId, `group.member_removed`)).toEqual([{
      actorUserId: operator.id,
      targetUserId: admin,
      entityId: null,
      details: { role: GroupRole.ADMIN, [OPERATOR_DETAIL]: 1 },
    }])
    const [outbox] = await sql`
      SELECT 1 FROM outbox_events WHERE group_id = ${groupId} AND event_kind = 'group.member_removed'
    `
    expect(outbox).not.toBe(undefined)

    expect(await rows.removeMember(operator, groupId, owner)).toBe(AdminGroupActOutcome.IsOwner)
    expect(await rows.removeMember(operator, groupId, onlyHere)).toBe(
      AdminGroupActOutcome.LastGroup,
    )
    expect(await rows.removeMember(operator, groupId, admin)).toBe(AdminGroupActOutcome.NotFound)
    await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${editor}`
    expect(await rows.removeMember(operator, groupId, editor)).toBe(
      AdminGroupActOutcome.Outranked,
    )
    expect(await rows.removeMember(operator, groupId, operator.id)).toBe(
      AdminGroupActOutcome.Self,
    )
    // Only the one removal wrote a row.
    expect((await auditRows(sql, groupId, `group.member_removed`)).length).toBe(1)
  })
})

Deno.test(`a supervisor transfers a group only to its own member; an operator, a renewing subscription and a blocked member cannot`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, editor, stranger } = await team(sql)
    const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const supervisor = {
      id: await operatorUser(sql, UserRole.SUPERVISOR),
      role: UserRole.SUPERVISOR,
    }
    const rows = adminGroupRows(sql)

    expect(await rows.transferOwnership(operator, groupId, editor)).toBe(
      AdminGroupActOutcome.RoleTooLow,
    )
    await sql`
      INSERT INTO subscriptions (group_id, provider_subscription_id, plan_id, status,
        provider_event_at, provider_event_rank)
      VALUES (${groupId}, 'sub_1', 'pro', ${BillingStatus.Active}, now(), 1)
    `
    expect(await rows.transferOwnership(supervisor, groupId, editor)).toBe(
      AdminGroupActOutcome.SubscriptionRenews,
    )
    await sql`UPDATE subscriptions SET cancel_at_period_end = TRUE WHERE group_id = ${groupId}`

    // A blocked member cannot sign in to run the group: the transfer waits for the unblock.
    await sql`UPDATE users SET blocked_at = now() WHERE id = ${editor}`
    expect(await rows.transferOwnership(supervisor, groupId, editor)).toBe(
      AdminGroupActOutcome.RecipientBlocked,
    )
    const [kept] = await sql<{ ownerUserId: number }[]>`
      SELECT owner_user_id FROM groups WHERE id = ${groupId}
    `
    expect(kept.ownerUserId).toBe(owner)
    await sql`UPDATE users SET blocked_at = NULL WHERE id = ${editor}`

    // The owner's admin link: an admin of the group may no longer hand out admin access.
    const adminLink = await insertInvitation(sql, groupId, owner, { role: GroupRole.ADMIN })
    expect(await rows.transferOwnership(supervisor, groupId, editor)).toBe(
      AdminGroupActOutcome.Done,
    )
    expect(await auditRows(sql, groupId, `group.invitation_revoked`)).toEqual([{
      actorUserId: supervisor.id,
      targetUserId: null,
      entityId: adminLink,
      details: { [OPERATOR_DETAIL]: 1 },
    }])
    const roles = await sql<{ userId: number; role: GroupRole }[]>`
      SELECT user_id, role FROM group_members
      WHERE group_id = ${groupId} AND user_id IN ${sql([owner, editor])}
    `
    expect(Object.fromEntries(roles.map((row) => [row.userId, row.role]))).toEqual({
      [owner]: GroupRole.ADMIN,
      [editor]: GroupRole.OWNER,
    })
    const [group] = await sql<{ ownerUserId: number }[]>`
      SELECT owner_user_id FROM groups WHERE id = ${groupId}
    `
    expect(group.ownerUserId).toBe(editor)
    expect(await auditRows(sql, groupId, `group.ownership_transferred`)).toEqual([{
      actorUserId: supervisor.id,
      targetUserId: editor,
      entityId: null,
      details: { previousOwnerId: owner, [OPERATOR_DETAIL]: 1 },
    }])

    // Already the owner: nothing to do.
    expect(await rows.transferOwnership(supervisor, groupId, editor)).toBe(
      AdminGroupActOutcome.Unchanged,
    )
    // A person outside the group cannot receive it, even one who is a member of another group.
    expect(await rows.transferOwnership(supervisor, groupId, stranger)).toBe(
      AdminGroupActOutcome.NotFound,
    )
    expect(await rows.transferOwnership(supervisor, groupId, await insertUser(sql))).toBe(
      AdminGroupActOutcome.NotFound,
    )
    const [still] = await sql<{ ownerUserId: number }[]>`
      SELECT owner_user_id FROM groups WHERE id = ${groupId}
    `
    expect(still.ownerUserId).toBe(editor)
    // An owner whose role is the supervisor's keeps their group.
    await sql`UPDATE users SET role = ${UserRole.SUPERVISOR} WHERE id = ${editor}`
    expect(await rows.transferOwnership(supervisor, groupId, owner)).toBe(
      AdminGroupActOutcome.Outranked,
    )
  })
})

Deno.test(`an operator sees a group's files with their names and notes, searches and pages them, and removes one, from the trash too`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, editor } = await team(sql)
    const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const live = uuidV7()
    const trashed = uuidV7()
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence, deleted_at) VALUES
        (${live}, ${groupId}, 'Trip receipts', ${`${SECRET} body`}, 1, NULL),
        (${trashed}, ${groupId}, 'Taxes', ${`${SECRET} old`}, 2, now())
    `
    const [first, second] = [uuidV7(), uuidV7()]
    await sql`
      INSERT INTO note_attachments (
        id, note_id, object_key, name, content_type, size_bytes, created_by_user_id, created_at
      ) VALUES
        (${first}, ${live}, ${`attachments/${first}`}, 'Receipt-March.pdf', 'application/pdf', 700,
          ${editor}, now() - interval '1 hour'),
        (${second}, ${trashed}, ${`attachments/${second}`}, 'IMG_0001.png', 'image/png', 300,
          ${owner}, now())
    `
    const rows = adminGroupRows(sql)
    const every = { query: ``, page: 1 }

    const files = await rows.files(groupId, every, 25)
    expect(JSON.stringify(files)).not.toContain(SECRET)
    expect(
      files?.files.map((
        file,
      ) => [file.id, file.name, file.kind, file.recordTitle, file.recordDeleted]),
    ).toEqual([
      [second, `IMG_0001.png`, `note`, `Taxes`, true],
      [first, `Receipt-March.pdf`, `note`, `Trip receipts`, false],
    ])
    expect(files?.files.map((file) => file.uploader?.id)).toEqual([owner, editor])
    expect([files?.total, files?.all, files?.bytes]).toEqual([2, 2, 1000])
    expect((await rows.find(groupId, GRACE_DAYS))?.counts).toMatchObject({
      files: 2,
      fileBytes: 1000,
    })

    // Any part of the name, any case; a pattern character matches only itself.
    const found = await rows.files(groupId, { query: `receipt`, page: 1 }, 25)
    expect(found?.files.map((file) => file.id)).toEqual([first])
    expect([found?.total, found?.all, found?.bytes]).toEqual([1, 2, 1000])
    expect((await rows.files(groupId, { query: `%`, page: 1 }, 25))?.total).toBe(0)
    expect((await rows.files(groupId, { query: `_0001`, page: 1 }, 25))?.total).toBe(1)
    // One file a page: the second page holds the older file.
    const older = await rows.files(groupId, { query: ``, page: 2 }, 1)
    expect(older?.files.map((file) => file.id)).toEqual([first])
    expect(older?.total).toBe(2)

    expect(await rows.removeFile(operator, groupId, second)).toBe(AdminGroupActOutcome.Done)
    expect(await rows.removeFile(operator, groupId, second)).toBe(AdminGroupActOutcome.NotFound)
    expect(await rows.removeFile(operator, uuidV7(), first)).toBe(AdminGroupActOutcome.NotFound)
    const [audit] = await sql<{ actorUserId: number; details: Record<string, unknown> }[]>`
      SELECT actor_user_id, details FROM audit_events
      WHERE group_id = ${groupId} AND event_kind = 'note.attachment.removed'
    `
    expect(audit.actorUserId).toBe(operator.id)
    expect(audit.details[OPERATOR_DETAIL]).toBe(1)
    const queued =
      await sql`SELECT 1 FROM file_deletions WHERE object_key = ${`attachments/${second}`}`
    expect(queued).toHaveLength(1)

    await sql`UPDATE groups SET deleted_at = now() WHERE id = ${groupId}`
    expect(await rows.removeFile(operator, groupId, first)).toBe(AdminGroupActOutcome.GroupDeleted)
    expect((await rows.files(groupId, every, 25))?.total).toBe(1)
    expect(await rows.files(uuidV7(), every, 25)).toBe(null)
  })
})

Deno.test(`a file is found only through its own group, and an operator's open or download is audited outside the group's activity`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const other = await team(sql)
    const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const noteId = uuidV7()
    const fileId = uuidV7()
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence)
      VALUES (${noteId}, ${groupId}, 'Trip', '', 1)
    `
    await sql`
      INSERT INTO note_attachments (
        id, note_id, object_key, name, content_type, size_bytes, created_by_user_id
      ) VALUES (${fileId}, ${noteId}, ${`attachments/${fileId}`}, 'IMG_0001.png', 'image/png', 300,
        ${owner})
    `
    const rows = adminGroupRows(sql)

    expect(await rows.file(other.groupId, fileId)).toBe(null)
    expect(await rows.file(groupId, uuidV7())).toBe(null)
    const file = await rows.file(groupId, fileId)
    expect(file).toEqual({
      id: fileId,
      name: `IMG_0001.png`,
      contentType: `image/png`,
      objectKey: `attachments/${fileId}`,
      kind: `note`,
      recordId: noteId,
    })

    const before = (await rows.find(groupId, GRACE_DAYS))!
    await rows.recordFileAccess(operator, groupId, file!, `open`, uuidV7())
    await rows.recordFileAccess(operator, groupId, file!, `download`, uuidV7())

    const audits = await sql<
      { kind: string; actorUserId: number; details: Record<string, unknown> }[]
    >`
      SELECT event_kind AS kind, actor_user_id, details FROM audit_events
      WHERE group_id = ${groupId} AND event_kind LIKE 'operator.%' ORDER BY id
    `
    expect(audits.map((row) => [row.kind, row.actorUserId, row.details.name])).toEqual([
      [ADMIN_FILE_OPENED_KIND, operator.id, `IMG_0001.png`],
      [ADMIN_FILE_DOWNLOADED_KIND, operator.id, `IMG_0001.png`],
    ])
    expect(audits.every((row) => row.details[OPERATOR_DETAIL] === 1)).toBe(true)

    // The operator area's audit log names the file and the group.
    const log = await listAdminAudit(sql, ADMIN_AUDIT_NO_FILTER, 10, null)
    expect(log.entries.slice(0, 2).map((entry) => [entry.event, entry.fileName, entry.group?.id]))
      .toEqual([
        [`activity:${ADMIN_FILE_DOWNLOADED_KIND}`, `IMG_0001.png`, groupId],
        [`activity:${ADMIN_FILE_OPENED_KIND}`, `IMG_0001.png`, groupId],
      ])
    // A read changes nothing in the group: not its activity, not its last activity.
    const after = (await rows.find(groupId, GRACE_DAYS))!
    expect(after.activity).toEqual(before.activity)
    expect(after.group.lastActivityAt).toBe(before.group.lastActivityAt)
    const members = await new PostgresGroupActivityRepository(sql).list(groupId, { limit: 50 })
    expect(members.events.map((event) => event.kind)).not.toContain(ADMIN_FILE_OPENED_KIND)
    expect(members.events.map((event) => event.kind)).not.toContain(ADMIN_FILE_DOWNLOADED_KIND)
  })
})

Deno.test(`an operator's repeated file read under one request id writes one audit row`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const other = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
    const noteId = uuidV7()
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence)
      VALUES (${noteId}, ${groupId}, 'Trip', '', 1)
    `
    const files = []
    for (const name of [`a.png`, `b.png`]) {
      const id = uuidV7()
      await sql`
        INSERT INTO note_attachments (
          id, note_id, object_key, name, content_type, size_bytes, created_by_user_id
        ) VALUES (${id}, ${noteId}, ${`attachments/${id}`}, ${name}, 'image/png', 300, ${owner})
      `
      files.push((await adminGroupRows(sql).file(groupId, id))!)
    }
    const [a, b] = files
    const rows = adminGroupRows(sql)
    const once = uuidV7()
    const count = async (kind: string) =>
      (await sql`SELECT 1 FROM audit_events WHERE group_id = ${groupId} AND event_kind = ${kind}`)
        .length

    // The same download arriving twice, as Chromium sends it, and even at the same moment.
    await rows.recordFileAccess(operator, groupId, a, `download`, once)
    await Promise.all([
      rows.recordFileAccess(operator, groupId, a, `download`, once),
      rows.recordFileAccess(operator, groupId, a, `download`, once),
    ])
    expect(await count(ADMIN_FILE_DOWNLOADED_KIND)).toBe(1)

    // A new id is a new download; so is the same id for an open, another file or another operator.
    await rows.recordFileAccess(operator, groupId, a, `download`, uuidV7())
    expect(await count(ADMIN_FILE_DOWNLOADED_KIND)).toBe(2)
    await rows.recordFileAccess(operator, groupId, a, `open`, once)
    expect(await count(ADMIN_FILE_OPENED_KIND)).toBe(1)
    await rows.recordFileAccess(operator, groupId, b, `download`, once)
    await rows.recordFileAccess(other, groupId, a, `download`, once)
    expect(await count(ADMIN_FILE_DOWNLOADED_KIND)).toBe(4)

    // Without an id nothing counts as a repeat.
    await rows.recordFileAccess(operator, groupId, a, `download`, null)
    await rows.recordFileAccess(operator, groupId, a, `download`, null)
    expect(await count(ADMIN_FILE_DOWNLOADED_KIND)).toBe(6)

    // Any other audit kind keeps every row, whatever request id it carries.
    for (let i = 0; i < 2; i++) {
      await writeAuditEvent(sql, {
        eventKind: `note.attachment.removed`,
        actorId: operator.id,
        groupId,
        requestId: once,
        entityType: `note`,
        entityId: noteId,
        details: { name: `a.png`, [OPERATOR_DETAIL]: 1 },
      })
    }
    expect(await count(`note.attachment.removed`)).toBe(2)
  })
})

/** The changes to an operator's account made after their request read the session (#1858). */
const STALE_OPERATOR = {
  demoted: (sql: postgres.Sql, id: number) =>
    sql`UPDATE users SET role = ${UserRole.VIEWER} WHERE id = ${id}`,
  blocked: (sql: postgres.Sql, id: number) =>
    sql`UPDATE users SET blocked_at = now() WHERE id = ${id}`,
  deleted: (sql: postgres.Sql, id: number) =>
    sql`UPDATE users SET deleted_at = now() WHERE id = ${id}`,
}

Deno.test(`an operator demoted, blocked or deleted after their session was read removes no member, file or ownership`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, admin, editor } = await team(sql)
    const [noteId, fileId] = [uuidV7(), uuidV7()]
    await sql`
      INSERT INTO notes (id, group_id, title, body, change_sequence)
      VALUES (${noteId}, ${groupId}, 'Trip', '', 1)
    `
    await sql`
      INSERT INTO note_attachments (
        id, note_id, object_key, name, content_type, size_bytes, created_by_user_id
      ) VALUES (${fileId}, ${noteId}, ${`attachments/${fileId}`}, 'a.png', 'image/png', 3, ${owner})
    `
    const rows = adminGroupRows(sql)

    // Each acts with the role their session carried, which their account no longer has.
    for (const [change, apply] of Object.entries(STALE_OPERATOR)) {
      const operator = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.OPERATOR }
      const supervisor = {
        id: await operatorUser(sql, UserRole.SUPERVISOR),
        role: UserRole.SUPERVISOR,
      }
      await apply(sql, operator.id)
      await apply(sql, supervisor.id)
      expect([
        await rows.removeMember(operator, groupId, admin),
        await rows.transferOwnership(supervisor, groupId, admin),
        await rows.removeFile(operator, groupId, fileId),
      ], change).toEqual(Array(3).fill(AdminGroupActOutcome.NoAccess))
    }

    // A supervisor lowered to operator still works here, with an operator's reach only.
    const lowered = { id: await operatorUser(sql, UserRole.OPERATOR), role: UserRole.SUPERVISOR }
    await sql`UPDATE users SET role = ${UserRole.OPERATOR} WHERE id = ${editor}`
    expect(await rows.removeMember(lowered, groupId, editor)).toBe(AdminGroupActOutcome.Outranked)
    expect(await rows.transferOwnership(lowered, groupId, admin)).toBe(
      AdminGroupActOutcome.RoleTooLow,
    )

    const members = await sql`
      SELECT 1 FROM group_members WHERE group_id = ${groupId} AND user_id IN ${sql([admin, editor])}
    `
    expect(members).toHaveLength(2)
    const [group] = await sql`SELECT owner_user_id FROM groups WHERE id = ${groupId}`
    expect(group.ownerUserId).toBe(owner)
    expect(await sql`SELECT 1 FROM note_attachments WHERE id = ${fileId}`).toHaveLength(1)
    const audits = await sql`
      SELECT 1 FROM audit_events WHERE group_id = ${groupId} AND event_kind IN ${
      sql([`group.member_removed`, `group.ownership_transferred`, `note.attachment.removed`])
    }
    `
    expect(audits).toHaveLength(0)
  })
})
