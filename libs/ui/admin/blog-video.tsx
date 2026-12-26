import type { JSX } from "preact"
import { useEffect, useMemo, useRef, useState } from "preact/hooks"
import { IconPlus, IconTrashBin, IconVideo } from "@spy4x/preact-icons"
import { Badge, type BadgeTone } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { DateTimeField } from "@spy4x/preact-ui/date-time-field"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FactList } from "@spy4x/preact-ui/fact-list"
import { Field } from "@spy4x/preact-ui/field"
import { useFormat } from "@spy4x/preact-ui/format"
import { Input, Textarea } from "@spy4x/preact-ui/input"
import { Section, Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { Tabs } from "@spy4x/preact-ui/tabs"
import {
  BLOG_VIDEO_CHANNEL_KINDS,
  POST_VIDEO_KIND_NAMES,
  POST_VIDEO_MAX_CHAPTERS,
  type PostVideoAsset,
  type PostVideoDetail,
  type PostVideoEdits,
  PostVideoKind,
  type PostVideoSend,
  PostVideoSendStatus,
  PostVideoStatus,
  type PostVideoThumbnailCandidate,
  type PostVideoTranscript,
  videoTranscript,
} from "@domain/blog"
import { AdminBlogVideoAssets } from "./blog-video-assets.tsx"
import {
  type ApproveBlock,
  ApproveReason,
  type VideoDialog,
  VideoDialogs,
  VideoStatus,
  VideoTitleOptions,
} from "./blog-video-changes.tsx"
import { VideoTranscriptEditor } from "./blog-video-editor.tsx"
import { clock, VideoTranscript } from "./blog-video-transcript.tsx"
import { ADMIN_BLOG_PATHS } from "./blog-list.tsx"
import { useAdminText } from "../shell/i18n.ts"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"
import { FORM_WIDTH } from "../notes/tag-editor-screen.tsx"

/** One chapter as typed: its start in whole seconds, kept as text until it is sent. */
export interface AdminBlogVideoChapter {
  start: string
  title: string
}

/** A draft cut's text and publish time, as the form holds them. */
export interface AdminBlogVideoForm {
  title: string
  description: string
  chapters: AdminBlogVideoChapter[]
  /** ISO time, or `null` for none chosen. */
  publishAt: string | null
}

/**
 * Messages by field path (`title`, `description`, `publishAt`, `chapters`, `chapters.1.start`,
 * `chapters.1.title`), and `form` for a refusal tied to no field.
 */
export type AdminBlogVideoErrors = Record<string, string>

/** The action on its way. */
export type AdminBlogVideoAction =
  | `save`
  | `approve`
  | `withdraw`
  | `request`
  | `cancelRequest`
  | PostVideoAsset
  | PostVideoThumbnailCandidate

/** The video page of post `postId`, on `kind`'s tab: the Short's tab is kept in the address. */
export const ADMIN_BLOG_VIDEO_PATH = (postId: string, kind = PostVideoKind.VIDEO): string =>
  `${ADMIN_BLOG_PATHS.post(postId)}/video${
    kind === PostVideoKind.VIDEO ? `` : `?kind=${POST_VIDEO_KIND_NAMES[kind]}`
  }`

export interface AdminBlogVideoScreenProps {
  postId: string
  /** The post's title, or `null` before it is read. */
  postTitle: string | null
  /** The tab on show. */
  kind: PostVideoKind
  onKindChange: (kind: PostVideoKind) => void
  /** The post's cuts, or `null` before the first answer. */
  videos: PostVideoDetail[] | null
  loadError: string | null
  onRetry: () => void
  /** The draft's form of `kind`, or `null` when its cut is not a draft. */
  form: AdminBlogVideoForm | null
  errors: AdminBlogVideoErrors
  pending: AdminBlogVideoAction | null
  /** The server's reason for each asset's last refused upload. */
  assetErrors: Partial<Record<PostVideoAsset, string>>
  onUpload: (asset: PostVideoAsset, file: File) => void
  onChoose: (name: PostVideoThumbnailCandidate) => void
  /** Why the last confirmed withdraw was refused, shown in its dialog. */
  withdrawError: string | null
  onChange: (form: AdminBlogVideoForm) => void
  onSave: () => void
  onApprove: () => void
  onWithdraw: () => void
  onWithdrawClose: () => void
  /** The long video's transcript edits not requested yet, or `null` for none. */
  edits: PostVideoEdits | null
  /** Why the last request for changes, or its cancel, was refused. */
  changesError: string | null
  /** Takes the edits; `null` when the transcript is back at what was last saved. */
  onEdits: (edits: PostVideoEdits | null) => void
  onRequestChanges: () => void
  onCancelRequest: () => void
  /** The address of the cut's file of `kind`, which the player loads. */
  fileUrl: (kind: PostVideoKind) => string
  /** The address of the image of a thumbnail candidate of the post's cut of `kind`. */
  candidateUrl: (kind: PostVideoKind, name: PostVideoThumbnailCandidate) => string
  /** Whether any channel kind takes `kind`'s cut. Defaults to {@link BLOG_VIDEO_CHANNEL_KINDS}. */
  takesVideo?: boolean
  navigate?: Navigate
}

const KINDS = [PostVideoKind.VIDEO, PostVideoKind.SHORT] as const

/** The status block, and the transcript's selected row: where a finished step or a link lands. */
const STATUS = `#blog-video-status`
const SELECTED_ROW = `[data-e2e=admin-blog-video-transcript] [aria-current]`

const SEND_STATUS: Record<PostVideoSendStatus, { key: string; tone: BadgeTone }> = {
  [PostVideoSendStatus.QUEUED]: { key: `AdminBlogVideo.queued`, tone: `neutral` },
  [PostVideoSendStatus.SENT]: { key: `AdminBlogVideo.sent`, tone: `success` },
  [PostVideoSendStatus.WITHDRAWN]: { key: `AdminBlogVideo.withdrawn`, tone: `warning` },
  [PostVideoSendStatus.FAILED]: { key: `AdminBlogVideo.failed`, tone: `danger` },
}

/** The id of the control a field path's message belongs to, in the form's order. */
function fieldIds(form: AdminBlogVideoForm): [string, string][] {
  return [
    [`title`, `blog-video-title`],
    [`description`, `blog-video-description`],
    ...form.chapters.flatMap((_, index): [string, string][] => [
      [`chapters.${index}.start`, `blog-video-chapter-start-${index}`],
      [`chapters.${index}.title`, `blog-video-chapter-title-${index}`],
    ]),
    [`chapters`, `blog-video-chapter-add`],
    [`publishAt`, `blog-video-publish-at`],
  ]
}

/**
 * One post's video and Short: a tab each, kept in the address. A draft cut's title, description,
 * chapters and publish time are edited here, and Approve and schedule, the page's one primary
 * action, approves the cut on screen. An approved cut is read-only; Withdraw, in "More actions"
 * and confirmed, makes it a draft again until a channel sent it. Each channel's send is listed
 * with its status. After an approve focus lands on the new status, after a withdraw on the title.
 * A draft video's transcript takes changes to the cut; while some are requested, or not requested
 * yet, neither the video nor its Short can be approved.
 */
export function AdminBlogVideoScreen(props: AdminBlogVideoScreenProps): JSX.Element {
  const { postId, kind, videos, pending, navigate } = props
  const t = useAdminText()
  const page = useRef<HTMLDivElement>(null)
  const [asking, setAsking] = useState(false)
  const video = videos?.find((one) => one.kind === kind) ?? null
  const approved = video?.status === PostVideoStatus.APPROVED
  const [dialog, setDialog] = useState<VideoDialog | null>(null)
  /** What gets focus once it is on the page: on the other tab, or after a dialog's opener went. */
  const next = useRef<string | null>(null)
  const long = videos?.find((one) => one.kind === PostVideoKind.VIDEO) ?? null
  const transcript = useMemo(() => {
    if (long?.status !== PostVideoStatus.DRAFT) return null
    const made = videoTranscript(long.review, long.changesRequested)
    return made?.rows.length ? made : null
  }, [long])
  const requested = long?.status === PostVideoStatus.DRAFT && long.changesRequested !== null
  const sent = video?.sends.some((send) => send.status === PostVideoSendStatus.SENT) ?? false

  // The dialog goes once the cut is no longer approved: the withdraw went through.
  useEffect(() => {
    if (!approved) setAsking(false)
  }, [approved])

  const focus = (target: string) => page.current?.querySelector<HTMLElement>(target)?.focus()
  /** Focuses `target` of the Video tab, opening the tab first. */
  const goTo = (target: string) => {
    if (kind === PostVideoKind.VIDEO) return focus(target)
    next.current = target
    props.onKindChange(PostVideoKind.VIDEO)
  }
  useEffect(() => {
    if (next.current) focus(next.current)
    next.current = null
  }, [kind, dialog])

  // A finished action moves focus to what changed; a refused one leaves it to the messages. An
  // upload or a thumbnail choice leaves it on its button.
  const was = useRef(pending)
  useEffect(() => {
    const before = was.current
    was.current = pending
    if (before === null || pending !== null || Object.keys(props.errors).length) return
    if (before === `captions` || before === `thumbnail` || before.startsWith(`thumb-`)) return
    // The transcript's message takes focus itself.
    if ((before === `request` || before === `cancelRequest`) && props.changesError) return
    const target = before === `withdraw` ? `#blog-video-title` : STATUS
    if (before !== `withdraw` || !props.withdrawError) focus(target)
  }, [pending])

  const menu = approved
    ? (
      <DropdownItem
        dataE2E="admin-blog-video-withdraw"
        danger
        disabled={sent || pending !== null}
        onClick={() => setAsking(true)}
      >
        {sent
          ? (
            <span class="flex flex-col">
              {t.t(`AdminBlogVideo.withdraw`)}
              <span class="text-xs text-muted">{t.t(`AdminBlogVideo.withdrawSent`)}</span>
            </span>
          )
          : t.t(`AdminBlogVideo.withdraw`)}
      </DropdownItem>
    )
    : undefined

  return (
    <div ref={page} class="flex flex-col gap-6">
      <PageHeader
        title={t.t(`AdminBlogVideo.title`)}
        titleDataE2E="admin-blog-video-title"
        subtitle={props.postTitle ?? undefined}
        subtitleDataE2E="admin-blog-video-subtitle"
        back={{ href: ADMIN_BLOG_PATHS.post(postId), label: t.t(`AdminBlogVideo.back`) }}
        navigate={navigate}
        menu={menu}
        menuDataE2E="admin-blog-video-menu"
      />
      {videos === null
        ? props.loadError
          ? (
            <Stack>
              <ErrorState message={props.loadError} dataE2E="admin-blog-video-load-error" />
              <div>
                <Button
                  variant="secondary"
                  onClick={props.onRetry}
                  data-e2e="admin-blog-video-retry"
                >
                  {t.t(`AdminBlogVideo.retry`)}
                </Button>
              </div>
            </Stack>
          )
          : (
            <div role="status" aria-label={t.t(`AdminBlogVideo.loading`)}>
              <LoadingSkeleton rows={6} />
            </div>
          )
        : (
          <Tabs
            label={t.t(`AdminBlogVideo.kinds`)}
            tabDataE2E="admin-blog-video-tab"
            lazy
            active={POST_VIDEO_KIND_NAMES[kind]}
            onChange={(id) =>
              props.onKindChange(
                KINDS.find((one) => POST_VIDEO_KIND_NAMES[one] === id) ?? PostVideoKind.VIDEO,
              )}
            tabs={KINDS.map((one, index) => ({
              id: POST_VIDEO_KIND_NAMES[one],
              label: t.t(
                one === PostVideoKind.VIDEO ? `AdminBlogVideo.video` : `AdminBlogVideo.short`,
              ),
              hotkey: String(index + 1),
              content: one === kind && (
                <KindPanel
                  {...props}
                  video={video}
                  transcript={transcript}
                  requested={requested}
                  block={requested
                    ? { reason: `waits`, go: () => goTo(STATUS) }
                    : props.edits
                    ? { reason: `unrequested`, go: () => goTo(SELECTED_ROW) }
                    : null}
                  onDialog={setDialog}
                />
              ),
            }))}
          />
        )}
      <VideoDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        onDiscard={() => {
          next.current = STATUS
          props.onEdits(null)
        }}
        onCancelRequest={props.onCancelRequest}
      />
      {asking && approved && (
        <ConfirmDialog
          title={t.t(`AdminBlogVideo.withdrawTitle`)}
          tone="danger"
          confirmLabel={t.t(`AdminBlogVideo.withdrawConfirm`)}
          busy={pending === `withdraw`}
          busyLabel={t.t(`AdminBlogVideo.withdrawing`)}
          onConfirm={props.onWithdraw}
          onCancel={() => {
            setAsking(false)
            props.onWithdrawClose()
          }}
          dataE2E="admin-blog-video-withdraw-dialog"
          confirmDataE2E="admin-blog-video-withdraw-confirm"
        >
          <Stack>
            <p class="text-sm text-muted">{t.t(`AdminBlogVideo.withdrawMessage`)}</p>
            <ErrorState
              focusOnAppear
              message={props.withdrawError}
              dataE2E="admin-blog-video-withdraw-error"
            />
          </Stack>
        </ConfirmDialog>
      )}
    </div>
  )
}

/** What a tab's parts need to know of the long video's changes. */
interface Changes {
  /** The draft video's transcript, or `null` when no change can be made on it. */
  transcript: PostVideoTranscript | null
  requested: boolean
  block: ApproveBlock | null
  onDialog: (dialog: VideoDialog) => void
}

/** One kind's tab: its empty state, or its cut's status, text and sends. */
function KindPanel(
  props: AdminBlogVideoScreenProps & Changes & { video: PostVideoDetail | null },
): JSX.Element {
  const { video, kind, transcript } = props
  const t = useAdminText()
  if (!video) {
    return (
      <div data-e2e="admin-blog-video-empty">
        <EmptyState
          icon={<IconVideo />}
          headingLevel={2}
          title={t.t(
            kind === PostVideoKind.VIDEO ? `AdminBlogVideo.noVideo` : `AdminBlogVideo.noShort`,
          )}
          description={t.t(`AdminBlogVideo.noCutHint`)}
        />
      </div>
    )
  }
  const src = `${props.fileUrl(kind)}?v=${video.cutVersion}`
  return (
    <Stack class="gap-8">
      <VideoStatus
        video={video}
        editable={transcript !== null}
        requested={props.requested}
        pending={props.pending}
        onCancel={() => props.onDialog(`cancel`)}
        onGoToRequest={props.block?.go}
      />
      <CutPlayer
        key={src}
        src={src}
        label={`${
          t.t(kind === PostVideoKind.VIDEO ? `AdminBlogVideo.video` : `AdminBlogVideo.short`)
        }, ${t.t(`AdminBlogVideo.cut`, { number: video.cutVersion })}`}
        portrait={kind === PostVideoKind.SHORT}
        transcript={(seek) =>
          transcript
            ? (
              <VideoTranscriptEditor
                transcript={transcript}
                edits={props.edits}
                requested={props.requested}
                pending={props.pending}
                error={props.changesError}
                onEdits={props.onEdits}
                onRequest={props.onRequestChanges}
                onDiscard={() => props.onDialog(`discard`)}
                onCancel={() => props.onDialog(`cancel`)}
                onSeek={seek}
              />
            )
            : (
              <>
                <VideoTranscript review={video.review} onSeek={seek} />
                <ErrorState
                  focusOnAppear
                  message={props.changesError}
                  dataE2E="admin-blog-video-changes-error"
                />
              </>
            )}
      />
      <AdminBlogVideoAssets
        video={video}
        errors={props.assetErrors}
        pending={props.pending}
        onUpload={props.onUpload}
        candidateUrl={(name) => props.candidateUrl(kind, name)}
        onChoose={props.onChoose}
      />
      {props.form
        ? <DraftForm {...props} form={props.form} titles={video.review?.titles ?? []} />
        : <ReadOnly video={video} />}
      <Sends
        sends={video.sends}
        takesVideo={props.takesVideo ?? BLOG_VIDEO_CHANNEL_KINDS[kind].size > 0}
      />
    </Stack>
  )
}

/**
 * The cut's player, which the operator watches before approving it, with the long video's
 * transcript under it. A file that cannot be played (the file store is off, or it lost the file) is
 * replaced by a message. A new cut has a new `key`, so it starts with a player again.
 */
function CutPlayer(
  { src, label, portrait, transcript }: {
    src: string
    label: string
    portrait: boolean
    /** Draws the transcript, given what moves the player, `null` once it failed. */
    transcript: (seek: ((seconds: number) => void) | null) => JSX.Element
  },
): JSX.Element {
  const t = useAdminText()
  const [failed, setFailed] = useState(false)
  const player = useRef<HTMLVideoElement>(null)
  const seek = (seconds: number) => {
    if (player.current) player.current.currentTime = seconds
  }
  return (
    <>
      {failed
        ? (
          <ErrorState
            message={t.t(`AdminBlogVideo.playerError`)}
            dataE2E="admin-blog-video-player-error"
          />
        )
        : (
          <video
            ref={player}
            controls
            preload="metadata"
            src={src}
            aria-label={label}
            data-e2e="admin-blog-video-player"
            class={`rounded-md bg-black ${
              portrait ? `max-h-[70vh] max-w-full` : `w-full max-w-3xl`
            }`}
            onError={() => setFailed(true)}
          />
        )}
      {!portrait && transcript(failed ? null : seek)}
    </>
  )
}

/** A draft's text, chapters and publish time, with Save draft and Approve and schedule. */
function DraftForm(
  props: AdminBlogVideoScreenProps & {
    form: AdminBlogVideoForm
    block: ApproveBlock | null
    titles: string[]
  },
): JSX.Element {
  const { form, errors, pending, onChange, block } = props
  const t = useAdminText()
  const format = useFormat()
  const box = useRef<HTMLDivElement>(null)
  const ids = fieldIds(form)
  const known = new Set([`form`, ...ids.map(([path]) => path)])
  const other = [
    errors.form,
    ...Object.entries(errors).filter(([path]) => !known.has(path))
      .map(([, message]) => message),
  ].filter(Boolean).join(` `)

  // A refused submit lands the operator on the first field to fix; a message tied to no field
  // takes focus itself.
  useEffect(() => {
    const first = ids.find(([path]) => errors[path])
    if (first) box.current?.querySelector<HTMLElement>(`#${first[1]}`)?.focus()
  }, [errors])

  const chapter = (index: number, change: Partial<AdminBlogVideoChapter>) =>
    onChange({
      ...form,
      chapters: form.chapters.map((one, at) => at === index ? { ...one, ...change } : one),
    })

  return (
    <ScreenForm pending={pending !== null} onSubmit={props.onSave}>
      <div ref={box} class={FORM_WIDTH}>
        <Stack>
          <Field
            id="blog-video-title"
            label={t.t(`AdminBlogVideo.fieldTitle`)}
            error={errors.title}
            count={{ value: form.title.length, max: 100 }}
            required
          >
            <Input
              data-e2e="admin-blog-video-title-field"
              name="title"
              maxLength={100}
              value={form.title}
              onInput={(e) => onChange({ ...form, title: e.currentTarget.value })}
              required
            />
          </Field>
          <VideoTitleOptions
            titles={props.titles}
            value={form.title}
            onPick={(title) => onChange({ ...form, title })}
          />
          <Field
            id="blog-video-description"
            label={t.t(`AdminBlogVideo.fieldDescription`)}
            error={errors.description}
            count={{ value: form.description.length, max: 5000 }}
          >
            <Textarea
              data-e2e="admin-blog-video-description-field"
              name="description"
              rows={5}
              maxLength={5000}
              value={form.description}
              onInput={(e) => onChange({ ...form, description: e.currentTarget.value })}
            />
          </Field>
          <fieldset class="flex flex-col gap-3" data-e2e="admin-blog-video-chapters">
            <legend class="mb-2 text-sm font-medium">{t.t(`AdminBlogVideo.chapters`)}</legend>
            {form.chapters.length === 0 && (
              <p class="text-sm text-muted">{t.t(`AdminBlogVideo.noChapters`)}</p>
            )}
            {form.chapters.map((one, index) => (
              <div key={index} class="flex items-start gap-2">
                <Field
                  id={`blog-video-chapter-start-${index}`}
                  label={t.t(`AdminBlogVideo.chapterStart`)}
                  error={errors[`chapters.${index}.start`]}
                  class="w-28 shrink-0"
                >
                  <Input
                    data-e2e={`admin-blog-video-chapter-start-${index}`}
                    inputMode="numeric"
                    value={one.start}
                    onInput={(e) => chapter(index, { start: e.currentTarget.value })}
                  />
                </Field>
                <Field
                  id={`blog-video-chapter-title-${index}`}
                  label={t.t(`AdminBlogVideo.chapterTitle`, { number: index + 1 })}
                  error={errors[`chapters.${index}.title`]}
                  class="min-w-0 flex-1"
                >
                  <Input
                    data-e2e={`admin-blog-video-chapter-title-${index}`}
                    maxLength={100}
                    value={one.title}
                    onInput={(e) => chapter(index, { title: e.currentTarget.value })}
                  />
                </Field>
                <Button
                  type="button"
                  variant="icon"
                  class="mt-6"
                  aria-label={t.t(`AdminBlogVideo.removeChapter`, { number: index + 1 })}
                  data-e2e={`admin-blog-video-chapter-remove-${index}`}
                  onClick={() =>
                    onChange({ ...form, chapters: form.chapters.filter((_, at) => at !== index) })}
                >
                  <IconTrashBin />
                </Button>
              </div>
            ))}
            <div>
              <Button
                id="blog-video-chapter-add"
                type="button"
                variant="secondary"
                disabled={form.chapters.length >= POST_VIDEO_MAX_CHAPTERS}
                aria-describedby={errors.chapters ? `blog-video-chapters-error` : undefined}
                data-e2e="admin-blog-video-chapter-add"
                onClick={() =>
                  onChange({ ...form, chapters: [...form.chapters, { start: ``, title: `` }] })}
              >
                <IconPlus />
                {t.t(`AdminBlogVideo.addChapter`)}
              </Button>
            </div>
            {errors.chapters && (
              <p id="blog-video-chapters-error" class="text-sm text-danger">{errors.chapters}</p>
            )}
          </fieldset>
          <DateTimeField
            id="blog-video-publish-at"
            label={t.t(`AdminBlogVideo.publishAt`)}
            value={form.publishAt}
            onChange={(publishAt) => onChange({ ...form, publishAt })}
            timeZone={format.timeZone}
            hint={t.t(`AdminBlogVideo.publishAtHint`)}
            error={errors.publishAt}
          />
          <ErrorState focusOnAppear message={other || null} dataE2E="admin-blog-video-error" />
          {block && <ApproveReason {...block} />}
          {
            // On a phone the primary button is on top at full width, Save draft under it; from
            // `sm` up they are a row at the right, the primary button last.
          }
          <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="submit"
              variant="secondary"
              hotkey="mod+s"
              class="min-h-11 w-full sm:min-h-9 sm:w-auto"
              data-e2e="admin-blog-video-save"
              busy={pending === `save`}
              busyLabel={t.t(`AdminBlogVideo.saving`)}
            >
              {t.t(`AdminBlogVideo.save`)}
            </Button>
            <Button
              type="button"
              variant={block ? `secondary` : `primary`}
              disabled={block !== null}
              aria-describedby={block ? `blog-video-approve-reason` : undefined}
              class="min-h-11 w-full sm:min-h-9 sm:w-auto"
              data-e2e="admin-blog-video-approve"
              busy={pending === `approve`}
              busyLabel={t.t(`AdminBlogVideo.approving`)}
              onClick={() => pending === null && props.onApprove()}
            >
              {t.t(`AdminBlogVideo.approve`)}
            </Button>
          </div>
        </Stack>
      </div>
    </ScreenForm>
  )
}

/** An approved or published cut's text and publish time, read-only. */
function ReadOnly({ video }: { video: PostVideoDetail }): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  return (
    <div data-e2e="admin-blog-video-facts">
      <FactList
        facts={[
          { label: t.t(`AdminBlogVideo.fieldTitle`), value: video.title ?? `` },
          {
            label: t.t(`AdminBlogVideo.fieldDescription`),
            value: video.description
              ? <p class="whitespace-pre-line">{video.description}</p>
              : t.t(`AdminBlogVideo.noDescription`),
          },
          {
            label: t.t(`AdminBlogVideo.chapters`),
            value: video.chapters.length
              ? (
                <ol class="flex flex-col gap-1">
                  {video.chapters.map((chapter) => (
                    <li key={chapter.start}>
                      <span class="tabular-nums">{clock(chapter.start)}</span> {chapter.title}
                    </li>
                  ))}
                </ol>
              )
              : t.t(`AdminBlogVideo.noChapters`),
          },
          {
            label: t.t(`AdminBlogVideo.publishAt`),
            value: video.publishAt
              ? format.dateTime(video.publishAt)
              : t.t(`AdminBlogVideo.notScheduled`),
          },
        ]}
      />
    </div>
  )
}

/** Each channel's send of the cut, newest first, or why there is none. */
function Sends({ sends, takesVideo }: { sends: PostVideoSend[]; takesVideo: boolean }) {
  const t = useAdminText()
  return (
    <Section title={t.t(`AdminBlogVideo.sends`)} headingLevel={2}>
      {sends.length === 0
        ? (
          <div data-e2e="admin-blog-video-sends-empty">
            <EmptyState
              headingLevel={3}
              title={t.t(
                takesVideo ? `AdminBlogVideo.noSendsTitle` : `AdminBlogVideo.noChannelsTitle`,
              )}
              description={t.t(
                takesVideo ? `AdminBlogVideo.noSendsHint` : `AdminBlogVideo.noChannelsHint`,
              )}
            />
          </div>
        )
        : (
          <Card>
            <ul class="divide-y divide-subtle">
              {sends.map((send) => {
                const status = SEND_STATUS[send.status]
                return (
                  <li
                    key={send.id}
                    data-e2e="admin-blog-video-send"
                    class="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <span class="min-w-0 flex-1 wrap-anywhere font-medium">
                      <bdi>{send.channelName}</bdi>
                    </span>
                    {send.status === PostVideoSendStatus.SENT && send.url && (
                      <Link href={send.url} target="_blank" rel="noopener noreferrer">
                        {t.t(`AdminBlogVideo.open`, { channel: send.channelName })}
                      </Link>
                    )}
                    {send.status === PostVideoSendStatus.FAILED && send.error && (
                      <span class="text-sm text-danger wrap-anywhere">{send.error}</span>
                    )}
                    <span data-e2e="admin-blog-video-send-status">
                      <Badge text={t.t(status.key)} tone={status.tone} />
                    </span>
                  </li>
                )
              })}
            </ul>
          </Card>
        )}
    </Section>
  )
}
