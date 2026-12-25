import type { JSX } from "preact"
import { Badge } from "@spy4x/preact-ui/badge"
import { Card } from "@spy4x/preact-ui/card"
import { FileInput } from "@spy4x/preact-ui/file-input"
import { Section } from "@spy4x/preact-ui/layout"
import {
  POST_VIDEO_ASSETS,
  type PostVideoAsset,
  type PostVideoDetail,
  PostVideoSendStatus,
  PostVideoStatus,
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
}

/**
 * The cut's captions and thumbnail: whether each is stored, and buttons to add or replace it. The
 * file's type and size are the server's to judge, so a refused file is passed on too and the
 * server's message shows under its row.
 */
export function AdminBlogVideoAssets(
  { video, errors, pending, onUpload }: AdminBlogVideoAssetsProps,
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
                </li>
              )
            })}
          </ul>
        </Card>
      </div>
    </Section>
  )
}
