import type { JSX } from "preact"
import type { PublicBlogPostSummary } from "@domain/blog"
import { IconFeed } from "@spy4x/preact-icons"
import { LinkChips } from "@spy4x/preact-ui/link-chips"
import { PostList } from "@spy4x/preact-ui/post-list"
import { breadcrumbListJsonLd } from "@spy4x/platform/universal/seo"
import LinkChipsScroll from "../../../islands/link-chips-scroll.tsx"
import { BLOG_PATH, blogId, listPosts, postAddress, RSS_PATH } from "../../../blog.ts"
import { listCoverImage } from "../../../blog-covers.ts"
import { NewsletterForm, PERSON_JSON_LD, SITE_NAME, SiteFrame } from "../../../site.tsx"
import { define } from "../../../utils.ts"
import { localePath, siteTranslator } from "../../../languages.ts"
import { useSite } from "../../../use-site.tsx"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"

/** The blog index's title and description, for its `<head>`. */
export function blogHead(t: Translator<string>): { title: string; description: string } {
  return { title: t.t(`Blog.title`), description: t.t(`Blog.intro`) }
}

/** The blog index's head in English. */
export const BLOG_HEAD = blogHead(siteEnglishText())

/** The topics of `posts`, each once, A to Z as the API sorts them. */
export function topicsOf(posts: readonly PublicBlogPostSummary[]): string[] {
  const topics = new Set(posts.flatMap(({ topic }) => topic === null ? [] : [topic]))
  return [...topics].sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase()) || a.localeCompare(b)
  )
}

/** A topic's view of the index. The canonical address stays `/blog` for every topic. */
function topicHref(href: (path: string) => string, topic: string | null): string {
  return topic === null ? href(BLOG_PATH) : `${href(BLOG_PATH)}?${new URLSearchParams({ topic })}`
}

/**
 * The blog's index of the address's language: every live post written in it, newest first, with
 * the topics as link chips (`?topic=`), so it works without JavaScript, wired by the
 * `LinkChipsScroll` island, and a link to the RSS feed. With no live post it says so, keeps out of
 * search results and offers the newsletter; a topic without posts links back to all posts.
 */
export const handler = define.handlers({
  async GET(ctx) {
    const language = ctx.state.language
    const every = await listPosts(ctx.state.api)
    const all = every.filter((post) => post.language === language)
    const topic = ctx.url.searchParams.get(`topic`)?.trim() || null
    const posts = topic === null ? all : all.filter((post) => post.topic === topic)
    const origin = ctx.state.webAppOrigin
    const topics = topicsOf(all)
    const empty = all.length === 0
    const offerNewsletter = empty && ctx.state.newsletter
    const t = siteTranslator(language)
    const head = blogHead(t)
    const href = (path: string) => localePath(language, path)
    return ctx.render(
      <SiteFrame
        state={ctx.state}
        path={BLOG_PATH}
        head={{
          ...head,
          // Nothing to list yet, or a topic with nothing on it: no page worth a search result.
          noindex: posts.length === 0,
          // The indexes of the languages that have posts are this page's language versions.
          alternates: [...new Set(every.map((post) => post.language))]
            .map((version) => ({ language: version, path: BLOG_PATH })),
          jsonLd: [
            {
              "@type": `Blog`,
              "@id": blogId(origin, language),
              name: t.t(`Blog.name`, { site: SITE_NAME }),
              url: `${origin}${href(BLOG_PATH)}`,
              description: head.description,
              inLanguage: language,
              publisher: { "@id": PERSON_JSON_LD["@id"] },
            },
            breadcrumbListJsonLd(`${origin}${href(BLOG_PATH)}`, [
              { name: SITE_NAME, href: `${origin}${href(`/`)}` },
              { name: head.title },
            ]),
          ],
        }}
        footerNewsletter={!offerNewsletter}
      >
        <div
          class="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-12 sm:px-6 lg:py-16"
          data-e2e="blog-index"
        >
          <header class="flex flex-col gap-4">
            <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
              <h1 class="text-3xl font-semibold tracking-tight text-balance lg:text-5xl">
                {head.title}
              </h1>
              {!empty && (
                <a
                  href={RSS_PATH}
                  aria-label={t.t(`Blog.rssLabel`)}
                  class="inline-flex min-h-11 items-center gap-2 rounded-control font-medium text-primary hover:underline"
                  data-e2e="blog-rss"
                >
                  <IconFeed class="size-4" aria-hidden="true" />
                  {t.t(`Blog.rss`)}
                </a>
              )}
            </div>
            <p class="text-lg text-muted text-pretty lg:text-xl">{head.description}</p>
          </header>
          {empty ? <NoPosts newsletter={offerNewsletter} ticket={ctx.state.formTicket} /> : (
            <>
              {topics.length > 0 && (
                <>
                  <LinkChips
                    ariaLabel={t.t(`Blog.topics`)}
                    options={[null, ...topics].map((option) => ({
                      href: topicHref(href, option),
                      label: option ?? t.t(`Blog.allTopics`),
                      current: option === topic,
                    }))}
                  />
                  <LinkChipsScroll />
                </>
              )}
              {posts.length === 0
                ? (
                  <div class="flex flex-col items-start gap-2" data-e2e="blog-topic-empty">
                    <h2 class="text-xl font-semibold">{t.t(`Blog.topicEmpty`)}</h2>
                    <a href={href(BLOG_PATH)} class="font-medium text-primary underline">
                      {t.t(`Blog.allPosts`)}
                    </a>
                  </div>
                )
                : (
                  <PostList
                    class="blog-covers"
                    eagerFirst
                    posts={posts.map((post) => ({
                      href: postAddress(post),
                      title: post.title,
                      description: post.description,
                      publishedAt: post.publishedAt,
                      readMinutes: post.readingMinutes,
                      lang: post.language,
                      image: listCoverImage(post),
                    }))}
                  />
                )}
            </>
          )}
        </div>
      </SiteFrame>,
    )
  },
})

/** The blog before its first post: what is coming, and the newsletter while it is on. */
function NoPosts(
  { newsletter, ticket }: { newsletter: boolean; ticket?: string },
): JSX.Element {
  const { t } = useSite()
  return (
    <section
      aria-labelledby="blog-empty"
      class="flex flex-col gap-4 rounded-card border border-subtle bg-surface p-6"
      data-e2e="blog-empty"
    >
      <h2 id="blog-empty" class="text-xl font-semibold">{t.t(`Blog.empty`)}</h2>
      {newsletter
        ? (
          <>
            <p class="text-muted text-pretty">{t.t(`Blog.emptyNewsletter`)}</p>
            <NewsletterForm id="blog" ticket={ticket} />
          </>
        )
        : <p class="text-muted text-pretty">{t.t(`Blog.emptyLead`)}</p>}
    </section>
  )
}
