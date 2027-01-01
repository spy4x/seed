import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { readingMinutes } from "@spy4x/platform/universal/text"
import { IconGlobe } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Input, Textarea } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageAction, PageHeader } from "@spy4x/preact-ui/page-header"
import { Prose } from "@spy4x/preact-ui/prose"
import { Tabs } from "@spy4x/preact-ui/tabs"
import { selectTextareaLine } from "@spy4x/preact-ui/textarea-line"
import { TldrBox } from "@spy4x/preact-ui/tldr-box"
import {
  BLOG_BODY_MAX_LENGTH,
  BLOG_TITLE_MAX_LENGTH,
  type BlogField,
  type BlogNewsletterResponse,
  type BlogPost,
  blogPostPath,
  type BlogPostStatus,
  type BlogProblem,
  type BlogRevision,
  type BlogSharingCounts,
} from "@domain/blog"
import {
  BLOG_SETTINGS_FIELDS,
  type BlogDraft,
  blogErrorText,
  blogFieldId,
  type BlogFormErrors,
  type BlogOriginal,
  blogWordCount,
  firstBlogError,
  postText,
} from "./blog-draft.ts"
import { Dialogs } from "./blog-dialogs.tsx"
import type { BlogHistoryState } from "./blog-history.tsx"
import { ADMIN_BLOG_PATHS, BlogStatusBadge } from "./blog-list.tsx"
import {
  BLOG_PROBLEMS_ID,
  BlogProblemMarker,
  BlogProblemsPanel,
  caretLine,
  nextProblemLine,
} from "./blog-problems.tsx"
import { BlogEditorSettings } from "./blog-settings.tsx"
import { AdminBlogImage, type AdminBlogImageProps } from "./blog-image.tsx"
import { useAdminText } from "../shell/i18n.ts"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"

export {
  BLOG_DESCRIPTION_SHOWN,
  BLOG_FIELD_ORDER,
  BLOG_SEO_TITLE_SHOWN,
  type BlogDraft,
  blogDraftErrors,
  blogDraftOf,
  type BlogDraftSource,
  blogErrorText,
  blogFieldId,
  type BlogFormErrors,
  type BlogOriginal,
  blogSlugFromTitle,
  blogWordCount,
  emptyBlogDraft,
  firstBlogError,
  followTitle,
  sameBlogDraft,
  translationPatch,
} from "./blog-draft.ts"

/** Which dialog is open. `publish-now` and `reschedule` are the publish dialog on a scheduled post. */
export type BlogDialog =
  | `publish`
  | `publish-now`
  | `reschedule`
  | `unschedule`
  | `unpublish`
  | `change-url`
  | `delete`
  | `history`

/** What the publish dialog sends: now (`at` is `null`) or at a time, and the list to email. */
export interface BlogPublishChoice {
  at: string | null
  list: string | null
}

/** Where saving stands, for the line under the header. */
export type BlogSaveStatus = `saved` | `saving` | `failed` | `unsaved`

/**
 * A piece of the Preview tab: a chunk of the API's HTML, a figure the app drew (the live island
 * the public page shows), or the place of a tag that will not show, with its line.
 */
export type BlogPreviewPart =
  | { kind: `html`; html: string }
  | { kind: `figure`; id: string; node: ComponentChildren }
  | { kind: `problem`; line: number }

/** A body rendered by the API's renderer, the one the public page uses. */
export interface BlogPreview {
  parts: BlogPreviewPart[]
  words: number
  readingMinutes: number
}

export interface AdminBlogEditorScreenProps {
  /** The post as saved, or `null` on the create page. */
  post: BlogPost | null
  /** A live post's sharing counts, for the publishing facts; left out until they are read. */
  sharing?: BlogSharingCounts | null
  /** The post is still being read. */
  loading: boolean
  /** No post has this id. */
  notFound: boolean
  /** The post could not be read; the screen offers to try again. */
  loadError: string | null
  onRetry: () => void
  /** What the fields show. */
  value: BlogDraft
  onChange: (value: BlogDraft) => void
  errors: BlogFormErrors
  saveStatus: BlogSaveStatus
  /** Someone else changed the post since it was read; saving is refused until it is reloaded. */
  conflict: boolean
  onReload: () => void
  /** Saves the draft (or creates the post). */
  onSave: () => void
  /** "Significant update" on a published post: the save moves its Updated date. */
  significantUpdate: boolean
  onSignificantUpdate: (value: boolean) => void
  /** The topics other posts use, offered as suggestions. */
  topics: readonly string[]
  /**
   * The posts this one may translate: posts of their own, not translations, besides this one. The
   * field offers those in another language than the draft's.
   */
  originals: readonly BlogOriginal[]
  /** Currently linked original post, kept stable so the combobox shows it when absent from search results. */
  selectedOriginal?: BlogOriginal | null
  /** Controlled search query for the originals combobox. */
  originalsQuery?: string
  /** True while the originals search request is in flight. */
  originalsPending?: boolean
  /** Error message when loading or searching originals failed; never stored on `errors.translationOf`. */
  originalsError?: string | null
  onOriginalsQueryChange?: (query: string) => void
  onSelectOriginal?: (original: BlogOriginal | null) => void
  onRetryOriginals?: () => void
  /** Whether a post can be emailed, the lists, and the website's address; `null` while it loads. */
  newsletter: BlogNewsletterResponse | null
  /** The public website's address, for "View on website", or `null` when it is not set. */
  siteUrl: string | null
  /** The body as the API rendered it for the Preview tab, or `null` before the first render. */
  preview: BlogPreview | null
  previewPending: boolean
  previewError: string | null
  /** Renders the body for the Preview tab. Called when the tab opens. */
  onPreview: () => void
  /**
   * The tags in the body that readers will not see, by line, from the last check that
   * worked. The Problems panel lists them and the publish dialog warns about them.
   */
  problems: readonly BlogProblem[]
  /** A figure tag that exists, for the body's hint, or `null` when the site has none. */
  figureExample: string | null
  dialog: BlogDialog | null
  dialogPending: boolean
  /** Why the API refused the dialog's action, or `null`. */
  dialogError: string | null
  onOpenDialog: (dialog: BlogDialog) => void
  onCloseDialog: () => void
  onPublish: (choice: BlogPublishChoice) => void
  onUnschedule: () => void
  onUnpublish: () => void
  onChangeUrl: (slug: string) => void
  onDelete: () => void
  /** The History dialog's list and the version picked. */
  history: BlogHistoryState
  /** Picks a version in History, which reads it. */
  onSelectRevision: (id: string) => void
  /** Puts a version's fields in the editor as unsaved changes and closes History. */
  onRestoreRevision: (revision: BlogRevision) => void
  /** Reads History's list, or the picked version, again. */
  onRetryHistory: () => void
  /** The time a schedule must lie after. */
  now: Date
  navigate?: Navigate
  /** "Insert image" beside the body, omitted for the demo admin or when Files is off. */
  image?: AdminBlogImageProps
}

/**
 * One post's editor: the title and the Markdown body with a Write and a Preview tab in the
 * writing column, and the post's settings in a 20rem column beside it from `lg` up (folded under
 * "Post settings" on a phone). The header names the status and whether the text is saved, and
 * holds the actions the status allows: a draft is saved and published; a scheduled or published
 * post is saved, and its other actions are in "More actions". Every action that cannot be undone
 * is confirmed.
 */
export function AdminBlogEditorScreen(props: AdminBlogEditorScreenProps): JSX.Element {
  const { navigate } = props
  const t = useAdminText()
  const back = { href: ADMIN_BLOG_PATHS.list, label: t.t(`AdminBlogEditor.back`) }
  const title = t.t(`AdminBlogEditor.post`)
  if (props.notFound) {
    return (
      <Stack>
        <PageHeader back={back} navigate={navigate} title={title} />
        <EmptyState
          title={t.t(`AdminBlogEditor.notFound`)}
          description={t.t(`AdminBlogEditor.notFoundHint`)}
          action={
            <Button href={ADMIN_BLOG_PATHS.list} navigate={navigate}>
              {t.t(`AdminBlogEditor.allPosts`)}
            </Button>
          }
        />
      </Stack>
    )
  }
  if (props.loadError) {
    return (
      <Stack>
        <PageHeader back={back} navigate={navigate} title={title} />
        <div class="flex flex-col items-center gap-3" data-e2e="admin-blog-load-error">
          <ErrorState message={t.t(`AdminBlogEditor.loadError`)} />
          <Button variant="secondary" onClick={props.onRetry}>
            {t.t(`AdminBlogEditor.retry`)}
          </Button>
        </div>
      </Stack>
    )
  }
  if (props.loading) {
    return (
      <Stack>
        <PageHeader back={back} navigate={navigate} title={title} />
        <div role="status" aria-label={t.t(`AdminBlogEditor.loading`)}>
          <LoadingSkeleton rows={6} />
        </div>
      </Stack>
    )
  }
  return <Editor {...props} />
}

/** The words beside the status, as catalog keys: whether what is on the page is saved. */
const SAVE_WORDS: Record<BlogSaveStatus, string> = {
  saved: `AdminBlogEditor.saved`,
  saving: `AdminBlogEditor.saving`,
  failed: `AdminBlogEditor.saveFailed`,
  unsaved: `AdminBlogEditor.unsaved`,
}

function Editor(props: AdminBlogEditorScreenProps): JSX.Element {
  const { post, value, onChange, navigate } = props
  const t = useAdminText()
  // The fields' messages in the operator's language; the effect below reads which fields have one.
  const errors = props.errors
  const message = (field: BlogField) => blogErrorText(t, errors[field])
  const status: BlogPostStatus = post?.status ?? `draft`
  const locked = post?.publishedAt != null
  const [tab, setTab] = useState(`write`)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const saving = props.saveStatus === `saving`
  const root = useRef<HTMLDivElement>(null)

  // A new post's first job is its title, so opening `/blog/new` puts focus straight in it.
  const isNew = post === null
  useEffect(() => {
    if (!isNew || props.dialog !== null || firstBlogError(errors) !== null) return
    root.current?.querySelector<HTMLElement>(`#${blogFieldId(`title`)}`)?.focus()
  }, [isNew])

  // A message on a settings field opens the folded settings, then focus goes to the first field in
  // error, in the page's order, so the reader lands on what to fix.
  useEffect(() => {
    const first = firstBlogError(errors)
    if (first === null) return
    if (BLOG_SETTINGS_FIELDS.has(first)) setSettingsOpen(true)
    if (first === `bodyMd`) setTab(`write`)
    queueMicrotask(() =>
      root.current?.querySelector<HTMLElement>(`#${blogFieldId(first)}`)?.focus()
    )
  }, [errors])

  // A save disables the form, which drops focus out of the field being typed in. Once it is done,
  // the field and its caret come back, so the next words typed after Ctrl S land where they were
  // meant to. A save refused with a field error leaves focus to the error instead.
  const resume = useRef<{ id: string; start: number | null; end: number | null } | null>(null)
  const save = () => {
    const field = root.current?.ownerDocument.activeElement
    resume.current = field && root.current?.contains(field) && field.id &&
        (field.tagName === `INPUT` || field.tagName === `TEXTAREA`)
      ? {
        id: field.id,
        start: (field as HTMLInputElement).selectionStart,
        end: (field as HTMLInputElement).selectionEnd,
      }
      : null
    props.onSave()
  }
  useEffect(() => {
    const back = resume.current
    if (saving || back === null) return
    resume.current = null
    if (firstBlogError(errors) !== null) return
    // A task later, after the app's route announcer: the first save of a new post moves the page
    // to the post's own address in the same round of effects, and the announcer would otherwise
    // take focus to the page's heading after this.
    const timer = setTimeout(() => {
      const field = root.current?.querySelector<HTMLInputElement>(`[id="${back.id}"]`)
      if (!field) return
      field.focus()
      if (back.start !== null) field.setSelectionRange(back.start, back.end ?? back.start)
    })
    return () => clearTimeout(timer)
  }, [saving])

  // Publishing, unscheduling or unpublishing removes the button that opened the dialog, so focus
  // would fall to the page's body. Once a dialog has closed and the post's status has moved, focus
  // goes to the page's title instead. A dialog closed without a change gives focus back itself.
  const statusAtDialog = useRef<BlogPostStatus | null>(null)
  const dialogWasOpen = useRef(false)
  useEffect(() => {
    const opened = props.dialog !== null && !dialogWasOpen.current
    dialogWasOpen.current = props.dialog !== null
    if (opened) statusAtDialog.current = status
    if (props.dialog !== null) return
    const before = statusAtDialog.current
    if (before === null || before === status) return
    statusAtDialog.current = null
    const title = root.current?.ownerDocument.querySelector<HTMLElement>(
      `[data-e2e=admin-blog-editor-title]`,
    )
    if (!title) return
    title.tabIndex = -1
    title.focus()
  }, [status, props.dialog])

  // "Line N" and "Go to line N" open Write; once it is drawn, the textarea selects that line.
  const [goingTo, setGoingTo] = useState<{ line: number } | null>(null)
  const goTo = (line: number) => {
    setTab(`write`)
    setGoingTo({ line })
  }
  const body = () =>
    root.current?.querySelector<HTMLTextAreaElement>(`#${blogFieldId(`bodyMd`)}`) ?? null
  useEffect(() => {
    if (goingTo === null) return
    const textarea = body()
    if (textarea) selectTextareaLine(textarea, goingTo.line)
    setGoingTo(null)
  }, [goingTo, tab])
  // F8 and Shift+F8 in the textarea jump to the next and the previous problem.
  const jump = (event: JSX.TargetedKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== `F8` || event.altKey || event.ctrlKey || event.metaKey) return
    const line = nextProblemLine(props.problems, caretLine(event.currentTarget), event.shiftKey)
    if (line === null) return
    event.preventDefault()
    selectTextareaLine(event.currentTarget, line)
  }
  // The publish dialog's "Go to problems": the dialog closes and gives focus back to its opener,
  // then focus moves on to the panel's first row.
  const goToProblems = () => {
    props.onCloseDialog()
    setTimeout(() =>
      root.current?.querySelector<HTMLElement>(`#${BLOG_PROBLEMS_ID} button`)?.focus()
    )
  }
  // History's "Restore this version": the fields change, the dialog closes, and focus moves to the
  // title, the first field a version holds, so the keyboard carries on from the top of the form.
  const restoreRevision = (revision: BlogRevision) => {
    props.onRestoreRevision(revision)
    setTimeout(() => root.current?.querySelector<HTMLElement>(`#blog-title`)?.focus())
  }

  const edit = (patch: Partial<BlogDraft>) => onChange({ ...value, ...patch })
  const openPreview = (next: string) => {
    setTab(next)
    if (next === `preview`) props.onPreview()
  }

  const saveLabel = t.t(
    status === `draft` ? `AdminBlogEditor.saveDraft` : `AdminBlogEditor.saveChanges`,
  )
  const saveButton = (extra: string) => (
    <Button
      type="submit"
      variant={status === `draft` ? `secondary` : `primary`}
      class={extra}
      busy={saving}
      busyLabel={t.t(`AdminBlogEditor.saving`)}
      hotkey="mod+s"
      disabled={props.conflict}
      data-e2e="admin-blog-save"
    >
      {saveLabel}
    </Button>
  )
  // On a phone the header keeps icon actions only; the save button sits under the text instead.
  const headerSave = <div class="hidden sm:block">{saveButton(``)}</div>
  const actions = status === `draft`
    ? (
      <div class="flex items-center gap-2">
        {headerSave}
        <PageAction
          label={t.t(`AdminBlogEditor.publish`)}
          Icon={IconGlobe}
          disabled={props.conflict || saving}
          onClick={() => props.onOpenDialog(`publish`)}
          dataE2E="admin-blog-publish"
        />
      </div>
    )
    : headerSave

  const menu = post && (
    <>
      {status === `scheduled` && (
        <>
          <DropdownItem
            onClick={() => props.onOpenDialog(`publish-now`)}
            dataE2E="admin-blog-publish-now"
          >
            {t.t(`AdminBlogEditor.publishNow`)}
          </DropdownItem>
          <DropdownItem
            onClick={() => props.onOpenDialog(`reschedule`)}
            dataE2E="admin-blog-reschedule"
          >
            {t.t(`AdminBlogEditor.changeTime`)}
          </DropdownItem>
          <DropdownItem
            onClick={() => props.onOpenDialog(`unschedule`)}
            dataE2E="admin-blog-unschedule"
          >
            {t.t(`AdminBlogEditor.unschedule`)}
          </DropdownItem>
        </>
      )}
      {status === `published` && (
        <>
          {props.siteUrl && (
            <DropdownItem
              href={`${props.siteUrl}${blogPostPath(post)}`}
              dataE2E="admin-blog-view"
            >
              {t.t(`AdminBlogEditor.viewOnSite`)}
            </DropdownItem>
          )}
          <DropdownItem
            onClick={() => props.onOpenDialog(`change-url`)}
            dataE2E="admin-blog-change-url"
          >
            {t.t(`AdminBlogEditor.changeUrl`)}
          </DropdownItem>
          <DropdownItem
            onClick={() => props.onOpenDialog(`unpublish`)}
            dataE2E="admin-blog-unpublish"
          >
            {t.t(`AdminBlogEditor.unpublish`)}
          </DropdownItem>
        </>
      )}
      <DropdownItem
        onClick={() => props.onOpenDialog(`history`)}
        dataE2E="admin-blog-history-open"
      >
        {t.t(`AdminBlogEditor.history`)}
      </DropdownItem>
      <DropdownItem
        danger
        onClick={() => props.onOpenDialog(`delete`)}
        dataE2E="admin-blog-delete"
      >
        {t.t(`AdminBlogEditor.deletePost`)}
      </DropdownItem>
    </>
  )

  const length = blogWordCount(value.bodyMd)
  return (
    <>
      <ScreenForm pending={saving} onSubmit={save}>
        <Stack>
          <PageHeader
            back={{ href: ADMIN_BLOG_PATHS.list, label: t.t(`AdminBlogEditor.back`) }}
            navigate={navigate}
            title={t.t(post ? `AdminBlogEditor.editPost` : `AdminBlogEditor.newPost`)}
            titleDataE2E="admin-blog-editor-title"
            subtitle={
              <span class="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                <BlogStatusBadge status={status} />
                <span
                  role="status"
                  class={props.saveStatus === `failed` ? `text-danger` : undefined}
                  data-e2e="admin-blog-saved"
                >
                  {post || props.saveStatus !== `unsaved` ? t.t(SAVE_WORDS[props.saveStatus]) : ``}
                </span>
              </span>
            }
            action={actions}
            menu={menu}
            menuDataE2E="admin-blog-menu"
          />
          {props.conflict && (
            <Notice
              tone="warning"
              title={t.t(`AdminBlogEditor.conflictTitle`)}
              data-e2e="admin-blog-conflict"
            >
              <span class="flex flex-wrap items-center gap-3">
                {t.t(`AdminBlogEditor.conflictText`)}
                <Button type="button" variant="secondary" size="sm" onClick={props.onReload}>
                  {t.t(`AdminBlogEditor.reload`)}
                </Button>
              </span>
            </Notice>
          )}
          {errors.form && <ErrorState message={errors.form} />}
          {/* minmax(0,1fr): an auto column grows to the textarea's longest line, such as a URL. */}
          <div
            ref={root}
            class="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]"
          >
            <Stack>
              <Field
                id={blogFieldId(`title`)}
                label={t.t(`AdminBlogEditor.title`)}
                hint={t.t(`AdminBlogEditor.titleHint`)}
                error={message(`title`)}
              >
                <Input
                  class="h-14 text-lg font-semibold"
                  data-e2e="admin-blog-title-field"
                  {...postText(value.language)}
                  maxLength={BLOG_TITLE_MAX_LENGTH}
                  autocomplete="off"
                  value={value.title}
                  onInput={(e) => edit({ title: e.currentTarget.value })}
                />
              </Field>
              <Stack gap="sm">
                <span class="text-sm font-medium text-foreground" id="blog-body-label">
                  {t.t(`AdminBlogEditor.post`)}
                </span>
                <Tabs
                  label={t.t(`AdminBlogEditor.post`)}
                  active={tab}
                  onChange={openPreview}
                  tabs={[
                    {
                      id: `write`,
                      label: t.t(`AdminBlogEditor.write`),
                      content: (
                        <Stack gap="sm">
                          <AdminBlogImage control={props.image} textarea={body} />
                          <Field
                            id={blogFieldId(`bodyMd`)}
                            label={<span class="sr-only">{t.t(`AdminBlogEditor.bodyLabel`)}</span>}
                            hint={props.figureExample
                              ? (
                                <Rich
                                  parts={t.parts(`AdminBlogEditor.bodyHintFigures`, {
                                    example: props.figureExample,
                                  })}
                                  tags={{
                                    code: (text) => (
                                      <code class="font-mono" translate={false}>{text}</code>
                                    ),
                                  }}
                                />
                              )
                              : t.t(`AdminBlogEditor.bodyHint`)}
                            error={message(`bodyMd`)}
                          >
                            <Textarea
                              data-e2e="admin-blog-body"
                              {...postText(value.language)}
                              class="min-h-80 font-mono text-sm field-sizing-content"
                              rows={16}
                              maxLength={BLOG_BODY_MAX_LENGTH}
                              value={value.bodyMd}
                              onInput={(e) => edit({ bodyMd: e.currentTarget.value })}
                              onKeyDown={jump}
                            />
                          </Field>
                        </Stack>
                      ),
                    },
                    {
                      id: `preview`,
                      label: t.t(`AdminBlogEditor.preview`),
                      content: <PreviewPanel {...props} onGoTo={goTo} />,
                    },
                  ]}
                />
                <BlogProblemsPanel problems={props.problems} onSelect={goTo} />
                {length.count > 0 && (
                  <p class="text-sm text-muted" data-e2e="admin-blog-words">
                    {t.t(
                      length.unit === `words`
                        ? `AdminBlogEditor.wordsRead`
                        : `AdminBlogEditor.charactersRead`,
                      { count: length.count, minutes: readingMinutes(value.bodyMd) },
                    )}
                  </p>
                )}
              </Stack>
            </Stack>
            <BlogEditorSettings
              {...props}
              locked={locked}
              open={settingsOpen}
              onToggle={() => setSettingsOpen(!settingsOpen)}
            />
          </div>
          {/* A phone's save button, after the settings, so the last field leads to it. */}
          <div class="sm:hidden">{saveButton(`min-h-11 w-full`)}</div>
        </Stack>
      </ScreenForm>
      <Dialogs {...props} onGoToProblems={goToProblems} onRestore={restoreRevision} />
    </>
  )
}

/**
 * The Preview tab: the body as the public page renders it, in the same `Prose` styles, with its
 * figures live, and a warning where a tag will not show.
 */
function PreviewPanel(
  props: AdminBlogEditorScreenProps & { onGoTo: (line: number) => void },
): JSX.Element {
  const { preview, value } = props
  const t = useAdminText()
  if (props.previewError) {
    return (
      <div class="flex flex-col items-center gap-3 py-6" data-e2e="admin-blog-preview-error">
        <ErrorState message={t.t(`AdminBlogEditor.previewError`)} />
        <Button type="button" variant="secondary" onClick={props.onPreview}>
          {t.t(`AdminBlogEditor.retry`)}
        </Button>
      </div>
    )
  }
  if (preview === null || props.previewPending) {
    return (
      <div role="status" aria-label={t.t(`AdminBlogEditor.rendering`)} class="py-4">
        <LoadingSkeleton rows={6} />
      </div>
    )
  }
  const points = value.tldr.map((point) => point.trim()).filter((point) => point !== ``)
  return (
    <article
      class="flex flex-col gap-6 rounded-primary border border-subtle bg-surface px-4 py-6 sm:px-8"
      translate={false}
      data-e2e="admin-blog-preview"
      {...postText(value.language)}
    >
      {value.topic.trim() && (
        <p class="text-xs font-semibold uppercase tracking-wide text-muted">{value.topic.trim()}</p>
      )}
      {/* h2 under the page's h1 "Edit post", so the key points' h3 does not skip a level. */}
      <h2 class="text-3xl font-bold tracking-tight text-foreground wrap-anywhere">
        {value.title.trim() || t.t(`AdminBlogEditor.untitled`)}
      </h2>
      <TldrBox items={points} headingLevel={3} />
      {preview.parts.some((part) => part.kind !== `html` || part.html.trim())
        ? (
          <div class="flex min-w-0 flex-col gap-4">
            {preview.parts.map((part, index) =>
              part.kind === `html`
                ? (
                  <Prose
                    key={index}
                    class="[&>h2:first-child]:mt-8 [&>h3:first-child]:mt-4"
                    html={part.html}
                  />
                )
                : part.kind === `figure`
                ? <div key={part.id}>{part.node}</div>
                : (
                  <BlogProblemMarker
                    key={`problem-${part.line}`}
                    line={part.line}
                    problems={props.problems}
                    onGoTo={props.onGoTo}
                  />
                )
            )}
          </div>
        )
        : <p class="text-muted">{t.t(`AdminBlogEditor.emptyPost`)}</p>}
    </article>
  )
}
