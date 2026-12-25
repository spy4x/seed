import type { ComponentChildren, JSX } from "preact"
import { Isolated } from "@spy4x/preact-ui/bdi"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Modal } from "@spy4x/preact-ui/modal"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { PlanRefusal } from "@domain/billing"
import {
  canDelete,
  canExportGroup,
  canLeave,
  GROUP_RESTORE_DAYS,
  type GroupExportFormat,
  type GroupRole,
} from "@domain/groups"
import type { GroupMemberRow } from "./group-members.tsx"
import { GroupMoveAllForm, type MoveAllResult } from "./group-move-all.tsx"
import { transferCandidates } from "./group-transfer.tsx"
import type { GroupRow } from "./groups-screen.tsx"
import { useAppText } from "../shell/i18n.ts"
import type { Message } from "../shell/message.ts"
import type { MoveTarget } from "../notes/notes-screen.tsx"
import type { Navigate } from "../shell/progressive.tsx"

/** A "More actions" item the command palette reaches too. */
export type GroupAction = "transfer" | "export" | "exportSpreadsheets" | "leave" | "delete"

/** A dialog of the menu that the app may open: see `requestDialog`. */
export type GroupDialog = Exclude<GroupAction, "export" | "exportSpreadsheets">

/** Why a menu item shows but cannot be picked; the menu says so under it, except while exporting. */
export type GroupActionBlock = "subscription" | "lastGroup" | "offline" | "exporting"

/** Which of the header menu's dialogs is open. */
export enum GroupEditorDialog {
  TRANSFER = 1,
  LEAVE = 2,
  DELETE = 3,
  MOVE_ALL = 5,
}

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

/** Builds the three-part header overflow menu, or returns `null` when no item applies. */
export function buildGroupMenu(
  t: Translator<string>,
  options: {
    current: boolean
    onSwitch?: () => void
    actions: Partial<Record<GroupAction, GroupActionBlock | null>>
    canHandOver: boolean
    canMoveAll: boolean
    exporting: GroupExportFormat | null
    onExport?: (format: GroupExportFormat) => void
    onOpenDialog: (dialog: GroupEditorDialog) => void
    onOpenLeave: () => void
    onOpenDelete: () => void
  },
): JSX.Element[] | null {
  const {
    current,
    onSwitch,
    actions,
    canHandOver,
    canMoveAll,
    exporting,
    onExport,
    onOpenDialog,
    onOpenLeave,
    onOpenDelete,
  } = options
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
        onClick={() => onOpenDialog(GroupEditorDialog.TRANSFER)}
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
        onClick={() => onOpenDialog(GroupEditorDialog.MOVE_ALL)}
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
        onClick={onOpenLeave}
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
        onClick={onOpenDelete}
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
  return parts.length > 0
    ? parts.map((part, index) => (
      <>
        {index > 0 && <div role="separator" class="my-1 border-t border-subtle" />}
        {part}
      </>
    ))
    : null
}

/** The dialogs opened from the group header's "More actions" menu or the command palette. */
export function GroupEditorDialogs(props: {
  dialog: GroupEditorDialog | null
  group: GroupRow
  canHandOver: boolean
  canMoveAll: boolean
  canDelete: boolean
  transfer?: (close: () => void) => ComponentChildren
  moveTargets: readonly MoveTarget[]
  movingAll: boolean
  moveAllError: Message | null
  moveAllRefusal: PlanRefusal | null
  moveAllResult: MoveAllResult | null
  onMoveAll?: (toGroupId: string) => void
  onMoveAllTargetChange?: () => void
  onMoveAllClose?: () => void
  leaving: boolean
  freshLeaveError: string | null
  onLeave?: () => void
  deleting: boolean
  freshDeleteError: string | null
  onDelete?: () => void
  onOpenDelete: () => void
  onClose: () => void
  navigate?: Navigate
}): JSX.Element {
  const {
    dialog,
    group,
    canHandOver,
    canMoveAll,
    canDelete: allowDelete,
    transfer,
    moveTargets,
    movingAll,
    moveAllError,
    moveAllRefusal,
    moveAllResult,
    onMoveAll,
    onMoveAllTargetChange,
    onMoveAllClose,
    leaving,
    freshLeaveError,
    onLeave,
    deleting,
    freshDeleteError,
    onDelete,
    onOpenDelete,
    onClose,
    navigate,
  } = props
  const t = useAppText()
  return (
    <>
      {dialog === GroupEditorDialog.TRANSFER && canHandOver && transfer && (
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
          onClose={onClose}
          dataE2E="group-transfer-dialog"
        >
          {transfer(onClose)}
        </Modal>
      )}

      {dialog === GroupEditorDialog.MOVE_ALL && canMoveAll && (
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
          onClose={onClose}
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
            onCancel={onClose}
            onDelete={allowDelete
              ? () => {
                onMoveAllClose?.()
                onOpenDelete()
              }
              : undefined}
          />
        </Modal>
      )}

      {dialog === GroupEditorDialog.LEAVE && (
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
          onCancel={onClose}
        >
          <div class="flex flex-col gap-4">
            <p class="text-sm text-muted" data-e2e="group-leave-confirmation">
              {t.t(`GroupEditor.leaveConfirmation`)}
            </p>
            <ErrorState focusOnAppear message={freshLeaveError} dataE2E="group-leave-error" />
          </div>
        </ConfirmDialog>
      )}

      {dialog === GroupEditorDialog.DELETE && (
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
          onCancel={onClose}
        >
          <div class="flex flex-col gap-4">
            <p class="text-sm text-muted" data-e2e="group-delete-confirmation">
              {t.t(`GroupEditor.deleteConfirmation`, { count: GROUP_RESTORE_DAYS })}
            </p>
            <ErrorState focusOnAppear message={freshDeleteError} dataE2E="group-delete-error" />
          </div>
        </ConfirmDialog>
      )}
    </>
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
