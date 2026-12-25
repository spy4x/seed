import type { JSX } from "preact"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { FileInput } from "@spy4x/preact-ui/file-input"
import { Section } from "@spy4x/preact-ui/layout"
import { IconCheck } from "@spy4x/preact-icons"
import {
  POST_VIDEO_ASSETS,
  type PostVideoAsset,
  type PostVideoDetail,
  PostVideoSendStatus,
  PostVideoStatus,
  type PostVideoThumbnailCandidate,
} from "@domain/blog"
import type { AdminBlogVideoAction } from "./blog-video.tsx"
import { useAdminText } from "../shell/i18n.ts"

const ASSETS = [`captions`, `thumbnail`] as const

/** Each asset's catalog keys, written out so the catalog test finds every one in the code. */
const KEYS: Record<PostVideoAsset, { name: string; upload: string; replace: string }> = {
  captions: {
    name: `AdminBlogVideo.captions`,
    upload: `AdminBlogVideo.uploadCaptions`,
    replace: `AdminBlogVideo.replaceCaptions`,
  },
  thumbnail: {
    name: `AdminBlogVideo.thumbnail`,
    upload: `AdminBlogVideo.uploadThumbnail`,
    replace: `AdminBlogVideo.replaceThumbnail`,
  },
}

export interface AdminBlogVideoAssetsProps {
  video: PostVideoDetail
  /** The server's reason for each asset's last refused upload. */
  errors: Partial<Record<PostVideoAsset, string>>
  /** The action on its way, if any: one at a time. */
  pending: AdminBlogVideoAction | null
  onUpload: (asset: PostVideoAsset, file: File) => void
  /** The address of a thumbnail candidate's image. */
  candidateUrl: (name: PostVideoThumbnailCandidate) => string
  onChoose: (name: PostVideoThumbnailCandidate) => void
}

/**
 * The cut's captions and thumbnail: whether each is stored, buttons to add or replace it, and the
 * cut's thumbnail candidates to pick from. The file's type and size are the server's to judge, so a
 * refused file is passed on too and the server's message shows under its row.
 */
export function AdminBlogVideoAssets(
  { video, errors, pending, onUpload, candidateUrl, onChoose }: AdminBlogVideoAssetsProps,
): JSX.Element {
  const t = useAdminText()
  const locked = video.status === PostVideoStatus.PUBLISHED ||
    video.sends.some((send) => send.status === PostVideoSendStatus.SENT)
  const hint = locked
    ? `AdminBlogVideo.assetsLockedHint`
    : video.status === PostVideoStatus.APPROVED
    ? `AdminBlogVideo.assetsApprovedHint`
    : null
  return (
    <Section title={t.t(`AdminBlogVideo.assets`)} headingLevel={2}>
      <div data-e2e="admin-blog-video-assets" class="flex flex-col gap-3">
        {hint && <p class="text-sm text-muted">{t.t(hint)}</p>}
        <Card>
          <ul class="divide-y divide-subtle">
            {ASSETS.map((asset) => {
              const present = video[asset]
              const { name, upload, replace } = KEYS[asset]
              const action = present ? replace : upload
              const error = errors[asset]
              const id = `blog-video-${asset}`
              return (
                <li key={asset} class="flex flex-col gap-2 p-4">
                  <div class="flex flex-wrap items-center gap-3">
                    <span class="min-w-0 flex-1 font-medium">{t.t(name)}</span>
                    <span data-e2e={`admin-blog-video-${asset}-state`}>
                      <Badge
                        text={t.t(present ? `AdminBlogVideo.added` : `AdminBlogVideo.missing`)}
                        tone={present ? `success` : `neutral`}
                      />
                    </span>
                    {!locked && (
                      <span data-e2e={`admin-blog-video-${asset}-upload`}>
                        <FileInput
                          id={id}
                          appearance="button"
                          buttonVariant="secondary"
                          accept={[
                            ...POST_VIDEO_ASSETS[asset].types,
                            ...(asset === `captions` ? [`.vtt`] : []),
                          ].join(`,`)}
                          label={t.t(action)}
                          busy={pending === asset}
                          disabled={pending !== null && pending !== asset}
                          aria-describedby={`${id}-error`}
                          aria-invalid={error ? `true` : undefined}
                          onFiles={([file]) => file && onUpload(asset, file)}
                          onReject={([refused]) => refused && onUpload(asset, refused.file)}
                        />
                      </span>
                    )}
                  </div>
                  <p
                    id={`${id}-error`}
                    aria-live="polite"
                    data-e2e={`admin-blog-video-${asset}-error`}
                    class="text-sm text-danger wrap-anywhere empty:hidden"
                  >
                    {error}
                  </p>
                  {asset === `thumbnail` && video.thumbnailCandidates.length > 0 && (
                    <Candidates
                      video={video}
                      locked={locked}
                      pending={pending}
                      candidateUrl={candidateUrl}
                      onChoose={onChoose}
                    />
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      </div>
    </Section>
  )
}

/** A tile's box. Its border marks the chosen one and leaves the focus ring to the button. */
const tile = (chosen: boolean): string =>
  `flex w-full flex-col items-center gap-1 rounded-md border-2 p-1 ${
    chosen ? `border-accent` : `border-transparent`
  }`

/**
 * The cut's thumbnail candidates: a button each, pressed on the chosen one, or plain tiles once the
 * cut's files are locked. A button, not a radio, so arrow keys never save.
 */
function Candidates(
  { video, locked, pending, candidateUrl, onChoose }:
    & Pick<AdminBlogVideoAssetsProps, `video` | `pending` | `candidateUrl` | `onChoose`>
    & { locked: boolean },
): JSX.Element {
  const t = useAdminText()
  return (
    <div
      role="group"
      aria-labelledby="blog-video-candidates"
      data-e2e="admin-blog-video-candidates"
      class="flex flex-col gap-2"
    >
      <p id="blog-video-candidates" class="text-sm text-muted">
        {t.t(locked ? `AdminBlogVideo.candidatesLocked` : `AdminBlogVideo.candidates`)}
      </p>
      <ul class="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {video.thumbnailCandidates.map(({ name, chosen }) => {
          const content = (
            <>
              <img
                src={`${candidateUrl(name)}?v=${video.cutVersion}`}
                alt=""
                class="aspect-video w-full rounded-sm bg-track object-cover"
              />
              <span class="flex items-center gap-1 text-xs">
                {chosen && <IconCheck class="size-4 shrink-0 text-accent" aria-hidden="true" />}
                {t.t(
                  name.endsWith(`-text`)
                    ? `AdminBlogVideo.candidateText`
                    : `AdminBlogVideo.candidate`,
                  { number: Number(name.split(`-`)[1]) },
                )}
              </span>
            </>
          )
          return (
            <li key={name} data-e2e={`admin-blog-video-candidate-${name}`}>
              {locked
                ? (
                  <div class={tile(chosen)}>
                    {content}
                    {chosen && <span class="sr-only">{t.t(`AdminBlogVideo.chosen`)}</span>}
                  </div>
                )
                : (
                  <Button
                    variant="ghost"
                    size="none"
                    // The busy spinner lies over the image, so the tile keeps its height.
                    class={`relative ${
                      tile(chosen)
                    } [&>svg]:absolute [&>svg]:top-3 [&>svg]:right-3`}
                    aria-pressed={chosen}
                    busy={pending === name}
                    disabled={pending !== null && pending !== name}
                    onClick={() => !chosen && onChoose(name)}
                  >
                    {content}
                  </Button>
                )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
