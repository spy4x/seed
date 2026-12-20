import type { ComponentProps, JSX } from "preact"
import { useState } from "preact/hooks"
import { IconChevronDown, IconSpinner } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { CopyBlock } from "@spy4x/preact-ui/copy-block"
import { Dropdown, DropdownItem } from "@spy4x/preact-ui/dropdown"
import { Field } from "@spy4x/preact-ui/field"
import { useFormat } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Input } from "@spy4x/preact-ui/input"
import {
  type AdminBlogShareRow,
  type AdminBlogVisits,
  BLOG_READ_KINDS,
  BLOG_RESULT_FIELDS,
  BLOG_SHARE_URL_MAX_LENGTH,
  blogChannelHref,
  type BlogChannelKind,
  type BlogShareState,
  channelPostsAutomatically,
  linkedinSignInState,
} from "@domain/blog"
import { AutoPostProblem, LinkedinSignIn } from "./admin-blog-channels.tsx"
import type { BlogShareChange } from "./admin-blog-sharing.tsx"
import { RESULT_WORDS, type SharingDialog } from "./admin-blog-sharing-dialogs.tsx"
import { ScreenForm } from "./progressive.tsx"
import { useAdminText } from "./i18n.ts"

/** The clipboard port `CopyBlock` takes. */
export type CopyPort = ComponentProps<typeof CopyBlock>[`copy`]

const STATUS_WORDS: Record<BlogShareState, string> = {
  todo: `AdminBlogSharing.statusToDo`,
  suggested: `AdminBlogSharing.statusSuggested`,
  posted: `AdminBlogSharing.statusPosted`,
  skipped: `AdminBlogSharing.statusSkipped`,
  covered: `AdminBlogSharing.covered`,
}

/** A value inside a sentence: code-like, isolated, never machine-translated. */
function literal(text: string): JSX.Element {
  return <code class="font-mono text-xs" translate={false}>{text}</code>
}

/** What a row needs to show its automatic post. */
export interface AutoPostContext {
  /** The post is a translation, which Dev.to never takes. */
  translation: boolean
  linkedinExpiresAt: string | null
  /** The env keys each automatic kind lacks, from the API. */
  autoPostMissingKeys: Partial<Record<BlogChannelKind, string[]>>
  now: number
  onRetry: (channelId: string) => void
}

/** One channel's row: its name, address and status menu, then what its state asks for. */
export function ShareRow(
  { row, visits, pending, error, copy, onChange, onDialog, onReadNow, auto }: {
    row: AdminBlogShareRow
    visits: AdminBlogVisits
    pending: string | null
    error: string | null
    copy?: CopyPort
    onChange: (change: BlogShareChange) => void
    onDialog: (dialog: SharingDialog) => void
    /** Asks for this copy's numbers now. */
    onReadNow: (channelId: string) => void
    auto: AutoPostContext
  },
): JSX.Element {
  const t = useAdminText()
  const { channel, share, state } = row
  const ids = [channel.id]
  const busy = pending !== null
  const name = channel.name
  const statusWord = t.t(STATUS_WORDS[state])
  const open = blogChannelHref(channel)
  const automatic = channelPostsAutomatically(channel, auto.translation)
  const muted = state === `covered` || channel.archivedAt !== null
  return (
    <li
      tabIndex={-1}
      class={`flex flex-col gap-3 px-4 py-4 outline-offset-2 sm:px-6 ${muted ? `text-muted` : ``}`}
      data-e2e="blog-share-row"
      data-state={state}
      data-channel={channel.id}
    >
      <div class="flex items-start gap-3">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <h3 class="line-clamp-2 font-medium wrap-anywhere" translate={false}>{name}</h3>
          <span
            class="truncate font-mono text-xs text-muted"
            title={channel.address}
            translate={false}
          >
            {channel.address}
          </span>
        </div>
        <div class="relative -my-1 shrink-0">
          <Dropdown
            trigger={
              <span class="inline-flex items-center gap-1">
                {statusWord}
                <IconChevronDown class="size-4" aria-hidden="true" />
              </span>
            }
            triggerLabel={t.t(`AdminBlogSharing.statusFor`, { channel: name, status: statusWord })}
            triggerClasses="pc-button pc-button-secondary min-h-11 px-3 text-sm sm:min-h-9"
            triggerDataE2E="blog-share-status"
            horizontal="end"
          >
            {state === `covered`
              ? (
                <DropdownItem
                  disabled={busy}
                  dataE2E="blog-share-too"
                  onClick={() => onChange({ channelIds: ids, status: `todo` })}
                >
                  {t.t(`AdminBlogSharing.shareToo`)}
                </DropdownItem>
              )
              : (
                <>
                  <DropdownItem
                    checked={state === `todo`}
                    disabled={busy}
                    dataE2E="blog-share-todo"
                    onClick={() =>
                      state !== `todo` && onChange({ channelIds: ids, status: `todo` })}
                  >
                    {t.t(`AdminBlogSharing.statusToDo`)}
                  </DropdownItem>
                  <DropdownItem
                    checked={state === `suggested`}
                    disabled={busy}
                    dataE2E="blog-share-suggested"
                    onClick={() =>
                      state !== `suggested` && onChange({ channelIds: ids, status: `suggested` })}
                  >
                    {t.t(`AdminBlogSharing.statusSuggested`)}
                  </DropdownItem>
                  <DropdownItem
                    checked={state === `posted`}
                    disabled={busy}
                    dataE2E="blog-share-posted"
                    onClick={() => state !== `posted` && onDialog({ kind: `link`, row })}
                  >
                    {t.t(`AdminBlogSharing.statusPosted`)}
                  </DropdownItem>
                  <DropdownItem
                    checked={state === `skipped`}
                    disabled={busy}
                    dataE2E="blog-share-skip"
                    onClick={() => state !== `skipped` && onDialog({ kind: `skip`, row })}
                  >
                    {t.t(`AdminBlogSharing.skip`)}
                  </DropdownItem>
                  {share?.status === `posted` && (
                    <>
                      <DropdownItem
                        disabled={busy}
                        dataE2E="blog-share-edit-link"
                        onClick={() => onDialog({ kind: `link`, row })}
                      >
                        {t.t(`AdminBlogSharing.editLink`)}
                      </DropdownItem>
                      <DropdownItem
                        disabled={busy}
                        dataE2E="blog-share-results"
                        onClick={() => onDialog({ kind: `results`, row })}
                      >
                        {t.t(`AdminBlogSharing.enterResults`)}
                      </DropdownItem>
                      {BLOG_READ_KINDS.has(channel.kind) && (
                        <DropdownItem
                          disabled={busy || row.reading}
                          dataE2E="blog-share-read-now"
                          onClick={() => onReadNow(channel.id)}
                        >
                          {t.t(`AdminBlogSharing.readNow`)}
                        </DropdownItem>
                      )}
                    </>
                  )}
                </>
              )}
          </Dropdown>
        </div>
      </div>

      <RowFacts row={row} />

      {state === `todo` && automatic && <AutomaticNote row={row} busy={busy} auto={auto} />}

      {state === `todo` && (
        <>
          {row.text !== null
            ? (
              <div data-e2e="blog-share-text">
                <CopyBlock
                  text={row.text}
                  textLabel={t.t(`AdminBlogSharing.textFor`, { channel: name })}
                  copyLabel={t.t(`AdminBlogSharing.copyText`)}
                  copiedLabel={t.t(`AdminBlogSharing.copied`)}
                  failedLabel={t.t(`AdminBlogSharing.copyFailed`)}
                  copy={copy}
                />
              </div>
            )
            : !automatic && !row.submitUrl && (
              <p class="text-sm text-muted">{t.t(`AdminBlogSharing.noText`)}</p>
            )}
          <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {row.submitUrl && (
              <Button
                href={row.submitUrl}
                target="_blank"
                rel="noopener noreferrer"
                variant="secondary"
                class="min-h-11 w-full sm:min-h-9 sm:w-auto"
                title={t.t(`AdminBlogSharing.submitHint`)}
                data-e2e="blog-share-submit"
              >
                {t.t(
                  channel.kind === `reddit`
                    ? `AdminBlogSharing.submitReddit`
                    : `AdminBlogSharing.submitHackernews`,
                )}
              </Button>
            )}
            {open && (
              <Button
                href={open}
                target="_blank"
                rel="noopener noreferrer"
                variant="secondary"
                class="min-h-11 w-full sm:min-h-9 sm:w-auto"
                data-e2e="blog-share-open"
              >
                {t.t(`AdminBlogSharing.openChannel`)}
              </Button>
            )}
          </div>
        </>
      )}

      {(state === `todo` || state === `suggested`) && (
        <LinkForm
          row={row}
          label={t.t(state === `todo` ? `AdminBlogSharing.link` : `AdminBlogSharing.itRan`)}
          pending={pending === channel.id}
          disabled={busy || row.posting}
          error={error}
          onPost={(url) => onChange({ channelIds: ids, status: `posted`, url })}
        />
      )}

      {state === `posted` && share?.status === `posted` && <Results row={row} visits={visits} />}
    </li>
  )
}

/** The line under a handled row's name: when it was posted or suggested, or why it was skipped. */
function RowFacts({ row }: { row: AdminBlogShareRow }): JSX.Element | null {
  const t = useAdminText()
  const format = useFormat()
  const { share, state } = row
  if (state === `covered`) {
    return <p class="text-sm">{t.t(`AdminBlogSharing.covered`)}</p>
  }
  if (!share) return null
  const date = share.sharedAt ? format.date(share.sharedAt) : null
  if (state === `posted`) {
    return (
      <p class="flex flex-wrap gap-x-2 text-sm text-muted">
        {date && (
          <span>
            {t.t(
              share.automatic
                ? `AdminBlogSharing.postedAutomatically`
                : `AdminBlogSharing.postedOn`,
              { date },
            )}
          </span>
        )}
        {share.url && (
          <>
            <span aria-hidden="true">·</span>
            <a
              class="pc-link"
              href={share.url}
              target="_blank"
              rel="noopener noreferrer"
              data-e2e="blog-share-copy-link"
            >
              {t.t(`AdminBlogSharing.openCopy`)}
            </a>
          </>
        )}
      </p>
    )
  }
  if (state === `suggested`) {
    return (
      <p class="text-sm text-muted" title={t.t(`AdminBlogSharing.suggestedHint`)}>
        {date
          ? t.t(`AdminBlogSharing.suggestedOn`, { date })
          : t.t(`AdminBlogSharing.suggestedHint`)}
      </p>
    )
  }
  if (state === `skipped`) {
    return (
      <p class="text-sm text-muted wrap-anywhere">
        {share.skipReason
          ? t.t(`AdminBlogSharing.skippedWith`, { reason: share.skipReason })
          : t.t(`AdminBlogSharing.statusSkipped`)}
      </p>
    )
  }
  return null
}

/**
 * What an automatic channel does for a live post's row still to do: posting now (its job waits or
 * runs), failed or waiting for its key or a new LinkedIn sign-in ("Try again", the row's emphasised
 * action), or nothing queued at all ("Post now"), as for a channel added or switched to automatic
 * after the post went live. An idle LinkedIn row whose sign-in has expired shows only that.
 */
function AutomaticNote(
  { row, busy, auto }: { row: AdminBlogShareRow; busy: boolean; auto: AutoPostContext },
): JSX.Element {
  const t = useAdminText()
  const { channel, share } = row
  const error = share?.error ?? null
  const linkedin = channel.kind === `linkedin` && (
    <LinkedinSignIn expiresAt={auto.linkedinExpiresAt} now={auto.now} />
  )
  const expired = channel.kind === `linkedin` &&
    linkedinSignInState(auto.linkedinExpiresAt, auto.now).state === `expired`
  if (row.posting) {
    return (
      <div
        role="status"
        class="flex items-center gap-2 text-sm text-muted"
        data-e2e="blog-share-posting"
      >
        <IconSpinner class="size-5 shrink-0 motion-reduce:animate-none" aria-hidden="true" />
        {t.t(`AdminBlogSharing.posting`)}
      </div>
    )
  }
  if (error === null && expired) return <div class="flex flex-col gap-1">{linkedin}</div>
  return (
    <div class="flex flex-col items-start gap-2">
      {error === null
        ? (
          <p class="text-sm text-muted" data-e2e="blog-share-auto-idle">
            {t.t(`AdminBlogSharing.autoIdle`)}
          </p>
        )
        : (
          <AutoPostProblem
            kind={channel.kind}
            missingKeys={auto.autoPostMissingKeys[channel.kind]}
            error={error}
            keyText="AdminBlogSharing.autoNoKey"
            failedText="AdminBlogSharing.autoFailed"
            dataE2E="blog-share"
          />
        )}
      {linkedin}
      <Button
        variant={error === null ? `secondary` : `primary`}
        class="min-h-11 w-full sm:min-h-9 sm:w-auto"
        disabled={busy}
        data-e2e="blog-share-retry"
        onClick={() => auto.onRetry(channel.id)}
      >
        {t.t(error === null ? `AdminBlogSharing.postNow` : `AdminBlogSharing.retry`)}
      </Button>
    </div>
  )
}

/** The link field: paste the copy's address and press Enter, and the row is posted. */
function LinkForm(
  { row, label, pending, disabled, error, onPost }: {
    row: AdminBlogShareRow
    label: string
    pending: boolean
    disabled: boolean
    error: string | null
    onPost: (url: string) => void
  },
): JSX.Element {
  const t = useAdminText()
  const [missing, setMissing] = useState(false)
  const id = `blog-share-link-${row.channel.id}`
  return (
    <ScreenForm
      pending={pending}
      onSubmit={(data) => {
        const url = String(data.get(`url`) ?? ``).trim()
        setMissing(url === ``)
        if (url !== ``) onPost(url)
      }}
    >
      <Field
        id={id}
        label={label}
        hint={t.t(`AdminBlogSharing.linkHint`, { channel: row.channel.name })}
        error={missing ? t.t(`AdminBlogSharing.linkRequired`) : error}
      >
        {(wiring) => (
          <div class="flex flex-col gap-2 sm:flex-row">
            <Input
              id={wiring.id}
              aria-describedby={wiring[`aria-describedby`]}
              aria-invalid={missing || error !== null ? true : undefined}
              name="url"
              type="url"
              inputMode="url"
              autocomplete="off"
              maxLength={BLOG_SHARE_URL_MAX_LENGTH}
              class="min-w-0 font-mono sm:flex-1"
              disabled={disabled}
              data-e2e="blog-share-link"
              onInput={() => setMissing(false)}
            />
            <Button
              type="submit"
              variant="secondary"
              class="min-h-11 w-full shrink-0 sm:min-h-0 sm:w-auto"
              busy={pending}
              disabled={disabled && !pending}
              data-e2e="blog-share-mark-posted"
            >
              {t.t(`AdminBlogSharing.markPosted`)}
            </Button>
          </div>
        )}
      </Field>
    </ScreenForm>
  )
}

/**
 * A posted row's latest numbers, the visits Umami counted, and when they were read; or, when the
 * results job's last read failed, that the numbers shown are older, with the reason.
 */
function Results({ row, visits }: { row: AdminBlogShareRow; visits: AdminBlogVisits }) {
  const t = useAdminText()
  const format = useFormat()
  const { result, channel } = row
  const readError = row.share?.readError ?? null
  const fields = BLOG_RESULT_FIELDS[channel.kind]
  const number = (value: number | null) => value === null ? `–` : format.number(value)
  return (
    <div class="flex flex-col gap-1 text-sm" data-e2e="blog-share-numbers">
      <dl class="flex flex-wrap gap-x-4 gap-y-1">
        {fields.map((field) => (
          <div key={field} class="flex gap-1">
            <dt class="text-muted">{t.t(RESULT_WORDS[field])}</dt>
            <dd class="tabular-nums">{number(result?.[field] ?? null)}</dd>
          </div>
        ))}
        {channel.addUtm && (
          <div
            class="flex gap-1"
            title={visits.setup
              ? t.t(`AdminBlogSharing.visitsHint`, { tag: channel.utmSource })
              : undefined}
          >
            <dt class="text-muted">{t.t(`AdminBlogSharing.visits`)}</dt>
            <dd class="tabular-nums" data-e2e="blog-share-visits">{number(row.visits)}</dd>
          </div>
        )}
      </dl>
      {row.reading
        ? (
          <p class="text-xs text-muted" data-e2e="blog-share-reading">
            {t.t(`AdminBlogSharing.reading`)}
          </p>
        )
        : readError === null
        ? (
          <p class="text-xs text-muted">
            {result
              ? t.t(
                result.source === `hand`
                  ? `AdminBlogSharing.numbersFromHand`
                  : `AdminBlogSharing.numbersFrom`,
                { time: format.date(result.readAt) },
              )
              : t.t(`AdminBlogSharing.noNumbers`)}
          </p>
        )
        : (
          <p class="text-xs text-warning wrap-anywhere" data-e2e="blog-share-read-failed">
            {result
              ? t.t(`AdminBlogSharing.readFailed`, {
                channel: channel.name,
                time: format.date(result.readAt),
              })
              : t.t(`AdminBlogSharing.readFailedNone`, { channel: channel.name })}{" "}
            <span class="text-muted">{readError}</span>
          </p>
        )}
      {channel.addUtm && !visits.setup && (
        <p class="text-xs text-muted" data-e2e="blog-share-umami-off">
          <Rich
            parts={t.parts(`AdminBlogSharing.umamiOff`, { keys: visits.missing.join(`, `) })}
            tags={{ keys: literal }}
          />
        </p>
      )}
    </div>
  )
}
