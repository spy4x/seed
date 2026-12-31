import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { useHotkeys } from "@spy4x/preact-ui/hotkeys"
import { languageNameIn } from "@spy4x/preact-ui/language-picker"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import {
  isApplePlatform,
  isTypingTarget,
  matchesHotkey,
  parseHotkey,
} from "@spy4x/platform/browser/hotkeys"
import {
  type AdminBlogShareRow,
  type AdminBlogSharingResponse,
  type BlogShareResultsRequest,
  type BlogShareState,
  type BlogShareStatus,
  blogSharingCounts,
  channelPostsAutomatically,
} from "@domain/blog"
import { ADMIN_BLOG_SHARING_PATHS } from "./blog-channels.tsx"
import { ADMIN_BLOG_PATHS } from "./blog-list.tsx"
import {
  LinkDialog,
  ResultsDialog,
  type SharingDialog,
  SkipDialog,
} from "./blog-sharing-dialogs.tsx"
import { type CopyPort, ShareRow } from "./blog-sharing-row.tsx"
import { useAdminText } from "../shell/i18n.ts"
import { ListEmpty } from "../notes/notes-screen.tsx"
import type { Navigate } from "../shell/progressive.tsx"

/** One change to one or more rows, as `POST /blog/posts/:id/shares` takes it. */
export interface BlogShareChange {
  channelIds: string[]
  status: BlogShareStatus | `none`
  url?: string | null
  skipReason?: string | null
  /** Sent only by Undo, so the row comes back with its date, its automatic flag and its error. */
  sharedAt?: string | null
  automatic?: boolean
  error?: string | null
}

export interface AdminBlogSharingScreenProps {
  postId: string
  /** The checklist, or `null` while it loads or when it failed. */
  sharing: AdminBlogSharingResponse | null
  /** Set when the checklist could not be read. */
  loadError: string | null
  onRetry: () => void
  /** The channel whose change is on its way, or `null`. The rows wait while one is. */
  pending: string | null
  /** A refused change's message, by channel id, shown under that row's link field. */
  rowErrors: Readonly<Record<string, string>>
  onChange: (change: BlogShareChange) => void
  /** Asks for a channel's failed automatic post again. */
  onRetryPost: (channelId: string) => void
  /** Asks for a posted copy's numbers now, without waiting for the hourly read. */
  onReadNow: (channelId: string) => void
  /** The time the LinkedIn sign-in is measured against; the clock's by default. */
  now?: number
  /** The results dialog's save is on its way, and its refusal. */
  resultsPending: boolean
  resultsError: string | null
  onResults: (channelId: string, counts: BlogShareResultsRequest) => void
  /** The polite announcement after a change, such as "Posted on Hacker News. 2 left." */
  announcement: string
  /** The clipboard, for tests; the browser's by default. */
  copy?: CopyPort
  navigate?: Navigate
}

/** The group each state goes in, in the page's order. */
const GROUPS: { key: string; states: BlogShareState[]; folded: boolean }[] = [
  { key: `AdminBlogSharing.groupToDo`, states: [`todo`], folded: false },
  { key: `AdminBlogSharing.groupSuggested`, states: [`suggested`], folded: false },
  { key: `AdminBlogSharing.groupPosted`, states: [`posted`, `covered`], folded: true },
  { key: `AdminBlogSharing.groupSkipped`, states: [`skipped`], folded: true },
]

const ROW = `[data-e2e=blog-share-row]`

/** Where focus goes once the change on its way lands: the next to-do row, or a given row. */
type FocusAfter = { kind: `next` } | { kind: `row`; channelId: string }

/**
 * A post's sharing checklist, at `/blog/:id/sharing`: every channel the post fits, grouped by its
 * next step (to do, suggested, posted, skipped) with the finished groups folded. A to-do row has
 * the text to paste, the submit form for Reddit and Hacker News, and the link field: pasting the
 * copy's link and pressing Enter marks it posted. The status menu changes a row at once; the app
 * shows a toast with Undo. After a change focus moves to the next to-do row, or to the heading
 * once none is left; after Undo it moves to the row put back. Page-wide keys, off in a text field
 * and in a dialog: `j` and `k` move between rows; `t`, `o`, `p`, `s` and `e` copy the row's text,
 * open its channel, focus its link field, skip it and enter its results.
 */
export function AdminBlogSharingScreen(props: AdminBlogSharingScreenProps): JSX.Element {
  const { sharing, navigate } = props
  const t = useAdminText()
  const [dialog, setDialog] = useState<SharingDialog | null>(null)
  const page = useRef<HTMLDivElement>(null)
  const focusAfter = useRef<FocusAfter | null>(null)
  // True while the key being handled follows a bare `g` by under a second, so it belongs to the
  // shell's "Go to" sequence, not to a row.
  const afterG = useRef(false)
  const back = { href: ADMIN_BLOG_PATHS.post(props.postId), label: t.t(`AdminBlogSharing.back`) }
  const title = sharing?.post.title ?? t.t(`AdminBlogSharing.title`)

  useEffect(() => {
    if (props.pending !== null) {
      // A change the screen did not start is Undo: focus follows the row it puts back.
      focusAfter.current ??= { kind: `row`, channelId: props.pending }
      return
    }
    const after = focusAfter.current
    if (after === null || dialog !== null || !page.current) return
    focusAfter.current = null
    const root = page.current
    let target = after.kind === `row`
      ? root.querySelector<HTMLElement>(`${ROW}[data-channel="${after.channelId}"]`)
      : root.querySelector<HTMLElement>(`${ROW}[data-state=todo]`)
    const folded = target?.closest(`details`)
    if (folded && !folded.open) folded.open = true
    if (!target) {
      target = root.querySelector<HTMLElement>(`h1`)
      if (target && !target.hasAttribute(`tabindex`)) target.tabIndex = -1
    }
    target?.focus()
  }, [props.pending, sharing, dialog])

  useEffect(() => {
    // Runs before the hotkeys' listener, so it sees every key, bound or not. A `g` counts as the
    // shell's does: matched like a hotkey (Caps Lock, other layouts), never typed in a field.
    const g = parseHotkey(`g`)
    let gAt = -Infinity
    const track = (event: KeyboardEvent) => {
      if ([`Shift`, `Control`, `Alt`, `Meta`].includes(event.key)) return
      const now = Date.now()
      afterG.current = now - gAt <= 1000
      const typed = event.isComposing || isTypingTarget(event.target as HTMLElement | null)
      gAt = !typed && matchesHotkey(g, event, isApplePlatform()) ? now : -Infinity
    }
    const doc = page.current?.ownerDocument
    doc?.addEventListener(`keydown`, track, true)
    return () => doc?.removeEventListener(`keydown`, track, true)
  }, [])

  const change = (change: BlogShareChange) => {
    focusAfter.current = { kind: `next` }
    props.onChange(change)
  }

  /** The row focus is in, or the first one, and the shown rows in order. */
  const rowsShown = () => {
    const all = [...page.current?.querySelectorAll<HTMLElement>(ROW) ?? []]
      .filter((row) => row.closest(`details`)?.open !== false)
    const current = (page.current?.ownerDocument.activeElement as HTMLElement | null | undefined)
      ?.closest<HTMLElement>(ROW)
    return { all, at: current ? all.indexOf(current) : -1 }
  }
  /** Runs `act` on the focused row and its data; does nothing when focus is on no row. */
  const onRow = (act: (element: HTMLElement, row: AdminBlogShareRow) => void) => () => {
    const { all, at } = rowsShown()
    const row = sharing?.rows.find((candidate) => candidate.channel.id === all[at]?.dataset.channel)
    if (row) act(all[at], row)
  }
  const live = sharing?.post.status === `published`
  const key = (keys: string, handler: () => void) => ({
    keys,
    handler: () => {
      if (!afterG.current && sharing && dialog === null) handler()
    },
  })
  useHotkeys([
    ...[`j`, `k`].map((keys) =>
      key(keys, () => {
        const { all, at } = rowsShown()
        all[keys === `j` ? at + 1 : at < 0 ? 0 : at - 1]?.focus()
      })
    ),
    key(
      `t`,
      onRow((element) =>
        element.querySelector<HTMLElement>(`[data-e2e=blog-share-text] button`)?.click()
      ),
    ),
    key(
      `o`,
      onRow((element) => element.querySelector<HTMLElement>(`[data-e2e=blog-share-open]`)?.click()),
    ),
    key(
      `p`,
      onRow((element) => element.querySelector<HTMLElement>(`[data-e2e=blog-share-link]`)?.focus()),
    ),
    key(`s`, onRow((_, row) => live && setDialog({ kind: `skip`, row }))),
    key(
      `e`,
      onRow((_, row) => row.share?.status === `posted` && setDialog({ kind: `results`, row })),
    ),
  ])

  if (!sharing) {
    return (
      <div ref={page} class="flex flex-col gap-8">
        <PageHeader back={back} navigate={navigate} title={title} />
        {props.loadError
          ? (
            <div class="flex flex-col items-center gap-3" data-e2e="blog-sharing-error">
              <ErrorState message={t.t(`AdminBlogSharing.loadError`)} />
              <Button variant="secondary" onClick={props.onRetry}>
                {t.t(`AdminBlogSharing.retry`)}
              </Button>
            </div>
          )
          : (
            <div role="status" aria-label={t.t(`AdminBlogSharing.loading`)}>
              <LoadingSkeleton rows={5} />
            </div>
          )}
      </div>
    )
  }

  const { post, rows } = sharing
  const automaticRow = (row: AdminBlogShareRow) =>
    channelPostsAutomatically(row.channel, post.translationOf !== null)
  // Manual rows first, the operator's work; the sort is stable, so each part keeps name order.
  const membersOf = (group: typeof GROUPS[number]) =>
    rows.filter((row) => group.states.includes(row.state))
      .sort((a, b) => Number(automaticRow(a)) - Number(automaticRow(b)))
  // Only the first failed automatic row on the page gets the accent-filled "Try again".
  const primaryRetry =
    GROUPS.flatMap(membersOf).find((row) =>
      row.state === `todo` && automaticRow(row) && !row.posting && row.share?.error != null
    )?.channel.id ?? null
  const counts = blogSharingCounts(rows)
  const toDo = rows.filter((row) => row.state === `todo`)
  const language = languageNameIn(post.language, t.language) ?? post.language
  const subtitle = [
    language,
    ...(live && counts.total > 0
      ? [
        t.t(`AdminBlogSharing.shared`, { done: counts.done, total: counts.total }),
        counts.toDo > 0
          ? t.t(`AdminBlogSharing.toDo`, { count: counts.toDo })
          : t.t(`AdminBlogSharing.allDone`),
        ...(counts.suggested > 0
          ? [t.t(`AdminBlogSharing.suggested`, { count: counts.suggested })]
          : []),
      ]
      : []),
  ].join(` · `)

  return (
    <div ref={page} class="flex flex-col gap-8">
      <PageHeader
        back={back}
        navigate={navigate}
        title={title}
        subtitle={subtitle}
        subtitleDataE2E="blog-sharing-subtitle"
        titleDataE2E="blog-sharing-title"
        menuDataE2E="blog-sharing-menu"
        menu={
          <>
            {live && toDo.length > 0 && (
              <DropdownItem
                dataE2E="blog-sharing-skip-rest"
                disabled={props.pending !== null}
                onClick={() =>
                  change({
                    channelIds: toDo.map((row) => row.channel.id),
                    status: `skipped`,
                    skipReason: null,
                  })}
              >
                {t.t(`AdminBlogSharing.skipRest`)}
              </DropdownItem>
            )}
            <DropdownItem href={ADMIN_BLOG_SHARING_PATHS.channels} navigate={navigate}>
              {t.t(`AdminBlogSharing.manage`)}
            </DropdownItem>
          </>
        }
      />
      <p class="sr-only" aria-live="polite" data-e2e="blog-sharing-announce">
        {props.announcement}
      </p>
      {!live
        ? <ListEmpty title={t.t(`AdminBlogSharing.notLive`)} />
        : !sharing.hasChannels
        ? (
          <ListEmpty
            title={t.t(`AdminBlogSharing.noChannels`)}
            action={
              <Button href={ADMIN_BLOG_SHARING_PATHS.newChannel} navigate={navigate}>
                {t.t(`AdminBlogSharing.addChannel`)}
              </Button>
            }
          />
        )
        : rows.length === 0
        ? (
          <ListEmpty
            title={t.t(`AdminBlogSharing.noneFit`, { language })}
            action={
              <Button href={ADMIN_BLOG_SHARING_PATHS.newChannel} navigate={navigate}>
                {t.t(`AdminBlogSharing.addChannel`)}
              </Button>
            }
          />
        )
        : GROUPS.map((group) => {
          const members = membersOf(group)
          if (members.length === 0) return null
          const heading = t.t(group.key, { count: members.length })
          const list = (
            <ul class="flex flex-col divide-y divide-subtle rounded-primary border border-subtle bg-surface">
              {members.map((row) => (
                <ShareRow
                  key={row.channel.id}
                  row={row}
                  visits={sharing.visits}
                  pending={props.pending}
                  error={props.rowErrors[row.channel.id] ?? null}
                  copy={props.copy}
                  onChange={change}
                  onDialog={setDialog}
                  onReadNow={props.onReadNow}
                  auto={{
                    translation: sharing.post.translationOf !== null,
                    linkedinExpiresAt: sharing.linkedinExpiresAt,
                    autoPostMissingKeys: sharing.autoPostMissingKeys,
                    now: props.now ?? Date.now(),
                    onRetry: props.onRetryPost,
                    primaryRetry,
                  }}
                />
              ))}
            </ul>
          )
          // Posted opens once nothing is left to do, so the finished page shows its results.
          return group.folded
            ? (
              <details
                key={group.key}
                open={group.key === `AdminBlogSharing.groupPosted` && counts.toDo === 0}
                class="flex flex-col gap-3"
                data-e2e="blog-sharing-group"
              >
                <summary class="cursor-pointer py-2">
                  <h2 class="inline font-medium">{heading}</h2>
                </summary>
                <div class="pt-3">{list}</div>
              </details>
            )
            : (
              <section
                key={group.key}
                class="flex flex-col gap-3"
                aria-label={heading}
                data-e2e="blog-sharing-group"
              >
                <h2 class="font-medium">{heading}</h2>
                {list}
              </section>
            )
        })}
      {dialog?.kind === `skip` && (
        <SkipDialog
          row={dialog.row}
          onCancel={() => setDialog(null)}
          onSkip={(skipReason) => {
            setDialog(null)
            change({ channelIds: [dialog.row.channel.id], status: `skipped`, skipReason })
          }}
        />
      )}
      {dialog?.kind === `link` && (
        <LinkDialog
          row={dialog.row}
          onCancel={() => setDialog(null)}
          onSave={(url) => {
            setDialog(null)
            change({ channelIds: [dialog.row.channel.id], status: `posted`, url })
          }}
        />
      )}
      {dialog?.kind === `results` && (
        <ResultsDialog
          row={dialog.row}
          pending={props.resultsPending}
          error={props.resultsError}
          onCancel={() => setDialog(null)}
          onSave={(counts) => props.onResults(dialog.row.channel.id, counts)}
          onSaved={() => setDialog(null)}
        />
      )}
    </div>
  )
}
