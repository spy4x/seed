import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { IconLightBulb } from "@spy4x/preact-icons"
import { isolate, Isolated } from "@spy4x/preact-ui/bdi"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { Modal } from "@spy4x/preact-ui/modal"
import { ADMIN_PICTURE_PATH, pictureUrl } from "@domain/identity"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { When } from "@spy4x/preact-ui/format"
import { Link } from "@spy4x/preact-ui/link"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { Pagination } from "@spy4x/preact-ui/pagination"
import { SegmentedControl } from "@spy4x/preact-ui/segmented-control"
import type {
  AdminFeedbackItem,
  AdminFeedbackListResponse,
  AdminFeedbackReply,
  FeedbackFilter,
} from "@domain/feedback"
import {
  AdminFeedbackReplyDialog,
  type AdminFeedbackReplyDialogProps,
} from "./feedback-reply-dialog.tsx"
import { ADMIN_PATHS } from "./frame.tsx"
import { ListCard, ListEmpty } from "../notes/notes-screen.tsx"
import type { Navigate } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"

export interface AdminFeedbackScreenProps {
  status: FeedbackFilter
  preview: AdminFeedbackItem | null
  onPreview: (item: AdminFeedbackItem | null) => void
  onApproval: () => void
  demo: boolean | undefined
  saving: boolean
  approvalError: string | null
  /** The page of items, or `null` while it loads or when it failed. */
  list: AdminFeedbackListResponse | null
  /** Set when the list could not be read or a mark was refused, or `null`. */
  error: string | null
  /** The item being marked, or `null`: its button waits. */
  marking: string | null
  onStatus: (status: FeedbackFilter) => void
  onPage: (page: number) => void
  /** Marks the item done, or new again when `done` is `false`. */
  onMark: (item: AdminFeedbackItem, done: boolean) => void
  onRetry: () => void
  /** Opens the reply dialog on `item`. */
  onReply: (item: AdminFeedbackItem) => void
  /** The reply dialog, closed while its `item` is `null`. */
  reply: AdminFeedbackReplyDialogProps
  navigate?: Navigate
  /** The moment relative times count from; the clock when left out. */
  now?: number
}

/**
 * What people sent with "Send feedback" in the app, newest first: the new items or the ones marked
 * done. Each item shows the message as written, who sent it with a link to their page, the rating,
 * whether it may be quoted, the page it came from and when, then the replies it got. "Reply" opens
 * a dialog that answers by e-mail, on an item whose sender has a proven address. "Mark done" or "Mark as new" moves the
 * item to the other list; focus then goes to the next item's button, else the previous one's, else
 * the count, else the empty state.
 */
export function AdminFeedbackScreen(props: AdminFeedbackScreenProps): JSX.Element {
  const { status, list, navigate, preview, saving } = props
  const t = useAdminText()
  const page = useRef<HTMLDivElement>(null)
  const count = useRef<HTMLHeadingElement>(null)
  const empty = useRef<HTMLDivElement>(null)
  // Where focus goes once the list is read again: the index of the item that left, or the count
  // after a page turn or retry.
  const focusAt = useRef<number | null>(null)
  const approval = useRef<HTMLButtonElement>(null)
  const removed = useRef<number | null>(null)
  function closePreview() {
    removed.current = null
    props.onPreview(null)
  }
  useEffect(() => {
    if (props.approvalError) approval.current?.focus()
    if (preview || saving || removed.current === null) return
    const index = removed.current
    removed.current = null
    if (status !== `approved`) return
    const buttons = page.current?.querySelectorAll<HTMLElement>(`[data-e2e=admin-feedback-preview]`)
    const target = buttons?.[index] ?? buttons?.[index - 1] ?? empty.current
    target?.focus()
  }, [preview, saving, props.approvalError, status])
  useEffect(() => {
    if (focusAt.current === null || props.marking !== null || list === null) return
    const buttons = page.current?.querySelectorAll<HTMLElement>(`[data-e2e=admin-feedback-mark]`)
    const index = focusAt.current
    focusAt.current = null
    const target = buttons?.[index] ?? buttons?.[index - 1] ?? count.current ?? empty.current
    target?.focus()
  }, [list, props.marking])

  const pageCount = list ? Math.ceil(list.total / list.pageSize) : 0
  return (
    <div ref={page} class="flex flex-col gap-8">
      <PageHeader
        title={t.t(`AdminFeedback.title`)}
        subtitle={t.t(`AdminFeedback.subtitle`)}
        titleDataE2E="admin-feedback-title"
      />
      <Stack>
        <SegmentedControl
          options={[
            { value: `new`, label: t.t(`AdminFeedback.new`) },
            { value: `done`, label: t.t(`AdminFeedback.done`) },
            { value: `approved`, label: t.t(`AdminFeedback.approved`) },
          ]}
          value={status}
          onChange={props.onStatus}
          ariaLabel={t.t(`AdminFeedback.show`)}
          class="max-w-full self-start [&>button]:min-w-0 [&>button]:wrap-anywhere [&>button]:whitespace-normal"
        />
        {props.error && (
          <div class="flex flex-col items-center gap-3" data-e2e="admin-feedback-error">
            <ErrorState message={list ? props.error : t.t(`AdminFeedback.listError`)} />
            {!list && (
              <Button
                variant="secondary"
                onClick={() => {
                  focusAt.current = -1
                  props.onRetry()
                }}
              >
                {t.t(`AdminFeedback.retry`)}
              </Button>
            )}
          </div>
        )}
        {list && list.total > 0 && (
          <h2
            ref={count}
            tabIndex={-1}
            class="text-sm text-muted"
            data-e2e="admin-feedback-count"
          >
            {t.t(`AdminFeedback.count`, { count: list.total })}
          </h2>
        )}
        {list === null
          ? !props.error && (
            <div role="status" aria-label={t.t(`AdminFeedback.loading`)}>
              <LoadingSkeleton rows={4} />
            </div>
          )
          : list.items.length === 0
          ? (
            <div ref={empty} tabIndex={-1} data-e2e="admin-feedback-empty">
              <ListEmpty
                icon={<IconLightBulb class="size-8" aria-hidden="true" />}
                title={t.t(
                  status === `approved`
                    ? `AdminFeedback.noneApproved`
                    : status === `new`
                    ? `AdminFeedback.noneNew`
                    : `AdminFeedback.noneDone`,
                )}
              />
            </div>
          )
          : (
            <ListCard dataE2E="admin-feedback-list">
              {list.items.map((item, index) => (
                <FeedbackRow
                  key={item.id}
                  item={item}
                  marking={props.marking}
                  now={props.now}
                  navigate={navigate}
                  showStatus={status === `approved`}
                  onPreview={() => props.onPreview(item)}
                  onReply={() => props.onReply(item)}
                  onMark={() => {
                    focusAt.current = index
                    props.onMark(item, item.doneAt === null)
                  }}
                />
              ))}
            </ListCard>
          )}
        {list && pageCount > 1 && (
          <Pagination
            page={list.page}
            pageCount={pageCount}
            onChange={(next) => {
              focusAt.current = -1
              props.onPage(next)
            }}
            label={t.t(`AdminFeedback.pages`)}
            class="self-center"
          />
        )}
      </Stack>
      <AdminFeedbackReplyDialog {...props.reply} />
      <Modal
        open={!!preview?.mayQuote}
        onClose={closePreview}
        title={t.t(`AdminFeedback.previewTitle`)}
        cancelLabel={t.t(`AdminFeedback.replyCancel`)}
        dataE2E="admin-feedback-testimonial"
        class="mt-16 sm:mt-auto sm:max-w-120"
      >
        {preview?.mayQuote && (
          <Stack>
            <figure class="flex min-w-0 flex-col gap-3" translate={false}>
              <blockquote
                tabIndex={0}
                dir="auto"
                class="max-h-[40dvh] overflow-y-auto border-s-2 border-subtle ps-3 whitespace-pre-wrap wrap-anywhere"
              >
                {preview.message}
              </blockquote>
              {(preview.quotePictureId || preview.quoteName) && (
                <figcaption class="flex items-center gap-3 font-medium wrap-anywhere">
                  {preview.quotePictureId && (
                    <img
                      class="size-10 shrink-0 rounded-full object-cover"
                      alt=""
                      src={pictureUrl(preview.quotePictureId, ADMIN_PICTURE_PATH)}
                    />
                  )}
                  {preview.quoteName && <bdi>{preview.quoteName}</bdi>}
                </figcaption>
              )}
            </figure>
            {props.demo && <p class="text-sm text-muted">{t.t(`AdminFeedback.demo`)}</p>}
            <ErrorState message={props.approvalError ?? undefined} />
            <DialogActions>
              <Button variant="secondary" onClick={closePreview}>
                {t.t(`AdminFeedback.replyCancel`)}
              </Button>
              {props.demo === false && (
                <Button
                  ref={approval}
                  busy={saving}
                  data-e2e="admin-feedback-approval"
                  busyLabel={t.t(
                    preview.testimonialApproved
                      ? `AdminFeedback.withdrawing`
                      : `AdminFeedback.approving`,
                  )}
                  onClick={() => {
                    if (status === `approved` && list) {
                      removed.current = list.items.findIndex((item) => item.id === preview.id)
                    }
                    props.onApproval()
                  }}
                >
                  {t.t(
                    preview.testimonialApproved
                      ? `AdminFeedback.withdraw`
                      : `AdminFeedback.approve`,
                  )}
                </Button>
              )}
            </DialogActions>
          </Stack>
        )}
      </Modal>
    </div>
  )
}

/**
 * One item: the message, then who, the rating, the consent, the page and when, then its replies and
 * its actions.
 */
function FeedbackRow(
  { item, marking, now, navigate, onReply, onMark, showStatus, onPreview }: {
    showStatus: boolean
    onPreview: () => void
    item: AdminFeedbackItem
    marking: string | null
    now?: number
    navigate?: Navigate
    onReply: () => void
    onMark: () => void
  },
): JSX.Element {
  const t = useAdminText()
  const { sender } = item
  const senderName = sender.name || sender.email || t.t(`AdminFeedback.noName`)
  const done = item.doneAt !== null
  return (
    <li class="flex flex-col gap-3 px-4 py-4 sm:px-6" data-e2e="admin-feedback-item">
      <p
        class="whitespace-pre-wrap wrap-anywhere"
        translate={false}
        dir="auto"
        data-e2e="admin-feedback-message"
      >
        {item.message}
      </p>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        <Link
          href={ADMIN_PATHS.user(sender.id)}
          navigate={navigate}
          class="pc-link inline-flex max-w-full items-center font-medium wrap-anywhere max-sm:min-h-11 max-sm:min-w-11"
          translate={false}
          data-e2e="admin-feedback-sender"
        >
          {senderName}
        </Link>
        {sender.name && sender.email && (
          <span class="wrap-anywhere" translate={false}>{sender.email}</span>
        )}
        {item.rating !== null && (
          <span dir="ltr" class="tabular-nums" data-e2e="admin-feedback-rating">
            {t.t(`AdminFeedback.rating`, { rating: item.rating })}
          </span>
        )}
        <code dir="ltr" class="wrap-anywhere" translate={false} data-e2e="admin-feedback-page">
          {item.page}
        </code>
        <When at={item.createdAt} now={now} class="whitespace-nowrap" />
      </div>
      {item.mayQuote && (
        <div
          class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted"
          data-e2e="admin-feedback-quote"
        >
          <Badge text={t.t(`AdminFeedback.mayQuote`)} tone="neutral" variant="outline" />
          {item.testimonialApproved && (
            <Badge text={t.t(`AdminFeedback.approved`)} tone="success" />
          )}
          {showStatus && (
            <Badge text={t.t(done ? `AdminFeedback.done` : `AdminFeedback.new`)} tone="neutral" />
          )}
          <span class="min-w-0 wrap-anywhere">
            {item.quoteName === null ? t.t(`AdminFeedback.noQuoteName`) : (
              <Isolated
                message={(name) =>
                  t.t(`AdminFeedback.quoteName`, { name })}
                value={item.quoteName}
              />
            )}
          </span>
          <span>
            {t.t(item.quotePictureId ? `AdminFeedback.withPicture` : `AdminFeedback.noPicture`)}
          </span>
          <Button
            variant="secondary"
            class="sm:ms-auto"
            onClick={onPreview}
            data-e2e="admin-feedback-preview"
          >
            {t.t(`AdminFeedback.preview`)}
          </Button>
        </div>
      )}
      {item.replies.map((reply) => <ReplyRow key={reply.id} reply={reply} now={now} />)}
      <div class="flex flex-wrap gap-2">
        {item.replyTo !== null && (
          <Button
            variant="secondary"
            aria-label={t.t(`AdminFeedback.replyTo`, { name: isolate(senderName) })}
            onClick={onReply}
            data-e2e="admin-feedback-reply"
          >
            {t.t(`AdminFeedback.reply`)}
          </Button>
        )}
        <Button
          variant="secondary"
          disabled={marking !== null && marking !== item.id}
          busy={marking === item.id}
          onClick={onMark}
          data-e2e="admin-feedback-mark"
        >
          {t.t(done ? `AdminFeedback.markNew` : `AdminFeedback.markDone`)}
        </Button>
      </div>
    </li>
  )
}

/** One reply under its item: the text, then who sent it, when, and whether the mail is out yet. */
function ReplyRow({ reply, now }: { reply: AdminFeedbackReply; now?: number }): JSX.Element {
  const t = useAdminText()
  const { sender } = reply
  return (
    <div
      class="flex flex-col gap-1 border-s-2 border-subtle ps-3"
      data-e2e="admin-feedback-reply-item"
    >
      <p class="whitespace-pre-wrap wrap-anywhere" translate={false} dir="auto">
        {reply.message}
      </p>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        <span class="wrap-anywhere">
          {sender
            ? (
              <Isolated
                message={(name) => t.t(`AdminFeedback.replyFrom`, { name })}
                value={sender.name || sender.email || t.t(`AdminFeedback.noName`)}
              />
            )
            : t.t(`AdminFeedback.replyFromDeleted`)}
        </span>
        <When at={reply.createdAt} now={now} class="whitespace-nowrap" />
        {reply.sentAt === null && (
          <Badge text={t.t(`AdminFeedback.notSent`)} tone="neutral" variant="outline" />
        )}
      </div>
    </div>
  )
}
