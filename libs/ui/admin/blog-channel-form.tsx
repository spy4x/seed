import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { slugify } from "@spy4x/platform/universal/text"
import { Button } from "@spy4x/preact-ui/button"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Input, Select } from "@spy4x/preact-ui/input"
import { languageName } from "@spy4x/preact-ui/language-picker"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { RadioGroup } from "@spy4x/preact-ui/radio"
import { ToggleChips } from "@spy4x/preact-ui/toggle-chips"
import { ToggleField } from "@spy4x/preact-ui/toggle-field"
import { type Language, SITE_LANGUAGES } from "@domain/identity"
import {
  type AdminBlogChannelsResponse,
  BLOG_AUTOMATIC_KINDS,
  BLOG_CHANNEL_ADDRESS_MAX_LENGTH,
  BLOG_CHANNEL_KINDS,
  BLOG_CHANNEL_NAME_MAX_LENGTH,
  BLOG_CHANNEL_UTM_SOURCE_MAX_LENGTH,
  BLOG_FULL_COPY_KINDS,
  type BlogChannel,
  type BlogChannelKind,
  channelPostCount,
} from "@domain/blog"
import { ListEmpty } from "../notes/notes-screen.tsx"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"
import { ADMIN_BLOG_SHARING_PATHS, blogChannelKindName, channelLiteral } from "./blog-channels.tsx"

/** The address field's hint for each kind (a catalog key). */
const ADDRESS_HINTS: Record<BlogChannelKind, string> = {
  devto: `AdminBlogChannels.addressProfile`,
  telegram: `AdminBlogChannels.addressTelegram`,
  mastodon: `AdminBlogChannels.addressMastodon`,
  bluesky: `AdminBlogChannels.addressBluesky`,
  hashnode: `AdminBlogChannels.addressProfile`,
  linkedin: `AdminBlogChannels.addressProfile`,
  youtube: `AdminBlogChannels.addressYoutube`,
  x: `AdminBlogChannels.addressProfile`,
  reddit: `AdminBlogChannels.addressReddit`,
  hackernews: `AdminBlogChannels.addressHackernews`,
  newsletter: `AdminBlogChannels.addressNewsletter`,
  other: `AdminBlogChannels.addressOther`,
}

/** Which posts a channel takes: every one, or those from its start on. */
export type BlogChannelWhich = `all` | `from`

/** What the channel form's fields hold. */
export interface BlogChannelFormValue {
  name: string
  kind: BlogChannelKind
  address: string
  utmSource: string
  /** Whether the operator typed the source tag; until then it follows the name. */
  utmEdited: boolean
  addUtm: boolean
  /** "Post automatically", kept while a kind that cannot post is picked. */
  autoPost: boolean
  /** Days to wait before posting a full copy, kept in state while hidden. */
  copyDelayDays: string
  languages: Language[]
  which: BlogChannelWhich
}

/** The form's errors, by field, and for the form as a whole. */
export type BlogChannelFormErrors = Partial<
  Record<`name` | `copyDelayDays` | `address` | `utmSource` | `languages` | `form`, string>
>

/** A blank form: a newsletter takes posts from today on, every other kind all posts. */
export function blankChannelForm(kind: BlogChannelKind = `reddit`): BlogChannelFormValue {
  return {
    name: ``,
    kind,
    address: ``,
    utmSource: ``,
    utmEdited: false,
    addUtm: kind !== `hackernews`,
    autoPost: true,
    copyDelayDays: `0`,
    languages: [`en`],
    which: kind === `newsletter` ? `from` : `all`,
  }
}

/** The form's fields for a saved channel. */
export function channelForm(channel: BlogChannel): BlogChannelFormValue {
  return {
    name: channel.name,
    kind: channel.kind,
    address: channel.address,
    utmSource: channel.utmSource,
    utmEdited: true,
    addUtm: channel.addUtm,
    autoPost: BLOG_AUTOMATIC_KINDS.has(channel.kind) ? channel.autoPost : true,
    copyDelayDays: String(channel.copyDelayDays),
    languages: [...channel.languages],
    which: channel.startsAt === null ? `all` : `from`,
  }
}

/** The field ids, so a refused field can take focus. */
export function blogChannelFieldId(field: string): string {
  return `blog-channel-${field}`
}

export interface AdminBlogChannelScreenProps {
  /** The channel as saved, or `null` on the create page. */
  channel: BlogChannel | null
  loading: boolean
  notFound: boolean
  value: BlogChannelFormValue
  onChange: (value: BlogChannelFormValue) => void
  errors: BlogChannelFormErrors
  saving: boolean
  onSave: () => void
  /** Every live post's language and time, for the hint under "Which posts". */
  livePosts: AdminBlogChannelsResponse[`livePosts`]
  /** The time "Posts from today on" starts at on a new channel. */
  now: string
  navigate?: Navigate
}

/**
 * One sharing channel on a page of its own, at `/blog/channels/new` and `/blog/channels/:id`: its
 * name, type, address, source tag, languages and which posts it takes. The address's hint follows
 * the type, the source tag follows the name until typed, and the hint under "Which posts" says how
 * many live posts the choice lists it on. A refused field gets focus.
 */
export function AdminBlogChannelScreen(props: AdminBlogChannelScreenProps): JSX.Element {
  const { channel, value, errors, navigate } = props
  const t = useAdminText()
  const back = {
    href: ADMIN_BLOG_SHARING_PATHS.channels,
    label: t.t(`AdminBlogChannels.backToChannels`),
  }
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const first = [`name`, `copyDelayDays`, `address`, `utmSource`, `languages`].find((field) =>
      errors[field as keyof BlogChannelFormErrors]
    )
    if (!first) return
    const target = root.current?.querySelector<HTMLElement>(
      first === `languages`
        ? `[data-e2e=blog-channel-languages] button`
        : `#${blogChannelFieldId(first)}`,
    )
    target?.focus()
  }, [errors])

  if (props.notFound || (props.loading && !channel)) {
    return (
      <Stack gap="xl">
        <PageHeader back={back} navigate={navigate} title={t.t(`AdminBlogChannels.editTitle`)} />
        {props.notFound
          ? (
            <div data-e2e="blog-channel-not-found">
              <ListEmpty
                title={t.t(`AdminBlogChannels.notFound`)}
                description={t.t(`AdminBlogChannels.notFoundHint`)}
                action={
                  <Button href={back.href} navigate={navigate} variant="outline">
                    {back.label}
                  </Button>
                }
              />
            </div>
          )
          : (
            <div role="status" aria-label={t.t(`AdminBlogChannels.loadingChannel`)}>
              <LoadingSkeleton rows={4} class="max-w-md" />
            </div>
          )}
      </Stack>
    )
  }

  const startsAt = value.which === `all` ? null : channel?.startsAt ?? props.now
  const count = channelPostCount(props.livePosts, value.languages, startsAt)
  const hackerNews = value.kind === `hackernews`
  return (
    <div ref={root}>
      <Stack gap="xl">
        <PageHeader
          back={back}
          navigate={navigate}
          title={channel ? channel.name : t.t(`AdminBlogChannels.newTitle`)}
          titleDataE2E="blog-channel-title"
        />
        <ScreenForm pending={props.saving} onSubmit={props.onSave}>
          <Stack class="max-w-md">
            <Field
              id={blogChannelFieldId(`name`)}
              label={t.t(`AdminBlogChannels.name`)}
              hint={t.t(`AdminBlogChannels.nameHint`)}
              error={errors.name}
              required
            >
              <Input
                name="name"
                data-e2e="blog-channel-name"
                autocomplete="off"
                maxLength={BLOG_CHANNEL_NAME_MAX_LENGTH}
                value={value.name}
                onInput={(event) => {
                  const name = event.currentTarget.value
                  props.onChange({
                    ...value,
                    name,
                    utmSource: value.utmEdited
                      ? value.utmSource
                      : slugify(name).slice(0, BLOG_CHANNEL_UTM_SOURCE_MAX_LENGTH),
                  })
                }}
                required
              />
            </Field>
            <Field
              id={blogChannelFieldId(`kind`)}
              label={t.t(`AdminBlogChannels.kind`)}
              hint={t.t(`AdminBlogChannels.kindHint`)}
            >
              <Select
                name="kind"
                data-e2e="blog-channel-kind"
                value={value.kind}
                options={BLOG_CHANNEL_KINDS.map((kind) => ({
                  value: kind,
                  label: blogChannelKindName(t, kind),
                }))}
                onChange={(event) => {
                  const kind = event.currentTarget.value as BlogChannelKind
                  // A new channel takes the new kind's defaults until it is saved once.
                  const fresh = channel === null
                  props.onChange({
                    ...value,
                    kind,
                    address: kind === `hackernews` ? `news.ycombinator.com` : value.address,
                    addUtm: fresh ? kind !== `hackernews` : value.addUtm,
                    which: fresh ? (kind === `newsletter` ? `from` : `all`) : value.which,
                  })
                }}
              />
            </Field>
            {BLOG_AUTOMATIC_KINDS.has(value.kind) && (
              <div data-e2e="blog-channel-auto-post">
                <ToggleField
                  id={blogChannelFieldId(`autoPost`)}
                  label={t.t(`AdminBlogChannels.autoPost`)}
                  value={value.autoPost}
                  onChange={(autoPost) => props.onChange({ ...value, autoPost })}
                  description={t.t(
                    value.autoPost
                      ? `AdminBlogChannels.autoPostOn`
                      : `AdminBlogChannels.autoPostOff`,
                  )}
                />
              </div>
            )}
            {BLOG_FULL_COPY_KINDS.has(value.kind) && value.autoPost && (
              <Field
                id={blogChannelFieldId(`copyDelayDays`)}
                label={t.t(`AdminBlogChannels.copyDelay`)}
                hint={t.t(`AdminBlogChannels.copyDelayHint`)}
                error={errors.copyDelayDays}
              >
                <Input
                  name="copyDelayDays"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  autocomplete="off"
                  class="w-28 tabular-nums"
                  data-e2e="blog-channel-copy-delay"
                  value={value.copyDelayDays}
                  onInput={(event) =>
                    props.onChange({ ...value, copyDelayDays: event.currentTarget.value })}
                />
              </Field>
            )}
            <Field
              id={blogChannelFieldId(`address`)}
              label={t.t(`AdminBlogChannels.address`)}
              hint={
                <Rich
                  parts={t.parts(ADDRESS_HINTS[value.kind])}
                  tags={{ example: channelLiteral }}
                />
              }
              error={errors.address}
              required={!hackerNews}
            >
              <Input
                name="address"
                data-e2e="blog-channel-address"
                autocomplete="off"
                inputMode={value.kind === `reddit` || value.kind === `mastodon` ||
                    value.kind === `bluesky`
                  ? `text`
                  : `url`}
                class="font-mono"
                maxLength={BLOG_CHANNEL_ADDRESS_MAX_LENGTH}
                readOnly={hackerNews}
                value={hackerNews ? `news.ycombinator.com` : value.address}
                onInput={(event) =>
                  props.onChange({ ...value, address: event.currentTarget.value })}
                required={!hackerNews}
              />
            </Field>
            <Field
              id={blogChannelFieldId(`utmSource`)}
              label={t.t(`AdminBlogChannels.source`)}
              hint={t.t(`AdminBlogChannels.sourceHint`)}
              error={errors.utmSource}
              required
            >
              <Input
                name="utmSource"
                data-e2e="blog-channel-source"
                autocomplete="off"
                class="font-mono"
                maxLength={BLOG_CHANNEL_UTM_SOURCE_MAX_LENGTH}
                value={value.utmSource}
                onInput={(event) =>
                  props.onChange({
                    ...value,
                    utmSource: event.currentTarget.value,
                    utmEdited: true,
                  })}
                required
              />
            </Field>
            <ToggleField
              id={blogChannelFieldId(`addUtm`)}
              label={t.t(`AdminBlogChannels.addUtm`)}
              value={value.addUtm}
              onChange={(addUtm) => props.onChange({ ...value, addUtm })}
              description={value.addUtm
                ? (
                  <Rich
                    parts={t.parts(`AdminBlogChannels.sourcePreview`, {
                      tag: value.utmSource || `…`,
                    })}
                    tags={{ tag: channelLiteral }}
                  />
                )
                : t.t(`AdminBlogChannels.addUtmOff`)}
            />
            <Field
              id={blogChannelFieldId(`languages`)}
              label={t.t(`AdminBlogChannels.languages`)}
              hint={t.t(`AdminBlogChannels.languagesHint`)}
              error={errors.languages}
              labelFor={false}
            >
              <div data-e2e="blog-channel-languages">
                <ToggleChips
                  ariaLabel={t.t(`AdminBlogChannels.languages`)}
                  options={[...new Set([...SITE_LANGUAGES, ...value.languages])].map((
                    language,
                  ) => ({
                    value: language,
                    label: languageName(language),
                  }))}
                  value={value.languages}
                  onChange={(languages) =>
                    props.onChange({ ...value, languages: languages as Language[] })}
                />
              </div>
            </Field>
            <div class="flex flex-col gap-2">
              <RadioGroup
                legend={t.t(`AdminBlogChannels.which`)}
                name="which"
                data-e2e="blog-channel-which"
                options={[
                  { value: `all`, label: t.t(`AdminBlogChannels.whichAll`) },
                  { value: `from`, label: t.t(`AdminBlogChannels.whichToday`) },
                ]}
                value={value.which}
                onChange={(which) => props.onChange({ ...value, which: which as BlogChannelWhich })}
              />
              <p class="text-sm text-muted" aria-live="polite" data-e2e="blog-channel-count">
                {t.t(`AdminBlogChannels.whichHint`, { count })}
              </p>
            </div>
            <ErrorState message={errors.form ?? null} />
            <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button
                href={back.href}
                navigate={navigate}
                variant="ghost"
                class="min-h-11 w-full sm:min-h-9 sm:w-auto"
              >
                {t.t(`AdminBlogChannels.cancel`)}
              </Button>
              <Button
                type="submit"
                class="min-h-11 w-full sm:min-h-9 sm:w-auto"
                data-e2e="blog-channel-save"
                busy={props.saving}
                busyLabel={t.t(`AdminBlogChannels.saving`)}
              >
                {t.t(`AdminBlogChannels.save`)}
              </Button>
            </div>
          </Stack>
        </ScreenForm>
      </Stack>
    </div>
  )
}
