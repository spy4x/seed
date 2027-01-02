import type { JSX } from "preact"
import { useEffect, useMemo } from "preact/hooks"
import { useSearch } from "wouter-preact"
import { IconLightBulb } from "@spy4x/preact-icons"
import { AdminFeedbackScreen } from "@ui/admin/feedback-screen.tsx"
import type { AdminContext, AdminModule } from "../types.ts"
import { createFeedbackState, type FeedbackState, type FeedbackView } from "./state.ts"

const PATH = `/feedback`

/** One state per signed-in session: a new session starts with nothing read. */
const states = new WeakMap<AdminContext, FeedbackState>()

function feedbackState(context: AdminContext): FeedbackState {
  let state = states.get(context)
  if (!state) {
    state = createFeedbackState(context.request, context.toasts)
    states.set(context, state)
  }
  return state
}

/** The view an address asks for: `?status=done&page=2`; anything else is the first page of new. */
export function feedbackViewOf(search: string): FeedbackView {
  const params = new URLSearchParams(search)
  const page = Number(params.get(`page`))
  const status = params.get(`status`)
  return {
    status: status === `done` || status === `approved` ? status : `new`,
    page: Number.isInteger(page) && page > 1 ? page : 1,
  }
}

/** The address of `view`, each part at its default left out. */
export function feedbackHref(view: FeedbackView): string {
  const params = new URLSearchParams()
  if (view.status !== `new`) params.set(`status`, view.status)
  if (view.page > 1) params.set(`page`, String(view.page))
  const query = params.toString()
  return query ? `${PATH}?${query}` : PATH
}

/** The page. Its status and page number live in the address, so back and forward step through. */
function FeedbackView({ context }: { context: AdminContext }): JSX.Element {
  const state = feedbackState(context)
  const search = useSearch()
  const view = useMemo(() => feedbackViewOf(search), [search])
  useEffect(() => {
    void state.load(view)
  }, [view, context])
  const replying = state.replying.value
  return (
    <AdminFeedbackScreen
      status={view.status}
      list={state.list.value}
      error={state.error.value}
      marking={state.marking.value}
      preview={state.previewing.value}
      saving={state.saving.value}
      approvalError={state.approvalError.value}
      demo={context.demoAdmin?.value}
      onPreview={state.preview}
      onApproval={() => void state.changeApproval(context.demoAdmin?.value)}
      onStatus={(status) => context.navigate(feedbackHref({ status, page: 1 }))}
      onPage={(page) => context.navigate(feedbackHref({ ...view, page }))}
      onMark={(item, done) => void state.mark(item, done)}
      onRetry={() => void state.load(view)}
      onReply={state.showReply}
      reply={{
        item: replying,
        onClose: () => state.showReply(null),
        message: replying ? state.drafts.value[replying.id] ?? `` : ``,
        onMessageChange: state.writeReply,
        pending: state.sending.value,
        errors: state.replyErrors.value,
        onSend: () => void state.sendReply(),
      }}
      navigate={context.navigate}
    />
  )
}

/**
 * What people sent with "Send feedback" in the app: new and done, with marking either way and a
 * reply by e-mail.
 */
export const feedbackModule: AdminModule = {
  id: `feedback`,
  nav: { name: `AdminNav.feedback`, href: PATH, Icon: IconLightBulb },
  routes: [{ path: PATH, View: FeedbackView }],
}
