import type { ComponentChildren, JSX } from "preact"
import { useMemo, useRef, useState } from "preact/hooks"
import { IconArrowUturnLeft, IconExclamationCircle, IconXMark } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Section } from "@spy4x/preact-ui/layout"
import {
  canToggle,
  countChanges,
  inShort,
  moveShort,
  nothingLeft,
  POST_VIDEO_SHORT_MAX_SECONDS,
  POST_VIDEO_SHORT_MIN_SECONDS,
  type PostVideoEdits,
  type PostVideoTranscript,
  removedRows,
  type ReviewRow,
  sameEdits,
  shortSeconds,
  toggleRow,
} from "@domain/blog"
import { clock, moveInList, REASONS, ROW } from "./blog-video-transcript.tsx"
import type { AdminBlogVideoAction } from "./blog-video.tsx"
import { useAdminText } from "../shell/i18n.ts"

/** How long the Short is, in words, and whether that is outside what is allowed. */
function useShortLine(transcript: PostVideoTranscript) {
  const t = useAdminText()
  return (edits: PostVideoEdits): { text: string; bad: boolean } => {
    const seconds = shortSeconds(transcript, edits)
    const [min, max] = [POST_VIDEO_SHORT_MIN_SECONDS, POST_VIDEO_SHORT_MAX_SECONDS]
    if (seconds < min) {
      return { text: t.t(`AdminBlogVideo.shortTooShort`, { seconds, min }), bad: true }
    }
    if (seconds > max) {
      return { text: t.t(`AdminBlogVideo.shortTooLong`, { seconds, max }), bad: true }
    }
    return { text: t.t(`AdminBlogVideo.shortLength`, { seconds, min, max }), bad: false }
  }
}

/**
 * A draft video's transcript, on which the operator picks a row and removes it, restores it or
 * makes it the Short's start or end, then requests all of it as one change. `edits` is what is not
 * requested yet, `null` for nothing; the marks compare it, or else what was last saved, with the
 * cut on screen. The list is one Tab stop: the arrows pick a row, Enter moves the player to it, and
 * R, S and E do what the buttons under the list do.
 */
export function VideoTranscriptEditor(
  { transcript, edits, requested, pending, error, onEdits, onRequest, onDiscard, onCancel, onSeek }:
    {
      transcript: PostVideoTranscript
      edits: PostVideoEdits | null
      /** Whether a request is open. */
      requested: boolean
      pending: AdminBlogVideoAction | null
      /** Why the last request or cancel was refused. */
      error: string | null
      onEdits: (edits: PostVideoEdits | null) => void
      onRequest: () => void
      onDiscard: () => void
      onCancel: () => void
      /** Moves the player, `null` when there is none. */
      onSeek: ((seconds: number) => void) | null
    },
): JSX.Element {
  const t = useAdminText()
  const shortLine = useShortLine(transcript)
  const { rows, current, saved } = transcript
  const shown = edits ?? saved
  const [selected, setSelected] = useState(0)
  const [said, setSaid] = useState(``)
  const refused = useRef<HTMLParagraphElement>(null)
  const was = useMemo(() => removedRows(rows, current), [transcript])
  const removed = useMemo(() => removedRows(rows, shown), [transcript, shown])
  const changes = useMemo(
    () => edits ? countChanges(rows, saved, edits) : countChanges(rows, current, saved),
    [transcript, edits],
  )
  const [first, last] = useMemo(() => [
    rows.findIndex((row) => inShort(row, shown)),
    rows.findLastIndex((row) => inShort(row, shown)),
  ], [transcript, shown])
  const row = rows[selected]
  const short = shortLine(shown)
  const nothing = nothingLeft(transcript, shown)
  /** An edited request that asks for the cut on screen again is no request. */
  const undone = requested && edits !== null && sameEdits(edits, current)

  /** Takes `next` and says what it did to the row, and the Short's length. */
  const change = (next: PostVideoEdits, what: string) => {
    if (pending !== null) return
    onEdits(sameEdits(next, saved) ? null : next)
    setSaid(`${what}. ${shortLine(next).text}`)
  }
  const toggle = () => {
    if (!canToggle(row)) return
    const mark = removed[selected] === was[selected]
      ? removed[selected] ? `AdminBlogVideo.willRestore` : `AdminBlogVideo.willRemove`
      // The opposite of a change undoes it.
      : removed[selected]
      ? `AdminBlogVideo.restore`
      : `AdminBlogVideo.remove`
    change(toggleRow(transcript, shown, selected), t.t(mark))
  }
  const move = (edge: `start` | `end`) => {
    if (removed[selected]) return
    change(
      moveShort(transcript, shown, selected, edge),
      t.t(edge === `start` ? `AdminBlogVideo.shortStarts` : `AdminBlogVideo.shortEnds`),
    )
  }
  const onKeyDown = (event: JSX.TargetedKeyboardEvent<HTMLUListElement>) => {
    moveInList(event)
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat) return
    // By the key's place, so R, S and E work on an Arabic or Russian layout too.
    const act = { KeyR: toggle, KeyS: () => move(`start`), KeyE: () => move(`end`) }[event.code]
    if (!act) return
    event.preventDefault()
    act()
  }
  const request = () => {
    if (pending !== null) return
    if (nothing || short.bad) refused.current?.focus()
    else onRequest()
  }

  return (
    <Section
      title={t.t(`AdminBlogVideo.transcript`)}
      headingLevel={2}
      description={
        <>
          {t.t(`AdminBlogVideo.transcriptEditHint`)}{" "}
          <span class="hidden sm:inline">{t.t(`AdminBlogVideo.transcriptKeys`)}</span>
        </>
      }
      data-e2e="admin-blog-video-transcript"
    >
      <div class="rounded-md border border-subtle">
        <ul
          class="max-h-96 overflow-y-auto"
          aria-label={t.t(`AdminBlogVideo.transcript`)}
          onKeyDown={onKeyDown}
        >
          {rows.map((one, index) => {
            const inside = inShort(one, shown)
            return (
              <li
                key={index}
                class={`${ROW} border-s-4 ${inside ? `border-strong` : `border-transparent`}`}
                data-e2e={one.kept ? `admin-blog-video-kept` : `admin-blog-video-removed`}
              >
                <Button
                  variant="ghost"
                  class={`w-full items-baseline justify-start gap-3 text-start font-normal ${
                    index === selected ? `bg-selected-soft` : ``
                  }`}
                  tabIndex={index === selected ? 0 : -1}
                  aria-current={index === selected ? `true` : undefined}
                  onFocus={() => setSelected(index)}
                  onClick={() => {
                    // Safari does not focus a clicked button.
                    setSelected(index)
                    onSeek?.(one.start)
                  }}
                >
                  <span class="min-w-12 shrink-0 tabular-nums text-muted">
                    {clock(Math.floor(one.start))}
                  </span>
                  <span class="flex min-w-0 flex-1 flex-col wrap-anywhere">
                    {index === first && <Mark>{t.t(`AdminBlogVideo.shortStarts`)}</Mark>}
                    {inside && index !== first && index !== last && (
                      <span class="sr-only">{t.t(`AdminBlogVideo.inShort`)}</span>
                    )}
                    <RowText row={one} removed={removed[index]} was={was[index]} />
                    {index === last && <Mark>{t.t(`AdminBlogVideo.shortEnds`)}</Mark>}
                  </span>
                </Button>
              </li>
            )
          })}
        </ul>
        <div
          class="flex flex-col gap-2 border-t border-subtle p-3"
          data-e2e="admin-blog-video-row-actions"
        >
          <p dir="auto" class="truncate text-sm">{row.text}</p>
          {!row.kept && row.reason === `silence` && (
            <p class="text-sm text-muted">{t.t(`AdminBlogVideo.silenceFixed`)}</p>
          )}
          {canToggle(row) && (
            <div class="grid grid-cols-2 gap-2 sm:flex">
              <Button
                variant="secondary"
                class="col-span-2"
                disabled={pending !== null}
                onClick={toggle}
                data-e2e="admin-blog-video-toggle"
              >
                {t.t(removed[selected] ? `AdminBlogVideo.restore` : `AdminBlogVideo.remove`)}
              </Button>
              {!removed[selected] && (
                <>
                  <Button
                    variant="secondary"
                    disabled={pending !== null}
                    onClick={() => move(`start`)}
                    data-e2e="admin-blog-video-short-start"
                  >
                    {t.t(`AdminBlogVideo.shortStart`)}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={pending !== null}
                    onClick={() => move(`end`)}
                    data-e2e="admin-blog-video-short-end"
                  >
                    {t.t(`AdminBlogVideo.shortEnd`)}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
        <div
          class="flex flex-col gap-2 border-t border-subtle p-3 text-sm"
          data-e2e="admin-blog-video-summary"
        >
          <div class="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-x-4">
            {(edits || requested) && (
              <p class="font-medium" data-e2e="admin-blog-video-changes-count">
                {t.t(edits ? `AdminBlogVideo.changesPending` : `AdminBlogVideo.changesOpen`, {
                  count: changes,
                })}
              </p>
            )}
            <p
              ref={nothing ? undefined : refused}
              tabIndex={-1}
              class={`flex items-start gap-1 rounded-sm ${
                short.bad ? `text-foreground` : `text-muted`
              }`}
              data-e2e="admin-blog-video-short-length"
            >
              {short.bad && <IconExclamationCircle class="mt-0.5 size-4 shrink-0 text-warning" />}
              {short.text}
            </p>
          </div>
          {nothing && (
            <p
              ref={refused}
              tabIndex={-1}
              class="flex items-start gap-1 rounded-sm"
              data-e2e="admin-blog-video-nothing-left"
            >
              <IconExclamationCircle class="mt-0.5 size-4 shrink-0 text-warning" />
              {t.t(`AdminBlogVideo.nothingLeft`)}
            </p>
          )}
          <ErrorState focusOnAppear message={error} dataE2E="admin-blog-video-changes-error" />
          {edits && (
            <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                variant="secondary"
                disabled={pending !== null}
                onClick={onDiscard}
                data-e2e="admin-blog-video-discard"
              >
                {t.t(`AdminBlogVideo.discardChanges`)}
              </Button>
              {undone
                ? (
                  <Button
                    busy={pending === `cancelRequest`}
                    busyLabel={t.t(`AdminBlogVideo.cancellingRequest`)}
                    disabled={pending !== null && pending !== `cancelRequest`}
                    onClick={onCancel}
                    data-e2e="admin-blog-video-undo-request"
                  >
                    {t.t(`AdminBlogVideo.cancelRequest`)}
                  </Button>
                )
                : (
                  <Button
                    busy={pending === `request`}
                    busyLabel={t.t(`AdminBlogVideo.requesting`)}
                    disabled={pending !== null && pending !== `request`}
                    onClick={request}
                    data-e2e="admin-blog-video-request"
                  >
                    {t.t(
                      requested ? `AdminBlogVideo.updateRequest` : `AdminBlogVideo.requestChanges`,
                    )}
                  </Button>
                )}
            </div>
          )}
        </div>
      </div>
      <p class="sr-only" aria-live="polite" data-e2e="admin-blog-video-said">{said}</p>
    </Section>
  )
}

/** A line of a row that says where the Short starts or ends, or what will happen to the row. */
const Mark = ({ children }: { children: ComponentChildren }) => (
  <span class="flex items-center gap-1 text-xs font-medium [&>svg]:size-4">{children}</span>
)

/** What was said, struck when it is or will be removed, with why and what changes. */
function RowText(
  { row, removed, was }: { row: ReviewRow; removed: boolean; was: boolean },
): JSX.Element {
  const t = useAdminText()
  return (
    <>
      {removed
        ? <del dir="auto" class={was ? `text-muted` : undefined}>{row.text}</del>
        : <span dir="auto">{row.text}</span>}
      {removed !== was && (
        <Mark>
          {removed ? <IconXMark /> : <IconArrowUturnLeft />}
          {t.t(removed ? `AdminBlogVideo.willRemove` : `AdminBlogVideo.willRestore`)}
        </Mark>
      )}
      {!row.kept && (
        <span class="text-muted">
          {t.t(`AdminBlogVideo.cutFor`, {
            reason: t.t(row.reason ? REASONS[row.reason] : `AdminBlogVideo.reasonUnknown`),
          })}
        </span>
      )}
      {!row.kept && row.note && <span dir="auto" class="text-muted">{row.note}</span>}
    </>
  )
}
