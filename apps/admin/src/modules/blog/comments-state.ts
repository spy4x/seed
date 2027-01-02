import { signal } from "@preact/signals"
import { createReadGuard } from "@spy4x/preact-signals/guarded-read"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import type { AdminBlogComment, BlogCommentStatus } from "@domain/blog"
import { type AdminFetch, post } from "../../state.ts"
import { adminText } from "../../i18n.ts"

const API = `/api/admin/blog/comments`

interface CommentsPage {
  comments: AdminBlogComment[]
  next: string | null
}

/**
 * The comments queue's state: the comments of one status, page by page, and the moves out of it.
 * Every call goes through the app's `request`. A comment that moved leaves the list, since it no
 * longer has the status shown; a refusal keeps the row and shows the API's message.
 */
export function createBlogCommentsState(request: AdminFetch, toasts: ToastStore) {
  const status = signal<BlogCommentStatus>(`pending`)
  const comments = signal<AdminBlogComment[] | null>(null)
  const error = signal<string | null>(null)
  // The cursor of the following page, or `null` when every comment is listed.
  const next = signal<string | null>(null)
  const loadingMore = signal(false)
  // The ids of the comments being moved, so a second click on one is refused.
  const busy = signal<readonly string[]>([])
  // Drops answers from older reads, so they never replace a newer one's list.
  const readGuard = createReadGuard()

  const state = {
    status,
    comments,
    error,
    next,
    loadingMore,
    busy,

    /** Reads the first page of `shown`, which becomes the status shown. */
    async load(shown: BlogCommentStatus): Promise<void> {
      const isCurrent = readGuard.start()
      status.value = shown
      comments.value = null
      error.value = null
      next.value = null
      loadingMore.value = false
      const result = await request<CommentsPage>(`${API}?status=${shown}`)
      if (!isCurrent()) return
      if (!result.ok) {
        error.value = result.error.message
        return
      }
      comments.value = result.data.comments
      next.value = result.data.next
    },

    /** Appends the following page. A failure keeps the list, so the operator can press again. */
    async more(): Promise<void> {
      const cursor = next.value
      if (!cursor || loadingMore.value) return
      const isCurrent = readGuard.start()
      loadingMore.value = true
      const result = await request<CommentsPage>(
        `${API}?status=${status.value}&cursor=${encodeURIComponent(cursor)}`,
      )
      if (!isCurrent()) return
      loadingMore.value = false
      if (!result.ok) {
        toasts.error({ body: result.error.message, dataE2E: `blog-comments-toast` })
        return
      }
      // The list as it is now: a comment may have been moved while the page loaded.
      comments.value = [...comments.value ?? [], ...result.data.comments]
      next.value = result.data.next
    },

    approve: (id: string): Promise<void> => state.move(id, `approve`),

    remove: (id: string): Promise<void> => state.move(id, `remove`),

    /** Moves one comment. When it is gone (404), the list is read again to drop it. */
    async move(id: string, action: `approve` | `remove`): Promise<void> {
      if (busy.value.includes(id)) return
      const from = status.value
      busy.value = [...busy.value, id]
      const result = await request(`${API}/${id}/${action}`, post())
      // A filter chosen meanwhile has its own list, read after the move or not.
      if (result.ok && status.value === from) {
        comments.value = comments.value?.filter((comment) => comment.id !== id) ?? null
      }
      busy.value = busy.value.filter((one) => one !== id)
      if (!result.ok) {
        toasts.error({ body: result.error.message, dataE2E: `blog-comments-toast` })
        if (result.status === 404 && status.value === from) await state.load(from)
        return
      }
      toasts.success({
        body: adminText().t(
          action === `approve` ? `AdminBlogComments.doneApproved` : `AdminBlogComments.doneRemoved`,
        ),
        dataE2E: `blog-comments-toast`,
      })
      // The page must not say that none are left while a following page has some.
      if (status.value === from && comments.value?.length === 0 && next.value) {
        await state.load(from)
      }
    },
  }
  return state
}

export type BlogCommentsState = ReturnType<typeof createBlogCommentsState>
