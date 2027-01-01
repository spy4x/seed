import { signal } from "@preact/signals"
import {
  BLOG_COMMENT_MAX_LENGTH,
  BLOG_COMMENT_RATE_WINDOW_MS,
  blogCommentCreateSchema,
} from "@domain/blog"
import { readApiError } from "@domain/errors"
import { isGuestRefusal } from "@domain/identity"
import { ONE_MINUTE_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { type } from "arktype"
import { fieldMessage, type Message } from "@ui/shell/message.ts"
import { fetchAsUser } from "./realtime-call.ts"

/** The post a comment is written under, at its current address. */
export interface CommentedPost {
  slug: string
  title: string
}

/** The two answers of `GET /api/blog/posts/:slug` that this page reads. */
type PostAnswer = { post: CommentedPost } | { moved: { slug: string } }

const UNREACHABLE: Message = { key: `GroupInvitations.unreachable` }

const postUrl = (slug: string) => `/api/blog/posts/${encodeURIComponent(slug)}`

/**
 * The page that writes a comment under the post at `slug`: the post it reads, the draft and the
 * send. A refusal never touches the draft. One store per page, dropped when the page closes, so a
 * draft never reaches another post or another person.
 */
export function createBlogCommentStore(
  slug: string,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = globalThis.fetch,
) {
  /** `gone` is a post that is not live; `failed` a read that got no answer to trust. */
  const status = signal<`loading` | `ready` | `gone` | `limited` | `failed`>(`loading`)
  /** A retry keeps the previous failure visible until it answers. */
  const reading = signal(false)
  const post = signal<CommentedPost | null>(null)
  const draft = signal(``)
  const sending = signal(false)
  /** The API took the comment: it waits for an operator. */
  const sent = signal(false)
  /** Why the text itself was refused, for the field. */
  const fieldError = signal<Message | null>(null)
  /** Any other refusal, for the message under the form. */
  const formError = signal<Message | null>(null)
  /** The API refused a guest, who has no sign-in method yet. */
  const guestRefused = signal(false)

  /** Reads the post, following one change of its address, the most a post's current one needs. */
  async function load(): Promise<void> {
    reading.value = true
    try {
      let response = await fetchAsUser(postUrl(slug), undefined, fetcher)
      let answer: PostAnswer | null = response.ok ? await response.json() : null
      if (answer && `moved` in answer) {
        response = await fetchAsUser(postUrl(answer.moved.slug), undefined, fetcher)
        answer = response.ok ? await response.json() : null
      }
      if (answer && `post` in answer) {
        post.value = { slug: answer.post.slug, title: answer.post.title }
        status.value = `ready`
      } else {
        status.value = response.status === 404
          ? `gone`
          : response.status === 429
          ? `limited`
          : `failed`
      }
    } catch {
      status.value = `failed`
    } finally {
      reading.value = false
    }
  }

  /** Sends the draft; a second call while one is on its way does nothing. */
  async function send(): Promise<void> {
    if (sending.value || !post.value) return
    fieldError.value = null
    formError.value = null
    guestRefused.value = false
    const comment = blogCommentCreateSchema({ body: draft.value })
    if (comment instanceof type.errors) {
      // The schema's one rule covers both ends, so its message cannot say which end was missed.
      fieldError.value = draft.value.trim() === `` ? { key: `Field.required` } : {
        key: `Field.maxLength`,
        values: { rule: BLOG_COMMENT_MAX_LENGTH, count: BLOG_COMMENT_MAX_LENGTH },
      }
      return
    }
    sending.value = true
    try {
      const response = await fetchAsUser(`${postUrl(post.value.slug)}/comments`, {
        method: `POST`,
        credentials: `include`,
        headers: { "content-type": `application/json` },
        body: JSON.stringify(comment),
      }, fetcher)
      if (response.status === 201) sent.value = true
      else refuse(response, await response.json().catch(() => null))
    } catch {
      formError.value = UNREACHABLE
    } finally {
      sending.value = false
    }
  }

  function refuse(response: Response, body: unknown): void {
    const error = readApiError(body)
    if (isGuestRefusal(body)) guestRefused.value = true
    else if (response.status === 429) {
      const count = minutesToWait(response.headers.get(`retry-after`))
      formError.value = { key: `BlogComment.tooMany`, values: { count } }
    } else if (error?.fields?.body) fieldError.value = fieldMessage(error.fields.body)
    else if (error && response.status === 404) formError.value = { key: `BlogComment.gone` }
    else formError.value = error ? { error } : UNREACHABLE
  }

  return {
    status,
    reading,
    post,
    draft,
    sending,
    sent,
    fieldError,
    formError,
    guestRefused,
    load,
    send,
  }
}

/** The store of {@link createBlogCommentStore}. */
export type BlogCommentStore = ReturnType<typeof createBlogCommentStore>

/**
 * The whole minutes a `Retry-After` of seconds asks for. Without one, or with one past the limit's
 * own window, which no limit on this request asks for, that window.
 */
function minutesToWait(retryAfter: string | null): number {
  const milliseconds = /^\d+$/.test(retryAfter ?? ``)
    ? Math.min(Number(retryAfter) * 1000, BLOG_COMMENT_RATE_WINDOW_MS)
    : BLOG_COMMENT_RATE_WINDOW_MS
  return Math.max(1, Math.ceil(milliseconds / ONE_MINUTE_IN_MILLISECONDS))
}
