import { Fragment, type JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { IconEllipsisVertical, IconPlus, IconShare } from "@spy4x/preact-icons"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { Dropdown, DropdownItem } from "@spy4x/preact-ui/dropdown"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FilterBar } from "@spy4x/preact-ui/filter-bar"
import { useFormat } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import { languageName } from "@spy4x/preact-ui/language-picker"
import { Link } from "@spy4x/preact-ui/link"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageAction, PageHeader } from "@spy4x/preact-ui/page-header"
import { Isolated } from "@spy4x/preact-ui/bdi"
import type { Translator } from "@spy4x/platform/universal/i18n"
import {
  type AdminBlogChannelRow,
  type AdminBlogChannelsResponse,
  BLOG_AUTO_POST_KEY_MISSING,
  BLOG_AUTO_POST_KEYS,
  BLOG_AUTO_POST_SIGN_IN_EXPIRED,
  type BlogChannelKind,
  channelPostsAutomatically,
  linkedinSignInState,
} from "@domain/blog"
import { ListCard, ListEmpty, MENU_TRIGGER_CLASSES } from "../notes/notes-screen.tsx"
import type { Navigate } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"

export {
  AdminBlogChannelScreen,
  type AdminBlogChannelScreenProps,
  blankChannelForm,
  blogChannelFieldId,
  type BlogChannelFormErrors,
  type BlogChannelFormValue,
  type BlogChannelWhich,
  channelForm,
} from "./blog-channel-form.tsx"

/** The sharing pages in the admin app. */
export const ADMIN_BLOG_SHARING_PATHS = {
  channels: `/blog/channels`,
  newChannel: `/blog/channels/new`,
  channel: (id: string) => `/blog/channels/${encodeURIComponent(id)}`,
  sharing: (postId: string) => `/blog/${encodeURIComponent(postId)}/sharing`,
  needsSharing: `/blog?sharing=todo`,
} as const

/** The command that signs in to LinkedIn again and prints the new keys. */
export const LINKEDIN_SIGN_IN_COMMAND = `deno task linkedin:sign-in`

/** The command that signs in to YouTube again and prints the new keys. */
export const YOUTUBE_SIGN_IN_COMMAND = `deno task youtube:sign-in`

/** Brand names stay as they are; the two plain words come from the catalog. */
const KIND_NAMES: Record<BlogChannelKind, string> = {
  devto: `Dev.to`,
  telegram: `Telegram`,
  mastodon: `Mastodon`,
  bluesky: `Bluesky`,
  hashnode: `Hashnode`,
  linkedin: `LinkedIn`,
  youtube: `YouTube`,
  x: `X`,
  reddit: `Reddit`,
  hackernews: `Hacker News`,
  newsletter: `AdminBlogChannels.kindNewsletter`,
  other: `AdminBlogChannels.kindOther`,
}

/** A kind's name in the page's language. */
export function blogChannelKindName(t: Translator<string>, kind: BlogChannelKind): string {
  return kind === `newsletter` || kind === `other` ? t.t(KIND_NAMES[kind]) : KIND_NAMES[kind]
}

/** A value inside a sentence: code-like, isolated, never machine-translated. */
export function channelLiteral(text: string): JSX.Element {
  return <code dir="ltr" class="font-mono text-xs wrap-anywhere" translate={false}>{text}</code>
}

/**
 * What an automatic channel's last post left: waiting for env keys, waiting for a new LinkedIn
 * sign-in, or why it failed. `keyText` and `failedText` are catalog keys. The key note names
 * `missingKeys`, the keys the server's env lacks now; when it lacks none (set since the row was
 * recorded, or set to a value the poster refuses), it names all of the kind's keys.
 */
export function AutoPostProblem(
  { kind, missingKeys, error, keyText, failedText, dataE2E }: {
    kind: BlogChannelKind
    missingKeys: readonly string[] | undefined
    error: string | null
    keyText: string
    failedText: string
    dataE2E: string
  },
): JSX.Element | null {
  const t = useAdminText()
  if (error === null || error === BLOG_AUTO_POST_SIGN_IN_EXPIRED) return null
  if (error === BLOG_AUTO_POST_KEY_MISSING) {
    const keys = missingKeys?.length ? missingKeys : BLOG_AUTO_POST_KEYS[kind] ?? []
    return (
      <span class="text-sm text-warning" data-e2e={`${dataE2E}-key-missing`}>
        <Rich
          parts={t.parts(keyText, { key: keys.join(`, `) })}
          tags={{ key: channelLiteral }}
        />
      </span>
    )
  }
  return (
    <span class="text-sm text-danger wrap-anywhere" data-e2e={`${dataE2E}-failed`}>
      {t.t(failedText, { reason: error })}
    </span>
  )
}

/**
 * Where the LinkedIn sign-in stands, for a LinkedIn channel that posts by itself: when it
 * expires, a warning from `LINKEDIN_RENEW_DAYS` (14) days before, and that posts wait for the
 * operator once it has expired. Nothing while no sign-in is set: the missing key says so.
 */
export function LinkedinSignIn(
  { expiresAt, now }: { expiresAt: string | null; now: number },
): JSX.Element | null {
  const t = useAdminText()
  const format = useFormat()
  const sign = linkedinSignInState(expiresAt, now)
  if (sign.state === `none`) return null
  const date = format.date(sign.expiresAt)
  const values = { date, count: sign.daysLeft, command: LINKEDIN_SIGN_IN_COMMAND }
  if (sign.state === `ok`) {
    return (
      <span class="text-sm text-muted" data-e2e="blog-linkedin-sign-in" data-state="ok">
        {t.t(`AdminBlogChannels.signInOk`, values)}
      </span>
    )
  }
  const key = sign.state === `soon`
    ? `AdminBlogChannels.signInSoon`
    : `AdminBlogChannels.signInExpired`
  return (
    <span
      class={`text-sm wrap-anywhere ${sign.state === `soon` ? `text-warning` : `text-danger`}`}
      data-e2e="blog-linkedin-sign-in"
      data-state={sign.state}
    >
      <Rich parts={t.parts(key, values)} tags={{ cmd: channelLiteral }} />
    </span>
  )
}

export interface AdminBlogChannelsScreenProps {
  /** Every channel with its counts, or `null` while it loads or when it failed. */
  list: AdminBlogChannelsResponse | null
  /** Set when the list could not be read, or a write was refused. */
  error: string | null
  /** A write is on its way; the menus wait for it. */
  busy: boolean
  /** Whether the archived channels are shown with the active ones. */
  archived: boolean
  onShowArchived: (archived: boolean) => void
  onRetry: () => void
  onArchive: (channel: AdminBlogChannelRow, archived: boolean) => void
  /** Deletes a channel without shares, after the operator confirms. */
  onDelete: (channel: AdminBlogChannelRow) => void
  /** The time the LinkedIn sign-in is measured against; the clock's by default. */
  now?: number
  navigate?: Navigate
}

/**
 * The sharing channels: every place posts are shared in, active or archived, each with its type,
 * languages, source tag, which posts it takes and how many of them are still to do. "Add channel"
 * is the page's one action; a name opens its form, and its menu archives, restores or deletes it.
 * After a change, focus goes to the next row's menu, else the page's action.
 */
export function AdminBlogChannelsScreen(props: AdminBlogChannelsScreenProps): JSX.Element {
  const { list, navigate, archived } = props
  const now = props.now ?? Date.now()
  const t = useAdminText()
  const format = useFormat()
  const linkedinExpired =
    linkedinSignInState(list?.linkedinExpiresAt ?? null, now).state === `expired`
  /** Whether the channel posts by itself now: a LinkedIn channel past its sign-in waits for it. */
  const postsByItself = (channel: AdminBlogChannelRow) =>
    channelPostsAutomatically(channel, false) && !(channel.kind === `linkedin` && linkedinExpired)
  const [deleting, setDeleting] = useState<AdminBlogChannelRow | null>(null)
  /** The row to focus once the list read after a change arrives, and the list it replaces. */
  const [focusAt, setFocusAt] = useState<{ index: number; list: typeof list } | null>(null)
  const page = useRef<HTMLDivElement>(null)
  const channels = list?.channels.filter((channel) => archived || channel.archivedAt === null) ??
    null
  const counts = list && {
    active: list.channels.filter((channel) => channel.archivedAt === null).length,
    archived: list.channels.filter((channel) => channel.archivedAt !== null).length,
  }
  useEffect(() => {
    if (focusAt === null || props.busy || !channels || list === focusAt.list) return
    const menus = page.current?.querySelectorAll<HTMLElement>(`[data-e2e=blog-channel-menu]`)
    const target = menus?.[focusAt.index] ?? menus?.[focusAt.index - 1] ??
      page.current?.querySelector<HTMLElement>(`[data-e2e=blog-channel-new]`)
    target?.focus()
    setFocusAt(null)
  }, [focusAt, list, props.busy])

  // Delete opens on Cancel: the safe answer to a question that cannot be undone.
  const confirm = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (deleting) {
      confirm.current?.querySelector<HTMLElement>(`[data-e2e=confirm-dialog-cancel]`)?.focus()
    }
  }, [deleting])

  const act = (index: number, run: () => void) => {
    setFocusAt({ index, list })
    run()
  }

  return (
    <div ref={page} class="flex flex-col gap-4">
      <PageHeader
        back={{ href: `/blog`, label: t.t(`AdminBlogChannels.back`) }}
        navigate={navigate}
        title={t.t(`AdminBlogChannels.title`)}
        subtitle={t.t(`AdminBlogChannels.subtitle`)}
        titleDataE2E="blog-channels-title"
        action={
          <PageAction
            label={t.t(`AdminBlogChannels.add`)}
            Icon={IconPlus}
            href={ADMIN_BLOG_SHARING_PATHS.newChannel}
            navigate={navigate}
            dataE2E="blog-channel-new"
          />
        }
      />
      <Stack>
        {counts && (counts.archived > 0 || archived) && (
          <div data-e2e="blog-channels-filters">
            <FilterBar
              togglesLabel={t.t(`AdminBlogChannels.show`)}
              toggles={[{
                id: `archived`,
                label: t.t(`AdminBlogChannels.chipArchived`, { count: counts.archived }),
                pressed: archived,
                onChange: props.onShowArchived,
              }]}
              count={
                <span data-e2e="blog-channels-count">
                  {t.t(`AdminBlogChannels.countActive`, { count: counts.active })}
                </span>
              }
            />
          </div>
        )}
        {props.error && (
          <div class="flex flex-col items-center gap-3" data-e2e="blog-channels-error">
            <ErrorState message={list ? props.error : t.t(`AdminBlogChannels.listError`)} />
            {!list && (
              <Button variant="secondary" onClick={props.onRetry}>
                {t.t(`AdminBlogChannels.retry`)}
              </Button>
            )}
          </div>
        )}
        {channels === null
          ? !props.error && (
            <div role="status" aria-label={t.t(`AdminBlogChannels.loading`)}>
              <LoadingSkeleton rows={5} />
            </div>
          )
          : channels.length === 0
          ? (
            <ListEmpty
              icon={<IconShare class="size-8" aria-hidden="true" />}
              title={t.t(`AdminBlogChannels.none`)}
              description={t.t(`AdminBlogChannels.noneHint`)}
              action={
                <Button href={ADMIN_BLOG_SHARING_PATHS.newChannel} navigate={navigate}>
                  {t.t(`AdminBlogChannels.add`)}
                </Button>
              }
            />
          )
          : (
            <ListCard dataE2E="blog-channel-list">
              {channels.map((channel, index) => (
                <li
                  key={channel.id}
                  class="flex min-h-14 items-start gap-3 px-4 py-3 sm:px-6"
                  data-e2e="blog-channel-row"
                >
                  <div class="flex min-w-0 flex-1 flex-col gap-1">
                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Link
                        href={ADMIN_BLOG_SHARING_PATHS.channel(channel.id)}
                        navigate={navigate}
                        class="pc-link line-clamp-2 font-medium wrap-anywhere"
                        translate={false}
                        data-e2e="blog-channel-edit"
                      >
                        {channel.name}
                      </Link>
                      {channel.archivedAt !== null && (
                        <Badge text={t.t(`AdminBlogChannels.archived`)} tone="neutral" />
                      )}
                      {postsByItself(channel) && (
                        <Badge
                          text={t.t(`AdminBlogChannels.automatic`)}
                          tone="info"
                          variant="outline"
                        />
                      )}
                    </div>
                    <span class="text-sm text-muted wrap-anywhere" data-e2e="blog-channel-facts">
                      {[
                        blogChannelKindName(t, channel.kind),
                        channel.languages.map(languageName).join(`, `),
                        channel.addUtm
                          ? t.t(`AdminBlogChannels.utm`, { tag: channel.utmSource })
                          : null,
                        channel.startsAt === null
                          ? t.t(`AdminBlogChannels.allPosts`)
                          : t.t(`AdminBlogChannels.fromDate`, {
                            date: format.date(channel.startsAt),
                          }),
                        channel.archivedAt === null && channel.copyDelayDays > 0 &&
                          postsByItself(channel)
                          ? t.t(`AdminBlogChannels.copyDelayDays`, {
                            count: channel.copyDelayDays,
                          })
                          : null,
                        channel.archivedAt === null
                          ? channel.toDo > 0
                            ? t.t(`AdminBlogChannels.toDo`, { count: channel.toDo })
                            : t.t(`AdminBlogChannels.noneToDo`)
                          : null,
                      ].filter((fact) => fact !== null).map((fact, index) => (
                        <Fragment key={index}>
                          {index > 0 && ` · `}
                          <span class="inline-block max-w-full">{fact}</span>
                        </Fragment>
                      ))}
                    </span>
                    <AutoPostProblem
                      kind={channel.kind}
                      missingKeys={list?.autoPostMissingKeys[channel.kind]}
                      error={channel.lastError}
                      keyText="AdminBlogChannels.keyMissing"
                      failedText="AdminBlogChannels.lastFailed"
                      dataE2E="blog-channel"
                    />
                    {channel.kind === `linkedin` && channelPostsAutomatically(channel, false) && (
                      <LinkedinSignIn expiresAt={list?.linkedinExpiresAt ?? null} now={now} />
                    )}
                  </div>
                  <div class="relative -my-2 -me-2 shrink-0">
                    <Dropdown
                      trigger={<IconEllipsisVertical class="size-5" />}
                      triggerLabel={t.t(`AdminBlogChannels.actionsFor`, { name: channel.name })}
                      triggerClasses={MENU_TRIGGER_CLASSES}
                      triggerDataE2E="blog-channel-menu"
                    >
                      <DropdownItem
                        href={ADMIN_BLOG_SHARING_PATHS.channel(channel.id)}
                        navigate={navigate}
                      >
                        {t.t(`AdminBlogChannels.edit`)}
                      </DropdownItem>
                      <DropdownItem
                        disabled={props.busy}
                        dataE2E={channel.archivedAt !== null
                          ? `blog-channel-restore`
                          : `blog-channel-archive`}
                        onClick={() =>
                          act(index, () => props.onArchive(channel, channel.archivedAt === null))}
                      >
                        {t.t(
                          channel.archivedAt !== null
                            ? `AdminBlogChannels.restore`
                            : `AdminBlogChannels.archive`,
                        )}
                      </DropdownItem>
                      {channel.shares === 0 && (
                        <DropdownItem
                          danger
                          disabled={props.busy}
                          dataE2E="blog-channel-delete"
                          onClick={() => setDeleting(channel)}
                        >
                          {t.t(`AdminBlogChannels.delete`)}
                        </DropdownItem>
                      )}
                    </Dropdown>
                  </div>
                </li>
              ))}
            </ListCard>
          )}
      </Stack>
      {deleting && channels && (
        <div ref={confirm} class="contents">
          <ConfirmDialog
            title={
              <Isolated
                message={(name) => t.t(`AdminBlogChannels.deleteTitle`, { name })}
                value={deleting.name}
              />
            }
            message={t.t(`AdminBlogChannels.deleteText`)}
            confirmLabel={t.t(`AdminBlogChannels.deleteConfirm`)}
            cancelLabel={t.t(`AdminBlogChannels.cancel`)}
            tone="danger"
            dataE2E="blog-channel-delete-dialog"
            onCancel={() => setDeleting(null)}
            onConfirm={() => {
              const channel = deleting
              setDeleting(null)
              act(channels.findIndex((row) => row.id === channel.id), () => props.onDelete(channel))
            }}
          />
        </div>
      )}
    </div>
  )
}
