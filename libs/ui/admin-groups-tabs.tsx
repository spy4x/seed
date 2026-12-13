import type { ComponentChildren, JSX } from "preact"
import { IconEllipsisVertical } from "@spy4x/preact-icons"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Badge } from "@spy4x/preact-ui/badge"
import { buttonClasses } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { Dropdown, DropdownItem } from "@spy4x/preact-ui/dropdown"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { Cluster } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { Timeline, type TimelineTone } from "@spy4x/preact-ui/timeline"
import { When } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Isolated } from "@spy4x/preact-ui/bdi"
import type { Translator } from "@spy4x/platform/universal/i18n"
import {
  type AdminGroupActivityEvent,
  type AdminGroupDetail,
  type AdminGroupExport,
  type AdminGroupInvitation,
  type AdminGroupMember,
  type AdminInvitationState,
  GroupRole,
} from "@domain/groups"
import { ADMIN_PICTURE_PATH, pictureUrl } from "@domain/identity"
import { ADMIN_PATHS } from "./admin-frame.tsx"
import { adminGroupPersonName, groupRoleLabel } from "./admin-groups-list.tsx"
import { roleLabel, roleTone } from "./admin-users-screen.tsx"
import { ActivitySentence } from "./group-activity-panel.tsx"
import type { Navigate } from "./progressive.tsx"
import { useAdminText, useAppText } from "./i18n.ts"
import type { AdminGroupDialog, AdminGroupOperatorView } from "./admin-groups-detail.tsx"

/** Each invitation state's word (a catalog key) and colour. */
const INVITATION_STATES: Record<
  AdminInvitationState,
  { key: string; color: "success" | "neutral" | "warning" | "danger" }
> = {
  pending: { key: `AdminGroup.pending`, color: `success` },
  used: { key: `AdminGroup.used`, color: `neutral` },
  expired: { key: `AdminGroup.expired`, color: `neutral` },
  declined: { key: `AdminGroup.declined`, color: `warning` },
  revoked: { key: `AdminGroup.revoked`, color: `danger` },
}

/** The menu button of a row: an icon, 44 pixels on a phone. */
const MENU_TRIGGER = buttonClasses(`icon`, `none`, `size-11 sm:size-9`)

const ROW = `flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3`

/**
 * An activity entry's dot on the timeline: what removes access or a thing is a warning, what adds
 * one is good news. The sentence still says what happened, so the colour is never the only sign.
 */
export function activityTone(kind: string): TimelineTone {
  if (/(deleted|removed|revoked|left|declined|moved_out)$/.test(kind)) return `warning`
  if (/(created|restored|accepted|moved_in)$/.test(kind)) return `success`
  return `neutral`
}

/**
 * Whether the operator may act on `member`: never on themselves, and never on a person whose
 * product role is theirs or higher. The API decides the same on locked rows; this hides what it
 * would refuse.
 */
export function canActOnMember(
  operator: AdminGroupOperatorView,
  member: Pick<AdminGroupMember, "id" | "userRole">,
): boolean {
  return operator.id !== member.id && member.userRole < operator.role
}

/** A list in the page's bordered style, or a card with one quiet line when it is empty. */
function Rows(
  { empty, dataE2E, children }: { empty: string; dataE2E: string; children: JSX.Element[] },
): JSX.Element {
  if (children.length === 0) {
    return (
      // The list's card with one quiet line in its body's place: no dashed box inside the page.
      <Card data-e2e={dataE2E}>
        <EmptyState inset description={empty} />
      </Card>
    )
  }
  return (
    <ul
      class="divide-y divide-subtle rounded-lg border border-subtle bg-surface"
      data-e2e={dataE2E}
    >
      {children}
    </ul>
  )
}

/** One row's menu: a single labelled button that opens its actions. */
function RowMenu(
  { label, dataE2E, children }: { label: string; dataE2E: string; children: ComponentChildren },
): JSX.Element {
  return (
    <div class="relative -my-2 -me-2 ms-auto shrink-0">
      <Dropdown
        trigger={<IconEllipsisVertical class="size-5" />}
        triggerLabel={label}
        triggerClasses={MENU_TRIGGER}
        triggerDataE2E={dataE2E}
        horizontal="end"
      >
        {children}
      </Dropdown>
    </div>
  )
}

/** The group's members tab: each member's role, status, join date and remove action. */
export function AdminGroupMembersTab(
  { detail, deleted, operator, onOpenDialog, navigate }: {
    detail: AdminGroupDetail
    deleted: boolean
    operator: AdminGroupOperatorView
    onOpenDialog: (dialog: AdminGroupDialog) => void
    navigate?: Navigate
  },
): JSX.Element {
  const t = useAdminText()
  return (
    <Rows empty={t.t(`AdminGroup.noMembers`)} dataE2E="admin-group-members">
      {detail.members.map((member) => {
        const name = adminGroupPersonName(t, member)
        const removable = !deleted && member.role !== GroupRole.OWNER &&
          canActOnMember(operator, member)
        return (
          <li key={member.id} class={ROW} data-e2e={`admin-group-member-${member.id}`}>
            <Avatar name={name} src={pictureUrl(member.pictureId, ADMIN_PICTURE_PATH)} size="sm" />
            <div class="flex min-w-0 flex-1 basis-48 flex-col">
              <Link
                href={ADMIN_PATHS.user(member.id)}
                navigate={navigate}
                class="pc-link font-medium wrap-anywhere"
                translate={false}
              >
                {name}
              </Link>
              {member.email && member.name && (
                <span class="text-sm text-muted wrap-anywhere" translate={false}>
                  {member.email}
                </span>
              )}
            </div>
            <Cluster gap="sm">
              <Badge
                text={groupRoleLabel(t, member.role)}
                tone={member.role === GroupRole.OWNER ? `primary` : `neutral`}
                variant="outline"
              />
              {member.userRole > 1 && (
                <Badge text={roleLabel(t, member.userRole)} tone={roleTone(member.userRole)} />
              )}
              {member.blocked && <Badge text={t.t(`AdminGroup.blocked`)} tone="danger" />}
              {member.id === operator.id && (
                <Badge text={t.t(`AdminGroup.you`)} tone="neutral" variant="outline" />
              )}
            </Cluster>
            <span class="text-xs text-muted">
              <Rich
                parts={t.parts(`AdminGroup.joined`)}
                tags={{ when: () => <When at={member.joinedAt} /> }}
              />
            </span>
            {removable && (
              <RowMenu
                label={t.t(`AdminGroup.memberActions`, { name })}
                dataE2E="admin-group-member-menu"
              >
                <DropdownItem
                  danger
                  dataE2E="admin-group-remove-open"
                  onClick={() => onOpenDialog({ kind: `remove`, userId: member.id })}
                >
                  {t.t(`AdminGroup.removeFromGroup`)}
                </DropdownItem>
              </RowMenu>
            )}
          </li>
        )
      })}
    </Rows>
  )
}

/** Who made the invitation and for whom: an address, or a link anyone may use. */
function invitationTitle(t: Translator<string>, invitation: AdminGroupInvitation): string {
  return invitation.email ?? t.t(`AdminGroup.anyoneLink`)
}

/** The group's invitations tab: pending and past invitations, with revoke for open ones. */
export function AdminGroupInvitationsTab(
  { detail, deleted, onOpenDialog }: {
    detail: AdminGroupDetail
    deleted: boolean
    onOpenDialog: (dialog: AdminGroupDialog) => void
  },
): JSX.Element {
  const t = useAdminText()
  return (
    <Rows empty={t.t(`AdminGroup.noInvitations`)} dataE2E="admin-group-invitations">
      {detail.invitations.map((invitation) => {
        const state = INVITATION_STATES[invitation.state]
        const title = invitationTitle(t, invitation)
        return (
          <li key={invitation.id} class={ROW} data-e2e={`admin-group-invitation-${invitation.id}`}>
            <div class="flex min-w-0 flex-1 basis-48 flex-col">
              <span
                class="font-medium wrap-anywhere"
                translate={invitation.email ? false : undefined}
              >
                {title}
              </span>
              <span class="text-sm text-muted">
                <Rich
                  parts={invitation.createdBy
                    ? t.parts(`AdminGroup.invitedBy`, {
                      name: adminGroupPersonName(t, invitation.createdBy),
                      uses: invitation.uses,
                      max: invitation.maxUses,
                    })
                    : t.parts(`AdminGroup.invitedByDeleted`, {
                      uses: invitation.uses,
                      max: invitation.maxUses,
                    })}
                  tags={{ when: () => <When at={invitation.createdAt} /> }}
                />
              </span>
            </div>
            <Cluster gap="sm">
              <Badge text={groupRoleLabel(t, invitation.role)} tone="neutral" variant="outline" />
              <span data-e2e="admin-group-invitation-state">
                <Badge text={t.t(state.key)} tone={state.color} />
              </span>
            </Cluster>
            {invitation.state === `pending` && (
              <span class="text-xs text-muted">
                <Rich
                  parts={t.parts(`AdminGroup.expires`)}
                  tags={{ when: () => <When at={invitation.expiresAt} /> }}
                />
              </span>
            )}
            {invitation.state === `pending` && !deleted && (
              <RowMenu
                label={t.t(`AdminGroup.invitationActions`, { title })}
                dataE2E="admin-group-invitation-menu"
              >
                <DropdownItem
                  danger
                  dataE2E="admin-group-revoke-open"
                  onClick={() => onOpenDialog({ kind: `revoke`, invitationId: invitation.id })}
                >
                  {t.t(`AdminGroup.revokeInvitation`)}
                </DropdownItem>
              </RowMenu>
            )}
          </li>
        )
      })}
    </Rows>
  )
}

/** The words for an export's format; a format the log does not name says so. */
function exportFormatLabel(t: Translator<string>, format: AdminGroupExport["format"]): string {
  if (format === `json`) return t.t(`AdminGroup.exportFormatJson`)
  if (format === `csv`) return t.t(`AdminGroup.exportFormatCsv`)
  return t.t(`AdminGroup.exportFormatUnknown`)
}

/** Who downloaded the group's file, in which format and when, newest first. */
export function AdminGroupExportsSection(
  { exports, more }: { exports: readonly AdminGroupExport[]; more: boolean },
): JSX.Element {
  const t = useAdminText()
  const app = useAppText()
  return (
    <section class="flex flex-col gap-3" aria-labelledby="admin-group-exports-title">
      <h2 id="admin-group-exports-title" class="text-base font-semibold">
        {t.t(`AdminGroup.exports`)}
      </h2>
      <Rows empty={t.t(`AdminGroup.noExports`)} dataE2E="admin-group-exports">
        {exports.map((entry) => (
          <li key={entry.id} class={ROW} data-e2e="admin-group-export-row">
            <div class="flex min-w-0 flex-col">
              <span class={entry.format ? `font-medium` : `text-muted`}>
                {exportFormatLabel(t, entry.format)}
              </span>
              <span class="text-sm text-muted wrap-anywhere">
                {entry.actor.userId === null ? app.t(`GroupActivity.deletedUser`) : (
                  <Isolated
                    message={(name) => name}
                    value={entry.actor.name || app.t(`GroupActivity.someone`)}
                  />
                )} · <When at={entry.at} />
              </span>
            </div>
          </li>
        ))}
      </Rows>
      {more && (
        <p class="text-sm text-muted" data-e2e="admin-group-exports-more">
          {t.t(`AdminGroup.exportsNewest`, { count: exports.length })}
        </p>
      )}
    </section>
  )
}

/** The newest entries of the group's activity log, newest first, on a timeline. */
export function AdminGroupActivitySection(
  { events }: { events: readonly AdminGroupActivityEvent[] },
): JSX.Element {
  const t = useAdminText()
  return (
    <section class="flex flex-col gap-3" aria-labelledby="admin-group-activity-title">
      <h2 id="admin-group-activity-title" class="text-base font-semibold">
        {t.t(`AdminGroup.recentActivity`)}
      </h2>
      <Timeline
        label={t.t(`AdminGroup.activity`)}
        empty={t.t(`AdminGroup.nothingRecorded`)}
        dataE2E="admin-group-activity"
        items={events.map((event) => ({
          id: event.id,
          title: <ActivitySentence event={event} />,
          at: event.at,
          when: <When at={event.at} />,
          description: event.byOperator ? t.t(`AdminGroup.byOperator`) : undefined,
          tone: activityTone(event.kind),
          dataE2E: `admin-group-event-${event.kind}`,
        }))}
      />
    </section>
  )
}
