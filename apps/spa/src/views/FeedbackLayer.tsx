import { useEffect, useLayoutEffect, useRef } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { pictureUrl, shownPictureId } from "@domain/identity"
import { FeedbackDialog } from "@ui/shell/feedback-dialog.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { feedbackStore } from "../state/feedback.ts"
import { isGuestSession } from "../state/guest.ts"
import { sessionState } from "../state/session.ts"
import { toasts } from "../state/toasts.ts"

/**
 * The Send feedback dialog over every signed-in page, wired to the feedback store. The page sent is
 * the router's pathname. Once the dialog closes, `Modal` hands focus back to the element that had
 * it; when nothing had it, as after `f` on the page itself, focus goes to `main`, so a keyboard
 * user goes on from the page rather than from the top of the document.
 */
export function FeedbackLayer() {
  const store = feedbackStore
  const [location] = useLocation()
  const t = useAppText()
  const open = store.open.value
  const wasOpen = useRef(open)

  const user = sessionState.value.user
  const profile = {
    name: !user || isGuestSession(user)
      ? ``
      : [user.firstName, user.lastName].filter(Boolean).join(` `),
    pictureId: shownPictureId(user),
  }

  useLayoutEffect(() => {
    store.pictureChanged(profile.pictureId)
  }, [profile.pictureId])

  useEffect(() => {
    const closed = wasOpen.current && !open
    wasOpen.current = open
    if (!closed) return
    // After `Modal`'s own restore, which runs in its effect's cleanup.
    const timer = setTimeout(() => {
      const active = document.activeElement
      if (active && active !== document.body) return
      const main = document.querySelector(`main`)
      if (!main) return
      if (!main.hasAttribute(`tabindex`)) main.setAttribute(`tabindex`, `-1`)
      main.focus()
    })
    return () => clearTimeout(timer)
  }, [open])

  return (
    <FeedbackDialog
      open={open}
      onClose={store.close}
      message={store.message.value}
      onMessageChange={(message) => store.message.value = message}
      rating={store.rating.value}
      onRatingChange={(rating) => store.rating.value = rating}
      mayQuote={store.mayQuote.value}
      onMayQuoteChange={(mayQuote) => store.mayQuote.value = mayQuote}
      quoteName={store.quoteName.value ?? profile.name}
      onQuoteNameChange={(name) => store.quoteName.value = name}
      pictureUrl={pictureUrl(profile.pictureId) ?? null}
      quotePicture={store.pictureSelected(profile.pictureId)}
      onQuotePictureChange={(shown) =>
        store.quotePictureId.value = shown ? profile.pictureId : null}
      pending={store.pending.value}
      errors={store.errors.value}
      onSend={async () => {
        if (!await store.send(location, profile)) return
        toasts.success({ body: t.t(`Feedback.sent`), dataE2E: `feedback-sent` })
      }}
    />
  )
}
