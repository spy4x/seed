import { signal } from "@preact/signals"
import { createListState, type ListState } from "@spy4x/preact-signals/guarded-read"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  adminBlogImageAddresses,
  type AdminBlogListResponse,
  BLOG_IMAGE_MAX_BYTES,
  BLOG_IMAGE_TYPES,
  blogImageAddress,
  blogImageContentType,
  type BlogNewsletterResponse,
  type BlogPost,
  blogPostPath,
  type BlogPreviewBody,
  type BlogProblem,
  type BlogRevision,
  type BlogRevisionListResponse,
  type BlogTopic,
} from "@domain/blog"
import { type BlogHistoryState, NO_BLOG_HISTORY } from "@ui/admin/blog-history.tsx"
import type { AdminBlogFilter } from "@ui/admin/blog-list.tsx"
import { fieldTexts } from "@ui/shell/message.ts"
import {
  BLOG_FIELD_ORDER,
  type BlogDialog,
  type BlogDraft,
  blogDraftErrors,
  blogDraftOf,
  type BlogFormErrors,
  type BlogOriginal,
  type BlogPreview,
  type BlogPublishChoice,
  type BlogSaveStatus,
  emptyBlogDraft,
  followTitle,
  sameBlogDraft,
  translationPatch,
} from "@ui/admin/blog-editor.tsx"
import {
  type BlogImageDialogState,
  blogImageMarkdown,
  type BlogImageSelection,
  insertBlogImage,
  NO_BLOG_IMAGE_DIALOG,
} from "@ui/admin/blog-image.tsx"
import type { Formatters } from "@spy4x/time/format"
import type { Language } from "@domain/identity"
import {
  type AdminApiResult,
  type AdminFetch,
  post as postBody,
  readDemoAdmin,
  readOperatorEmail,
} from "../../state.ts"
import { adminText } from "../../i18n.ts"
import type { FigurePreview } from "./figure-preview.tsx"
import { createOriginalsState } from "./originals-state.ts"

const API = `/api/admin/blog`

export type BlogListState = ListState<AdminBlogFilter, AdminBlogListResponse>

export interface BlogEditorState {
  /** The post's id; on the create page, the id the post gets when it is first saved. */
  id: string
  /** The post as saved, or `null` until the create page saves it. */
  post: BlogPost | null
  /** First create that may have committed without a reply, until this editor saves or closes. */
  unconfirmedCreate?: BlogDraft
  /** What the fields show. */
  value: BlogDraft
  loading: boolean
  notFound: boolean
  loadError: string | null
  saveStatus: BlogSaveStatus
  errors: BlogFormErrors
  /** Someone else changed the post since it was read. */
  conflict: boolean
  /** "Significant update" is ticked on a published post. */
  significantUpdate: boolean
}

export interface BlogDialogState {
  dialog: BlogDialog | null
  pending: boolean
  error: string | null
}

export interface BlogPreviewState {
  /** The Markdown the preview shows, or is rendering. */
  source: string | null
  preview: BlogPreview | null
  /** The tags of the last body that rendered which readers will not see, by line. */
  problems: readonly BlogProblem[]
  pending: boolean
  error: string | null
}

/** First figure tag for the body's hint, injected by Vite (`vite.config.ts`) so it never jumps. */
declare const __BLOG_FIGURE_EXAMPLE__: string | null | undefined

/** What the state needs besides the API: a new post's id, the time, and a new tab. */
export interface BlogStatePorts {
  newId: () => string
  now: () => Date
  /** Opens the public post in a new tab. */
  open: (url: string) => void
  /** A figure tag that exists for the body's hint, known from the first render, or `null`. */
  figureExample: string | null
  /** Loads the website's figures, which the preview draws and checks tags against. */
  figures: () => Promise<FigurePreview>
}

const browserPorts: BlogStatePorts = {
  newId: uuidV7,
  now: () => new Date(),
  open: (url) => void globalThis.open?.(url, `_blank`, `noopener`),
  figureExample: typeof __BLOG_FIGURE_EXAMPLE__ === `string` ? __BLOG_FIGURE_EXAMPLE__ : null,
  // On demand, so the islands and their words stay out of the app's first download.
  figures: () => import(`./figure-preview.tsx`).then((module) => module.loadFigurePreview()),
}

const NO_DIALOG: BlogDialogState = { dialog: null, pending: false, error: null }

const NO_PREVIEW: BlogPreviewState = {
  source: null,
  preview: null,
  problems: [],
  pending: false,
  error: null,
}

/** A new post's editor: nothing typed, nothing saved. */
function freshEditor(id: string): BlogEditorState {
  return {
    id,
    post: null,
    value: emptyBlogDraft(),
    loading: false,
    notFound: false,
    loadError: null,
    saveStatus: `unsaved`,
    errors: {},
    conflict: false,
    significantUpdate: false,
  }
}

/** The editor once `post` is read or saved: the fields show it as saved. */
function savedEditor(post: BlogPost): BlogEditorState {
  return { ...freshEditor(post.id), post, value: blogDraftOf(post), saveStatus: `saved` }
}

/** The request body of a post's fields: the texts as typed; the API trims and checks them. */
function fieldsOf(draft: BlogDraft) {
  return {
    title: draft.title,
    slug: draft.slug,
    description: draft.description,
    seoTitle: draft.seoTitle,
    tldr: draft.tldr,
    intro: draft.intro,
    topic: draft.topic,
    coverUrl: draft.coverUrl,
    coverAlt: draft.coverAlt,
    authorUrl: draft.authorUrl,
    relatedFeature: draft.relatedFeature,
    bodyMd: draft.bodyMd,
    language: draft.language,
    translationOf: draft.translationOf === `` ? null : draft.translationOf,
  }
}

/** What a refused save or action means for the editor: a conflict, a field, or the whole form. */
function refusal(result: AdminApiResult<unknown>): Partial<BlogEditorState> {
  if (result.ok) return {}
  const { reason, message } = result.error
  if (reason === `VERSION_CONFLICT`) return { conflict: true }
  if (reason === `SLUG_TAKEN`) return { errors: { slug: `AdminBlogEditor.slugTaken` } }
  if (reason === `SLUG_LOCKED`) return { errors: { slug: message } }
  if (reason === `TRANSLATION_INVALID`) return { errors: { translationOf: message } }
  const texts = fieldTexts(adminText(), result.error.fields)
  const field = BLOG_FIELD_ORDER.find((name) => texts[name] !== undefined)
  return { errors: field ? { [field]: texts[field] } : { form: message } }
}

/**
 * The blog module's state: the list, and the one post the editor has open with its
 * dialogs and preview. Every call goes through the app's `request`, which signs the app out on a
 * 401. Writes name the version the editor read; a 409 marks the editor as in conflict, and it
 * saves nothing more until the operator reloads.
 */
export function createBlogState(
  request: AdminFetch,
  toasts: ToastStore,
  format: () => Pick<Formatters, `dateTime`>,
  ports: BlogStatePorts = browserPorts,
) {
  const listStore = createListState(async (filter: AdminBlogFilter) => {
    const params = new URLSearchParams()
    if (filter.status) params.set(`status`, filter.status)
    if (filter.query) params.set(`q`, filter.query)
    if (filter.sharing) params.set(`sharing`, `todo`)
    const search = params.toString()
    const result = await request<AdminBlogListResponse>(
      `${API}/posts${search ? `?${search}` : ``}`,
    )
    if (!result.ok) throw new Error(result.error.message)
    return result.data
  })
  const list = listStore.state
  /** The search typed on the list. Kept here for the session, never in the page's address. */
  const query = signal(``)
  const editor = signal<BlogEditorState>(freshEditor(ports.newId()))
  const dialog = signal<BlogDialogState>(NO_DIALOG)
  const preview = signal<BlogPreviewState>(NO_PREVIEW)
  /** The History dialog's list and the version picked. */
  const history = signal<BlogHistoryState>(NO_BLOG_HISTORY)
  /** The versions already read, by id: the list's arrow keys come back to them often. */
  const revisions = new Map<string, BlogRevision>()
  /** The "Insert image" dialog. */
  const image = signal<BlogImageDialogState>(NO_BLOG_IMAGE_DIALOG)
  /** The image being uploaded and its id, kept so a retry after a failure sends the same id. */
  let upload: { file: File; id: string } | null = null
  /** Whether the operator is the public demo's admin, whom the API refuses uploads; `null` until known. */
  const demo = signal<boolean | null>(null)
  const topics = signal<readonly string[]>([])
  /** Original posts matching the picker's query; the editor leaves out the open one. */
  const originalsState = createOriginalsState(request)
  const newsletter = signal<BlogNewsletterResponse | null>(null)
  let loadingFigures: Promise<FigurePreview> | undefined
  const loadFigures = () => {
    loadingFigures ??= ports.figures()
      // A load that failed is tried again by the next render.
      .catch((error) => {
        loadingFigures = undefined
        throw error
      })
    return loadingFigures
  }

  /** Whether `id` is still the post the editor has open, after an await. */
  const current = (id: string) => editor.value.id === id

  /** Reads the open post's earlier versions, then the newest of them. */
  const loadHistory = async () => {
    const { id } = editor.value
    revisions.clear()
    history.value = NO_BLOG_HISTORY
    const result = await request<BlogRevisionListResponse>(`${API}/posts/${id}/revisions`)
    if (!current(id) || dialog.value.dialog !== `history`) return
    if (!result.ok) {
      history.value = { ...NO_BLOG_HISTORY, listError: result.error.message }
      return
    }
    history.value = { ...NO_BLOG_HISTORY, revisions: result.data.revisions }
    const newest = result.data.revisions[0]
    if (newest) await selectRevision(newest.id)
  }

  /** Picks a version and reads it, unless it was read before. An answer for a version no longer
   * picked is dropped: the arrow keys can move faster than the API answers. */
  const selectRevision = async (revisionId: string) => {
    const { id } = editor.value
    const known = revisions.get(revisionId) ?? null
    history.value = {
      ...history.value,
      selectedId: revisionId,
      selected: known,
      selectedError: null,
    }
    if (known) return
    const result = await request<{ revision: BlogRevision }>(
      `${API}/posts/${id}/revisions/${revisionId}`,
    )
    if (!current(id) || history.value.selectedId !== revisionId) return
    if (result.ok) {
      revisions.set(revisionId, result.data.revision)
      history.value = { ...history.value, selected: result.data.revision }
    } else history.value = { ...history.value, selectedError: result.error.message }
  }

  /** Resolves `selectedOriginal` for `translationOf`, fetching by id when absent from the list. */
  const resolveSelectedOriginal = (id: string, translationOf: string | null) =>
    originalsState.resolve(
      translationOf,
      () => current(id) && editor.value.value.translationOf === translationOf,
    )

  /** Writes omit delivery results. Keep the detail read only for the same mailing. */
  const showWrite = (saved: BlogPost) => {
    const prior = editor.value.post
    const keep = !saved.newsletterOutcome && prior?.newsletterOutcome &&
      prior.id === saved.id && prior.newsletterList === saved.newsletterList &&
      prior.newsletterSentAt === saved.newsletterSentAt
    editor.value = savedEditor(
      keep ? { ...saved, newsletterOutcome: prior.newsletterOutcome } : saved,
    )
  }

  /**
   * Sends one action on the open post with the version it has, from the open dialog. On success
   * the dialog closes and the editor shows the answer's post; on a refusal the dialog says why.
   */
  async function act(path: string, body: Record<string, unknown>): Promise<BlogPost | null> {
    const open = editor.value
    if (!open.post || dialog.value.pending) return null
    dialog.value = { ...dialog.value, pending: true, error: null }
    const result = await request<{ post: BlogPost }>(
      `${API}/posts/${open.id}/${path}`,
      postBody({ version: open.post.version, ...body }),
    )
    if (!current(open.id)) return null
    if (!result.ok) {
      const refused = refusal(result)
      if (refused.conflict) {
        dialog.value = NO_DIALOG
        editor.value = { ...editor.value, conflict: true }
      } else {
        dialog.value = { ...dialog.value, pending: false, error: result.error.message }
      }
      return null
    }
    dialog.value = NO_DIALOG
    showWrite(result.data.post)
    return result.data.post
  }

  const state = {
    list,
    query,
    editor,
    dialog,
    preview,
    history,
    topics,
    originals: originalsState.list,
    selectedOriginal: originalsState.selected,
    originalsQuery: originalsState.query,
    originalsPending: originalsState.pending,
    originalsError: originalsState.error,
    newsletter,
    figureExample: ports.figureExample,
    image,
    demo,

    /** Reads the posts of `filter`, with each status's count. */
    loadList(filter: AdminBlogFilter): Promise<void> {
      return listStore.load(filter)
    },

    /** Opens the create page: an empty draft with a new id. */
    openNew(): void {
      editor.value = freshEditor(ports.newId())
      originalsState.reset()
      dialog.value = NO_DIALOG
      preview.value = NO_PREVIEW
      history.value = NO_BLOG_HISTORY
      image.value = NO_BLOG_IMAGE_DIALOG
    },

    /** Opens the post `id` and reads it. */
    async openPost(id: string): Promise<void> {
      editor.value = { ...freshEditor(id), loading: true, saveStatus: `saved` }
      originalsState.reset()
      dialog.value = NO_DIALOG
      preview.value = NO_PREVIEW
      history.value = NO_BLOG_HISTORY
      image.value = NO_BLOG_IMAGE_DIALOG
      await state.reload()
    },

    /** Reads the open post again, as after a conflict; what was typed is replaced. */
    async reload(): Promise<void> {
      const { id } = editor.value
      editor.value = { ...editor.value, loading: true, loadError: null }
      const result = await request<{ post: BlogPost }>(`${API}/posts/${id}`)
      if (!current(id)) return
      if (result.ok) {
        editor.value = savedEditor(result.data.post)
        void resolveSelectedOriginal(id, result.data.post.translationOf)
      } else if (result.status === 404) {
        editor.value = { ...freshEditor(id), notFound: true }
        originalsState.clearSelected()
      } else editor.value = { ...editor.value, loading: false, loadError: result.error.message }
    },

    /** Reads topics, initial originals and newsletter settings for the fields and dialog. */
    async loadExtras(): Promise<void> {
      const [topicsResult, , newsletterResult] = await Promise.all([
        request<{ topics: BlogTopic[] }>(`${API}/topics`),
        originalsState.loadInitial({
          excludeId: editor.value.id,
          excludeLanguage: editor.value.value.language,
        }),
        request<BlogNewsletterResponse>(`${API}/newsletter`),
      ])
      if (topicsResult.ok) topics.value = topicsResult.data.topics.map((entry) => entry.topic)
      if (newsletterResult.ok) newsletter.value = newsletterResult.data
    },

    /** Searches original posts by title or slug, dropping stale out-of-order responses. */
    searchOriginals(
      nextQuery: string,
      opts?: { excludeId?: string | null; excludeLanguage?: Language | null },
    ): Promise<void> {
      return originalsState.search(nextQuery, {
        excludeId: opts?.excludeId !== undefined ? opts.excludeId : editor.value.id,
        excludeLanguage: opts?.excludeLanguage !== undefined
          ? opts.excludeLanguage
          : editor.value.value.language,
      })
    },

    /** Retries the current originals search immediately. */
    retryOriginals(): Promise<void> {
      return state.searchOriginals(originalsState.query.value)
    },

    /** Links or clears the post's original while keeping its object reference stable. */
    selectOriginal(original: BlogOriginal | null): void {
      originalsState.selected.value = original
      if (original !== null) originalsState.query.value = ``
      state.edit({
        ...editor.value.value,
        ...translationPatch(original?.id ?? ``, original ? [original] : []),
      })
    },

    /** Takes what the fields show now; the slug follows the title while it may. */
    edit(next: BlogDraft): void {
      const open = editor.value
      const locked = open.post?.publishedAt != null
      const value = followTitle(open.value, next, locked)
      const saved = open.post ? blogDraftOf(open.post) : emptyBlogDraft()
      editor.value = {
        ...open,
        value,
        saveStatus: sameBlogDraft(value, saved) && open.post ? `saved` : `unsaved`,
      }
    },

    setSignificantUpdate(value: boolean): void {
      editor.value = { ...editor.value, significantUpdate: value }
    },

    /** Whether the fields hold something not saved, for the guard that asks before leaving. */
    unsaved(): boolean {
      const open = editor.value
      if (open.loading || open.notFound) return false
      return !sameBlogDraft(open.value, open.post ? blogDraftOf(open.post) : emptyBlogDraft())
    },

    /**
     * Saves the fields: creates the post on the create page, else saves it with the version read.
     * Checks the fields first in the page's words. Answers the saved post, or `null` when nothing
     * was saved.
     */
    async save(beforeShow?: (saved: BlogPost) => void): Promise<BlogPost | null> {
      const open = editor.value
      if (open.saveStatus === `saving` || open.conflict) return null
      const errors = blogDraftErrors(open.value)
      if (Object.keys(errors).length > 0) {
        editor.value = { ...open, errors }
        return null
      }
      editor.value = { ...open, errors: {}, saveStatus: `saving` }
      const update = (post: BlogPost) =>
        request<{ post: BlogPost }>(
          `${API}/posts/${open.id}`,
          postBody({
            ...fieldsOf(open.value),
            version: post.version,
            ...(post.status === `published` && { significantUpdate: open.significantUpdate }),
          }),
        )
      const create = (draft: BlogDraft) =>
        request<{ post: BlogPost }>(
          `${API}/posts`,
          postBody({ id: open.id, ...fieldsOf(draft) }),
        )
      let result = open.post ? await update(open.post) : await create(open.value)
      const original = open.unconfirmedCreate
      if (
        !result.ok && result.error.reason === `ID_ALREADY_EXISTS` && original &&
        !sameBlogDraft(original, open.value)
      ) {
        // Only an exact replay confirms the author's unchanged first version.
        if (!current(open.id)) return null
        result = await create(original)
        if (!current(open.id)) return null
        if (result.ok) result = await update(result.data.post)
      }
      if (!current(open.id)) return null
      if (!result.ok) {
        editor.value = {
          ...editor.value,
          ...(!open.post && result.status === 0 && { unconfirmedCreate: original ?? open.value }),
          saveStatus: result.status === 0 ? `failed` : `unsaved`,
          ...refusal(result),
        }
        return null
      }
      beforeShow?.(result.data.post)
      showWrite(result.data.post)
      return result.data.post
    },

    /**
     * Renders the body for the Preview tab and checks its figures, unless that very text is shown
     * already. The editor also calls it about a second after typing stops, for the Problems
     * panel; a render that fails keeps the last list.
     */
    async renderPreview(): Promise<void> {
      const source = editor.value.value.bodyMd
      if (preview.value.source === source && preview.value.preview && !preview.value.error) return
      preview.value = { ...preview.value, source, pending: true, error: null }
      const [result, check] = await Promise.all([
        request<BlogPreviewBody>(`${API}/preview`, postBody({ bodyMd: source })),
        loadFigures().then((loaded) => loaded.check, () => null),
      ])
      if (preview.value.source !== source) return
      if (!result.ok || check === null) {
        const error = result.ok
          ? adminText().t(`AdminBlogEditor.previewError`)
          : result.error.message
        preview.value = { ...preview.value, pending: false, error }
        return
      }
      // The website's image addresses do not reach the admin's host; its own copy does.
      const segments = result.data.segments.map((segment) =>
        segment.kind === `html`
          ? { ...segment, html: adminBlogImageAddresses(segment.html) }
          : segment
      )
      const checked = check({ ...result.data, segments })
      preview.value = { source, ...checked, pending: false, error: null }
    },

    /**
     * Learns once whether the operator is the public demo's admin, as the upload tokens do. Outside
     * the demo, or when either read fails, "Insert image" shows if Files is on.
     */
    async readDemo(): Promise<void> {
      if (demo.value !== null) return
      const admin = await readDemoAdmin(request)
      const email = admin ? await readOperatorEmail(request) : null
      demo.value = Boolean(admin?.email) && email?.toLowerCase() === admin?.email.toLowerCase()
    },

    openImage(): void {
      image.value = { open: true, pending: false, error: null }
    },

    /** Closes the image dialog, unless an upload is under way: it ends in the body. */
    closeImage(): void {
      if (!image.value.pending) image.value = NO_BLOG_IMAGE_DIALOG
    },

    /**
     * Uploads `file` (docs/blog.md, "Images in a post") and puts `![alt](address)` in the body
     * over `selection`, or at its end. A type or a size the API refuses is refused here first, in
     * words. Answers the caret's position after the image, or `null` when nothing was inserted.
     */
    async insertImage(
      file: File,
      alt: string,
      selection: BlogImageSelection | null,
    ): Promise<number | null> {
      if (image.value.pending) return null
      const type = blogImageContentType(file)
      const refused = !(BLOG_IMAGE_TYPES as readonly string[]).includes(type)
        ? adminText().t(`AdminBlogImage.wrongType`, { file: file.name })
        : file.size > BLOG_IMAGE_MAX_BYTES
        ? adminText().t(`AdminBlogImage.tooLarge`, {
          file: file.name,
          size: BLOG_IMAGE_MAX_BYTES / 1024 / 1024,
        })
        : null
      if (refused) {
        image.value = { ...image.value, error: refused }
        return null
      }
      if (upload?.file !== file) upload = { file, id: ports.newId() }
      const { id } = upload
      const post = editor.value.id
      image.value = { ...image.value, pending: true, error: null }
      const result = await request<{ id: string }>(`${API}/images?id=${id}`, {
        method: `POST`,
        headers: { "content-type": type },
        body: file,
      })
      if (!current(post)) return null
      if (!result.ok) {
        image.value = { ...image.value, pending: false, error: result.error.message }
        return null
      }
      upload = null
      const markdown = blogImageMarkdown(alt, blogImageAddress(id))
      const inserted = insertBlogImage(editor.value.value.bodyMd, selection, markdown)
      state.edit({ ...editor.value.value, bodyMd: inserted.body })
      image.value = NO_BLOG_IMAGE_DIALOG
      return inserted.caret
    },

    /**
     * Opens a dialog. Publishing checks the fields first, with a body this time: a post with
     * errors opens no dialog and shows them instead.
     */
    openDialog(next: BlogDialog): void {
      if (next === `publish`) {
        const errors = blogDraftErrors(editor.value.value, true)
        if (Object.keys(errors).length > 0) {
          editor.value = { ...editor.value, errors }
          return
        }
      }
      dialog.value = { dialog: next, pending: false, error: null }
      if (next === `history`) void loadHistory()
    },

    /** Picks a version in History and reads it. */
    selectRevision(revisionId: string): Promise<void> {
      return selectRevision(revisionId)
    },

    /** Reads what History failed to read: the list, or the version picked. */
    retryHistory(): Promise<void> {
      const { revisions, selectedId } = history.value
      return revisions !== null && selectedId !== null ? selectRevision(selectedId) : loadHistory()
    },

    /**
     * Puts an earlier version's fields in the editor as unsaved changes and closes History.
     * Nothing is saved: the operator reads it and saves, or leaves it. A published post keeps its
     * address, which only "Change URL" moves.
     */
    restoreRevision(revision: BlogRevision): void {
      const open = editor.value
      const restored = blogDraftOf(revision)
      const value = open.post?.publishedAt != null
        ? { ...restored, slug: open.value.slug }
        : restored
      const saved = open.post ? blogDraftOf(open.post) : emptyBlogDraft()
      editor.value = {
        ...open,
        value,
        errors: {},
        saveStatus: sameBlogDraft(value, saved) ? `saved` : `unsaved`,
      }
      void resolveSelectedOriginal(open.id, revision.translationOf)
      dialog.value = NO_DIALOG
      history.value = NO_BLOG_HISTORY
      toasts.info({
        body: adminText().t(`AdminBlogHistory.restored`),
        dataE2E: `admin-blog-toast`,
      })
    },

    closeDialog(): void {
      if (dialog.value.pending) return
      dialog.value = NO_DIALOG
    },

    /**
     * Publishes now or at `choice.at`, emailing `choice.list` when given. Saves first when the
     * fields hold changes, so what goes live is what the operator sees. Answers the post.
     */
    async publish(choice: BlogPublishChoice): Promise<BlogPost | null> {
      if (dialog.value.pending) return null
      if (state.unsaved() || !editor.value.post) {
        dialog.value = { ...dialog.value, pending: true, error: null }
        const saved = await state.save()
        dialog.value = { ...dialog.value, pending: false }
        if (!saved) {
          // The fields show why; the dialog closes so the operator can fix them.
          dialog.value = NO_DIALOG
          return null
        }
      }
      const published = await act(`publish`, {
        ...(choice.at && { at: choice.at }),
        newsletterList: choice.list,
      })
      if (!published) return null
      if (published.status === `scheduled` && published.publishAt) {
        toasts.success({
          body: adminText().t(`AdminBlogEditor.doneScheduled`, {
            at: format().dateTime(published.publishAt),
          }),
          dataE2E: `admin-blog-toast`,
        })
      } else {
        // The send is the worker's job, queued with the publish: it starts in a moment.
        const site = state.siteUrl()
        toasts.success({
          body: adminText().t(
            choice.list !== null
              ? `AdminBlogEditor.donePublishedEmail`
              : `AdminBlogEditor.donePublished`,
          ),
          ...(site && {
            action: {
              label: adminText().t(`AdminBlogEditor.viewPost`),
              onAction: () => ports.open(`${site}${blogPostPath(published)}`),
              dataE2E: `admin-blog-toast-view`,
            },
          }),
          dataE2E: `admin-blog-toast`,
        })
      }
      return published
    },

    async unschedule(): Promise<void> {
      if (await act(`unschedule`, {})) {
        toasts.success({
          body: adminText().t(`AdminBlogEditor.doneUnscheduled`),
          dataE2E: `admin-blog-toast`,
        })
      }
    },

    async unpublish(): Promise<void> {
      if (await act(`unpublish`, {})) {
        toasts.success({
          body: adminText().t(`AdminBlogEditor.doneUnpublished`),
          dataE2E: `admin-blog-toast`,
        })
      }
    },

    async changeUrl(slug: string): Promise<void> {
      if (await act(`change-url`, { slug })) {
        toasts.success({
          body: adminText().t(`AdminBlogEditor.doneUrl`, {
            path: blogPostPath({ language: editor.value.value.language, slug }),
          }),
          dataE2E: `admin-blog-toast`,
        })
      }
    },

    /** Deletes the open post. Answers whether it went, so the page can go back to the list. */
    async remove(): Promise<boolean> {
      const open = editor.value
      if (!open.post || dialog.value.pending) return false
      dialog.value = { ...dialog.value, pending: true, error: null }
      const result = await request<unknown>(
        `${API}/posts/${open.id}/delete`,
        postBody({ version: open.post.version }),
      )
      if (!result.ok) {
        if (refusal(result).conflict) {
          dialog.value = NO_DIALOG
          editor.value = { ...editor.value, conflict: true }
        } else {
          dialog.value = { ...dialog.value, pending: false, error: result.error.message }
        }
        return false
      }
      dialog.value = NO_DIALOG
      toasts.success({
        body: adminText().t(`AdminBlogEditor.doneDeleted`),
        dataE2E: `admin-blog-toast`,
      })
      return true
    },

    /** The public website's address, once the newsletter answer told it. */
    siteUrl(): string | null {
      return newsletter.value?.siteUrl ?? null
    },

    now: ports.now,
  }
  return state
}

export type BlogState = ReturnType<typeof createBlogState>
