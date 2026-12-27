import { batch, signal } from "@preact/signals"
import type { ApiResult } from "@spy4x/platform/api"
import type { SignInReview, SignInReviewAnswer, SignInReviewResponse } from "@domain/identity"
import type { Message } from "@ui/shell/message.ts"
import { apiFetch } from "./api.ts"
import type { EmailFetch } from "./email.ts"

/** What {@link createSignInReviewStore} did with an answer; "signed-out" means this device too. */
export type SignInReviewOutcome = "kept" | "removed" | "signed-out" | "failed" | "ignored"

/**
 * The other ways in a person has yet to review after a password reset, and the one answer about
 * them. `review` is `null` until it is read, once it is answered, and again after sign-out; the
 * notice shows while it is not.
 */
export function createSignInReviewStore(request: EmailFetch = apiFetch) {
  const review = signal<SignInReview | null>(null)
  const open = signal(false)
  const loading = signal(false)
  /** The last read failed: stays until a retry succeeds, so "Try again" stays under the finger. */
  const loadFailed = signal(false)
  const pending = signal<SignInReviewAnswer["answer"] | null>(null)
  const error = signal<Message | null>(null)
  let generation = 0
  let latestRead = 0

  /** Reads the list again. Keeps the last one when the API cannot answer. */
  async function refresh(): Promise<void> {
    const read = ++latestRead
    loading.value = true
    const result = await request<SignInReviewResponse>(`/api/auth/methods/review`)
      .catch(() => null)
    if (read !== latestRead) return
    batch(() => {
      loading.value = false
      loadFailed.value = !result?.ok
      if (!result?.ok) return
      review.value = result.data.review
      if (!result.data.review) open.value = false
    })
  }

  /** Opens the dialog and reads the list again: it may have changed since the page loaded. */
  function show(): Promise<void> {
    error.value = null
    open.value = true
    return refresh()
  }

  function close(): void {
    open.value = false
  }

  /** Sends the answer about everything listed. A failed one keeps the dialog open. */
  async function answer(
    choice: SignInReviewAnswer["answer"],
    password: string,
  ): Promise<SignInReviewOutcome> {
    const started = generation
    pending.value = choice
    error.value = null
    const result: ApiResult<{ signedOut: boolean }> | null = await request<{ signedOut: boolean }>(
      `/api/auth/methods/review`,
      { method: `POST`, body: JSON.stringify({ answer: choice, password }) },
    ).catch(() => null)
    if (started !== generation) return `ignored`
    return batch(() => {
      pending.value = null
      if (!result?.ok) {
        error.value = result && result.status < 500
          ? { error: result.error }
          : `SignInReview.failed`
        return `failed`
      }
      reset()
      if (result.data.signedOut) return `signed-out`
      return choice === `keep` ? `kept` : `removed`
    })
  }

  function reset(): void {
    generation++
    latestRead++
    batch(() => {
      loading.value = false
      pending.value = null
      review.value = null
      open.value = false
      loadFailed.value = false
      error.value = null
    })
  }

  return { review, open, loading, loadFailed, pending, error, refresh, show, close, answer, reset }
}

/** The app's review of other ways in. */
export const signInReviewStore = createSignInReviewStore()
