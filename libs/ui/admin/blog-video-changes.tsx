import type { JSX } from "preact"
import { IconAlertTriangle, IconCheck } from "@spy4x/preact-icons"
import { Badge, type BadgeTone } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { useFormat } from "@spy4x/preact-ui/format"
import { type PostVideoDetail, PostVideoKind, PostVideoStatus } from "@domain/blog"
import type { AdminBlogVideoAction } from "./blog-video.tsx"
import { useAdminText } from "../shell/i18n.ts"

const STATUS: Record<PostVideoStatus, { key: string; tone: BadgeTone }> = {
  [PostVideoStatus.DRAFT]: { key: `AdminBlogVideo.draft`, tone: `neutral` },
  [PostVideoStatus.APPROVED]: { key: `AdminBlogVideo.approved`, tone: `info` },
  [PostVideoStatus.PUBLISHED]: { key: `AdminBlogVideo.published`, tone: `success` },
}

/**
 * A cut's status and what to do next. A draft whose video has a request open says so: the video's
 * tab offers to cancel it, the Short's leads to that tab.
 */
export function VideoStatus(
  { video, editable, requested, pending, onCancel, onGoToRequest }: {
    video: PostVideoDetail
    /** Whether changes can be made on the video's transcript. */
    editable: boolean
    /** Whether the long video has a request open. */
    requested: boolean
    pending: AdminBlogVideoAction | null
    onCancel: () => void
    onGoToRequest?: () => void
  },
): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  const draft = video.status === PostVideoStatus.DRAFT
  const long = video.kind === PostVideoKind.VIDEO
  const waits = draft && requested
  const status = STATUS[video.status]
  const hint = () => {
    if (waits) {
      return t.t(long ? `AdminBlogVideo.requestedHint` : `AdminBlogVideo.requestedHintShort`)
    }
    if (draft) {
      return t.t(long && editable ? `AdminBlogVideo.draftHintEdit` : `AdminBlogVideo.draftHint`)
    }
    if (!video.approvedByName || !video.approvedAt) return null
    const by = t.t(`AdminBlogVideo.approvedBy`, {
      name: video.approvedByName,
      date: format.dateTime(video.approvedAt),
    })
    return video.status === PostVideoStatus.APPROVED
      ? `${by} ${t.t(`AdminBlogVideo.lockedHint`)}`
      : by
  }
  return (
    <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div
        id="blog-video-status"
        tabIndex={-1}
        data-e2e="admin-blog-video-status"
        class="flex min-w-0 flex-col gap-1 rounded-sm"
      >
        <p class="flex flex-wrap items-center gap-2">
          {waits
            ? (
              <Badge tone="warning" class="gap-1">
                <IconAlertTriangle class="size-3.5" />
                {t.t(`AdminBlogVideo.changesRequested`)}
              </Badge>
            )
            : <Badge text={t.t(status.key)} tone={status.tone} />}
          <span class="text-sm text-muted">
            {t.t(`AdminBlogVideo.cut`, { number: video.cutVersion })}
          </span>
        </p>
        <p class="text-sm text-muted">{hint()}</p>
      </div>
      {waits && (long
        ? (
          <Button
            variant="secondary"
            class="shrink-0"
            busy={pending === `cancelRequest`}
            busyLabel={t.t(`AdminBlogVideo.cancellingRequest`)}
            disabled={pending !== null && pending !== `cancelRequest`}
            onClick={onCancel}
            data-e2e="admin-blog-video-cancel-request"
          >
            {t.t(`AdminBlogVideo.cancelRequest`)}
          </Button>
        )
        : (
          <Button
            variant="secondary"
            class="shrink-0"
            onClick={onGoToRequest}
            data-e2e="admin-blog-video-status-go"
          >
            {t.t(`AdminBlogVideo.goToRequest`)}
          </Button>
        ))}
    </div>
  )
}

/** Why a draft cannot be approved, and the way to what must be settled first. */
export interface ApproveBlock {
  /** A request waits for a new cut, or edits are not requested yet. */
  reason: `waits` | `unrequested`
  go: () => void
}

export function ApproveReason({ reason, go }: ApproveBlock): JSX.Element {
  const t = useAdminText()
  const waits = reason === `waits`
  return (
    <div class="flex flex-wrap items-center gap-x-4 text-sm">
      <p id="blog-video-approve-reason" data-e2e="admin-blog-video-approve-reason">
        {t.t(waits ? `AdminBlogVideo.approveWaits` : `AdminBlogVideo.approveUnrequested`)}
      </p>
      <Button
        type="button"
        variant="ghost"
        class="-ms-3"
        onClick={go}
        data-e2e="admin-blog-video-approve-go"
      >
        <span class="text-link underline">
          {t.t(waits ? `AdminBlogVideo.goToRequest` : `AdminBlogVideo.goToTranscript`)}
        </span>
      </Button>
    </div>
  )
}

/** The review's titles, each a button that fills the title field; the one in it is checked. */
export function VideoTitleOptions(
  { titles, value, onPick }: {
    titles: string[]
    value: string
    onPick: (title: string) => void
  },
): JSX.Element | null {
  const t = useAdminText()
  if (titles.length === 0) return null
  return (
    <div role="group" aria-labelledby="blog-video-title-options" class="flex flex-col gap-1">
      <p id="blog-video-title-options" class="text-sm font-medium">
        {t.t(`AdminBlogVideo.titleOptions`)}
      </p>
      {titles.map((title) => (
        <Button
          key={title}
          type="button"
          variant="ghost"
          class="h-auto min-h-11 w-full justify-between border border-subtle gap-2 text-start font-normal whitespace-normal sm:min-h-9"
          aria-pressed={title === value}
          onClick={() => onPick(title)}
          data-e2e="admin-blog-video-title-option"
        >
          <span class="min-w-0 wrap-anywhere">
            <bdi>{title}</bdi>
          </span>
          {title === value && <IconCheck class="size-4 shrink-0" />}
        </Button>
      ))}
    </div>
  )
}

export type VideoDialog = `discard` | `cancel`

/**
 * Asks before the transcript's edits, or the open request, are lost. It closes on the answer: the
 * button that opened it shows the cancel on its way, and the transcript why one was refused.
 */
export function VideoDialogs(
  { dialog, onClose, onDiscard, onCancelRequest }: {
    dialog: VideoDialog | null
    onClose: () => void
    onDiscard: () => void
    onCancelRequest: () => void
  },
): JSX.Element | null {
  const t = useAdminText()
  if (dialog === null) return null
  const discard = dialog === `discard`
  return (
    <ConfirmDialog
      title={t.t(discard ? `AdminBlogVideo.discardTitle` : `AdminBlogVideo.cancelRequestTitle`)}
      message={t.t(
        discard ? `AdminBlogVideo.discardMessage` : `AdminBlogVideo.cancelRequestMessage`,
      )}
      tone="danger"
      confirmLabel={t.t(
        discard ? `AdminBlogVideo.discardChanges` : `AdminBlogVideo.cancelRequest`,
      )}
      cancelLabel={discard ? undefined : t.t(`AdminBlogVideo.keepRequest`)}
      onConfirm={() => {
        onClose()
        if (discard) onDiscard()
        else onCancelRequest()
      }}
      onCancel={onClose}
      dataE2E="admin-blog-video-changes-dialog"
      confirmDataE2E="admin-blog-video-changes-confirm"
    />
  )
}
