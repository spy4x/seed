import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { BLOG_COMMENT_MAX_LENGTH } from "@domain/blog"
import { IconLockClosed } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { useFormat } from "@spy4x/preact-ui/format"
import { Textarea } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { GUEST_REFUSALS } from "../profile/guest-profile.tsx"
import { GUEST_PATHS } from "../auth/guest-screens.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { useWaited } from "../notes/notes-screen.tsx"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"
import { FORM_WIDTH } from "../notes/tag-editor-screen.tsx"

/** What {@link BlogCommentScreen} takes. */
export interface BlogCommentScreenProps {
  /** The post's read: `gone` is a post that is not live, `failed` one that can be tried again. */
  status: "loading" | "ready" | "gone" | "limited" | "failed"
  /** The website's blog in the reader's language, when the website's address is known. */
  blogHref: string | null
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
  /** The API refused a guest on Send, with a draft to keep. */
  guestRefused: boolean
  /** The device has no network: sending needs one, which the page says above the form. */
  offline: boolean
  onSend: () => void
  /** The post is read again: the failure stays, with its button busy. */
  retrying: boolean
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
  // What replaces a pressed "Try again" takes the focus that button had.
  const retried = useRef(false)
  const failed = status === "failed" || status === "limited"
  if (failed) retried.current = true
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
        : failed
        ? (
          <Stack class={FORM_WIDTH}>
            <ErrorState
              message={t.t(status === "limited" ? `BlogComment.limited` : `BlogComment.loadFailed`)}
              dataE2E="blog-comment-failed"
            />
            <Button
              variant="outline"
              class={`${ACTION} self-start`}
              data-e2e="blog-comment-retry"
              busy={props.retrying}
              busyLabel={t.t(`BlogComment.loading`)}
              onClick={props.onRetry}
            >
              {t.t(`BlogComment.retry`)}
            </Button>
          </Stack>
        )
        : status === "gone"
        ? (
          <MessageCard focusOnAppear={retried.current} dataE2E="blog-comment-gone">
            <EmptyState
              inset
              headingLevel={2}
              title={t.t(`BlogComment.gone`)}
              action={props.blogHref && <BlogLink href={props.blogHref} />}
            />
          </MessageCard>
        )
        : props.sent
        ? <Sent postHref={props.postHref} />
        : props.guest
        ? (
          <GuestRefusal
            focusOnAppear={retried.current}
            postHref={props.postHref}
            navigate={props.navigate}
          />
        )
        : <CommentForm {...props} focusOnAppear={retried.current} />}
    </Stack>
  )
}

function CommentForm(props: BlogCommentScreenProps & { focusOnAppear: boolean }): JSX.Element {
  const { fieldError, formError, guestRefused, sending, postHref } = props
  const gone = formError && typeof formError === "object" && "key" in formError &&
    formError.key === "BlogComment.gone"
  const notice = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const t = useAppText()
  const format = useFormat()
  const focusField = () => box.current?.querySelector("textarea")?.focus()
  useEffect(() => {
    if (props.focusOnAppear) focusField()
  }, [])
  // A refused send lands the person on what refused it: the field, or the message under the form,
  // which focuses itself.
  useEffect(() => {
    if (fieldError) focusField()
  }, [fieldError])

  return (
    <Stack class={FORM_WIDTH}>
      {props.offline && (
        <div ref={notice} tabIndex={-1} data-e2e="blog-comment-offline">
          <Notice title={t.t(`BlogComment.offlineTitle`)}>{t.t(`BlogComment.offline`)}</Notice>
        </div>
      )}
      <ScreenForm
        pending={sending}
        onSubmit={props.offline ? () => notice.current?.focus() : props.onSend}
      >
        <div ref={box}>
          <Stack>
            <Field
              id="blog-comment-body"
              label={t.t(`BlogComment.field`)}
              hint={t.t(`BlogComment.hint`)}
              error={messageText(t, fieldError) ?? undefined}
              // Counted as `blogCommentCreateSchema` counts. No `maxLength` on the control: it
              // counts an emoji as two, so it would stop a text the API takes.
              count={{
                value: Array.from(props.draft.trim()).length,
                max: BLOG_COMMENT_MAX_LENGTH,
                text: (value, max) => `${format.number(value)} / ${format.number(max)}`,
              }}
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
              class={formError || guestRefused ? undefined : "hidden"}
            >
              <ErrorState
                focusOnAppear
                message={messageText(t, formError)}
                dataE2E="blog-comment-refusal"
              />
              {guestRefused && <GuestRefusal focusOnAppear underForm navigate={props.navigate} />}
            </div>
            <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
              {gone
                ? props.blogHref && <BlogLink href={props.blogHref} />
                : postHref && <BackToPost href={postHref} />}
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

/** A message on a card, which takes focus when it replaces the button the person pressed. */
function MessageCard(
  { focusOnAppear, dataE2E, children }: {
    focusOnAppear: boolean
    dataE2E: string
    children: ComponentChildren
  },
): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focusOnAppear) box.current?.focus()
  }, [])
  return (
    <div
      ref={box}
      tabIndex={-1}
      class="rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
      data-e2e={dataE2E}
    >
      <Card>{children}</Card>
    </div>
  )
}

/** After Send, in place of the form. */
function Sent({ postHref }: { postHref: string | null }): JSX.Element {
  const t = useAppText()
  return (
    <MessageCard focusOnAppear dataE2E="blog-comment-sent">
      <EmptyState
        inset
        headingLevel={2}
        title={t.t(`BlogComment.sentTitle`)}
        description={t.t(`BlogComment.sentText`)}
        action={postHref && <BackToPost href={postHref} />}
      />
    </MessageCard>
  )
}

/**
 * What a guest reads instead of the form, and under it when only the API knew. `underForm` leaves
 * the filled button and the way back to the form.
 */
function GuestRefusal(
  { focusOnAppear, underForm = false, postHref, navigate }: {
    focusOnAppear: boolean
    underForm?: boolean
    postHref?: string | null
    navigate?: Navigate
  },
): JSX.Element {
  const t = useAppText()
  return (
    <MessageCard focusOnAppear={focusOnAppear} dataE2E="blog-comment-guest">
      <EmptyState
        icon={<IconLockClosed class="size-6" />}
        inset
        headingLevel={2}
        title={t.t(GUEST_REFUSALS.comment.title)}
        description={t.t(underForm ? `BlogComment.copyDraft` : GUEST_REFUSALS.comment.text)}
        action={
          <div class="flex flex-col gap-2 sm:flex-row sm:justify-center">
            {postHref && <BackToPost href={postHref} />}
            <Button
              href={GUEST_PATHS.keep}
              navigate={navigate}
              variant={underForm ? "outline" : "primary"}
              class={ACTION}
            >
              {t.t(`GuestScreens.keep`)}
            </Button>
          </div>
        }
      />
    </MessageCard>
  )
}

function BlogLink({ href }: { href: string }): JSX.Element {
  const t = useAppText()
  return <Button href={href} variant="outline" class={ACTION}>{t.t(`BlogComment.blog`)}</Button>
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
