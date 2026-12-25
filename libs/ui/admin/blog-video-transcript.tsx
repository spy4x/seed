import type { JSX } from "preact"
import { useMemo } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { Section } from "@spy4x/preact-ui/layout"
import { type PostVideoCutReason, type PostVideoDetail, reviewRows } from "@domain/blog"
import { useAdminText } from "../shell/i18n.ts"

/** `0:00`, `1:15`, `1:02:03`: a time in whole seconds the way video players show it. */
export function clock(seconds: number): string {
  const two = (value: number) => String(value).padStart(2, `0`)
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  const rest = seconds % 60
  return hours ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`
}

const REASONS: Record<PostVideoCutReason, string> = {
  silence: `AdminBlogVideo.reasonSilence`,
  filler: `AdminBlogVideo.reasonFiller`,
  retake: `AdminBlogVideo.reasonRetake`,
  "off-topic": `AdminBlogVideo.reasonOffTopic`,
}

/** A row off screen is not laid out: a long review has thousands. The padding holds the ring. */
const ROW = `p-1 [contain-intrinsic-size:auto_3.25rem] [content-visibility:auto]`

/**
 * What the editor kept and removed of the long video, in recording order, so the operator can check
 * it before approving. A kept sentence moves the player to it through `onSeek`, `null` when there is
 * no player, which leaves it as text.
 */
export function VideoTranscript(
  { review, onSeek }: {
    review: PostVideoDetail[`review`]
    onSeek: ((seconds: number) => void) | null
  },
): JSX.Element {
  const t = useAdminText()
  const rows = useMemo(() => review ? reviewRows(review) : [], [review])
  const seeks = onSeek !== null && rows.some((row) => row.kept)
  return (
    <Section
      title={t.t(`AdminBlogVideo.transcript`)}
      headingLevel={2}
      description={seeks ? t.t(`AdminBlogVideo.transcriptHint`) : undefined}
      data-e2e="admin-blog-video-transcript"
    >
      {rows.length === 0
        ? (
          <p class="text-sm text-muted" data-e2e="admin-blog-video-no-transcript">
            {t.t(`AdminBlogVideo.noTranscript`)}
          </p>
        )
        : (
          <ul
            class="max-h-96 overflow-y-auto rounded-md border border-subtle"
            aria-label={t.t(`AdminBlogVideo.transcript`)}
            // With no button in it, the box itself takes focus, so the keyboard can scroll it.
            tabIndex={seeks ? undefined : 0}
          >
            {rows.map((row, index) => {
              if (!row.kept) {
                return (
                  <li key={index} class={ROW} data-e2e="admin-blog-video-removed">
                    <div class="flex flex-col px-3 py-1 text-sm text-muted wrap-anywhere">
                      <del dir="auto">{row.text}</del>
                      <span>
                        {t.t(`AdminBlogVideo.cutFor`, {
                          reason: t.t(
                            row.reason ? REASONS[row.reason] : `AdminBlogVideo.reasonUnknown`,
                          ),
                        })}
                        {row.note && (
                          <>
                            {` · `}
                            <bdi>{row.note}</bdi>
                          </>
                        )}
                      </span>
                    </div>
                  </li>
                )
              }
              const content = (
                <>
                  <span class="min-w-12 shrink-0 tabular-nums text-muted">
                    {clock(Math.floor(row.start))}
                  </span>
                  <span dir="auto" class="min-w-0 flex-1 wrap-anywhere">{row.text}</span>
                </>
              )
              return (
                <li key={index} class={ROW} data-e2e="admin-blog-video-kept">
                  {onSeek
                    ? (
                      <Button
                        variant="ghost"
                        class="w-full items-baseline justify-start gap-3 text-start font-normal"
                        onClick={() => onSeek(row.start)}
                      >
                        {content}
                      </Button>
                    )
                    : <div class="flex items-baseline gap-3 px-3 py-1 text-sm">{content}</div>}
                </li>
              )
            })}
          </ul>
        )}
    </Section>
  )
}
