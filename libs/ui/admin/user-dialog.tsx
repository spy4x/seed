import type { JSX } from "preact"
import { useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { Modal } from "@spy4x/preact-ui/modal"
import { Notice } from "@spy4x/preact-ui/notice"
import { RadioChips } from "@spy4x/preact-ui/radio-chips"
import { adminGrantableRoles, type AdminUserDetail, type UserRole } from "@domain/identity"
import { adminUserName, adminUserSubtitle, roleLabel } from "./users-screen.tsx"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"
import { ADMIN_BILLING_PATHS } from "./billing-list.tsx"
import { Rich } from "@spy4x/preact-ui/i18n"
import { useAdminText } from "../shell/i18n.ts"
import { sessionName } from "./user-tabs.tsx"
import type { AdminAction, AdminActionInput, AdminOperator } from "./user-screen.tsx"

/**
 * Each action's dialog, as catalog keys: its title, what it does, and its button. A title may name
 * the person (`{name}`). Every dialog but "change-role" only confirms, so it is a `ConfirmDialog`
 * (ui-layout rule 4) and its title asks a question.
 */
const ACTIONS: Record<AdminAction, { title: string; text: string; submit: string; busy: string }> =
  {
    block: {
      title: `AdminUser.blockTitle`,
      text: `AdminUser.blockText`,
      submit: `AdminUser.block`,
      busy: `AdminUser.blocking`,
    },
    unblock: {
      title: `AdminUser.unblockTitle`,
      text: `AdminUser.unblockText`,
      submit: `AdminUser.unblock`,
      busy: `AdminUser.unblocking`,
    },
    "end-sessions": {
      title: `AdminUser.endSessionsTitle`,
      text: `AdminUser.endSessionsText`,
      submit: `AdminUser.endAllSessions`,
      busy: `AdminUser.ending`,
    },
    "end-session": {
      title: `AdminUser.endSessionTitle`,
      text: `AdminUser.endSessionText`,
      submit: `AdminUser.endSession`,
      busy: `AdminUser.ending`,
    },
    "change-role": {
      title: `AdminUser.changeRoleTitle`,
      text: `AdminUser.changeRoleText`,
      submit: `AdminUser.changeRole`,
      busy: `AdminUser.changing`,
    },
    "password-reset": {
      title: `AdminUser.resetTitle`,
      text: `AdminUser.resetText`,
      submit: `AdminUser.sendLink`,
      busy: `AdminUser.sending`,
    },
    "reset-totp": {
      title: `AdminUser.resetTotpTitle`,
      text: `AdminUser.resetTotpText`,
      submit: `AdminUser.resetTotp`,
      busy: `AdminUser.turningOff`,
    },
    "delete-guest": {
      title: `AdminUser.deleteGuestTitle`,
      text: `AdminUser.deleteGuestText`,
      submit: `AdminUser.deleteGuest`,
      busy: `AdminUser.deleting`,
    },
    "unlink-telegram": {
      title: `AdminUser.unlinkTelegramTitle`,
      text: `AdminUser.unlinkTelegramText`,
      submit: `AdminUser.unlinkTelegram`,
      busy: `AdminUser.unlinking`,
    },
    "remove-picture": {
      title: `AdminUser.removePictureTitle`,
      text: `AdminUser.removePictureText`,
      submit: `AdminUser.removePictureSubmit`,
      busy: `AdminUser.removing`,
    },
    "view-as": {
      title: `AdminUser.viewAsTitle`,
      text: `AdminUser.viewAsText`,
      submit: `AdminUser.viewAsSubmit`,
      busy: `AdminUser.viewAsBusy`,
    },
  }

/** The actions that change nothing the person could lose: their dialog is not red. */
const CALM_ACTIONS: readonly AdminAction[] = ["unblock", "change-role", "password-reset", "view-as"]

/**
 * The dialog of one action: what it does to whom, why the API refused it, and its button. A
 * confirm-only action is a `ConfirmDialog`; changing the role needs a choice, so it is a form.
 */
export function ActionDialog(
  {
    action,
    detail,
    address,
    operator,
    sessionId,
    actionError,
    pending,
    onAction,
    onCloseDialog,
    navigate,
  }: {
    action: AdminAction
    detail: AdminUserDetail
    /** Where a password-reset email goes, or `null` when it cannot. */
    address: string | null
    operator: AdminOperator
    /** The session an "end-session" dialog ends. */
    sessionId: number | null
    actionError: string | null
    pending: boolean
    onAction: (action: AdminAction, input?: AdminActionInput) => void
    onCloseDialog: () => void
    navigate?: Navigate
  },
): JSX.Element {
  const t = useAdminText()
  const copy = ACTIONS[action]
  const calm = CALM_ACTIONS.includes(action)
  const title = t.t(copy.title, { name: adminUserName(detail.user, t) })
  const roles = adminGrantableRoles(operator.role)
  // The person's own role is picked first, so the button changes nothing until another is picked.
  const [role, setRole] = useState<UserRole>(detail.user.role)
  const session = detail.sessions.find((one) => one.id === sessionId)
  // Turning two-factor off says which person of this name it is.
  const person = action === "reset-totp" ? adminUserSubtitle(detail.user) : null

  // A block cancels nothing, and a blocked owner cannot reach the billing portal.
  const billed = action === "block" ? detail.groups.filter((group) => group.billingContinues) : []

  if (action !== "change-role") {
    const input = action === "end-session" && sessionId !== null ? { sessionId } : undefined
    return (
      <ConfirmDialog
        title={title}
        tone={calm ? "default" : "danger"}
        confirmLabel={t.t(copy.submit)}
        busy={pending}
        busyLabel={t.t(copy.busy)}
        onConfirm={() => {
          onAction(action, input)
          // The app closes the dialog once the API answers; a refusal keeps it open with its error.
          return false
        }}
        onCancel={onCloseDialog}
        dataE2E="admin-action-dialog"
        confirmDataE2E="admin-action-submit"
      >
        <Stack>
          <p class="text-sm text-muted">{t.t(copy.text)}</p>
          {person && (
            <p class="text-sm">
              <bdi
                class="font-medium wrap-anywhere"
                translate={false}
                data-e2e="admin-action-person"
              >
                {person}
              </bdi>
            </p>
          )}
          {action === "end-session" && session && (
            <p class="text-sm font-medium" data-e2e="admin-action-session">
              <span translate={session.deviceName ? false : undefined}>
                {sessionName(t, session.deviceName)}
              </span>
              {session.ipHint && (
                <span class="font-normal text-muted">{` · ${session.ipHint}`}</span>
              )}
            </p>
          )}
          {action === "password-reset" && address && (
            <p class="text-sm">
              <Rich
                parts={t.parts(`AdminUser.sentTo`, { address })}
                tags={{
                  address: (text) => (
                    <bdi class="font-medium wrap-anywhere" translate={false}>{text}</bdi>
                  ),
                }}
              />
            </p>
          )}
          <ErrorState message={actionError} />
          {billed.length > 0 && (
            // Not a live region: the alert dialog already reads its whole body.
            <Notice
              tone="warning"
              live={false}
              title={t.t(`AdminUser.blockBillingTitle`)}
              data-e2e="admin-block-billing"
            >
              <p>{t.t(`AdminUser.blockBillingText`)}</p>
              <ul class="mt-1">
                {billed.map((group) => (
                  <li key={group.id}>
                    {/* Not `pc-link`: its muted colour is too dim on the warning in dark mode. */}
                    <Link
                      href={ADMIN_BILLING_PATHS.customer(group.id)}
                      navigate={navigate}
                      class="flex min-h-11 items-center py-1 font-medium text-foreground underline underline-offset-2 wrap-anywhere hover:no-underline sm:min-h-9"
                      translate={false}
                      data-e2e={`admin-block-billing-${group.id}`}
                    >
                      <bdi class="min-w-0">{group.name}</bdi>
                    </Link>
                  </li>
                ))}
              </ul>
            </Notice>
          )}
        </Stack>
      </ConfirmDialog>
    )
  }

  const unchanged = role === detail.user.role
  return (
    <Modal
      open
      onClose={onCloseDialog}
      title={title}
      cancelLabel={t.t(`AdminUser.close`)}
      dataE2E="admin-action-dialog"
    >
      <ScreenForm pending={pending} onSubmit={() => onAction(action, { role })}>
        <Stack>
          <p class="text-sm text-muted">{t.t(copy.text)}</p>
          {/* `RadioChips` takes no attributes of its own, so the hook sits on a wrapper. */}
          <div data-e2e="admin-role-picker">
            <RadioChips
              legend={t.t(`AdminUser.role`)}
              name="role"
              options={roles.map((one) => ({
                value: String(one),
                label: one === detail.user.role
                  ? t.t(`AdminUser.roleNow`, { role: roleLabel(t, one) })
                  : roleLabel(t, one),
              }))}
              value={String(role)}
              onChange={(value) => setRole(Number(value) as UserRole)}
            />
          </div>
          <ErrorState message={actionError} />
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onCloseDialog}>
              {t.t(`AdminUser.cancel`)}
            </Button>
            <Button
              type="submit"
              variant="primary"
              data-e2e="admin-action-submit"
              disabled={unchanged}
              busy={pending}
              busyLabel={t.t(copy.busy)}
            >
              {t.t(copy.submit)}
            </Button>
          </DialogActions>
        </Stack>
      </ScreenForm>
    </Modal>
  )
}
