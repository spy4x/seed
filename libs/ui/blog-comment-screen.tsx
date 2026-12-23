import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { IconLockClosed } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Textarea } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { GUEST_REFUSALS } from "./guest-profile.tsx"
import { GUEST_PATHS } from "./guest-screens.tsx"
import { useAppText } from "./i18n.ts"
import { type Message, messageText } from "./message.ts"
import { useWaited } from "./notes-screen.tsx"
import { type Navigate, ScreenForm } from "./progressive.tsx"
import { FORM_WIDTH } from "./tag-editor-screen.tsx"

/** What {@link BlogCommentScreen} takes. */
export interface BlogCommentScreenProps {
  /** The post's read: `gone` is a post that is not live, `failed` one that can be tried again. */
  status: "loading" | "ready" | "gone" | "failed"
  /** The post's title, once it is read. */
  postTitle: string | null
  /** The post on the website; `null` when the app does not know the website's address. */
  postHref: string | null
  /** A guest cannot comment yet: the page says why and leads to `/keep`, with no form. */
  guest: boolean
  /** The API took the comment: the page says it waits, in place of the form. */
  sent: boolean
  draft: string
  onDraftChange: (draft: string) => void
  sending: boolean
  /** Why the text itself was refused: a new object for each refusal, which moves focus there. */
  fieldError: Message | null
  /** Any other refusal, shown under the form. */
  formError: Message | null
  /** The API refused a guest on Send: the same words as `guest`, under the form with its draft. */
  guestRefused: boolean
  /** The device has no network: sending needs one, which the page says above the form. */
  offline: boolean
  onSend: () => void
  onRetry: () => void
  navigate?: Navigate
}

const REFUSAL_ID = "blog-comment-refusal"
const ACTION = "min-h-11 w-full sm:min-h-9 sm:w-auto"

/**
 * `/blog/:slug/comment`: writes a comment under a blog post. A person who sent one reads that it
 * waits for approval; nothing here says it is published, because only an operator publishes it.
 */
export function BlogCommentScreen(props: BlogCommentScreenProps): JSX.Element {
  const { status, postTitle } = props
  const waited = useWaited(status === "loading")
  const t = useAppText()
  return (
    <Stack gap="xl">
      <PageHeader
        title={t.t(`BlogComment.title`)}
        titleDataE2E="blog-comment-title"
        // The writer's own words, in the writer's own language.
        subtitle={postTitle && <span dir="auto" class="block wrap-anywhere">{postTitle}</span>}
        subtitleDataE2E="blog-comment-post"
      />
      {status === "loading"
        ? waited && (
          <div data-e2e="blog-comment-loading">
            <p role="status" class="sr-only">{t.t(`BlogComment.loading`)}</p>
            <LoadingSkeleton rows={1} class={FORM_WIDTH} />
          </div>
        )
        : status === "failed"
        ? (
          <Stack class={FORM_WIDTH}>
            <ErrorState message={t.t(`BlogComment.loadFailed`)} dataE2E="blog-comment-failed" />
            <Button
              variant="outline"
              class={`${ACTION} self-start`}
              data-e2e="blog-comment-retry"
              onClick={props.onRetry}
            >
              {t.t(`BlogComment.retry`)}
            </Button>
          </Stack>
        )
        : status === "gone"
        ? (
          <Card data-e2e="blog-comment-gone">
            <EmptyState inset headingLevel={2} title={t.t(`BlogComment.gone`)} />
          </Card>
        )
        : props.sent
        ? <Sent postHref={props.postHref} />
        : props.guest
        ? <GuestRefusal navigate={props.navigate} />
        : <CommentForm {...props} />}
    </Stack>
  )
}

function CommentForm(props: BlogCommentScreenProps): JSX.Element {
  const { fieldError, formError, guestRefused, sending, postHref } = props
  const box = useRef<HTMLDivElement>(null)
  const refusal = useRef<HTMLDivElement>(null)
  const t = useAppText()
  // A refused send lands the person on what refused it: the field, or the message under the form,
  // which `ErrorState` focuses itself.
  useEffect(() => {
    if (fieldError) box.current?.querySelector("textarea")?.focus()
  }, [fieldError])
  useEffect(() => {
    if (guestRefused) refusal.current?.focus()
  }, [guestRefused])

  return (
    <Stack class={FORM_WIDTH}>
      {props.offline && (
        <div data-e2e="blog-comment-offline">
          <Notice title={t.t(`BlogComment.offlineTitle`)}>{t.t(`BlogComment.offline`)}</Notice>
        </div>
      )}
      <ScreenForm pending={sending} onSubmit={props.onSend}>
        <div ref={box}>
          <Stack>
            <Field
              id="blog-comment-body"
              label={t.t(`BlogComment.field`)}
              hint={t.t(`BlogComment.hint`)}
              error={messageText(t, fieldError) ?? undefined}
            >
              <Textarea
                data-e2e="blog-comment-body"
                name="body"
                rows={6}
                dir="auto"
                aria-required="true"
                aria-describedby={formError || guestRefused ? REFUSAL_ID : undefined}
                value={props.draft}
                onInput={(e) => props.onDraftChange(e.currentTarget.value)}
              />
            </Field>
            <div
              id={REFUSAL_ID}
              ref={refusal}
              tabIndex={guestRefused ? -1 : undefined}
              class={formError || guestRefused ? undefined : "hidden"}
            >
              <ErrorState
                focusOnAppear
                message={messageText(t, formError)}
                dataE2E="blog-comment-refusal"
              />
              {guestRefused && <GuestRefusal navigate={props.navigate} />}
            </div>
            {
              // On a phone the primary button is on top at full width, the way back under it; from
              // `sm` up they are a row at the right, the primary button last.
            }
            <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {postHref && <BackToPost href={postHref} />}
              <Button
                type="submit"
                class={ACTION}
                data-e2e="blog-comment-send"
                busy={sending}
                busyLabel={t.t(`BlogComment.sending`)}
              >
                {t.t(`BlogComment.send`)}
              </Button>
            </div>
          </Stack>
        </div>
      </ScreenForm>
    </Stack>
  )
}

/** After Send, in place of the form. Focus moves here, since the button pressed is gone. */
function Sent({ postHref }: { postHref: string | null }): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const t = useAppText()
  useEffect(() => box.current?.focus(), [])
  return (
    <div ref={box} tabIndex={-1} data-e2e="blog-comment-sent">
      <Card>
        <EmptyState
          inset
          headingLevel={2}
          title={t.t(`BlogComment.sentTitle`)}
          description={t.t(`BlogComment.sentText`)}
          action={postHref && <BackToPost href={postHref} />}
        />
      </Card>
    </div>
  )
}

/** What a guest reads instead of the form, and under it when only the API knew. */
function GuestRefusal({ navigate }: { navigate?: Navigate }): JSX.Element {
  const t = useAppText()
  return (
    <Card data-e2e="blog-comment-guest">
      <EmptyState
        icon={<IconLockClosed class="size-6" />}
        inset
        headingLevel={2}
        title={t.t(GUEST_REFUSALS.comment.title)}
        description={t.t(GUEST_REFUSALS.comment.text)}
        action={
          <Button href={GUEST_PATHS.keep} navigate={navigate} class={ACTION}>
            {t.t(`GuestScreens.keep`)}
          </Button>
        }
      />
    </Card>
  )
}

/** The post is on the website, another origin, so the browser follows this link itself. */
function BackToPost({ href }: { href: string }): JSX.Element {
  const t = useAppText()
  return (
    <Button href={href} variant="outline" class={ACTION} data-e2e="blog-comment-back">
      {t.t(`BlogComment.back`)}
    </Button>
  )
}
