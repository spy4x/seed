import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { IconChatBubble } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { When } from "@spy4x/preact-ui/format"
import { Isolated } from "@spy4x/preact-ui/bdi"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { SegmentedControl } from "@spy4x/preact-ui/segmented-control"
import { type AdminBlogComment, BLOG_COMMENT_STATUSES, type BlogCommentStatus } from "@domain/blog"
import { ADMIN_BLOG_PATHS } from "./blog-list.tsx"
import { ListCard, ListEmpty } from "../notes/notes-screen.tsx"
import type { Navigate } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"

export interface AdminBlogCommentsScreenProps {
  /** The status the list shows. */
  status: BlogCommentStatus
  /** The comments of that status, oldest waiting first, or `null` while they load or failed. */
  comments: readonly AdminBlogComment[] | null
  /** Set when the list could not be read. */
  error: string | null
  /** The ids of the comments being moved; their buttons wait. */
  busy: readonly string[]
  /** Comments of the status are left to read. */
  hasMore: boolean
  /** The following page is loading. */
  loadingMore: boolean
  onMore: () => void
  onStatus: (status: BlogCommentStatus) => void
  onRetry: () => void
  onApprove: (id: string) => void
  onRemove: (id: string) => void
  navigate?: Navigate
}

/** The catalog keys of each status. */
const STATUS_KEYS = {
  pending: `AdminBlogComments.pending`,
  approved: `AdminBlogComments.approved`,
  removed: `AdminBlogComments.removed`,
} as const

const NONE_KEYS = {
  pending: [`AdminBlogComments.nonePending`, `AdminBlogComments.nonePendingHint`],
  approved: [`AdminBlogComments.noneApproved`, `AdminBlogComments.noneApprovedHint`],
  removed: [`AdminBlogComments.noneRemoved`, `AdminBlogComments.noneRemovedHint`],
} as const

/**
 * The blog's comments queue: the comments of one status, each with the post it is under, who wrote
 * it, when, and its text as plain text. A waiting or removed comment can be approved, a waiting or
 * approved one removed, and a removal asks first. When a comment leaves the list, focus goes to
 * the next row's first button, else the filter. When more comments arrive under the list, focus
 * goes to the first new row's first button.
 */
export function AdminBlogCommentsScreen(props: AdminBlogCommentsScreenProps): JSX.Element {
  const { status, comments, busy, navigate } = props
  const t = useAdminText()
  const [removing, setRemoving] = useState<AdminBlogComment | null>(null)
  const [focusOn, setFocusOn] = useState<{ id: string; index: number } | null>(null)
  const page = useRef<HTMLDivElement>(null)
  // The ids listed when "Show more comments" was pressed, until a new one arrives.
  const listed = useRef<Set<string> | null>(null)
  useEffect(() => {
    // No list means it is read again from the start, so nothing in it is "more".
    if (!comments) listed.current = null
    const before = listed.current
    if (!before || !comments) return
    const first = comments.findIndex((comment) => !before.has(comment.id))
    if (first < 0) return
    listed.current = null
    // Only from the button, or from nowhere once the last page took the button away.
    const { activeElement, body } = page.current!.ownerDocument
    const onButton = activeElement?.getAttribute(`data-e2e`) === `admin-blog-comments-more`
    if (activeElement && activeElement !== body && !onButton) return
    page.current?.querySelectorAll(`[data-e2e=admin-blog-comment]`)[first]
      ?.querySelector<HTMLElement>(`button`)?.focus()
  }, [comments])
  useEffect(() => {
    if (!focusOn || !comments || busy.includes(focusOn.id)) return
    // A refused move leaves the row, and focus where the dialog or the button left it.
    if (!comments.some((comment) => comment.id === focusOn.id)) {
      const rows = page.current?.querySelectorAll(`[data-e2e=admin-blog-comment]`)
      const row = rows?.[focusOn.index] ?? rows?.[focusOn.index - 1]
      const target = row?.querySelector<HTMLElement>(`button`) ??
        page.current?.querySelector<HTMLElement>(`[role=radio][tabindex="0"]`)
      target?.focus()
    }
    setFocusOn(null)
  }, [focusOn, comments, busy])

  const act = (comment: AdminBlogComment, run: (id: string) => void) => {
    setFocusOn({ id: comment.id, index: comments?.indexOf(comment) ?? 0 })
    run(comment.id)
  }

  return (
    <div ref={page} class="flex flex-col gap-8">
      <PageHeader
        back={{ href: ADMIN_BLOG_PATHS.list, label: t.t(`AdminBlogComments.back`) }}
        navigate={navigate}
        title={t.t(`AdminBlogComments.title`)}
        subtitle={t.t(`AdminBlogComments.subtitle`)}
        titleDataE2E="admin-blog-comments-title"
      />
      <Stack>
        <div data-e2e="admin-blog-comments-filter">
          <SegmentedControl
            class="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
            ariaLabel={t.t(`AdminBlogComments.show`)}
            value={status}
            onChange={props.onStatus}
            options={BLOG_COMMENT_STATUSES.map((value) => ({
              value,
              label: t.t(STATUS_KEYS[value]),
            }))}
          />
        </div>
        {props.error && (
          <div class="flex flex-col items-center gap-3" data-e2e="admin-blog-comments-error">
            <ErrorState message={t.t(`AdminBlogComments.listError`)} />
            <Button variant="secondary" onClick={props.onRetry}>
              {t.t(`AdminBlogComments.retry`)}
            </Button>
          </div>
        )}
        {comments === null
          ? !props.error && (
            <div role="status" aria-label={t.t(`AdminBlogComments.loading`)}>
              <LoadingSkeleton rows={3} />
            </div>
          )
          : comments.length === 0
          ? (
            <div data-e2e="admin-blog-comments-empty">
              <ListEmpty
                icon={<IconChatBubble class="size-8" aria-hidden="true" />}
                title={t.t(NONE_KEYS[status][0])}
                description={t.t(NONE_KEYS[status][1])}
              />
            </div>
          )
          : (
            <ListCard dataE2E="admin-blog-comment-list">
              {comments.map((comment) => (
                <CommentRow
                  key={comment.id}
                  comment={comment}
                  busy={busy.includes(comment.id)}
                  onApprove={() => act(comment, props.onApprove)}
                  onRemove={() => setRemoving(comment)}
                />
              ))}
            </ListCard>
          )}
        {comments !== null && props.hasMore && (
          <div class="flex justify-center">
            <Button
              variant="secondary"
              data-e2e="admin-blog-comments-more"
              busy={props.loadingMore}
              busyLabel={t.t(`AdminBlogComments.loadingMore`)}
              onClick={() => {
                listed.current = new Set(comments.map((comment) => comment.id))
                props.onMore()
              }}
            >
              {t.t(`AdminBlogComments.more`)}
            </Button>
          </div>
        )}
      </Stack>
      {removing && (
        <ConfirmDialog
          title={t.t(`AdminBlogComments.removeTitle`)}
          message={t.t(`AdminBlogComments.removeText`)}
          confirmLabel={t.t(`AdminBlogComments.removeConfirm`)}
          cancelLabel={t.t(`AdminBlogComments.cancel`)}
          tone="danger"
          dataE2E="admin-blog-comment-remove-dialog"
          confirmDataE2E="admin-blog-comment-remove-confirm"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const comment = removing
            setRemoving(null)
            act(comment, props.onRemove)
          }}
        />
      )}
    </div>
  )
}

/** One comment: its author, post and time above its text, and the moves it can take. */
function CommentRow(
  { comment, busy, onApprove, onRemove }: {
    comment: AdminBlogComment
    busy: boolean
    onApprove: () => void
    onRemove: () => void
  },
): JSX.Element {
  const t = useAdminText()
  const name = comment.authorName ?? comment.authorEmail ?? t.t(`AdminBlogComments.noName`)
  const address = comment.authorName !== null ? comment.authorEmail : null
  return (
    <li class="flex flex-col gap-3 px-4 py-3 sm:px-6" data-e2e="admin-blog-comment">
      <div class="flex min-w-0 flex-col gap-1">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <bdi class="font-medium wrap-anywhere">{name}</bdi>
          {address && <bdi class="text-sm text-muted wrap-anywhere">{address}</bdi>}
          <span class="text-sm text-muted">
            <When at={comment.createdAt} />
          </span>
        </div>
        <p class="text-sm text-muted wrap-anywhere">
          <Isolated
            message={(title) => t.t(`AdminBlogComments.on`, { title })}
            value={comment.postTitle}
          />
        </p>
        <p dir="auto" class="whitespace-pre-line wrap-anywhere" data-e2e="admin-blog-comment-body">
          {comment.body}
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        {comment.status !== `approved` && (
          <Button
            variant="secondary"
            busy={busy}
            onClick={onApprove}
            aria-label={t.t(`AdminBlogComments.approveFor`, { name })}
            data-e2e="admin-blog-comment-approve"
          >
            {t.t(`AdminBlogComments.approve`)}
          </Button>
        )}
        {comment.status !== `removed` && (
          <Button
            variant="outline"
            busy={busy}
            onClick={onRemove}
            aria-label={t.t(`AdminBlogComments.removeFor`, { name })}
            data-e2e="admin-blog-comment-remove"
          >
            {t.t(`AdminBlogComments.remove`)}
          </Button>
        )}
      </div>
    </li>
  )
}
