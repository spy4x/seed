import { signal } from "@preact/signals"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import {
  POST_VIDEO_ASSETS,
  POST_VIDEO_KIND_NAMES,
  type PostVideoAsset,
  type PostVideoDetail,
  type PostVideoEdits,
  PostVideoKind,
  PostVideoStatus,
  type PostVideoThumbnailCandidate,
} from "@domain/blog"
import type {
  AdminBlogVideoAction,
  AdminBlogVideoErrors,
  AdminBlogVideoForm,
} from "@ui/admin/blog-video.tsx"
import { fieldTexts } from "@ui/shell/message.ts"
import { type AdminApiResult, type AdminFetch, attempt, post } from "../../state.ts"
import { adminText } from "../../i18n.ts"

/** The post fields the page shows and takes its default publish time from. */
interface PostFacts {
  title: string
  publishAt: string | null
  publishedAt: string | null
}

/** One post's cuts and the action on its way. */
export interface VideoPageState {
  postId: string | null
  videos: PostVideoDetail[] | null
  postTitle: string | null
  loadError: string | null
  errors: AdminBlogVideoErrors
  pending: AdminBlogVideoAction | null
  /** Why the last upload of each asset was refused. */
  assetErrors: Partial<Record<PostVideoAsset, string>>
  /** Why the withdraw dialog's last confirm was refused. */
  withdrawError: string | null
  /** Why the last request for changes, or its cancel, was refused. */
  changesError: string | null
}

/** A draft's form: the cut it was opened on, the values it opened with and what it holds now. */
interface OpenForm {
  cut: string
  initial: AdminBlogVideoForm
  value: AdminBlogVideoForm
}

const EMPTY: VideoPageState = {
  postId: null,
  videos: null,
  postTitle: null,
  loadError: null,
  errors: {},
  pending: null,
  assetErrors: {},
  withdrawError: null,
  changesError: null,
}

/** The reasons that mean the cut on screen is not the one stored any more. */
const STALE = new Set([
  `VIDEO_CUT_CHANGED`,
  `VIDEO_NOT_DRAFT`,
  `VIDEO_NOT_APPROVED`,
  `VIDEO_CHANGES_REQUESTED`,
])

/** The same, for a cut's files: it was sent, is gone, or is another cut than the one chosen on. */
const STALE_ASSET = new Set([`VIDEO_ALREADY_SENT`, `VIDEO_NOT_FOUND`, `VIDEO_CUT_CHANGED`])

/**
 * The type the server is told: the file's own when it is one the asset takes; for captions, a
 * `.vtt` name stands in for the empty type some systems give; else the file's, for the server to
 * refuse.
 */
function assetType(asset: PostVideoAsset, file: File): string {
  if (POST_VIDEO_ASSETS[asset].types.includes(file.type)) return file.type
  return asset === `captions` && file.name.toLowerCase().endsWith(`.vtt`) ? `text/vtt` : file.type
}

const cutOf = (video: PostVideoDetail) => `${video.id}:${video.cutVersion}:${video.status}`

const sameForm = (a: AdminBlogVideoForm, b: AdminBlogVideoForm) =>
  JSON.stringify(a) === JSON.stringify(b)

/** The paths of the fields whose value differs between `a` and `b`. */
function changedFields(a: AdminBlogVideoForm, b: AdminBlogVideoForm): string[] {
  const changed: string[] = ([`title`, `description`, `publishAt`] as const).filter((key) =>
    a[key] !== b[key]
  )
  if (a.chapters.length !== b.chapters.length) changed.push(`chapters`)
  a.chapters.forEach((chapter, index) => {
    const other = b.chapters[index]
    if (chapter.start !== other?.start) changed.push(`chapters.${index}.start`)
    if (chapter.title !== other?.title) changed.push(`chapters.${index}.title`)
  })
  return changed
}

/**
 * The video page of one post: its cuts, each draft's form, the long video's transcript edits,
 * and saving, approving and withdrawing a cut and requesting changes to it. Every call goes through
 * the app's `request`. A refusal that means the cut changed under the page (a new cut, or someone
 * else approved it) reads the cuts again, so the page never acts on a cut it no longer shows.
 */
export function createVideoState(request: AdminFetch, toasts: ToastStore) {
  const page = signal<VideoPageState>(EMPTY)
  const forms = signal<Partial<Record<PostVideoKind, OpenForm>>>({})
  /** The long video's transcript edits not requested yet, and the draft cut they were made on. */
  const edits = signal<{ cut: string; value: PostVideoEdits } | null>(null)
  let postFacts: PostFacts | null = null

  const api = () => `/api/admin/blog/posts/${page.value.postId}`
  const videoOf = (kind: PostVideoKind) =>
    page.value.videos?.find((video) => video.kind === kind) ?? null

  /** The form a draft opens with: its text, and the time it would go live at. */
  const formOf = (video: PostVideoDetail): AdminBlogVideoForm => ({
    title: video.title ?? ``,
    description: video.description ?? ``,
    chapters: video.chapters.map((chapter) => ({
      start: String(chapter.start),
      title: chapter.title,
    })),
    publishAt: video.publishAt ?? postFacts?.publishAt ?? postFacts?.publishedAt ?? null,
  })

  /**
   * Shows `videos`, keeping each form still open on the same cut and opening one on every other
   * draft; `fresh` opens its kind's form again from the stored text. The transcript's edits stay on
   * the same cut too.
   */
  const show = (videos: PostVideoDetail[], fresh?: PostVideoKind) => {
    const next: Partial<Record<PostVideoKind, OpenForm>> = {}
    for (const video of videos) {
      if (video.status !== PostVideoStatus.DRAFT) continue
      const open = forms.value[video.kind]
      const keep = open && open.cut === cutOf(video) && video.kind !== fresh
      const initial = formOf(video)
      next[video.kind] = keep ? open : { cut: cutOf(video), initial, value: initial }
    }
    forms.value = next
    if (edits.value && next[PostVideoKind.VIDEO]?.cut !== edits.value.cut) edits.value = null
    page.value = { ...page.value, videos }
  }

  const readVideos = async () => {
    const result = await attempt(() => request<{ videos: PostVideoDetail[] }>(`${api()}/videos`))
    if (result.ok) show(result.data.videos)
    return result
  }

  /** The page's cuts with `video` in place of its kind's. */
  const withVideo = (video: PostVideoDetail) =>
    (page.value.videos ?? []).map((one) => one.kind === video.kind ? video : one)

  /** Puts `video` in place of its kind's cut. */
  const replace = (video: PostVideoDetail) => show(withVideo(video), video.kind)

  /** Shows a refusal: each field's message under its field, any other under the form. */
  const refuse = async (result: AdminApiResult<unknown>) => {
    if (result.ok) return
    const fields = fieldTexts(adminText(), result.error.fields)
    const errors = Object.keys(fields).length ? fields : { form: result.error.message }
    if (STALE.has(result.error.reason ?? ``)) await readVideos()
    page.value = { ...page.value, errors, pending: null }
  }

  /** Each chapter start that is not a whole number of seconds, by its field path. */
  const startErrors = (form: AdminBlogVideoForm): AdminBlogVideoErrors => {
    const errors: AdminBlogVideoErrors = {}
    form.chapters.forEach((chapter, index) => {
      if (!/^\d+$/.test(chapter.start.trim())) {
        errors[`chapters.${index}.start`] = adminText().t(`AdminBlogVideo.startInvalid`)
      }
    })
    return errors
  }

  /** Stores the draft's form when it changed. Answers whether the cut may go on. */
  const store = async (kind: PostVideoKind, open: OpenForm): Promise<boolean> => {
    if (sameForm(open.value, open.initial)) return true
    const { title, description, chapters, publishAt } = open.value
    const body = {
      title,
      description,
      chapters: chapters.map((chapter) => ({
        start: Number(chapter.start.trim()),
        title: chapter.title,
      })),
      ...(publishAt !== open.initial.publishAt && { publishAt }),
    }
    const path = `${api()}/videos/${POST_VIDEO_KIND_NAMES[kind]}`
    const result = await attempt(() =>
      request<{ video: PostVideoDetail }>(path, { method: `PUT`, body: JSON.stringify(body) })
    )
    if (!result.ok) {
      await refuse(result)
      return false
    }
    replace(result.data.video)
    return true
  }

  /** Starts `action` on `kind`'s draft unless another runs or a start is not whole. */
  const begin = (kind: PostVideoKind, action: AdminBlogVideoAction): OpenForm | null => {
    const open = forms.value[kind]
    if (!open || page.value.pending !== null) return null
    const errors = startErrors(open.value)
    if (Object.keys(errors).length) {
      page.value = { ...page.value, errors }
      return null
    }
    page.value = { ...page.value, errors: {}, pending: action }
    return open
  }

  /**
   * Sends the long video's requested changes, or cancels them, and shows the answer. What is typed
   * in the form stays, right or not. A refusal goes to the transcript and leaves the edits.
   */
  const sendChanges = async (
    action: `request` | `cancelRequest`,
    init: RequestInit,
  ): Promise<boolean> => {
    page.value = { ...page.value, errors: {}, changesError: null, pending: action }
    const result = await attempt(() =>
      request<{ video: PostVideoDetail }>(`${api()}/videos/video/changes`, init)
    )
    if (!result.ok) {
      if (STALE.has(result.error.reason ?? ``)) await readVideos()
      page.value = { ...page.value, changesError: result.error.message, pending: null }
      return false
    }
    edits.value = null
    show(withVideo(result.data.video))
    return done(
      action === `request` ? `AdminBlogVideo.doneRequested` : `AdminBlogVideo.doneRequestCancelled`,
    )
  }

  const done = (key: string) => {
    page.value = { ...page.value, pending: null }
    toasts.success({ body: adminText().t(key), dataE2E: `blog-video-toast` })
    return true
  }

  /**
   * Changes one of a cut's files with the call `path` and `init` name, then reads the cuts again:
   * changing a file of an approved cut makes it a draft and withdraws its queued sends. A refusal
   * shows next to the asset's row. Answers whether it went through.
   */
  const changeAsset = async (
    action: PostVideoAsset | PostVideoThumbnailCandidate,
    asset: PostVideoAsset,
    path: string,
    init: RequestInit,
  ): Promise<boolean> => {
    const { [asset]: _, ...assetErrors } = page.value.assetErrors
    page.value = { ...page.value, assetErrors, pending: action }
    const result = await attempt(() => request<{ video: PostVideoDetail }>(path, init))
    if (!result.ok) {
      if (STALE_ASSET.has(result.error.reason ?? ``)) await readVideos()
      page.value = {
        ...page.value,
        assetErrors: { ...page.value.assetErrors, [asset]: result.error.message },
        pending: null,
      }
      return false
    }
    await readVideos()
    return done(
      asset === `captions` ? `AdminBlogVideo.doneCaptions` : `AdminBlogVideo.doneThumbnail`,
    )
  }

  return {
    page,

    /** The address of the file of the post's cut of `kind`, which the screen's player loads. */
    fileUrl: (kind: PostVideoKind): string => `${api()}/videos/${POST_VIDEO_KIND_NAMES[kind]}/file`,

    /** The address of a thumbnail candidate of the post's cut of `kind`. */
    candidateUrl: (kind: PostVideoKind, name: PostVideoThumbnailCandidate): string =>
      `${api()}/videos/${POST_VIDEO_KIND_NAMES[kind]}/thumbnail-candidates/${name}`,

    /** Reads post `postId`'s cuts and the post; a new post starts with nothing shown. */
    async load(postId: string): Promise<void> {
      if (page.value.postId !== postId) {
        page.value = { ...EMPTY, postId }
        forms.value = {}
        edits.value = null
        postFacts = null
      }
      const path = `/api/admin/blog/posts/${postId}`
      const [videos, read] = await Promise.all([
        attempt(() => request<{ videos: PostVideoDetail[] }>(`${path}/videos`)),
        attempt(() => request<{ post: PostFacts }>(path)),
      ])
      if (page.value.postId !== postId) return
      if (!videos.ok || !read.ok) {
        const failed = !videos.ok ? videos : read
        page.value = { ...page.value, loadError: failed.ok ? null : failed.error.message }
        return
      }
      postFacts = read.data.post
      page.value = { ...page.value, postTitle: postFacts.title, loadError: null }
      show(videos.data.videos)
    },

    /** The form of `kind`'s draft, or `null` when it has no draft. */
    form(kind: PostVideoKind): AdminBlogVideoForm | null {
      return forms.value[kind]?.value ?? null
    },

    /** Takes the fields as typed; an edited field's message goes. */
    edit(kind: PostVideoKind, value: AdminBlogVideoForm): void {
      const open = forms.value[kind]
      if (!open) return
      const errors = { ...page.value.errors }
      for (const field of changedFields(value, open.value)) delete errors[field]
      forms.value = { ...forms.value, [kind]: { ...open, value } }
      page.value = { ...page.value, errors }
    },

    /** The transcript's edits not requested yet, or `null` for none. */
    edits: (): PostVideoEdits | null => edits.value?.value ?? null,

    /** Takes the transcript's edits; `null` when it is back at what was last saved. */
    editTranscript(value: PostVideoEdits | null): void {
      const cut = forms.value[PostVideoKind.VIDEO]?.cut
      if (!cut || page.value.pending !== null) return
      edits.value = value && { cut, value }
      page.value = { ...page.value, changesError: null }
    },

    /** Asks for the transcript's edits in place of the cut's. Answers whether it went through. */
    async requestChanges(): Promise<boolean> {
      const cutVersion = videoOf(PostVideoKind.VIDEO)?.cutVersion
      if (!edits.value || page.value.pending !== null) return false
      const body = JSON.stringify({ cutVersion, ...edits.value.value })
      return await sendChanges(`request`, { method: `PUT`, body })
    },

    /** Cancels the open request, edits not requested included. Answers whether it went through. */
    async cancelRequest(): Promise<boolean> {
      if (page.value.pending !== null) return false
      return await sendChanges(`cancelRequest`, { method: `DELETE` })
    },

    /** Whether something is not saved, for the guard that asks before leaving. */
    unsaved(): boolean {
      return edits.value !== null ||
        Object.values(forms.value).some((open) => !sameForm(open.value, open.initial))
    },

    /** Saves `kind`'s draft text. Answers whether it went through. */
    async save(kind: PostVideoKind): Promise<boolean> {
      const open = begin(kind, `save`)
      if (!open) return false
      return await store(kind, open) && done(`AdminBlogVideo.doneSaved`)
    },

    /**
     * Saves `kind`'s edited text, then approves the cut on screen: a newer cut is refused with
     * `VIDEO_CUT_CHANGED`, and the page reads the cuts again.
     */
    async approve(kind: PostVideoKind): Promise<boolean> {
      const open = begin(kind, `approve`)
      // The cut on screen, read before the save: a save lands on whatever cut is stored now.
      const cutVersion = videoOf(kind)?.cutVersion
      if (!open || cutVersion === undefined || !await store(kind, open)) return false
      const path = `${api()}/videos/${POST_VIDEO_KIND_NAMES[kind]}/approve`
      const result = await attempt(() =>
        request<{ video: PostVideoDetail }>(path, post({ cutVersion }))
      )
      if (!result.ok) {
        await refuse(result)
        return false
      }
      replace(result.data.video)
      return done(`AdminBlogVideo.doneApproved`)
    },

    /** Makes `kind`'s approved cut a draft again; a refusal shows in the dialog. */
    async withdraw(kind: PostVideoKind): Promise<boolean> {
      if (page.value.pending !== null || !videoOf(kind)) return false
      page.value = { ...page.value, errors: {}, withdrawError: null, pending: `withdraw` }
      const path = `${api()}/videos/${POST_VIDEO_KIND_NAMES[kind]}/withdraw`
      const result = await attempt(() => request<{ video: PostVideoDetail }>(path, post({})))
      if (!result.ok) {
        await readVideos()
        page.value = { ...page.value, pending: null, withdrawError: result.error.message }
        return false
      }
      replace(result.data.video)
      return done(`AdminBlogVideo.doneWithdrawn`)
    },

    /**
     * Stores `file` as `kind`'s captions or thumbnail. The server says what is wrong with a file,
     * and its message shows next to the asset's row. Answers whether it went through.
     */
    async upload(kind: PostVideoKind, asset: PostVideoAsset, file: File): Promise<boolean> {
      if (page.value.pending !== null || !videoOf(kind)) return false
      return await changeAsset(
        asset,
        asset,
        `${api()}/videos/${POST_VIDEO_KIND_NAMES[kind]}/${asset}`,
        { method: `PUT`, headers: { "content-type": assetType(asset, file) }, body: file },
      )
    },

    /**
     * Makes candidate `name` of the cut on screen `kind`'s thumbnail; a newer cut is refused with
     * `VIDEO_CUT_CHANGED`, and the page reads the cuts again. Answers whether it went through.
     */
    async choose(kind: PostVideoKind, name: PostVideoThumbnailCandidate): Promise<boolean> {
      const video = videoOf(kind)
      if (page.value.pending !== null || !video) return false
      return await changeAsset(
        name,
        `thumbnail`,
        `${api()}/videos/${POST_VIDEO_KIND_NAMES[kind]}/thumbnail-candidates/${name}/choose`,
        post({ cutVersion: video.cutVersion }),
      )
    },

    /** Forgets the dialog's refusal when it closes. */
    closeWithdraw(): void {
      page.value = { ...page.value, withdrawError: null }
    },
  }
}

export type VideoState = ReturnType<typeof createVideoState>
