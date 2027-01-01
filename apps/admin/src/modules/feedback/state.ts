import { signal } from "@preact/signals"
import { createReadGuard } from "@spy4x/preact-signals/guarded-read"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import type { AdminFeedbackItem, AdminFeedbackListResponse, FeedbackFilter } from "@domain/feedback"
import type { FeedbackReplyErrors } from "@ui/admin/feedback-reply-dialog.tsx"
import { fieldText } from "@ui/shell/message.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { type AdminFetch, post } from "../../state.ts"
import { adminText } from "../../i18n.ts"

/** Which list the page shows: the status and the page number, as the address carries them. */
export interface FeedbackView {
  status: FeedbackFilter
  page: number
}

const NO_ERRORS: FeedbackReplyErrors = {}

/**
 * The feedback module's state: one page of one status, the item being marked, and the reply being
 * written. Every call
 * goes through the app's `request`, which signs the app out on a 401. After a mark, the page is
 * read again, so the marked item leaves it; a refusal shows above the list.
 *
 * Each item keeps its unsent reply while the dialog is closed. A send that failed keeps its id for
 * the same text, so a retry of a reply that was stored after all mails nothing twice.
 */
export function createFeedbackState(request: AdminFetch, toasts: ToastStore) {
  const list = signal<AdminFeedbackListResponse | null>(null)
  const error = signal<string | null>(null)
  const marking = signal<string | null>(null)
  const previewing = signal<AdminFeedbackItem | null>(null)
  const saving = signal(false)
  const approvalError = signal<string | null>(null)
  const readGuard = createReadGuard()
  const replying = signal<AdminFeedbackItem | null>(null)
  const drafts = signal<Record<string, string>>({})
  const sending = signal(false)
  const replyErrors = signal<FeedbackReplyErrors>(NO_ERRORS)
  const attempts = new Map<string, { message: string; id: string }>()
  let shown: FeedbackView = { status: `new`, page: 1 }

  const state = {
    list,
    error,
    marking,
    previewing,
    saving,
    approvalError,
    /** The item whose reply dialog is open, or `null`. */
    replying,
    /** The unsent replies by item id. */
    drafts,
    sending,
    replyErrors,

    /** Reads `view`; a list of another view is dropped first, so it never shows under its tab. */
    async load(view: FeedbackView = shown): Promise<void> {
      const isCurrent = readGuard.start()
      if (view.status !== shown.status || view.page !== shown.page) {
        list.value = null
        error.value = null
        state.preview(null)
      }
      shown = view
      const result = await request<AdminFeedbackListResponse>(
        `/api/admin/feedback?status=${view.status}&page=${view.page}`,
      )
      // An answer for a view left meanwhile is not shown.
      if (!isCurrent()) return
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

    preview(item: AdminFeedbackItem | null): void {
      previewing.value = item?.mayQuote ? item : null
      approvalError.value = null
    },

    /** Commit only the decision shown in the preview, then reconcile the current page. */
    async changeApproval(demo: boolean | undefined): Promise<void> {
      const item = previewing.value
      if (!item || saving.value || demo !== false) return
      const withdraw = item.testimonialApproved
      const view = shown
      saving.value = true
      approvalError.value = null
      const result = await request(
        `/api/admin/feedback/${item.id}/${withdraw ? `withdraw` : `approve`}`,
        post({}),
      )
      if (!result.ok) {
        const message = adminText().t(
          withdraw ? `AdminFeedback.withdrawError` : `AdminFeedback.approveError`,
        )
        if (previewing.value === item) approvalError.value = message
        else if (shown === view) error.value = message
      } else {
        toasts.success({
          body: adminText().t(withdraw ? `AdminFeedback.withdrawn` : `AdminFeedback.approvedToast`),
          dataE2E: `admin-feedback-toast`,
        })
        await state.load()
        if (error.value) list.value = null
        if (previewing.value === item) state.preview(null)
      }
      saving.value = false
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

    /** Opens the reply dialog on `item` with what was left in it, or closes it with `null`. */
    showReply(item: AdminFeedbackItem | null): void {
      replyErrors.value = NO_ERRORS
      replying.value = item
    },

    writeReply(message: string): void {
      if (replying.value) drafts.value = { ...drafts.value, [replying.value.id]: message }
    },

    /**
     * Sends the open item's reply; answers whether it went through. The dialog then closes and the
     * page is read again, so the item shows the reply. A refusal keeps the text and says why in the
     * dialog, or above the list when the dialog was closed meanwhile. An empty reply is refused here,
     * with no call. A second call while one runs does nothing.
     */
    async sendReply(): Promise<boolean> {
      const item = replying.value
      if (!item || sending.value) return false
      const message = drafts.value[item.id] ?? ``
      if (message.trim() === ``) {
        replyErrors.value = { message: fieldText(adminText(), { code: `required` }) }
        return false
      }
      sending.value = true
      replyErrors.value = NO_ERRORS
      let attempt = attempts.get(item.id)
      if (attempt?.message !== message) attempts.set(item.id, attempt = { message, id: uuidV7() })
      const result = await request(`/api/admin/feedback/${item.id}/reply`, post(attempt))
      sending.value = false
      const open = replying.value?.id === item.id
      if (!result.ok) {
        const field = result.error.fields?.message
        if (!open) error.value = result.error.message
        else if (field) replyErrors.value = { message: fieldText(adminText(), field) }
        else replyErrors.value = { form: result.error.message }
        return false
      }
      attempts.delete(item.id)
      // Text written into a reopened dialog during the send is a new reply, so it stays.
      if (drafts.value[item.id] === message) drafts.value = { ...drafts.value, [item.id]: `` }
      if (open) replying.value = null
      toasts.success({
        body: adminText().t(`AdminFeedback.replyQueued`),
        dataE2E: `admin-feedback-toast`,
      })
      await state.load()
      return true
    },
  }
  return state
}

export type FeedbackState = ReturnType<typeof createFeedbackState>
