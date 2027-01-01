import { signal } from "@preact/signals"
import { createReadGuard } from "@spy4x/preact-signals/guarded-read"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import type { AdminBlogComment, BlogCommentStatus } from "@domain/blog"
import { type AdminFetch, post } from "../../state.ts"
import { adminText } from "../../i18n.ts"

const API = `/api/admin/blog/comments`

/**
 * The comments queue's state: the comments of one status, and the moves out of it. Every call goes
 * through the app's `request`. A comment that moved leaves the list, since it no longer has the
 * status shown; a refusal keeps the row and shows the API's message.
 */
export function createBlogCommentsState(request: AdminFetch, toasts: ToastStore) {
  const status = signal<BlogCommentStatus>(`pending`)
  const comments = signal<AdminBlogComment[] | null>(null)
  const error = signal<string | null>(null)
  // The ids of the comments being moved, so a second click on one is refused.
  const busy = signal<readonly string[]>([])
  // Drops answers from older reads, so they never replace a newer one's list.
  const readGuard = createReadGuard()

  const state = {
    status,
    comments,
    error,
    busy,

    /** Reads the comments with `next`, which becomes the status shown. */
    async load(next: BlogCommentStatus): Promise<void> {
      const isCurrent = readGuard.start()
      status.value = next
      comments.value = null
      error.value = null
      const result = await request<{ comments: AdminBlogComment[] }>(`${API}?status=${next}`)
      if (!isCurrent()) return
      if (result.ok) comments.value = result.data.comments
      else error.value = result.error.message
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
    },
  }
  return state
}

export type BlogCommentsState = ReturnType<typeof createBlogCommentsState>
