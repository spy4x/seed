import type { ComponentChildren, JSX } from "preact"
import { useEffect, useMemo, useRef, useState } from "preact/hooks"
import { IconPlus } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Link } from "@spy4x/preact-ui/link"
import { Card } from "@spy4x/preact-ui/card"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input, Textarea } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Modal } from "@spy4x/preact-ui/modal"
import { Notice } from "@spy4x/preact-ui/notice"
import { ColorField } from "@spy4x/preact-ui/color-field"
import { Tabs } from "@spy4x/preact-ui/tabs"
import {
  canDelete,
  canExportGroup,
  canLeave,
  canManageInvitations,
  canMutateNotes,
  canRename,
  canViewActivity,
  GROUP_DEFAULT_TIME_ZONE,
  GROUP_DESCRIPTION_MAX,
  GROUP_RESTORE_DAYS,
  type GroupColor,
  type GroupExportFormat,
  GroupRole,
  groupTimeZone,
} from "@domain/groups"
import { GroupMark } from "./group-appearance.tsx"
import { type GroupRow, roleName } from "./groups-screen.tsx"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAppText } from "./i18n.ts"
import { type Message, messageText } from "./message.ts"
import { useSelling } from "./selling.ts"
import { SCROLLING_TABS } from "./tab-row.ts"
import { type GroupMemberRow, GroupMembersSection, type MemberError } from "./group-members.tsx"
import { useSucceeded } from "@spy4x/preact-ui/use-succeeded"
import { useFreshError } from "@spy4x/preact-ui/use-fresh-error"
import { PageAction, PageHeader } from "@spy4x/preact-ui/page-header"
import { transferCandidates } from "./group-transfer.tsx"
import type { PersonTrial, PlanRefusal } from "@domain/billing"
import { GroupMoveAllForm, type MoveAllResult } from "./group-move-all.tsx"
import type { MoveTarget } from "./notes-screen.tsx"
import { GROUP_PATHS, type Navigate, SCREEN_PATHS, ScreenForm } from "./progressive.tsx"
import { FORM_WIDTH, useWaited } from "./tag-editor-screen.tsx"
import { isolate, Isolated } from "@spy4x/preact-ui/bdi"
import { FactList } from "@spy4x/preact-ui/fact-list"
import { zoneLabel } from "@spy4x/time/tz"
import { TimeZonePicker } from "./time-zone-picker.tsx"

/** What the editor's fields hold. The emoji is the text typed, an empty string for none. */
export interface GroupDraft {
  name: string
  description: string
  color: GroupColor | null
  emoji: string
  /** The IANA zone the group's days are cut in. */
  timeZone: string
}

/** The id of the time zone field, which a refused zone focuses. */
const TIME_ZONE_ID = "group-time-zone"

/** The fields of a new group: all empty, in UTC until the person's own zone is known. */
export const EMPTY_GROUP_DRAFT: GroupDraft = {
  name: "",
  description: "",
  color: null,
  emoji: "",
  timeZone: GROUP_DEFAULT_TIME_ZONE,
}

/** Why the last create or save was refused: under the field it is about, or under the form. */
export interface GroupEditorErrors {
  name?: Message | null
  description?: Message | null
  emoji?: Message | null
  timeZone?: Message | null
  form?: Message | null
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
   * A field differs from what is saved. On an existing group the footer with Discard and Save
   * shows only then.
   */
  /**
   * The device has no network. Writing a group needs a connection, so the page says so before the
   * person fills anything in.
   */
  offline?: boolean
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
  /**
   * The group has a subscription that is not cancelled, so it can be neither deleted nor transferred
   * until the owner cancels it in the billing portal: the menu says so beside the disabled items.
   */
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

/** A "More actions" item the command palette reaches too. */
export type GroupAction = "transfer" | "export" | "exportSpreadsheets" | "leave" | "delete"

/** A dialog of the menu that the app may open: see `requestDialog`. */
export type GroupDialog = Exclude<GroupAction, "export" | "exportSpreadsheets">

/** Why a menu item shows but cannot be picked; the menu says so under it, except while exporting. */
export type GroupActionBlock = "subscription" | "lastGroup" | "offline" | "exporting"

/**
 * The menu's Transfer, both Exports, Leave and Delete for the person's role and the group's state.
 * An action the menu shows maps to `null` when it can be picked, or to why it is disabled; one it
 * hides is left out. Transfer is the owner's while someone can take the group, both Exports the
 * owner's, Leave everyone's but the owner's, and Delete the owner's. The last group cannot be left
 * or deleted, and a live subscription blocks Transfer and Delete. The page's menu and the app's
 * palette both read this, so they never disagree.
 *
 * @param page.hasTransfer The app passes the transfer dialog's body (`transfer`).
 * @param page.hasExport The app passes `onExport`.
 */
export function groupMenuActions(page: {
  role: GroupRole
  members: readonly GroupMemberRow[] | null
  hasTransfer: boolean
  hasExport: boolean
  isLastGroup: boolean
  hasSubscription: boolean
  offline: boolean
  exporting: boolean
}): Partial<Record<GroupAction, GroupActionBlock | null>> {
  const subscription = page.hasSubscription ? "subscription" : null
  const lastGroup = page.isLastGroup ? "lastGroup" : null
  const actions: Partial<Record<GroupAction, GroupActionBlock | null>> = {}
  // Only the owner has candidates: `transferCandidates` asks `canTransfer`, which needs the owner.
  if (page.hasTransfer && transferCandidates(page.role, page.members).length > 0) {
    actions.transfer = subscription
  }
  if (page.hasExport && canExportGroup(page.role)) {
    actions.export = page.offline ? "offline" : page.exporting ? "exporting" : null
    actions.exportSpreadsheets = actions.export
  }
  if (canLeave(page.role)) actions.leave = lastGroup
  if (canDelete(page.role)) actions.delete = lastGroup ?? subscription
  return actions
}

/** Which of the header menu's dialogs is open. */
enum Dialog {
  TRANSFER = 1,
  LEAVE = 2,
  DELETE = 3,
  MOVE_ALL = 5,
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
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const close = () => {
    if (dialog === Dialog.MOVE_ALL) onMoveAllClose?.()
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
  const handedOver = dialog === Dialog.TRANSFER && group.role !== GroupRole.OWNER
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
  const hints: Record<GroupActionBlock, string | null> = {
    subscription: t.t(`GroupEditor.cancelSubscriptionFirst`),
    lastGroup: t.t(`GroupEditor.onlyGroup`),
    offline: t.t(`GroupEditor.offline`),
    exporting: null,
  }
  const hint = (action: GroupAction) => {
    const block = actions[action]
    return block ? hints[block] : null
  }
  const openLeave = () => {
    leaveOpened()
    setDialog(Dialog.LEAVE)
  }
  const openDelete = () => {
    deleteOpened()
    setDialog(Dialog.DELETE)
  }
  // A dialog the app asks for opens as its menu item would, and only while that item can be
  // picked. Focus goes to the menu first, so closing the dialog returns it there, not to the page.
  const request = props.requestDialog
  useEffect(() => {
    if (!request) return
    if (actions[request] === null) {
      header.current?.querySelector<HTMLElement>("[data-e2e=group-menu]")?.focus()
      if (request === `transfer`) setDialog(Dialog.TRANSFER)
      if (request === `leave`) openLeave()
      if (request === `delete`) openDelete()
    }
    props.onDialogRequested?.()
  }, [request])

  const canMoveAll = onMoveAll !== undefined && moveTargets.length > 0 &&
    canMutateNotes(group.role)

  // The menu in three parts, a divider between two parts that both have an item.
  const going = [
    !current && onSwitch && (
      <DropdownItem key="switch" dataE2E="group-switch" onClick={onSwitch}>
        {t.t(`GroupEditor.switch`)}
      </DropdownItem>
    ),
  ].filter(Boolean)
  const handing = [
    canHandOver && (
      <DropdownItem
        key="transfer"
        disabled={actions.transfer !== null}
        dataE2E="group-transfer-open"
        onClick={() => setDialog(Dialog.TRANSFER)}
      >
        <MenuText
          text={t.t(`GroupEditor.transfer`)}
          hint={hint(`transfer`)}
          hintDataE2E="group-transfer-why"
        />
      </DropdownItem>
    ),
    actions.export !== undefined && (
      <DropdownItem
        key="export"
        disabled={actions.export !== null}
        dataE2E="group-export"
        onClick={() => onExport?.(`json`)}
      >
        <MenuText
          text={exporting === `json` ? t.t(`GroupEditor.exporting`) : t.t(`GroupEditor.export`)}
          hint={hint(`export`) ?? t.t(`GroupEditor.exportHint`)}
          hintDataE2E={actions.export === `offline` ? `group-export-why` : undefined}
        />
      </DropdownItem>
    ),
    actions.exportSpreadsheets !== undefined && (
      <DropdownItem
        key="export-spreadsheets"
        disabled={actions.exportSpreadsheets !== null}
        dataE2E="group-export-spreadsheets"
        onClick={() => onExport?.(`csv`)}
      >
        <MenuText
          text={exporting === `csv`
            ? t.t(`GroupEditor.exporting`)
            : t.t(`GroupEditor.exportSpreadsheets`)}
          hint={hint(`exportSpreadsheets`) ?? t.t(`GroupEditor.exportSpreadsheetsHint`)}
          hintDataE2E={actions.exportSpreadsheets === `offline`
            ? `group-export-spreadsheets-why`
            : undefined}
        />
      </DropdownItem>
    ),
    canMoveAll && (
      <DropdownItem
        key="move"
        dataE2E="group-move-all-open"
        onClick={() => setDialog(Dialog.MOVE_ALL)}
      >
        {t.t(`GroupEditor.moveAll`)}
      </DropdownItem>
    ),
  ].filter(Boolean)
  const ending = [
    actions.leave !== undefined && (
      <DropdownItem
        key="leave"
        danger
        disabled={actions.leave !== null}
        dataE2E="group-leave-open"
        onClick={openLeave}
      >
        <MenuText
          text={t.t(`GroupEditor.leave`)}
          hint={hint(`leave`)}
          hintDataE2E="group-leave-why"
        />
      </DropdownItem>
    ),
    actions.delete !== undefined && (
      <DropdownItem
        key="delete"
        danger
        disabled={actions.delete !== null}
        dataE2E="group-delete-open"
        onClick={openDelete}
      >
        <MenuText
          text={t.t(`GroupEditor.delete`)}
          hint={hint(`delete`)}
          hintDataE2E="group-delete-why"
        />
      </DropdownItem>
    ),
  ].filter(Boolean)
  const parts = [going, handing, ending].filter((part) => part.length > 0)
  const menu = parts.length > 0 && parts.map((part, index) => (
    <>
      {index > 0 && <div role="separator" class="my-1 border-t border-subtle" />}
      {part}
    </>
  ))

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
    : t.t(`GroupEditor.memberCount`, { count })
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
                        aria-label={t.t(`GroupEditor.memberCountLink`, { count: count! })}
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

      {dialog === Dialog.TRANSFER && canHandOver && transfer && (
        <Modal
          open
          title={
            <Isolated
              message={(name) => t.t(`GroupEditor.transferTitle`, { name })}
              value={group.name}
            />
          }
          cancelLabel={t.t(`GroupEditor.close`)}
          closeOnBackdrop={false}
          onClose={close}
          dataE2E="group-transfer-dialog"
        >
          {transfer(close)}
        </Modal>
      )}

      {dialog === Dialog.MOVE_ALL && canMoveAll && (
        <Modal
          open
          title={
            <Isolated
              message={(name) => t.t(`GroupEditor.moveAllTitle`, { name })}
              value={group.name}
            />
          }
          cancelLabel={t.t(`GroupEditor.close`)}
          closeOnBackdrop={false}
          onClose={close}
          dataE2E="group-move-all-dialog"
        >
          <GroupMoveAllForm
            groupName={group.name}
            targets={moveTargets}
            moving={movingAll}
            error={moveAllError}
            refusal={moveAllRefusal}
            navigate={navigate}
            result={moveAllResult}
            onMove={onMoveAll}
            onTargetChange={onMoveAllTargetChange}
            onCancel={close}
            onDelete={actions.delete === null
              ? () => {
                onMoveAllClose?.()
                openDelete()
              }
              : undefined}
          />
        </Modal>
      )}

      {dialog === Dialog.LEAVE && (
        <ConfirmDialog
          title={
            <Isolated
              message={(name) => t.t(`GroupEditor.leaveTitle`, { name })}
              value={group.name}
            />
          }
          confirmLabel={t.t(`GroupEditor.leave`)}
          cancelLabel={t.t(`GroupEditor.cancel`)}
          tone="danger"
          dataE2E="group-leave-dialog"
          onConfirm={() => {
            if (!leaving) onLeave?.()
          }}
          onCancel={close}
        >
          <div class="flex flex-col gap-4">
            <p class="text-sm text-muted" data-e2e="group-leave-confirmation">
              {t.t(`GroupEditor.leaveConfirmation`)}
            </p>
            <ErrorState focusOnAppear message={freshLeaveError} dataE2E="group-leave-error" />
          </div>
        </ConfirmDialog>
      )}

      {dialog === Dialog.DELETE && (
        <ConfirmDialog
          title={
            <Isolated
              message={(name) => t.t(`GroupEditor.deleteTitle`, { name })}
              value={group.name}
            />
          }
          confirmLabel={t.t(`GroupEditor.delete`)}
          cancelLabel={t.t(`GroupEditor.cancel`)}
          tone="danger"
          dataE2E="group-delete-dialog"
          onConfirm={() => {
            if (!deleting) onDelete?.()
          }}
          onCancel={close}
        >
          <div class="flex flex-col gap-4">
            <p class="text-sm text-muted" data-e2e="group-delete-confirmation">
              {t.t(`GroupEditor.deleteConfirmation`, { count: GROUP_RESTORE_DAYS })}
            </p>
            <ErrorState focusOnAppear message={freshDeleteError} dataE2E="group-delete-error" />
          </div>
        </ConfirmDialog>
      )}
    </Stack>
  )
}

/**
 * The form of a new or an existing group: name, description, emoji, colour, and a preview of the
 * group's mark as it will look. A new group's footer is always there; an existing group's only
 * while a field differs from what is saved. When a create or a save is refused, focus moves to the
 * first field it names, or to the message under the form.
 */
function GroupForm(
  {
    creating = false,
    value,
    onChange,
    errors = {},
    dirty = false,
    saving = false,
    onSave,
    onDiscard,
    navigate,
    group,
    offline = false,
    trial = null,
    zoneChangedElsewhere = null,
    now,
  }: GroupEditorScreenProps,
): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const first = errors.name
      ? "[name=name]"
      : errors.description
      ? "[name=description]"
      : errors.emoji
      ? "[name=emoji]"
      : errors.timeZone
      ? `#${TIME_ZONE_ID}`
      : null
    if (first) box.current?.querySelector<HTMLElement>(first)?.focus()
  }, [errors])
  const at = useMemo(() => now ?? new Date(), [now])
  const selling = useSelling()
  // When an existing group's footer goes away (Discard, or a save that went through), the button
  // that held focus goes with it, and the browser drops focus to the page. Focus moves to the name
  // field instead, once the save has finished and the fields are enabled again. Focus the person
  // put in the fields themselves stays where it is.
  const showFooter = creating || dirty
  const shown = useRef({ footer: showFooter, groupId: group?.id })
  const refocus = useRef(false)
  useEffect(() => {
    const before = shown.current
    if (before.footer && !showFooter && group && before.groupId === group.id) {
      refocus.current = true
    }
    shown.current = { footer: showFooter, groupId: group?.id }
    if (!refocus.current || saving) return
    refocus.current = false
    const active = box.current?.ownerDocument.activeElement
    if (active && box.current?.contains(active)) return
    box.current?.querySelector<HTMLElement>("[name=name]")?.focus()
  }, [showFooter, saving, group?.id])
  const t = useAppText()
  const change = (patch: Partial<GroupDraft>) => onChange?.({ ...value, ...patch })
  const optional = <span class="ms-2 font-normal text-muted">{t.t(`GroupEditor.optional`)}</span>
  return (
    <>
      {offline && (
        <div data-e2e="group-offline" class={FORM_WIDTH}>
          <Notice title={t.t(`GroupEditor.offline`)}>
            {creating ? t.t(`GroupEditor.offlineCreate`) : t.t(`GroupEditor.offlineSave`)}
          </Notice>
        </div>
      )}
      <ScreenForm pending={saving} onSubmit={onSave}>
        <div ref={box} class={FORM_WIDTH}>
          <Stack>
            <Field
              id="group-name"
              label={t.t(`GroupEditor.name`)}
              error={messageText(t, errors.name)}
              required
            >
              <Input
                data-e2e="group-name"
                name="name"
                autocomplete="off"
                maxLength={100}
                value={value.name}
                onInput={(e) => change({ name: e.currentTarget.value })}
                required
              />
            </Field>
            <Field
              id="group-description"
              label={<>{t.t(`GroupEditor.description`)} {optional}</>}
              error={messageText(t, errors.description)}
              hint={t.t(`GroupEditor.descriptionCount`, {
                used: Array.from(value.description).length,
                count: GROUP_DESCRIPTION_MAX,
              })}
            >
              <Textarea
                data-e2e="group-description"
                name="description"
                rows={3}
                placeholder={t.t(`GroupEditor.descriptionPlaceholder`)}
                value={value.description}
                onInput={(e) => change({ description: e.currentTarget.value })}
              />
            </Field>
            <Field
              id="group-emoji"
              label={<>{t.t(`GroupEditor.emoji`)} {optional}</>}
              error={messageText(t, errors.emoji)}
              hint={t.t(`GroupEditor.emojiHint`)}
            >
              <Input
                data-e2e="group-emoji"
                name="emoji"
                autocomplete="off"
                placeholder="🏕️"
                class="w-24"
                value={value.emoji}
                onInput={(e) => change({ emoji: e.currentTarget.value })}
              />
            </Field>
            <div data-e2e="group-color">
              <ColorField
                legend={<>{t.t(`GroupEditor.colour`)} {optional}</>}
                name="color"
                allowNone
                hint={t.t(`GroupEditor.colourHint`)}
                value={value.color}
                onChange={(color) => change({ color })}
              />
            </div>
            <Field
              id={TIME_ZONE_ID}
              label={t.t(`Preferences.timeZone`)}
              hint={t.t(`GroupEditor.timeZoneHint`)}
              error={messageText(t, errors.timeZone)}
            >
              {(wiring) => (
                <div data-e2e="group-time-zone">
                  <TimeZonePicker
                    id={wiring.id}
                    aria-describedby={wiring["aria-describedby"]}
                    aria-invalid={Boolean(errors.timeZone)}
                    value={value.timeZone}
                    now={at}
                    onChange={(timeZone) => timeZone && change({ timeZone })}
                  />
                </div>
              )}
            </Field>
            {zoneChangedElsewhere && (
              <Notice tone="info" data-e2e="group-time-zone-elsewhere">
                {t.t(`GroupEditor.timeZoneChangedElsewhere`, {
                  zone: isolate(zoneLabel(zoneChangedElsewhere, at)),
                })}
              </Notice>
            )}
            {creating && selling && trialText(t, trial) && (
              <p class="text-sm text-muted" data-e2e="group-trial">{trialText(t, trial)}</p>
            )}
            <ErrorState
              focusOnAppear
              message={messageText(t, errors.form)}
              dataE2E="group-form-error"
            />
            {showFooter && (
              // On a phone the primary button is on top at full width; from `sm` up the two are a
              // row at the right, the primary last.
              <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                {creating
                  ? (
                    <Button
                      href={SCREEN_PATHS.groups}
                      navigate={navigate}
                      variant="ghost"
                      class="min-h-11 w-full sm:min-h-9 sm:w-auto"
                      data-e2e="group-cancel"
                    >
                      {t.t(`GroupEditor.cancel`)}
                    </Button>
                  )
                  : (
                    <Button
                      type="button"
                      variant="ghost"
                      class="min-h-11 w-full sm:min-h-9 sm:w-auto"
                      data-e2e="group-discard"
                      disabled={saving}
                      onClick={onDiscard}
                    >
                      {t.t(`GroupEditor.discard`)}
                    </Button>
                  )}
                <Button
                  type="submit"
                  class="min-h-11 w-full sm:min-h-9 sm:w-auto"
                  data-e2e={creating ? "group-create" : "group-save"}
                  busy={saving}
                  busyLabel={creating ? t.t(`GroupEditor.creating`) : t.t(`GroupEditor.saving`)}
                >
                  {creating ? t.t(`GroupEditor.create`) : t.t(`GroupEditor.save`)}
                </Button>
              </div>
            )}
          </Stack>
        </div>
      </ScreenForm>
    </>
  )
}

/**
 * What the create page says about the trial, or `null` to say nothing: billing is off, or no plan
 * has a trial and the person never used one. One trial per person, so it names the rule.
 */
export function trialText(t: Translator<string>, trial: PersonTrial | null): string | null {
  if (!trial?.enabled) return null
  if (trial.used) return t.t(`GroupEditor.trialUsed`)
  if (trial.days <= 0) return null
  return t.t(`GroupEditor.trial`, { count: trial.days })
}

/** The details as text, for a member who may not change them, with who may. */
function GroupDetailsText({ group, now }: { group: GroupRow; now?: Date }): JSX.Element {
  const t = useAppText()
  const zone = groupTimeZone(group)
  return (
    <Stack gap="sm">
      {group.description && (
        <p
          class="whitespace-pre-line break-words text-sm"
          translate={false}
          data-e2e="group-general-description"
        >
          {group.description}
        </p>
      )}
      <div data-e2e="group-general-time-zone">
        <FactList
          facts={[{
            label: t.t(`Preferences.timeZone`),
            value: <bdi>{zoneLabel(zone, now ?? new Date())}</bdi>,
            hint: t.t(`GroupEditor.timeZoneHint`),
          }]}
        />
      </div>
      <p class="text-sm text-muted" data-e2e="group-read-only">
        {t.t(`GroupEditor.readOnly`)}
      </p>
    </Stack>
  )
}

/**
 * A menu item's label, with a short line under it: what the item gives, or why it is disabled. The
 * menu is as wide as its longest line, so the line wraps to keep a long translation on a phone.
 */
function MenuText(
  { text, hint, hintDataE2E }: { text: string; hint: string | null; hintDataE2E?: string },
): JSX.Element {
  return (
    <span class="flex flex-col items-start gap-1 text-start">
      <span>{text}</span>
      {hint && (
        <span class="max-w-64 whitespace-normal text-xs text-muted" data-e2e={hintDataE2E}>
          {hint}
        </span>
      )}
    </span>
  )
}
