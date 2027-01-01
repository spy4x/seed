import type { ComponentChildren, JSX } from "preact"
import { formatBytes } from "@spy4x/platform/universal/format-number"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FactList } from "@spy4x/preact-ui/fact-list"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Modal } from "@spy4x/preact-ui/modal"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { RadioGroup } from "@spy4x/preact-ui/radio"
import { Tabs } from "@spy4x/preact-ui/tabs"
import { type AdminBillingGift, BillingStatus, type Plan, PLANS } from "@domain/billing"
import {
  ADMIN_GROUP_TRANSFER_ROLE,
  type AdminGroupDetail,
  type AdminGroupFile,
  type AdminGroupFileFilter,
  type AdminGroupFiles,
  type AdminGroupMember,
  GroupRole,
} from "@domain/groups"
import { UserRole } from "@domain/identity"
import { ADMIN_BILLING_PATHS } from "./billing-list.tsx"
import {
  type AdminGroupGiftAction,
  type AdminGroupGiftDialog,
  giftActions,
  GiftDialog,
  GiftFacts,
  paidPlans,
} from "./group-gift.tsx"
import {
  type AdminReferralDecision,
  type AdminReferralDialog,
  AdminReferralsSection,
} from "./referrals.tsx"
import { ADMIN_PATHS } from "./frame.tsx"
import { AdminPurchasesSection } from "./purchases.tsx"
import {
  ADMIN_GROUP_PATHS,
  adminGroupPersonName,
  groupRoleLabel,
  planLabel,
} from "./groups-list.tsx"
import { GroupMark } from "../groups/group-appearance.tsx"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"
import { useFormat, When } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAdminText } from "../shell/i18n.ts"
import { SCROLLING_TABS } from "../shell/tab-row.ts"
import { isolate, Isolated } from "@spy4x/preact-ui/bdi"
import { zoneLabel } from "@spy4x/time/tz"
import { type AdminPageCommand, adminPageCommand } from "./palette-commands.ts"
import { Activity, canActOnMember, Exports, Invitations, Members } from "./groups-tabs.tsx"
import { clipped, Files } from "./groups-files.tsx"
export { activityTone, canActOnMember } from "./groups-tabs.tsx"
export { clipped, fileDetail, filesCount } from "./groups-files.tsx"

/** The signed-in operator, as far as the page needs them. */
export interface AdminGroupOperatorView {
  id: number
  role: UserRole
}

/** A dialog of the group's own routes: which action, and on whom. */
type GroupDialog =
  | { kind: "remove"; userId: number }
  | { kind: "revoke"; invitationId: string }
  | { kind: "transfer" }
  | { kind: "removeFile"; fileId: string }

/** The dialog open on the group's page: which action, and on whom. */
export type AdminGroupDialog = GroupDialog | AdminGroupGiftDialog | AdminReferralDialog

/** An action the operator confirmed, with everything the API needs for it. */
export type AdminGroupAction =
  | { kind: "remove"; userId: number }
  | { kind: "revoke"; invitationId: string }
  | { kind: "transfer"; userId: number }
  | { kind: "removeFile"; fileId: string }
  | AdminGroupGiftAction
  | AdminReferralDecision

/** The group page's tabs, in order. */
export const ADMIN_GROUP_TABS = [`members`, `invitations`, `files`, `activity`] as const

/** The catalog key of each tab, as the tab row names it. */
const GROUP_TAB_KEYS: Record<typeof ADMIN_GROUP_TABS[number], string> = {
  members: `AdminGroup.members`,
  invitations: `AdminGroup.invitations`,
  files: `AdminGroup.files`,
  activity: `AdminGroup.activity`,
}

/**
 * The group page's commands for the admin palette: one per tab the page shows, each running what
 * clicking the tab runs. No Files while no attachment kind is served or files are off, as the page
 * draws no Files tab then, and none while the group is not shown. `files` left out: on.
 */
export function adminGroupPageCommands(
  t: Translator<string>,
  page: { shown: boolean; attachments: boolean; files?: boolean },
  onTab: (tab: string) => void,
): AdminPageCommand[] {
  if (!page.shown) return []
  const filesTab = page.attachments && page.files !== false
  return ADMIN_GROUP_TABS.filter((id) => id !== `files` || filesTab).map((id) =>
    adminPageCommand(t, `group-tab-${id}`, GROUP_TAB_KEYS[id], () => onTab(id), [`tab`, `вкладка`])
  )
}

/** Each subscription state's word, by catalog key. */
const BILLING_STATUS: Record<number, string> = {
  [BillingStatus.Trialing]: `AdminGroup.statusTrialing`,
  [BillingStatus.Active]: `AdminGroup.statusActive`,
  [BillingStatus.PastDue]: `AdminGroup.statusPastDue`,
  [BillingStatus.Canceled]: `AdminGroup.statusCanceled`,
  [BillingStatus.Incomplete]: `AdminGroup.statusIncomplete`,
  [BillingStatus.Paused]: `AdminGroup.statusPaused`,
}

/** A user value inside a sentence: isolated for right-to-left text and never machine-translated. */
function isolated(text: string): JSX.Element {
  return <bdi translate={false}>{text}</bdi>
}

/**
 * The members the group may go to: everyone but the owner, and those waiting for deletion, whom
 * the operator may act on.
 */
export function transferCandidates(
  operator: AdminGroupOperatorView,
  members: readonly AdminGroupMember[],
): AdminGroupMember[] {
  return members.filter((member) =>
    member.role !== GroupRole.OWNER && !member.waiting && canActOnMember(operator, member)
  )
}

export interface AdminGroupScreenProps {
  /** The group, or `null` while it loads or when it could not be read. */
  detail: AdminGroupDetail | null
  /** Why the group could not be read, or `null`. */
  error: string | null
  operator: AdminGroupOperatorView
  /** The tab shown: one of {@link ADMIN_GROUP_TABS}. */
  tab: string
  onTab: (tab: string) => void
  /** The open dialog, or `null`. */
  dialog: AdminGroupDialog | null
  onOpenDialog: (dialog: AdminGroupDialog) => void
  /** The operator closed the dialog: the app drops its error. */
  onCloseDialog: () => void
  /** Why the API refused the open dialog's action, shown in the dialog, or `null`. */
  actionError: string | null
  pending: boolean
  /** The operator confirmed the open dialog's action. */
  onAction: (action: AdminGroupAction) => void
  /** One page of the group's files, or `null` while it loads or when it could not be read. */
  files: AdminGroupFiles | null
  /** Why the files could not be read, or `null`. */
  filesError: string | null
  /** Whether the public demo refuses the files: the tab shows `AdminGroup.filesDemo` without loading or search. */
  filesRefused: boolean
  /** The Files tab's search and page, as the address holds them. */
  fileFilter: AdminGroupFileFilter
  /** A new search (on page 1) or another page of the files. */
  onFileFilter: (filter: AdminGroupFileFilter) => void
  /** Reads the same page of files again, after a failure. */
  onRetryFiles: () => void
  /** Saves the file to the operator's device through the admin API. */
  onDownloadFile: (file: AdminGroupFile) => void
  /** Why opening or downloading a file failed, such as a file someone removed, or `null`. */
  fileNotice: string | null
  /** The read-only "Overview widgets" section (`AdminGroupOverview`), under the header card. */
  overview?: ComponentChildren
  /**
   * Whether the notes are on (`NOTES`). Off, the notes count is left out; the tags count stays.
   * Left out: on.
   */
  notes?: boolean
  /**
   * Whether the API serves any attachment kind (the notes' or a product's own). Off, the Files tab
   * and the files count are left out, and `tab: "files"` shows the Members tab. Left out: on.
   */
  attachments?: boolean
  /**
   * Whether files are on (`FILES`). Off, the Files tab is left out, since without a store a file
   * can be neither shown nor removed, and `tab: "files"` shows the Members tab. Left out: on.
   */
  filesOn?: boolean
  /**
   * The group's active gift of a paid plan, `null` for none, or left out while it is unknown:
   * billing off, still loading, or not read. Unknown, the page shows no gift and no gift action.
   */
  gift?: AdminBillingGift | null
  /** Whether billing is on, which its referral actions need. Left out: off. */
  billingOn?: boolean
  /** The public demo and unidentified accounts read gifts and referrals but cannot act on them. */
  demoAdmin?: boolean
  /** The plan catalog a gift is chosen from: `PLANS` unless a test passes its own. */
  plans?: readonly Plan[]
  navigate?: Navigate
}

/**
 * One group in the admin app: a header card with its owner, plan and counts, then tabs for
 * its members, its invitations, its files and its activity. An operator removes a member, revokes
 * an invitation or removes a file from the row's menu; a supervisor hands the group to another member from the page's
 * menu. Each is confirmed in a dialog and recorded in the group's activity with the operator's
 * name. Nothing written inside the group shows here but its files' names and their notes' titles,
 * which an operator needs to find a file a report names.
 */
export function AdminGroupScreen(props: AdminGroupScreenProps): JSX.Element {
  const { detail, error, operator, navigate } = props
  const format = useFormat()
  const t = useAdminText()
  const back = { href: ADMIN_GROUP_PATHS.list, label: t.t(`AdminGroups.title`) }

  if (!detail) {
    return (
      <Stack>
        <PageHeader title={t.t(`AdminGroup.title`)} back={back} navigate={navigate} />
        {error
          ? <ErrorState message={error} dataE2E="admin-group-error" />
          : (
            <div role="status" aria-label={t.t(`AdminGroup.loading`)}>
              <LoadingSkeleton rows={4} />
            </div>
          )}
      </Stack>
    )
  }

  const { group, counts, billing } = detail
  const hidePeriod = billing?.status === BillingStatus.Canceled ||
    (billing?.cancelAtPeriodEnd && !billing.currentPeriodEnd)
  const deleted = group.deletedAt !== null
  const owner = detail.members.find((member) => member.role === GroupRole.OWNER)
  const candidates = transferCandidates(operator, detail.members)
  const canTransfer = !deleted && operator.role >= ADMIN_GROUP_TRANSFER_ROLE &&
    operator.id !== group.owner.id && (owner === undefined || owner.userRole < operator.role) &&
    candidates.length > 0
  const plans = props.plans ?? PLANS
  const writable = props.demoAdmin === false
  const mayActOnReferrals = writable && props.billingOn && operator.role >= UserRole.OPERATOR &&
    group.owner.id !== operator.id && !detail.members.some((member) => member.id === operator.id)
  const gifts = giftActions(detail, operator, writable ? props.gift : undefined, plans)
  const menu = (canTransfer || gifts.give || gifts.end) && (
    <>
      {gifts.give && (
        <DropdownItem
          dataE2E="admin-group-gift-open"
          onClick={() => props.onOpenDialog({ kind: `gift` })}
        >
          {t.t(`AdminGroupGift.give`)}
        </DropdownItem>
      )}
      {gifts.end && (
        <DropdownItem
          dataE2E="admin-group-end-gift-open"
          onClick={() => props.onOpenDialog({ kind: `endGift` })}
        >
          {t.t(`AdminGroupGift.end`)}
        </DropdownItem>
      )}
      {canTransfer && (
        <DropdownItem
          dataE2E="admin-group-transfer-open"
          onClick={() => props.onOpenDialog({ kind: `transfer` })}
        >
          {t.t(`AdminGroup.transfer`)}
        </DropdownItem>
      )}
    </>
  )
  // A bought plan wins over a gift. A retired plan can still have a gift record but no longer
  // grants access.
  const gifted = paidPlans(plans).find((plan) => plan.id === props.gift?.planId)?.id
  const planId = (group.planOwned ? undefined : gifted) ?? group.planId
  const pending = detail.invitations.filter((invitation) => invitation.state === `pending`)

  const tabs = [
    {
      id: `members`,
      label: <TabLabel text={t.t(`AdminGroup.members`)} count={detail.members.length} />,
      content: <Members {...props} detail={detail} deleted={deleted} />,
    },
    {
      id: `invitations`,
      label: <TabLabel text={t.t(`AdminGroup.invitations`)} count={pending.length} />,
      content: <Invitations {...props} detail={detail} deleted={deleted} />,
    },
    ...(props.attachments === false || props.filesOn === false ? [] : [{
      id: `files`,
      label: <TabLabel text={t.t(`AdminGroup.files`)} count={counts.files} />,
      content: <Files {...props} detail={detail} deleted={deleted} />,
    }]),
    {
      id: `activity`,
      label: t.t(`AdminGroup.activity`),
      content: (
        <Stack>
          <Exports exports={detail.exports} more={detail.exportsMore} />
          <Activity events={detail.activity} />
        </Stack>
      ),
    },
  ]
  const active = tabs.some((tab) => tab.id === props.tab) ? props.tab : `members`

  return (
    <Stack>
      <PageHeader
        title={group.name}
        subtitle={t.t(`AdminGroup.ownedBy`, {
          owner: isolate(adminGroupPersonName(t, group.owner)),
        })}
        mark={<GroupMark color={group.color} emoji={group.emoji} />}
        back={back}
        navigate={navigate}
        menu={menu || undefined}
        menuDataE2E="admin-group-menu"
        titleDataE2E="admin-group-title"
      />
      <div
        class="flex flex-col gap-4 rounded-xl border border-subtle bg-surface p-4"
        data-e2e="admin-group-card"
      >
        <div class="flex flex-wrap items-center gap-2">
          <span data-e2e="admin-group-status">
            {deleted
              ? <Badge text={t.t(`AdminGroup.inTrash`)} tone="danger" />
              : <Badge text={t.t(`AdminGroup.active`)} tone="success" />}
          </span>
          <Badge
            text={t.t(`AdminGroup.planBadge`, { plan: planLabel(t, planId, plans) })}
            tone={planId === `free` ? `neutral` : `primary`}
            variant="outline"
          />
          {group.planOwned && (
            <span data-e2e="admin-group-owned">
              <Badge text={t.t(`AdminGroup.owned`)} tone="neutral" variant="outline" />
            </span>
          )}
          {detail.billing && (
            <Badge
              text={t.t(`AdminGroup.subscription`, {
                status: t.t(BILLING_STATUS[detail.billing.status] ?? `AdminGroup.statusUnknown`),
              })}
              tone={detail.billing.status === BillingStatus.PastDue ? `warning` : `neutral`}
              variant="outline"
            />
          )}
        </div>
        {/* The counts are facts like the dates: no card inside the header card. */}
        <div class="-my-3" data-e2e="admin-group-counts">
          <FactList
            facts={[
              {
                label: t.t(`AdminGroup.members`),
                value: format.number(detail.members.length),
              },
              ...(props.notes !== false
                ? [{
                  label: t.t(`AdminGroup.notes`),
                  value: (
                    <>
                      {format.number(counts.notes)}
                      <span class="font-normal text-muted">
                        {` · `}
                        {t.t(`AdminGroup.notesInTrash`, { count: counts.deletedNotes })}
                      </span>
                    </>
                  ),
                }]
                : []),
              { label: t.t(`AdminGroup.tags`), value: format.number(counts.tags) },
              {
                label: t.t(`AdminGroup.openInvitations`),
                value: format.number(counts.pendingInvitations),
              },
              ...(props.attachments !== false
                ? [{
                  label: t.t(`AdminGroup.files`),
                  value: (
                    <>
                      {format.number(counts.files)}
                      <span class="font-normal text-muted">
                        {` · ${formatBytes(counts.fileBytes, format.locale)}`}
                      </span>
                    </>
                  ),
                }]
                : []),
              {
                label: t.t(`AdminGroup.owner`),
                value: (
                  <Link
                    href={ADMIN_PATHS.user(group.owner.id)}
                    navigate={navigate}
                    class="pc-link"
                    translate={false}
                    data-e2e="admin-group-owner"
                  >
                    {adminGroupPersonName(t, group.owner)}
                  </Link>
                ),
              },
              { label: t.t(`AdminGroup.created`), value: <When at={group.createdAt} /> },
              {
                label: t.t(`AdminGroup.timeZone`),
                value: (
                  <bdi data-e2e="admin-group-time-zone">
                    {zoneLabel(group.timeZone, new Date())}
                  </bdi>
                ),
              },
              ...(detail.imported
                ? [{
                  label: t.t(`AdminGroup.imported`),
                  value: (
                    <span data-e2e="admin-group-imported">
                      {detail.imported.by
                        ? (
                          <Rich
                            parts={t.parts(`AdminGroup.importedBy`, {
                              name: adminGroupPersonName(t, detail.imported.by),
                            })}
                            tags={{
                              when: () => <When at={detail.imported!.at} />,
                              person: (name: string) => (
                                <Link
                                  href={ADMIN_PATHS.user(detail.imported!.by!.id)}
                                  navigate={navigate}
                                  class="pc-link font-normal"
                                  translate={false}
                                >
                                  {name}
                                </Link>
                              ),
                            }}
                          />
                        )
                        : <When at={detail.imported.at} />}
                    </span>
                  ),
                }]
                : []),
              {
                label: t.t(`AdminGroup.lastActivity`),
                value: group.lastActivityAt
                  ? <When at={group.lastActivityAt} />
                  : t.t(`AdminGroup.none`),
              },
              ...(hidePeriod ? [] : [{
                label: billing?.cancelAtPeriodEnd
                  // Beside a bought plan the group's plan goes on; only the subscription ends.
                  ? t.t(group.planOwned ? `AdminGroup.subscriptionEnds` : `AdminGroup.ends`)
                  : t.t(`AdminGroup.renews`),
                value: billing?.currentPeriodEnd
                  ? format.date(billing.currentPeriodEnd)
                  : t.t(`AdminGroup.noSubscription`),
              }]),
              ...(detail.billing
                ? [{
                  // The same subscription the owner sees on the group's Billing tab.
                  label: t.t(`AdminGroup.billing`),
                  value: (
                    <Link
                      href={ADMIN_BILLING_PATHS.customer(group.id)}
                      navigate={navigate}
                      class="pc-link"
                      data-e2e="admin-group-billing"
                    >
                      {t.t(`AdminGroup.openCustomer`)}
                    </Link>
                  ),
                }]
                : []),
            ]}
          />
        </div>
        {props.gift && <GiftFacts gift={props.gift} plans={plans} />}
        {deleted && (
          <Notice tone="danger" data-e2e="admin-group-deleted-notice">
            <Rich
              parts={t.parts(`AdminGroup.deletedNotice`)}
              tags={{ when: () => <When at={group.deletedAt!} /> }}
            />
          </Notice>
        )}
      </div>

      {props.overview}

      {detail.purchases && <AdminPurchasesSection purchases={detail.purchases} />}
      {detail.referrals && (
        <AdminReferralsSection
          referrals={detail.referrals}
          navigate={navigate}
          actions={mayActOnReferrals
            ? {
              dialog: props.dialog?.kind === `referral` ? props.dialog : null,
              error: props.actionError,
              pending: props.pending,
              onOpen: props.onOpenDialog,
              onAction: props.onAction,
              onClose: props.onCloseDialog,
            }
            : undefined}
        />
      )}

      {/* One row that scrolls sideways on a phone; the arrow keys still move between tabs. */}
      <Tabs
        tabs={tabs}
        active={active}
        onChange={props.onTab}
        lazy
        label={t.t(`AdminGroup.about`)}
        {...SCROLLING_TABS}
        panelClass="pt-4"
        tabDataE2E="admin-group-tab"
      />

      {writable && (props.dialog?.kind === `gift` || props.dialog?.kind === `endGift`) && (
        <GiftDialog
          dialog={props.dialog}
          group={group.name}
          gift={props.gift}
          plans={plans}
          actionError={props.actionError}
          pending={props.pending}
          onAction={props.onAction}
          onClose={props.onCloseDialog}
        />
      )}
      {props.dialog && props.dialog.kind !== `gift` && props.dialog.kind !== `endGift` &&
        props.dialog.kind !== `referral` && (
        <ActionDialog
          {...props}
          dialog={props.dialog}
          detail={detail}
          candidates={candidates}
        />
      )}
    </Stack>
  )
}

/** A tab's name with how many rows it holds. */
function TabLabel({ text, count }: { text: string; count: number }): JSX.Element {
  return (
    <span class="inline-flex items-center gap-2">
      {text}
      <span class="rounded-full bg-canvas px-2 text-xs text-muted">{count}</span>
    </span>
  )
}

/** Each dialog's copy, in the operator's language: its title, what it does, and its button. */
function dialogCopy(
  t: Translator<string>,
  dialog: GroupDialog,
  detail: AdminGroupDetail,
  files: AdminGroupFiles | null,
): { title: ComponentChildren; text: ComponentChildren; submit: string; busy: string } {
  const group = detail.group.name
  const sentence = (key: string, values: Record<string, string> = {}) => (
    <Rich parts={t.parts(key, { group, ...values })} tags={{ group: isolated, name: isolated }} />
  )
  switch (dialog.kind) {
    case `remove`: {
      const member = detail.members.find((row) => row.id === dialog.userId)
      const name = member ? adminGroupPersonName(t, member) : null
      return {
        title: name === null
          ? t.t(`AdminGroup.removeTitleUnknown`)
          : <Isolated message={(name) => t.t(`AdminGroup.removeTitle`, { name })} value={name} />,
        text: name === null
          ? sentence(`AdminGroup.removeTextUnknown`)
          : sentence(`AdminGroup.removeText`, { name }),
        submit: t.t(`AdminGroup.removeSubmit`),
        busy: t.t(`AdminGroup.removing`),
      }
    }
    case `revoke`:
      return {
        title: t.t(`AdminGroup.revokeTitle`),
        text: sentence(`AdminGroup.revokeText`),
        submit: t.t(`AdminGroup.revokeSubmit`),
        busy: t.t(`AdminGroup.revoking`),
      }
    case `removeFile`: {
      const file = files?.files.find((row) => row.id === dialog.fileId)
      return {
        title: file
          ? (
            <Isolated
              message={(name) => t.t(`AdminGroup.removeFileTitle`, { name })}
              value={clipped(file.name)}
            />
          )
          : t.t(`AdminGroup.removeFileTitleUnknown`),
        text: sentence(`AdminGroup.removeFileText`),
        submit: t.t(`AdminGroup.removeFile`),
        busy: t.t(`AdminGroup.removing`),
      }
    }
    case `transfer`:
      return {
        title: (
          <Isolated message={(group) => t.t(`AdminGroup.transferTitle`, { group })} value={group} />
        ),
        text: sentence(`AdminGroup.transferText`, {
          name: adminGroupPersonName(t, detail.group.owner),
        }),
        submit: t.t(`AdminGroup.transferSubmit`),
        busy: t.t(`AdminGroup.transferring`),
      }
  }
}

/** The dialog of one action: what it does, the choice a transfer needs, and its button. */
function ActionDialog(
  { dialog, detail, files, candidates, actionError, pending, onAction, onCloseDialog }:
    & AdminGroupScreenProps
    & { dialog: GroupDialog; detail: AdminGroupDetail; candidates: AdminGroupMember[] },
): JSX.Element {
  const t = useAdminText()
  const copy = dialogCopy(t, dialog, detail, files)
  return (
    <Modal
      open
      onClose={onCloseDialog}
      title={copy.title}
      cancelLabel={t.t(`AdminGroup.close`)}
      tone="danger"
      dataE2E="admin-group-dialog"
    >
      <ScreenForm
        pending={pending}
        onSubmit={(data) => {
          if (dialog.kind === `transfer`) {
            const userId = Number(data.get(`userId`))
            if (Number.isInteger(userId) && userId > 0) onAction({ kind: `transfer`, userId })
            return
          }
          onAction(dialog)
        }}
      >
        <Stack>
          <p class="text-sm text-muted">{copy.text}</p>
          {dialog.kind === `transfer` && (
            <RadioGroup
              legend={t.t(`AdminGroup.newOwner`)}
              name="userId"
              required
              data-e2e="admin-group-transfer-choice"
              options={candidates.map((member) => ({
                value: member.id,
                label: t.t(`AdminGroup.candidate`, {
                  name: adminGroupPersonName(t, member),
                  role: groupRoleLabel(t, member.role),
                }),
              }))}
            />
          )}
          <ErrorState message={actionError} dataE2E="admin-group-dialog-error" />
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onCloseDialog}>
              {t.t(`AdminGroup.cancel`)}
            </Button>
            <Button
              type="submit"
              variant="danger"
              data-e2e="admin-group-action-submit"
              busy={pending}
              busyLabel={copy.busy}
            >
              {copy.submit}
            </Button>
          </DialogActions>
        </Stack>
      </ScreenForm>
    </Modal>
  )
}
