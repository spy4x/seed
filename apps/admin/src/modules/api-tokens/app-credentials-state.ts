import { signal } from "@preact/signals"
import { createReadGuard } from "@spy4x/preact-signals/guarded-read"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import type { AdminAppCredentials, AdminAppCredentialsListResponse } from "@domain/api-tokens"
import type { AdminAppCredentialsConfirmState } from "@ui/admin/app-credentials.tsx"
import { type AdminFetch, attempt, post } from "../../state.ts"
import { adminText } from "../../i18n.ts"

const PATH = `/api/admin/app-credentials`

export interface AdminAppCredentialsListState {
  /** The page the list shows, or is loading; `null` before the first read. */
  page: number | null
  list: AdminAppCredentialsListResponse | null
  /**
   * The last page that has rows, when the page asked for is past it (its last row was just deleted,
   * or the address was typed by hand): the view goes there, and what is on screen stays until then.
   */
  lastPage: number | null
  pending: boolean
  error: string | null
}

const NO_CONFIRM: AdminAppCredentialsConfirmState = { target: null, error: null, pending: false }

/** The state of the operator's app credentials page: the page of the list and the delete dialog. */
export function createAdminAppCredentialsState(request: AdminFetch, toasts: ToastStore) {
  const list = signal<AdminAppCredentialsListState>({
    page: null,
    list: null,
    lastPage: null,
    pending: false,
    error: null,
  })
  const confirm = signal<AdminAppCredentialsConfirmState>(NO_CONFIRM)
  const listGuard = createReadGuard()

  const state = {
    list,
    confirm,

    async load(page: number): Promise<void> {
      const isCurrent = listGuard.start()
      list.value = { ...list.value, page, lastPage: null, pending: true, error: null }
      const result = await attempt(() =>
        request<AdminAppCredentialsListResponse>(page > 1 ? `${PATH}?page=${page}` : PATH)
      )
      // An answer from a superseded read is dropped.
      if (!isCurrent()) return
      if (!result.ok) {
        list.value = { ...list.value, pending: false, error: result.error.message }
        return
      }
      const { credentials, total, pageSize } = result.data
      list.value = credentials.length === 0 && total > 0
        ? { ...list.value, lastPage: Math.ceil(total / pageSize) }
        : { page, list: result.data, lastPage: null, pending: false, error: null }
    },

    ask(target: AdminAppCredentials): void {
      confirm.value = { target, error: null, pending: false }
    },

    closeConfirm(): void {
      if (confirm.value.pending) return
      confirm.value = NO_CONFIRM
    },

    /**
     * Deletes the confirmed credentials. On success the dialog closes, a toast names them and the
     * page is read again. When someone deleted them first (404), the dialog says so and the page is
     * read again behind it.
     */
    async confirmDelete(): Promise<void> {
      const { target, pending } = confirm.value
      if (!target || pending) return
      confirm.value = { target, error: null, pending: true }
      const result = await attempt(() =>
        request<{ ok: true }>(`${PATH}/${target.id}/delete`, post())
      )
      if (result.ok) {
        confirm.value = NO_CONFIRM
        toasts.success({
          body: adminText().t(`AdminAppCredentials.deleted`, { name: target.name }),
          dataE2E: `admin-app-credentials-toast`,
        })
      } else {
        confirm.value = { target, error: result.error.message, pending: false }
        if (result.error.status !== 404) return
      }
      if (list.value.page !== null) await state.load(list.value.page)
    },
  }
  return state
}

export type AdminAppCredentialsState = ReturnType<typeof createAdminAppCredentialsState>
