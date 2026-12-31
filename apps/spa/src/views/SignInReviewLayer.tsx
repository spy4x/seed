import { useLocation } from "wouter-preact"
import type { SignInReviewAnswer } from "@domain/identity"
import { SignInReviewDialog } from "@ui/auth/sign-in-review.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { SCREEN_PATHS } from "@ui/shell/progressive.tsx"
import { clearSession } from "../state/session.ts"
import { signInReviewStore } from "../state/sign-in-review.ts"
import { toasts } from "../state/toasts.ts"

/**
 * The review of other ways in over every signed-in page, wired to its store. It is mounted apart
 * from the notice, which leaves the page with the answer while the dialog is still closing.
 */
export function SignInReviewLayer() {
  const store = signInReviewStore
  const [, navigate] = useLocation()
  const t = useAppText()

  const onAnswer = async (answer: SignInReviewAnswer["answer"], password: string) => {
    const methods = store.review.value?.methods
    const chatOnly = methods?.length === 1 && methods[0].kind === `telegram`
    const outcome = await store.answer(answer, password)
    if (outcome === `failed` || outcome === `ignored`) return
    if (outcome === `signed-out`) {
      // The page moves to sign-in first: signed out here, the app would keep this page as `next`.
      navigate(SCREEN_PATHS.signIn, { replace: true })
      clearSession()
    }
    toasts.success({
      title: t.t(outcome === `kept` ? `SignInReview.kept` : `SignInReview.removed`),
      body: t.t(
        outcome === `kept`
          ? `SignInReview.keptBody`
          : outcome === `signed-out`
          ? `SignInReview.removedHere`
          : chatOnly
          ? `SignInReview.telegramRemoved`
          : `SignInReview.removedBody`,
      ),
      dataE2E: `sign-in-review-${outcome}`,
    })
  }

  return (
    <SignInReviewDialog
      open={store.open.value}
      review={store.review.value}
      loading={store.loading.value}
      loadFailed={store.loadFailed.value}
      pending={store.pending.value}
      error={store.error.value}
      onRetry={() => void store.refresh()}
      onAnswer={(answer, password) => void onAnswer(answer, password)}
      onClose={store.close}
      navigate={navigate}
    />
  )
}
