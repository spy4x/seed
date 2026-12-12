import { signal } from "@preact/signals"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import type { AdminFeedbackItem, AdminFeedbackListResponse, FeedbackStatus } from "@domain/feedback"
import { type AdminFetch, post } from "../../state.ts"
import { adminText } from "../../i18n.ts"

/** Which list the page shows: the status and the page number, as the address carries them. */
export interface FeedbackView {
  status: FeedbackStatus
  page: number
}

/**
 * The feedback module's state: one page of one status, and the item being marked. Every call
 * goes through the app's `request`, which signs the app out on a 401. After a mark, the page is
 * read again, so the marked item leaves it; a refusal shows above the list.
 */
export function createFeedbackState(request: AdminFetch, toasts: ToastStore) {
  const list = signal<AdminFeedbackListResponse | null>(null)
  const error = signal<string | null>(null)
  const marking = signal<string | null>(null)
  let shown: FeedbackView = { status: `new`, page: 1 }

  const state = {
    list,
    error,
    marking,

    /** Reads `view`; a list of another view is dropped first, so it never shows under its tab. */
    async load(view: FeedbackView = shown): Promise<void> {
      if (view.status !== shown.status || view.page !== shown.page) list.value = null
      shown = view
      const result = await request<AdminFeedbackListResponse>(
        `/api/admin/feedback?status=${view.status}&page=${view.page}`,
      )
      // An answer for a view left meanwhile is not shown.
      if (view !== shown) return
      // A page past the last, such as after marking the last item of one, shows the last page.
      if (result.ok && result.data.items.length === 0 && result.data.total > 0) {
        const last = Math.ceil(result.data.total / result.data.pageSize)
        return await state.load({ status: view.status, page: last })
      }
      if (result.ok) {
        list.value = result.data
        error.value = null
      } else error.value = result.error.message
    },

    /** Marks `item` done, or new again; answers whether it went through. */
    async mark(item: AdminFeedbackItem, done: boolean): Promise<boolean> {
      if (marking.value !== null) return false
      marking.value = item.id
      const result = await request(
        `/api/admin/feedback/${item.id}/${done ? `done` : `new`}`,
        post({}),
      )
      if (result.ok) {
        toasts.success({
          body: adminText().t(done ? `AdminFeedback.markedDone` : `AdminFeedback.markedNew`),
          dataE2E: `admin-feedback-toast`,
        })
      }
      await state.load()
      if (!result.ok) error.value = result.error.message
      marking.value = null
      return result.ok
    },
  }
  return state
}

export type FeedbackState = ReturnType<typeof createFeedbackState>
