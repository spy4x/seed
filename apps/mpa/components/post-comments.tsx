import type { JSX } from "preact"
import type { PublicBlogComment } from "@domain/blog"
import { useFormat } from "@spy4x/preact-ui/format"
import { useSite } from "../use-site.tsx"

/**
 * The approved comments under a post, oldest first as the API answers them, drawn on the server
 * without JavaScript. The text of a comment is always text, never HTML. `gutter` and `column` are
 * the post page's own, so the section starts at the article's left edge. Nothing is drawn for a
 * post with no comment.
 */
export function PostComments(
  { comments, gutter, column }: {
    comments: readonly PublicBlogComment[]
    gutter: string
    column: string
  },
): JSX.Element | null {
  const { t } = useSite()
  const format = useFormat().utc()
  if (comments.length === 0) return null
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
      </div>
    </section>
  )
}
