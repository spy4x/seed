import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { IconPlus } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Link } from "@spy4x/preact-ui/link"
import { Card } from "@spy4x/preact-ui/card"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Notice } from "@spy4x/preact-ui/notice"
import { Tabs } from "@spy4x/preact-ui/tabs"
import {
  canManageInvitations,
  canRename,
  canViewActivity,
  canWrite,
  type GroupExportFormat,
  GroupRole,
} from "@domain/groups"
import { GroupMark } from "./group-appearance.tsx"
import { type GroupRow, roleName } from "./groups-screen.tsx"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { useSelling } from "../billing/selling.ts"
import { SCROLLING_TABS } from "../shell/tab-row.ts"
import { type GroupMemberRow, GroupMembersSection, type MemberError } from "./group-members.tsx"
import { useSucceeded } from "@spy4x/preact-ui/use-succeeded"
import { useFreshError } from "@spy4x/preact-ui/use-fresh-error"
import { PageAction, PageHeader } from "@spy4x/preact-ui/page-header"
import type { PersonTrial, PlanRefusal } from "@domain/billing"
import type { MoveAllResult } from "./group-move-all.tsx"
import { type MoveTarget, useWaited } from "../notes/notes-screen.tsx"
import { GROUP_PATHS, type Navigate, SCREEN_PATHS } from "../shell/progressive.tsx"
import { FORM_WIDTH } from "../notes/tag-editor-screen.tsx"
import {
  EMPTY_GROUP_DRAFT,
  GroupDetailsText,
  type GroupDraft,
  type GroupEditorErrors,
  GroupForm,
  trialText,
} from "./group-editor-form.tsx"
import {
  buildGroupMenu,
  type GroupAction,
  type GroupActionBlock,
  type GroupDialog,
  GroupEditorDialog,
  GroupEditorDialogs,
  groupMenuActions,
} from "./group-editor-actions.tsx"

export {
  EMPTY_GROUP_DRAFT,
  type GroupAction,
  type GroupActionBlock,
  type GroupDialog,
  type GroupDraft,
  type GroupEditorErrors,
  groupMenuActions,
  trialText,
}

/** The tabs of a group's page, each at an address of its own (`GROUP_TAB_PATHS`). */
export enum GroupTab {
  GENERAL = "general",
  MEMBERS = "members",
  BILLING = "billing",
  ACTIVITY = "activity",
}

/** Where each tab of a group's page lives. */
export const GROUP_TAB_PATHS: Record<GroupTab, (groupId: string) => string> = {
  [GroupTab.GENERAL]: GROUP_PATHS.settings,
  [GroupTab.MEMBERS]: GROUP_PATHS.members,
  [GroupTab.BILLING]: GROUP_PATHS.billing,
  [GroupTab.ACTIVITY]: GROUP_PATHS.activity,
}

/** The tab an address's last part names (`members` of `/groups/:id/members`), or `null`. */
export function groupTabOf(part: string | undefined): GroupTab | null {
  if (part === undefined) return GroupTab.GENERAL
  return part !== GroupTab.GENERAL && Object.values(GroupTab).includes(part as GroupTab)
    ? part as GroupTab
    : null
}

export interface GroupEditorScreenProps {
  /** The page creates a group (`/groups/new`) rather than editing one (`/groups/:groupId`). */
  creating?: boolean
  /** The tab of an existing group's page that is open. Defaults to General. */
  tab?: GroupTab
  /** The group being edited, or `null` on the create page, while it is read, or when it is not one of the person's. */
  group: GroupRow | null
  /** Whether this group is the person's current group, the one the notes show. */
  current: boolean
  /** The group is being read: an unknown group is not "missing" yet. */
  loading: boolean
  /** Why the group could not be read, or `null`. Shown instead of "loading" or "missing". */
  error?: Message | null
  /** What the fields show: what the person typed, or the group as saved. */
  value: GroupDraft
  onChange?: (value: GroupDraft) => void
  /**
   * The zone someone else saved while the person picked another one here, or `null`. The field
   * keeps the person's choice and says so.
   */
  zoneChangedElsewhere?: string | null
  /** The moment the zones' offsets are read at. Defaults to now. */
  now?: Date
  /** The messages of the last refused create or save. */
  errors?: GroupEditorErrors
  /**
   * The device has no network. Writing a group needs a connection, so the page says so before the
   * person fills anything in.
   */
  offline?: boolean
  /**
   * A field differs from what is saved. On an existing group the footer with Discard and Save
   * shows only then.
   */
  dirty?: boolean
  /** A create or a save is in flight. */
  saving?: boolean
  /** Creates the group, or saves the changes to it. */
  onSave?: () => void
  /** Puts the fields back to the group as saved. */
  onDiscard?: () => void
  /** Makes this group the current one. The menu offers it while the group is not current. */
  onSwitch?: () => void
  /** Follows a link without a page load; without it every link is an ordinary one. */
  navigate?: Navigate
  /**
   * This is the only group the person has, so they can neither leave nor delete it: the menu says
   * so beside the disabled item. The server refuses both too.
   */
  isLastGroup?: boolean
  /** A live subscription blocks Delete. The owner can still transfer the group. */
  hasSubscription?: boolean
  /** A delete is in flight. */
  deleting?: boolean
  /** Why the delete was refused, shown in its dialog, or `null`. */
  deleteError?: Message | null
  /** Deletes the group, once the owner confirmed it. */
  onDelete?: () => void
  /** The members, oldest first; `null` while they are read. */
  members?: readonly GroupMemberRow[] | null
  /** How many members the group has; see `GroupMembersSectionProps.memberCount`. */
  memberCount?: number | null
  /** The most members the plan allows; `null` or left out while unknown or without a cap. */
  memberLimit?: number | null
  /** Why the members could not be read, or `null`. */
  membersError?: Message | null
  /** The member whose role change or removal is in flight, or `null`. */
  memberPendingId?: number | null
  /** The last refused member change, shown under that member, or `null`. */
  memberError?: MemberError | null
  /** Gives a member a new role. */
  onRoleChange?: (userId: number, role: GroupRole) => void
  /** Removes a member, once the person confirmed it. */
  onRemoveMember?: (userId: number) => void
  /** A leave is in flight. */
  leaving?: boolean
  /** Why the leave was refused, shown in its dialog, or `null`. */
  leaveError?: Message | null
  /** Leaves the group, once the person confirmed it. */
  onLeave?: () => void
  /**
   * On the create page, the person's own trial: the page says whether the new group can start one.
   * Left out, or with billing off, it says nothing about plans.
   */
  trial?: PersonTrial | null
  /** The Billing tab's content (`GroupBillingPanel`). */
  billing?: ComponentChildren
  /** The Activity tab's content (`GroupActivityPanel`), for the admins and the owner. */
  activity?: ComponentChildren
  /** The pending invitations (`PendingInvitations`), drawn under the members. */
  pendingInvitations?: ComponentChildren
  /**
   * A product's own group settings, drawn under the General tab's details for every role. Seed
   * places them one section gap below the form and at its width, so a product adds no classes of
   * its own.
   */
  settings?: ComponentChildren
  /**
   * The body of the "Transfer ownership" dialog (`GroupTransferForm`), given the function that
   * closes it. The menu offers it to the owner of a group with someone to hand it to.
   */
  transfer?: (close: () => void) => ComponentChildren
  /**
   * The groups the person may write to, other than this one. The menu offers "Move all data to…"
   * to an editor or above, and only when there is a group to move to and `onMoveAll` is given.
   */
  moveTargets?: readonly MoveTarget[]
  /** Moves every note of the group to the chosen group. */
  onMoveAll?: (toGroupId: string) => void
  /** A move of all the data is in flight. */
  movingAll?: boolean
  /** Why the move was refused, shown in its dialog, or `null`. */
  moveAllError?: Message | null
  /** The target group's plan refused the move; shown in the dialog as the plan notice. */
  moveAllRefusal?: PlanRefusal | null
  /** The finished move, shown in its dialog with the choice to delete the group; or `null`. */
  moveAllResult?: MoveAllResult | null
  /** The person picked another target in the move dialog: the app forgets the refusal. */
  onMoveAllTargetChange?: () => void
  /** The move dialog closed: the app forgets the finished move and any error. */
  onMoveAllClose?: () => void
  /**
   * Downloads the group's file in the format. The menu offers both formats to the owner only, and
   * disables them while the device is offline.
   */
  onExport?: (format: GroupExportFormat) => void
  /** The format whose file is being prepared: its menu item says so, and both are disabled. */
  exporting?: GroupExportFormat | null
  /** The format of the export that failed: the page says so above the form, with "Try again". */
  exportFailed?: GroupExportFormat | null
  /**
   * A dialog of the menu to open, such as the command palette's Delete: it opens, with focus first
   * on the "More actions" button so closing the dialog returns there, only while the menu offers
   * that item and it can be picked ({@link groupMenuActions}); otherwise nothing opens. The page
   * then calls `onDialogRequested`, so the app clears the request and the next one opens it again.
   */
  requestDialog?: GroupDialog | null
  onDialogRequested?: () => void
}

/** The header's way back to the groups page. */
function back(t: Translator<string>) {
  return { href: SCREEN_PATHS.groups, label: t.t(`GroupEditor.back`) }
}

/**
 * One group's page, and the page that creates one: the same form in both. `/groups/new` shows the
 * form with "Cancel" and "Create group". An existing group shows its mark, name and the person's
 * role, then up to four tabs, each at its own address: General (the form, or read-only text for
 * someone who may not change it, with the footer only while a field differs from what is saved),
 * Members (with "Invite" in the header for the owner and admins), Billing (left out where the
 * screens may not sell, with the member count's link to it), and Activity (for the admins and the
 * owner). Its "More actions" menu switches to the group, downloads the owner's
 * export file, and holds transfer, move, leave and delete, each behind a dialog.
 */
export function GroupEditorScreen(props: GroupEditorScreenProps): JSX.Element {
  const { group, navigate } = props
  const t = useAppText()
  const waited = useWaited(props.loading && !group)
  if (props.creating) {
    return (
      <Stack gap="xl">
        <PageHeader
          title={t.t(`GroupEditor.newTitle`)}
          titleDataE2E="group-new-title"
          // The colour and emoji chosen so far, as the group's mark will show them.
          mark={<GroupMark color={props.value.color} emoji={props.value.emoji.trim() || null} />}
          back={back(t)}
          navigate={navigate}
        />
        <GroupForm {...props} creating />
      </Stack>
    )
  }
  if (!group) {
    return (
      <Stack gap="xl">
        <PageHeader title={t.t(`GroupEditor.title`)} back={back(t)} navigate={navigate} />
        {props.error ? <ErrorState message={messageText(t, props.error)} /> : props.loading
          ? (
            // Nothing for a short read, so a fast one does not flash; a placeholder after that.
            waited && (
              <div data-e2e="group-loading">
                <p role="status" class="sr-only">{t.t(`GroupEditor.loading`)}</p>
                <LoadingSkeleton rows={1} class={FORM_WIDTH} />
              </div>
            )
          )
          : (
            <Card>
              <EmptyState
                inset
                headingLevel={2}
                title={t.t(`GroupEditor.missing`)}
                description={t.t(`GroupEditor.missingHint`)}
                action={
                  <Button href={SCREEN_PATHS.groups} navigate={navigate} variant="outline">
                    {t.t(`GroupEditor.back`)}
                  </Button>
                }
              />
            </Card>
          )}
      </Stack>
    )
  }
  return <ExistingGroup {...props} group={group} />
}

/** The page of a group the person is a member of. */
function ExistingGroup(props: GroupEditorScreenProps & { group: GroupRow }): JSX.Element {
  const {
    group,
    current,
    navigate,
    onSwitch,
    isLastGroup = false,
    hasSubscription = false,
    deleting = false,
    deleteError = null,
    onDelete,
    members = null,
    memberCount = null,
    memberLimit = null,
    membersError = null,
    memberPendingId = null,
    memberError = null,
    onRoleChange,
    onRemoveMember,
    leaving = false,
    leaveError = null,
    onLeave,
    tab = GroupTab.GENERAL,
    billing,
    activity,
    pendingInvitations,
    settings,
    transfer,
    moveTargets = [],
    onMoveAll,
    movingAll = false,
    moveAllError = null,
    moveAllResult = null,
    moveAllRefusal = null,
    onMoveAllClose,
    onMoveAllTargetChange,
    onExport,
    exporting = null,
    exportFailed = null,
    offline = false,
  } = props
  const t = useAppText()
  const selling = useSelling()
  const [dialog, setDialog] = useState<GroupEditorDialog | null>(null)
  const close = () => {
    if (dialog === GroupEditorDialog.MOVE_ALL) onMoveAllClose?.()
    setDialog(null)
  }
  const leaveErrorText = messageText(t, leaveError)
  const deleteErrorText = messageText(t, deleteError)
  useSucceeded(leaving, leaveErrorText !== null, close)
  useSucceeded(deleting, deleteErrorText !== null, close)
  const [freshLeaveError, leaveOpened] = useFreshError(leaveErrorText, leaving)
  const [freshDeleteError, deleteOpened] = useFreshError(deleteErrorText, deleting)
  // A transfer that went through makes the person an admin, and the owner's dialog goes with the
  // role. Focus goes to the menu that opened it, where a closed dialog would have put it.
  const header = useRef<HTMLDivElement>(null)
  const handedOver = dialog === GroupEditorDialog.TRANSFER && group.role !== GroupRole.OWNER
  useEffect(() => {
    if (!handedOver) return
    setDialog(null)
    header.current?.querySelector<HTMLElement>("[data-e2e=group-menu]")?.focus()
  }, [handedOver])

  const actions = groupMenuActions({
    role: group.role,
    members,
    hasTransfer: transfer !== undefined,
    hasExport: onExport !== undefined,
    isLastGroup,
    hasSubscription,
    offline,
    exporting: exporting !== null,
  })
  const canHandOver = actions.transfer !== undefined
  const openLeave = () => {
    leaveOpened()
    setDialog(GroupEditorDialog.LEAVE)
  }
  const openDelete = () => {
    deleteOpened()
    setDialog(GroupEditorDialog.DELETE)
  }
  // A dialog the app asks for opens as its menu item would, and only while that item can be
  // picked. Focus goes to the menu first, so closing the dialog returns it there, not to the page.
  const request = props.requestDialog
  useEffect(() => {
    if (!request) return
    if (actions[request] === null) {
      header.current?.querySelector<HTMLElement>("[data-e2e=group-menu]")?.focus()
      if (request === `transfer`) setDialog(GroupEditorDialog.TRANSFER)
      if (request === `leave`) openLeave()
      if (request === `delete`) openDelete()
    }
    props.onDialogRequested?.()
  }, [request])

  const canMoveAll = onMoveAll !== undefined && moveTargets.length > 0 &&
    canWrite(group.role)
  const menu = buildGroupMenu(t, {
    current,
    onSwitch,
    actions,
    canHandOver,
    canMoveAll,
    exporting,
    onExport,
    onOpenDialog: setDialog,
    onOpenLeave: openLeave,
    onOpenDelete: openDelete,
  })

  // On a phone the tab row scrolls sideways: the open tab is brought into view, so Activity, the
  // last one, is not left cut off at the edge when its address is opened.
  const tabRow = useRef<HTMLDivElement>(null)
  useEffect(() => {
    tabRow.current?.querySelector("[role=tab][aria-selected=true]")?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
    })
  }, [tab])

  // The member count says what a per-member plan bills for, so it leads to the plan.
  const count = memberCount ?? members?.length ?? group.memberCount
  const countText = count === undefined || count === null
    ? null
    : memberLimit === null
    ? t.t(`GroupEditor.memberCount`, { count })
    : t.t(`GroupEditor.memberCountOfLimit`, { used: count, count: memberLimit })
  const tabs = [
    { id: GroupTab.GENERAL, label: t.t(`GroupEditor.tabGeneral`) },
    { id: GroupTab.MEMBERS, label: t.t(`GroupEditor.tabMembers`) },
    // Left out where the screens may not sell (`useSelling`).
    ...(selling ? [{ id: GroupTab.BILLING, label: t.t(`GroupEditor.tabBilling`) }] : []),
    // Left out for a role that may not read the log, unless its address was opened anyway.
    ...(canViewActivity(group.role) || tab === GroupTab.ACTIVITY
      ? [{ id: GroupTab.ACTIVITY, label: t.t(`GroupEditor.tabActivity`) }]
      : []),
  ].map((item) => ({
    id: `group-tab-${item.id}`,
    label: item.label,
    content: item.id !== tab ? null : item.id === GroupTab.GENERAL
      ? (
        <Stack gap="xl">
          {/* One box: the gap sits above the slot, not between offline notice and form. */}
          <div>
            {canRename(group.role)
              ? <GroupForm {...props} />
              : <GroupDetailsText group={group} now={props.now} />}
          </div>
          {settings && <div class={FORM_WIDTH} data-e2e="group-product-settings">{settings}</div>}
        </Stack>
      )
      : item.id === GroupTab.MEMBERS
      ? (
        <GroupMembersSection
          groupId={group.id}
          actorRole={group.role}
          members={members}
          memberCount={memberCount}
          error={membersError}
          pendingUserId={memberPendingId}
          memberError={memberError}
          onRoleChange={onRoleChange}
          onRemove={onRemoveMember}
          navigate={navigate}
        >
          {pendingInvitations}
        </GroupMembersSection>
      )
      : item.id === GroupTab.BILLING
      ? billing
      : activity,
  }))

  return (
    <Stack>
      <div ref={header}>
        <PageHeader
          title={group.name}
          titleDataE2E="group-general-name"
          mark={canRename(group.role)
            // The fields' colour and emoji, so the mark follows a change before it is saved.
            ? <GroupMark color={props.value.color} emoji={props.value.emoji.trim() || null} />
            : <GroupMark color={group.color} emoji={group.emoji} />}
          subtitle={
            <>
              <span data-e2e="group-general-role">{roleName(t, group.role)}</span>
              {countText && (
                <>
                  {" · "}
                  {tab === GroupTab.BILLING || !selling
                    ? <span data-e2e="group-member-count">{countText}</span>
                    : (
                      <Link
                        href={GROUP_PATHS.billing(group.id)}
                        navigate={navigate}
                        class="pc-link"
                        aria-label={memberLimit === null
                          ? t.t(`GroupEditor.memberCountLink`, { count: count! })
                          : t.t(`GroupEditor.memberCountOfLimitLink`, {
                            used: count!,
                            count: memberLimit,
                          })}
                        data-e2e="group-member-count"
                      >
                        {countText}
                      </Link>
                    )}
                </>
              )}
              {current && (
                <span data-e2e="group-current">&nbsp;· {t.t(`GroupEditor.currentGroup`)}</span>
              )}
            </>
          }
          back={back(t)}
          navigate={navigate}
          action={tab === GroupTab.MEMBERS && canManageInvitations(group.role) && (
            <PageAction
              label={t.t(`GroupEditor.invite`)}
              Icon={IconPlus}
              href={GROUP_PATHS.invite(group.id)}
              navigate={navigate}
              dataE2E="invite-open"
            />
          )}
          menu={menu}
          menuDataE2E="group-menu"
        />
      </div>

      {exportFailed && (
        <div data-e2e="group-export-failed">
          <Notice
            tone="danger"
            urgent
            action={onExport && (
              <Button
                size="sm"
                variant="secondary"
                class="min-h-11 sm:min-h-9"
                disabled={offline}
                onClick={() => onExport(exportFailed)}
              >
                {t.t(`GroupEditor.exportRetry`)}
              </Button>
            )}
          >
            {t.t(`GroupEditor.exportFailed`)}
          </Notice>
        </div>
      )}

      {/* One row that scrolls sideways on a phone; the arrow keys still move between tabs. */}
      <div ref={tabRow}>
        <Tabs
          tabs={tabs}
          active={`group-tab-${tab}`}
          onChange={(id) =>
            navigate?.(GROUP_TAB_PATHS[id.replace("group-tab-", "") as GroupTab](group.id))}
          lazy
          label={t.t(`GroupEditor.tabsLabel`, { name: group.name })}
          {...SCROLLING_TABS}
          panelClass="pt-6"
          tabDataE2E="group-tab"
        />
      </div>

      <GroupEditorDialogs
        dialog={dialog}
        group={group}
        canHandOver={canHandOver}
        canMoveAll={canMoveAll}
        canDelete={actions.delete === null}
        transfer={transfer}
        moveTargets={moveTargets}
        movingAll={movingAll}
        moveAllError={moveAllError}
        moveAllRefusal={moveAllRefusal}
        moveAllResult={moveAllResult}
        onMoveAll={onMoveAll}
        onMoveAllTargetChange={onMoveAllTargetChange}
        onMoveAllClose={onMoveAllClose}
        leaving={leaving}
        freshLeaveError={freshLeaveError}
        onLeave={onLeave}
        deleting={deleting}
        freshDeleteError={freshDeleteError}
        onDelete={onDelete}
        onOpenDelete={openDelete}
        onClose={close}
        navigate={navigate}
      />
    </Stack>
  )
}
