import type { ComponentChildren, JSX } from "preact"
import { useState } from "preact/hooks"
import { IconChevronDown } from "@spy4x/preact-icons"
import { Checkbox } from "@spy4x/preact-ui/checkbox"
import { Combobox } from "@spy4x/preact-ui/combobox"
import { Field } from "@spy4x/preact-ui/field"
import { useFormat } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Input, Select, Textarea } from "@spy4x/preact-ui/input"
import { languageName } from "@spy4x/preact-ui/language-picker"
import { Link } from "@spy4x/preact-ui/link"
import { ListField } from "@spy4x/preact-ui/list-field"
import { Button } from "@spy4x/preact-ui/button"
import { textDirection } from "@spy4x/platform/universal/i18n"
import {
  BLOG_AUTHOR_URL_MAX_LENGTH,
  BLOG_COVER_ALT_MAX_LENGTH,
  BLOG_COVER_URL_MAX_LENGTH,
  BLOG_DESCRIPTION_MAX_LENGTH,
  BLOG_INTRO_MAX_LENGTH,
  BLOG_RELATED_FEATURE_MAX_LENGTH,
  BLOG_SEO_TITLE_MAX_LENGTH,
  BLOG_SLUG_MAX_LENGTH,
  BLOG_TLDR_ITEM_MAX_LENGTH,
  BLOG_TLDR_MAX,
  BLOG_TOPIC_MAX_LENGTH,
  type BlogField,
  blogPostPath,
  isHttpsUrl,
  isNewsletterHeld,
} from "@domain/blog"
import { type Language, SITE_LANGUAGES } from "@domain/identity"
import {
  BLOG_DESCRIPTION_SHOWN,
  BLOG_SEO_TITLE_SHOWN,
  type BlogDraft,
  blogErrorText,
  blogFieldId,
  postText,
  translationPatch,
} from "./blog-draft.ts"
import type { AdminBlogEditorScreenProps } from "./blog-editor.tsx"
import { ADMIN_BLOG_PATHS } from "./blog-list.tsx"
import { useAdminText } from "../shell/+lib.ts"

/** A field's counter: `112 of 155`, in the warning colour past what search results show. */
function Counter({ length, shown, id }: { length: number; shown: number; id: string }) {
  const t = useAdminText()
  return (
    <span id={id} class={`whitespace-nowrap ${length > shown ? `text-warning` : ``}`}>
      {t.t(`AdminBlogEditor.counter`, { length, shown })}
    </span>
  )
}

/**
 * The settings column: where publishing stands, then four groups in the order of the design:
 * the address and language, the summary, the cover and the links. Below `lg` it folds
 * under "Post settings".
 */
export function BlogEditorSettings(
  props: AdminBlogEditorScreenProps & { locked: boolean; open: boolean; onToggle: () => void },
): JSX.Element {
  const { value, onChange, locked, post } = props
  const t = useAdminText()
  const message = (field: BlogField) => blogErrorText(t, props.errors[field])
  const edit = (patch: Partial<BlogDraft>) => onChange({ ...value, ...patch })
  const description = Array.from(value.description).length
  const seo = Array.from(value.seoTitle).length
  // A published post's address carries its language: where a new language moves it.
  const movedTo = locked && post && value.language !== post.language
    ? blogPostPath({ language: value.language, slug: post.slug })
    : null
  const selectedOriginal = value.translationOf === ``
    ? null
    : props.selectedOriginal?.id === value.translationOf
    ? props.selectedOriginal
    : props.originals.find((entry) => entry.id === value.translationOf) ?? null
  const matchedInList = selectedOriginal === null
    ? null
    : props.originals.find((entry) => entry.id === selectedOriginal.id) ?? null
  const comboboxValue = value.translationOf === `` ? null : matchedInList ?? selectedOriginal
  const comboboxItems = comboboxValue !== null && matchedInList === null
    ? [comboboxValue, ...props.originals]
    : props.originals
  const languageMismatch = selectedOriginal !== null && selectedOriginal.language === value.language
  return (
    <aside
      aria-label={t.t(`AdminBlogEditor.settings`)}
      class="flex flex-col gap-4 lg:sticky lg:top-6"
    >
      <button
        type="button"
        class="flex min-h-11 items-center justify-between rounded-primary border border-subtle bg-surface px-4 text-start font-medium text-foreground hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:hidden"
        aria-expanded={props.open}
        aria-controls="blog-settings"
        data-e2e="admin-blog-settings-toggle"
        onClick={props.onToggle}
      >
        {t.t(`AdminBlogEditor.settings`)}
        <IconChevronDown
          class={`size-5 transition-transform ${props.open ? `rotate-180` : ``}`}
          aria-hidden="true"
        />
      </button>
      <div
        id="blog-settings"
        class={`${props.open ? `flex` : `hidden`} flex-col gap-8 lg:flex`}
        data-e2e="admin-blog-settings"
      >
        {post && <PublishingFacts {...props} />}
        {post && (
          <Link
            href={`${ADMIN_BLOG_PATHS.post(post.id)}/video`}
            navigate={props.navigate}
            class="pc-link text-sm"
            data-e2e="admin-blog-video-link"
          >
            {t.t(`AdminBlogEditor.videoLink`)}
          </Link>
        )}
        <SettingsGroup
          title={t.t(`AdminBlogEditor.groupAddress`)}
          data-e2e="admin-blog-group-address"
        >
          <Field
            id={blogFieldId(`slug`)}
            label={t.t(`AdminBlogEditor.slug`)}
            hint={locked ? t.t(`AdminBlogEditor.slugLocked`) : value.slug
              ? (
                <Rich
                  parts={t.parts(`AdminBlogEditor.slugHint`, {
                    path: blogPostPath({ language: value.language, slug: value.slug }),
                  })}
                  tags={{ path: (text: string) => <bdi translate={false}>{text}</bdi> }}
                />
              )
              : t.t(`AdminBlogEditor.slugHintEmpty`)}
            error={message(`slug`)}
          >
            <Input
              class="font-mono text-sm"
              data-e2e="admin-blog-slug"
              maxLength={BLOG_SLUG_MAX_LENGTH}
              autocomplete="off"
              spellcheck={false}
              readOnly={locked}
              value={value.slug}
              onInput={(e) => edit({ slug: e.currentTarget.value })}
            />
          </Field>
          <Field
            id={blogFieldId(`language`)}
            label={t.t(`AdminBlogEditor.language`)}
            hint={movedTo !== null
              ? (
                <span data-e2e="admin-blog-language-moves">
                  <Rich
                    parts={t.parts(`AdminBlogEditor.languageMoves`, { path: movedTo })}
                    tags={{ path: (text: string) => <bdi translate={false}>{text}</bdi> }}
                  />
                </span>
              )
              : t.t(`AdminBlogEditor.languageHint`)}
            error={message(`language`)}
          >
            <Select
              data-e2e="admin-blog-language"
              value={value.language}
              // The post's own stays, or the select would show another language than it holds.
              options={[...new Set([...SITE_LANGUAGES, value.language])].map((language) => ({
                value: language,
                label: languageName(language),
              }))}
              onChange={(e) => edit({ language: e.currentTarget.value as Language })}
            />
          </Field>
          <div class="flex flex-col gap-2">
            <Field
              id={blogFieldId(`translationOf`)}
              label={t.t(`AdminBlogEditor.translationOf`)}
              hint={languageMismatch
                ? t.t(`AdminBlogEditor.translationLanguageMismatch`)
                : t.t(`AdminBlogEditor.translationOfHint`)}
              error={message(`translationOf`)}
            >
              {(wiring) => (
                <div data-e2e="admin-blog-translation-of">
                  <Combobox
                    id={wiring.id}
                    aria-describedby={wiring[`aria-describedby`]}
                    aria-invalid={message(`translationOf`) !== undefined || undefined}
                    ariaLabel={t.t(`AdminBlogEditor.translationOf`)}
                    items={comboboxItems}
                    value={comboboxValue}
                    onChange={(next) =>
                      props.onSelectOriginal
                        ? props.onSelectOriginal(next)
                        : edit(translationPatch(next?.id ?? ``, next ? [next] : []))}
                    getLabel={(item) => `${item.title} (${languageName(item.language)})`}
                    filter={(all, q) => {
                      if (q.trim() === ``) return [...all]
                      return comboboxValue !== null && matchedInList === null
                        ? all.filter((entry) => entry !== comboboxValue)
                        : [...all]
                    }}
                    renderOption={(item) => (
                      <span class="flex min-w-0 items-baseline gap-1">
                        <bdi
                          class="min-w-0 truncate"
                          lang={item.language}
                          dir={textDirection(item.language)}
                          translate={false}
                        >
                          {item.title}
                        </bdi>
                        <span class="shrink-0 text-muted">({languageName(item.language)})</span>
                      </span>
                    )}
                    isItemDisabled={(item) => item.language === value.language}
                    placeholder={t.t(`AdminBlogEditor.translationNone`)}
                    showClearButton
                    clearLabel={t.t(`AdminBlogEditor.translationClear`)}
                    loading={props.originalsPending ?? false}
                    loadingMessage={t.t(`AdminBlogEditor.translationLoading`)}
                    emptyMessage={(q) =>
                      props.originalsError
                        ? t.t(`AdminBlogEditor.translationSearchError`)
                        : q.trim() === ``
                        ? t.t(`AdminBlogEditor.translationEmpty`)
                        : t.t(`AdminBlogEditor.translationNoMatch`, { query: q.trim() })}
                    countMessage={(count) => t.t(`AdminBlogEditor.translationCount`, { count })}
                    query={props.originalsQuery}
                    onQueryChange={props.onOriginalsQueryChange}
                    inputClass="text-ellipsis"
                    listboxClass="max-h-60"
                  />
                </div>
              )}
            </Field>
            {props.originalsError && (
              <div
                class="mt-2 flex flex-wrap items-center gap-2"
                data-e2e="admin-blog-originals-error"
              >
                <p class="text-sm text-muted">
                  {t.t(`AdminBlogEditor.translationSearchError`)}
                </p>
                {props.onRetryOriginals && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    class="min-h-11 sm:min-h-9"
                    data-e2e="admin-blog-originals-retry"
                    onClick={props.onRetryOriginals}
                  >
                    {t.t(`AdminBlogEditor.retry`)}
                  </Button>
                )}
              </div>
            )}
          </div>
          <Field
            id={blogFieldId(`topic`)}
            label={t.t(`AdminBlogEditor.topic`)}
            hint={t.t(`AdminBlogEditor.topicHint`)}
            error={message(`topic`)}
          >
            <Input
              data-e2e="admin-blog-topic"
              {...postText(value.language)}
              list="blog-topics"
              maxLength={BLOG_TOPIC_MAX_LENGTH}
              autocomplete="off"
              value={value.topic}
              onInput={(e) => edit({ topic: e.currentTarget.value })}
            />
          </Field>
          <datalist id="blog-topics">
            {props.topics.map((topic) => <option key={topic} value={topic} />)}
          </datalist>
        </SettingsGroup>
        <SettingsGroup
          title={t.t(`AdminBlogEditor.groupSummary`)}
          data-e2e="admin-blog-group-summary"
        >
          <Field
            id={blogFieldId(`description`)}
            label={t.t(`AdminBlogEditor.description`)}
            hint={
              <span class="flex justify-between gap-2">
                <span>{t.t(`AdminBlogEditor.descriptionHint`)}</span>
                <Counter length={description} shown={BLOG_DESCRIPTION_SHOWN} id="blog-desc-count" />
              </span>
            }
            error={message(`description`)}
          >
            <Textarea
              rows={3}
              data-e2e="admin-blog-description"
              {...postText(value.language)}
              maxLength={BLOG_DESCRIPTION_MAX_LENGTH}
              value={value.description}
              onInput={(e) => edit({ description: e.currentTarget.value })}
            />
          </Field>
          <Field
            id={blogFieldId(`seoTitle`)}
            label={t.t(`AdminBlogEditor.seoTitle`)}
            hint={
              <span class="flex justify-between gap-2">
                <span>{t.t(`AdminBlogEditor.seoTitleHint`)}</span>
                <Counter length={seo} shown={BLOG_SEO_TITLE_SHOWN} id="blog-seo-count" />
              </span>
            }
            error={message(`seoTitle`)}
          >
            <Input
              data-e2e="admin-blog-seo-title"
              {...postText(value.language)}
              maxLength={BLOG_SEO_TITLE_MAX_LENGTH}
              autocomplete="off"
              value={value.seoTitle}
              onInput={(e) => edit({ seoTitle: e.currentTarget.value })}
            />
          </Field>
          <ListField
            id={blogFieldId(`tldr`)}
            label={t.t(`AdminBlogEditor.keyPoints`)}
            hint={t.t(`AdminBlogEditor.keyPointsHint`)}
            value={value.tldr}
            onChange={(tldr) => edit({ tldr })}
            max={BLOG_TLDR_MAX}
            maxLength={BLOG_TLDR_ITEM_MAX_LENGTH}
            multiline
            error={message(`tldr`)}
            labels={{
              item: (n) => t.t(`AdminBlogEditor.keyPoint`, { n }),
              remove: (n) => t.t(`AdminBlogEditor.removeKeyPoint`, { n }),
              add: t.t(`AdminBlogEditor.addPoint`),
            }}
          />
          <Field
            id={blogFieldId(`intro`)}
            label={t.t(`AdminBlogEditor.intro`)}
            hint={t.t(`AdminBlogEditor.introHint`)}
            error={message(`intro`)}
          >
            <Textarea
              data-e2e="admin-blog-intro"
              {...postText(value.language)}
              rows={3}
              maxLength={BLOG_INTRO_MAX_LENGTH}
              value={value.intro}
              onInput={(e) => edit({ intro: e.currentTarget.value })}
            />
          </Field>
        </SettingsGroup>
        <CoverSettings {...props} />
        <SettingsGroup title={t.t(`AdminBlogEditor.groupLinks`)} data-e2e="admin-blog-group-links">
          <Field
            id={blogFieldId(`relatedFeature`)}
            label={t.t(`AdminBlogEditor.relatedFeature`)}
            hint={t.t(`AdminBlogEditor.relatedFeatureHint`)}
            error={message(`relatedFeature`)}
          >
            <Input
              data-e2e="admin-blog-related-feature"
              maxLength={BLOG_RELATED_FEATURE_MAX_LENGTH}
              autocomplete="off"
              spellcheck={false}
              value={value.relatedFeature}
              onInput={(e) => edit({ relatedFeature: e.currentTarget.value })}
            />
          </Field>
          <Field
            id={blogFieldId(`authorUrl`)}
            label={t.t(`AdminBlogEditor.authorUrl`)}
            hint={t.t(`AdminBlogEditor.authorUrlHint`)}
            error={message(`authorUrl`)}
          >
            <Input
              type="url"
              inputMode="url"
              data-e2e="admin-blog-author-url"
              maxLength={BLOG_AUTHOR_URL_MAX_LENGTH}
              autocomplete="off"
              spellcheck={false}
              value={value.authorUrl}
              onInput={(e) => edit({ authorUrl: e.currentTarget.value })}
            />
          </Field>
        </SettingsGroup>
      </div>
    </aside>
  )
}

/** One group of the settings column under a muted heading, named by it for screen readers. */
function SettingsGroup(
  props: { title: string; "data-e2e": string; children: ComponentChildren },
): JSX.Element {
  const id = `${props[`data-e2e`]}-heading`
  return (
    <section aria-labelledby={id} class="flex flex-col gap-4" data-e2e={props[`data-e2e`]}>
      <h2 id={id} class="text-sm font-medium text-muted">{props.title}</h2>
      {props.children}
    </section>
  )
}

const fileCoverSrc = (file: string | null): string | null =>
  file !== null ? `/api/admin/blog/covers/${encodeURIComponent(file)}` : null

/**
 * The cover group: the address, its description and a 16:9 thumbnail (or "This picture did not
 * load." when one fails). A translation keeps its own editable cover and notes the original's
 * cover separately when they differ.
 */
function CoverSettings(props: AdminBlogEditorScreenProps): JSX.Element {
  const { value, onChange } = props
  const t = useAdminText()
  const message = (field: BlogField) => blogErrorText(t, props.errors[field])
  const edit = (patch: Partial<BlogDraft>) => onChange({ ...value, ...patch })
  const cover = value.coverUrl.trim()
  const draftFile = props.post?.coverFile ?? null
  const draftSrc = cover !== `` ? (isHttpsUrl(cover) ? cover : null) : fileCoverSrc(draftFile)
  const showAlt = cover !== `` || draftFile !== null
  const showHosted = cover === `` && draftFile !== null
  const showPrivacy = cover !== ``
  // Each failed address is tracked separately so one broken image never hides the other.
  const [broken, setBroken] = useState<ReadonlySet<string>>(() => new Set())
  const markBroken = (src: string) =>
    setBroken((prev) => prev.has(src) ? prev : new Set([...prev, src]))
  const original = value.translationOf === ``
    ? null
    : props.selectedOriginal?.id === value.translationOf
    ? props.selectedOriginal
    : props.originals.find((entry) => entry.id === value.translationOf) ?? null
  const originalHasCover = original !== null &&
    (original.coverFile !== null ||
      (original.coverUrl !== null && original.coverUrl.trim() !== ``))
  const originalSrc = original === null
    ? null
    : original.coverFile !== null
    ? fileCoverSrc(original.coverFile)
    : (original.coverUrl !== null && isHttpsUrl(original.coverUrl.trim())
      ? original.coverUrl.trim()
      : null)
  const sameCover = originalHasCover &&
    ((draftSrc !== null && draftSrc === originalSrc) ||
      (cover === `` && draftFile !== null && draftFile === original.coverFile))
  const titleTags = {
    title: (text: string) => <bdi translate={false}>{text}</bdi>,
  }
  return (
    <SettingsGroup title={t.t(`AdminBlogEditor.groupCover`)} data-e2e="admin-blog-group-cover">
      <Field
        id={blogFieldId(`coverUrl`)}
        label={t.t(`AdminBlogEditor.coverUrl`)}
        hint={t.t(`AdminBlogEditor.coverUrlHint`)}
        error={message(`coverUrl`)}
      >
        <Input
          type="url"
          inputMode="url"
          dir="ltr"
          data-e2e="admin-blog-cover-url"
          maxLength={BLOG_COVER_URL_MAX_LENGTH}
          autocomplete="off"
          value={value.coverUrl}
          onInput={(e) => edit({ coverUrl: e.currentTarget.value })}
        />
      </Field>
      {sameCover && (
        <p class="text-sm text-muted wrap-anywhere" data-e2e="admin-blog-cover-of">
          <Rich
            parts={t.parts(`AdminBlogEditor.coverCopiedFrom`, { title: original.title })}
            tags={titleTags}
          />
        </p>
      )}
      {draftSrc !== null && (
        broken.has(draftSrc)
          ? (
            <p class="text-sm text-muted" role="status" data-e2e="admin-blog-cover-broken">
              {t.t(`AdminBlogEditor.coverBroken`)}
            </p>
          )
          : (
            <img
              key={draftSrc}
              src={draftSrc}
              alt=""
              class="aspect-video w-full rounded-primary border border-subtle bg-hover object-cover"
              loading="lazy"
              referrerpolicy="no-referrer"
              data-e2e="admin-blog-cover-thumbnail"
              onError={() => markBroken(draftSrc)}
            />
          )
      )}
      {showAlt && (
        <Field
          id={blogFieldId(`coverAlt`)}
          label={t.t(`AdminBlogEditor.coverAlt`)}
          hint={t.t(`AdminBlogEditor.coverAltHint`)}
          error={message(`coverAlt`)}
        >
          <Input
            data-e2e="admin-blog-cover-alt"
            {...postText(value.language)}
            maxLength={BLOG_COVER_ALT_MAX_LENGTH}
            autocomplete="off"
            value={value.coverAlt}
            onInput={(e) => edit({ coverAlt: e.currentTarget.value })}
          />
        </Field>
      )}
      {showPrivacy
        ? <p class="text-xs text-muted">{t.t(`AdminBlogEditor.coverPrivacy`)}</p>
        : showHosted && (
          <p class="text-xs text-muted" data-e2e="admin-blog-cover-hosted">
            {t.t(`AdminBlogEditor.coverHosted`)}
          </p>
        )}
      {originalHasCover && !sameCover && (
        <div
          class="flex flex-col gap-3 border-t border-subtle pt-4"
          data-e2e="admin-blog-cover-of"
        >
          <p class="text-sm text-muted wrap-anywhere">
            <Rich
              parts={t.parts(`AdminBlogEditor.coverOriginalOf`, { title: original.title })}
              tags={titleTags}
            />
          </p>
          {originalSrc !== null && (
            broken.has(originalSrc)
              ? (
                <p class="text-sm text-muted" role="status" data-e2e="admin-blog-cover-of-broken">
                  {t.t(`AdminBlogEditor.coverBroken`)}
                </p>
              )
              : (
                <img
                  key={originalSrc}
                  src={originalSrc}
                  alt=""
                  class="aspect-video w-full rounded-primary border border-subtle bg-hover object-cover"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  data-e2e="admin-blog-cover-of-thumbnail"
                  onError={() => markBroken(originalSrc)}
                />
              )
          )}
        </div>
      )}
    </SettingsGroup>
  )
}

/**
 * Where publishing stands: when a scheduled post goes live, when a published one did, its last
 * significant update and the checkbox that sets the next, and the newsletter queue time.
 */
function PublishingFacts(props: AdminBlogEditorScreenProps): JSX.Element | null {
  const { post } = props
  const format = useFormat()
  const t = useAdminText()
  // A post settled without a list has a timestamp even though no email was queued.
  const queuedAt = post?.newsletterList != null ? post.newsletterSentAt : null
  const skipped = post && `newsletterSkipped` in post && post.newsletterSkipped === true
  if (!post || post.status === `draft` && queuedAt === null && !skipped) return null
  const outcome = post.newsletterOutcome
  const count = (value: number | null) =>
    value === null ? t.t(`AdminBlogEditor.unknownCount`) : format.number(value)
  return (
    <section
      aria-label={t.t(`AdminBlogEditor.publishing`)}
      class="flex flex-col gap-2 rounded-primary border border-subtle bg-surface p-4 text-sm"
      data-e2e="admin-blog-publishing"
    >
      {post.status === `scheduled` && post.publishAt && (
        <p>{t.t(`AdminBlogEditor.goesLive`, { date: format.dateTime(post.publishAt) })}</p>
      )}
      {post.status === `published` && post.publishedAt && (
        <p>
          {post.contentUpdatedAt
            ? t.t(`AdminBlogEditor.publishedUpdated`, {
              date: format.date(post.publishedAt),
              updated: format.date(post.contentUpdatedAt),
            })
            : t.t(`AdminBlogEditor.publishedOn`, { date: format.date(post.publishedAt) })}
        </p>
      )}
      {skipped && <p>{t.t(`AdminBlogEditor.newsletterSkipped`)}</p>}
      {queuedAt !== null
        ? (
          <p data-e2e="admin-blog-emailed">
            {t.t(`AdminBlogEditor.emailQueued`, {
              count: post.newsletterRecipients ?? 0,
              date: format.dateTime(queuedAt),
            })}
          </p>
        )
        : isNewsletterHeld(post, props.now.getTime())
        ? <p data-e2e="admin-blog-held">{t.t(`AdminBlogEditor.newsletterHeld`)}</p>
        : post.newsletterList !== null && (
          <p class="text-muted" data-e2e="admin-blog-will-email">
            <Rich
              parts={t.parts(`AdminBlogEditor.willEmail`, { list: post.newsletterList })}
              tags={{ list: (text: string) => <bdi translate={false}>{text}</bdi> }}
            />
          </p>
        )}
      {queuedAt !== null && (outcome
        ? (
          <div>
            <p>
              {outcome.completedAt === null
                ? t.t(`AdminBlogEditor.deliverySoFar`)
                : t.t(`AdminBlogEditor.processingFinished`)}
            </p>
            <p>
              {t.t(`AdminBlogEditor.deliveryCounts`, {
                sent: count(outcome.sent),
                skipped: count(outcome.skipped),
                failed: count(outcome.failed),
              })}
            </p>
            <p>
              {t.t(`AdminBlogEditor.lastAttemptFailed`, {
                failures: count(outcome.lastAttemptFailed),
              })}
            </p>
          </div>
        )
        : <p>{t.t(`AdminBlogEditor.noReport`)}</p>)}
      {post.status === `published` && props.sharing && props.sharing.total > 0 && (
        <p class="flex flex-wrap gap-x-2" data-e2e="admin-blog-shared">
          <span>
            {t.t(`AdminBlogEditor.sharedOn`, {
              done: props.sharing.done,
              total: props.sharing.total,
            })}
            {props.sharing.toDo > 0 &&
              ` · ${t.t(`AdminBlogEditor.sharingToDo`, { count: props.sharing.toDo })}`}
          </span>
          <Link
            href={`${ADMIN_BLOG_PATHS.post(post.id)}/sharing`}
            navigate={props.navigate}
            class="pc-link"
            data-e2e="admin-blog-sharing-link"
          >
            {t.t(`AdminBlogEditor.sharingChecklist`)}
          </Link>
        </p>
      )}
      {post.status === `published` && (
        <Checkbox
          checked={props.significantUpdate}
          data-e2e="admin-blog-significant"
          onChange={(e) => props.onSignificantUpdate(e.currentTarget.checked)}
        >
          {t.t(`AdminBlogEditor.significant`)}
        </Checkbox>
      )}
    </section>
  )
}
