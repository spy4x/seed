import type { JSX } from "preact"
import type { PublicBlogComment } from "@domain/blog"
import { useFormat } from "@spy4x/preact-ui/format"
import { useSite } from "../use-site.tsx"

/**
 * The approved comments under a post, oldest first as the API answers them, drawn on the server
 * without JavaScript. The text of a comment is always text, never HTML. `gutter` and `column` are
 * the post page's own, so the section starts at the article's left edge. `writeHref` is the app's
 * comment page for the post, which signs the reader in first. A post with no comment has the
 * heading and that link.
 */
export function PostComments(
  { comments, writeHref, gutter, column }: {
    comments: readonly PublicBlogComment[]
    writeHref: string
    gutter: string
    column: string
  },
): JSX.Element {
  const { t } = useSite()
  const format = useFormat().utc()
  return (
    <section
      aria-labelledby="post-comments"
      class={`${gutter} pb-12 lg:pb-16`}
      data-e2e="blog-comments"
    >
      <div class={`${column} flex flex-col gap-4`}>
        <h2 id="post-comments" class="text-2xl font-semibold tracking-tight">
          {t.t(`Blog.comments`)}
        </h2>
        {comments.length > 0 && (
          <ol class="flex flex-col gap-4">
            {comments.map((comment) => (
              <li key={comment.id}>
                <article
                  class="flex flex-col gap-2 rounded-card border border-subtle bg-surface p-4"
                  data-e2e="blog-comment"
                >
                  <header class="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <strong class="font-semibold break-words [overflow-wrap:anywhere]">
                      {comment.authorName ?? t.t(`Blog.commentByNobody`)}
                    </strong>
                    <time dateTime={comment.createdAt} class="text-muted">
                      {format.date(comment.createdAt)}
                    </time>
                  </header>
                  <p
                    dir="auto"
                    class="whitespace-pre-line break-words [overflow-wrap:anywhere]"
                  >
                    {comment.body}
                  </p>
                </article>
              </li>
            ))}
          </ol>
        )}
        <a
          href={writeHref}
          class="inline-flex min-h-11 items-center self-start rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus sm:min-h-9"
          data-e2e="blog-write-comment"
          data-umami-event="blog-write-comment"
        >
          {t.t(`Blog.writeComment`)}
        </a>
      </div>
    </section>
  )
}
