import { signal } from "@preact/signals"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import {
  type AdminUserDetail,
  type AdminUserFilter,
  adminUserFilterQuery,
  type AdminUserListResponse,
  type AdminUserRow,
  type DataExportJson,
  UserRole,
} from "@domain/identity"
import type { AdminAction, AdminActionInput } from "@ui/admin/user-screen.tsx"
import { adminUserName } from "@ui/admin/users-screen.tsx"
import { type AdminFetch, attempt, post } from "../../state.ts"
import { adminText } from "../../i18n.ts"
import { openViewTab } from "./view-tab.ts"

/** Each action's path under `/api/admin/users/:id/`; ending one session names it. */
const ACTION_PATHS: Record<AdminAction, (input: AdminActionInput) => string> = {
  block: () => "block",
  unblock: () => "unblock",
  "end-sessions": () => "sessions/end",
  "end-session": (input) => `sessions/${input.sessionId}/end`,
  "change-role": () => "role",
  "password-reset": () => "password-reset",
  "reset-totp": () => "totp/reset",
  "delete-guest": () => "guest/delete",
  "unlink-telegram": () => "telegram/unlink",
  "remove-picture": () => "picture/remove",
  "view-as": () => "view-as",
}

/** The toast after a role change, one sentence per role, so each language words it whole. */
const ROLE_DONE: Record<UserRole, string> = {
  [UserRole.VIEWER]: `AdminUser.doneRoleViewer`,
  [UserRole.OPERATOR]: `AdminUser.doneRoleOperator`,
  [UserRole.SUPERVISOR]: `AdminUser.doneRoleSupervisor`,
  [UserRole.ADMIN]: `AdminUser.doneRoleAdmin`,
}

/** What the toast says after each action went through, as a catalog key. */
const ACTION_DONE: Record<AdminAction, (input: AdminActionInput) => string> = {
  block: () => `AdminUser.doneBlock`,
  unblock: () => `AdminUser.doneUnblock`,
  "end-sessions": () => `AdminUser.doneEndSessions`,
  "end-session": () => `AdminUser.doneEndSession`,
  "change-role": (input) =>
    (input.role === undefined ? undefined : ROLE_DONE[input.role]) ?? `AdminUser.doneRole`,
  "password-reset": () => `AdminUser.donePasswordReset`,
  "reset-totp": () => `AdminUser.doneResetTotp`,
  "delete-guest": () => `AdminUser.doneDeleteGuest`,
  "unlink-telegram": () => `AdminUser.doneUnlinkTelegram`,
  "remove-picture": () => `AdminUser.doneRemovePicture`,
  "view-as": () => `AdminUser.doneViewAs`,
}

export interface UsersListState {
  /** The filter of the page the list shows, or is loading. */
  filter: AdminUserFilter | null
  list: AdminUserListResponse | null
  pending: boolean
  error: string | null
}

export interface UsersPersonState {
  userId: number | null
  detail: AdminUserDetail | null
  error: string | null
}

export interface UsersDialogState {
  action: AdminAction | null
  /** The session an "end-session" dialog ends, or `null`. */
  sessionId: number | null
  /** Why the API refused the action, or `null`. */
  error: string | null
  pending: boolean
}

/** The person's "Data exports" tab: whose it is, what the API answered and why it failed. */
export interface UsersDataExportsState {
  userId: number | null
  exports: DataExportJson[] | null
  error: string | null
}

const NO_DIALOG: UsersDialogState = { action: null, sessionId: null, error: null, pending: false }

/**
 * The users module's state: the list, the open person and the action dialog. Every call goes
 * through the app's `request`, which signs the app out on a 401, so this state never handles one.
 *
 * @param openTab Opens the tab a read-only view of the person goes to. Injected, so the state's
 *   tests need no browser.
 */
export function createUsersState(
  request: AdminFetch,
  toasts: ToastStore,
  openTab: typeof openViewTab = openViewTab,
) {
  const list = signal<UsersListState>({ filter: null, list: null, pending: false, error: null })
  const person = signal<UsersPersonState>({ userId: null, detail: null, error: null })
  const dialog = signal<UsersDialogState>(NO_DIALOG)
  const dataExports = signal<UsersDataExportsState>({ userId: null, exports: null, error: null })

  const state = {
    list,
    person,
    dialog,
    dataExports,

    /** Reads the person's data exports, dropping an answer for a person the page has left. */
    async loadDataExports(userId: number): Promise<void> {
      if (dataExports.value.userId !== userId) {
        dataExports.value = { userId, exports: null, error: null }
      }
      const result = await request<{ exports: DataExportJson[] }>(
        `/api/admin/users/${userId}/data-exports`,
      )
      if (dataExports.value.userId !== userId) return
      dataExports.value = result.ok
        ? { userId, exports: result.data.exports, error: null }
        : { userId, exports: null, error: result.error.message }
    },

    async loadList(filter: AdminUserFilter): Promise<void> {
      list.value = { ...list.value, filter, pending: true, error: null }
      const query = adminUserFilterQuery(filter)
      const result = await request<AdminUserListResponse>(
        `/api/admin/users${query ? `?${query}` : ""}`,
      )
      // An answer for a filter the page has left is dropped.
      if (list.value.filter !== filter) return
      list.value = result.ok
        ? { filter, list: result.data, pending: false, error: null }
        : { ...list.value, pending: false, error: result.error.message }
    },

    async loadPerson(userId: number): Promise<void> {
      if (person.value.userId !== userId) {
        person.value = { userId, detail: null, error: null }
      }
      const result = await request<AdminUserDetail>(`/api/admin/users/${userId}`)
      if (person.value.userId !== userId) return
      person.value = result.ok
        ? { userId, detail: result.data, error: null }
        : { userId, detail: null, error: result.error.message }
    },

    openDialog(action: AdminAction, sessionId?: number): void {
      dialog.value = { action, sessionId: sessionId ?? null, error: null, pending: false }
    },

    closeDialog(): void {
      if (dialog.value.pending) return
      dialog.value = NO_DIALOG
    },

    /**
     * Closes the dialog even while its action is on its way: the page moved to another person or
     * away. The late answer finds its dialog gone and writes no error there.
     */
    leaveDialog(): void {
      dialog.value = NO_DIALOG
    },

    /**
     * Sends the open dialog's action. It asks for no password: the API records the operator in the
     * audit trail. On success the dialog closes, a toast says what happened, and the person is read
     * again, so their sessions, status and activity show the change. A role change sends the role
     * picked in the dialog; ending one session sends the session the dialog was opened for. A
     * deleted guest is not read again: it answers `true`, and the page goes back to the list. If
     * the page moved to another person meanwhile, the toast still shows, but the new page's dialog
     * and person stay as they are, and a deleted guest answers `false`.
     *
     * "view-as" opens its tab before the request, inside the click, or the browser would block it.
     * The link it gets goes to that tab and nowhere else; when the page moved on or the tab is
     * gone, nothing opens.
     */
    async act(picked: AdminActionInput = {}): Promise<boolean> {
      const { action, sessionId, pending } = dialog.value
      const { userId, detail } = person.value
      if (!action || pending || userId === null) return false
      if (action === "end-session" && sessionId === null) return false
      if (action === "change-role" && picked.role === undefined) return false
      const input: AdminActionInput = { ...picked, sessionId: sessionId ?? undefined }
      const tab = action === "view-as" ? openTab() : undefined
      const sent = { action, sessionId, error: null, pending: true }
      dialog.value = sent
      const refuse = (error: string) => {
        tab?.close()
        if (dialog.value === sent) dialog.value = { action, sessionId, error, pending: false }
        return false
      }
      if (tab === null) return refuse(adminText().t(`AdminUser.viewAsPopupBlocked`))
      const result = await attempt(() =>
        request<{ user?: AdminUserRow; url: string }>(
          `/api/admin/users/${userId}/${ACTION_PATHS[action](input)}`,
          post(action === "change-role" ? { role: picked.role } : undefined),
        )
      )
      if (!result.ok) return refuse(result.error.message)
      if (tab && (dialog.value !== sent || !tab.go(result.data.url))) {
        return refuse(adminText().t(`AdminUser.viewAsTabClosed`))
      }
      if (dialog.value === sent) dialog.value = NO_DIALOG
      const user = result.data?.user ?? detail?.user
      const t = adminText()
      const name = user ? adminUserName(user, t) : t.t(`AdminUser.thePerson`)
      toasts.success({
        body: t.t(ACTION_DONE[action](input), { name }),
        dataE2E: "admin-action-toast",
      })
      const here = person.value.userId === userId
      if (action === "delete-guest") return here
      if (here) await state.loadPerson(userId)
      return false
    },
  }
  return state
}

export type UsersState = ReturnType<typeof createUsersState>
