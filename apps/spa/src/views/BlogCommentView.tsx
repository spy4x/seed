import { useEffect, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import { UnsavedGuard } from "@spy4x/preact-ui/unsaved-guard"
import { BlogCommentScreen } from "@ui/blog/blog-comment-screen.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { type BlogCommentStore, createBlogCommentStore } from "../state/blog-comment.ts"
import { siteOrigin } from "../state/demo.ts"
import { isGuestSession } from "../state/guest.ts"
import { leaveGuard } from "../state/leave.ts"
import { isSpaPath } from "./spa-paths.ts"

const network = createOnlineStatus()

/**
 * Wires `/blog/:slug/comment` to a store of its own, made when the page opens and dropped when it
 * closes. Leaving with an unsent comment asks first.
 */
export function BlogCommentView(
  { slug, store: given }: { slug: string; store?: BlogCommentStore },
) {
  const [, navigate] = useLocation()
  const t = useAppText()
  const [store] = useState(() => given ?? createBlogCommentStore(slug))
  useEffect(() => network.watch(), [])
  useEffect(() => void store.load(), [])

  const offline = !network.online.value
  // A press while offline sends nothing and says why under the form, in the notice's words.
  const [refusedOffline, setRefusedOffline] = useState(false)
  const post = store.post.value

  return (
    <>
      <BlogCommentScreen
        status={store.status.value}
        postTitle={post?.title ?? null}
        // The website opens the post in its own language, whatever the app's is.
        postHref={siteOrigin.value && post &&
          `${siteOrigin.value}/blog/${encodeURIComponent(post.slug)}`}
        guest={isGuestSession()}
        sent={store.sent.value}
        draft={store.draft.value}
        onDraftChange={(draft) => (store.draft.value = draft)}
        sending={store.sending.value}
        fieldError={store.fieldError.value}
        formError={refusedOffline && offline
          ? { key: `BlogComment.offline` }
          : store.formError.value}
        guestRefused={store.guestRefused.value}
        offline={offline}
        onSend={() => {
          setRefusedOffline(offline)
          if (!offline) void store.send()
        }}
        retrying={store.reading.value}
        onRetry={() => void store.load()}
        navigate={navigate}
      />
      <UnsavedGuard
        when={store.draft.value.trim() !== `` && !store.sent.value}
        owns={(url) => isSpaPath(url.pathname)}
        navigate={navigate}
        leaveGuard={leaveGuard}
        labels={{
          title: t.t(`BlogComment.discardTitle`),
          message: t.t(`BlogComment.discardMessage`),
          leave: t.t(`BlogComment.discardLeave`),
          stay: t.t(`BlogComment.discardStay`),
        }}
      />
    </>
  )
}
