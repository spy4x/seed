import { rssXml } from "@spy4x/platform/universal/seo"
import { BLOG_PATH, postAddress, readFeed, RSS_PATH } from "../../blog.ts"
import { SITE_NAME } from "../../brand.ts"
import { define } from "../../utils.ts"
import { localePath, siteTranslator } from "../../languages.ts"
import { feedHtml, postFigures, resolveBody } from "@ui/blog/post-figures.tsx"

/**
 * The blog's RSS 2.0 feed of the address's language: its newest live posts in that language, each
 * with its full HTML and a link to its address. A figure becomes its text fallback or a link to it,
 * and every link and image address is absolute. A language with no live post answers a valid
 * feed with no items. When the API cannot answer, the error page answers 502, so a reader keeps
 * the items it has instead of reading an empty feed.
 */
export const handler = define.handlers({
  async GET(ctx) {
    const origin = ctx.state.webAppOrigin
    const language = ctx.state.language
    const posts = await readFeed(ctx.state.api, language)
    const figures = await postFigures()
    const t = siteTranslator(language)
    const body = rssXml(
      {
        title: t.t(`Blog.name`, { site: SITE_NAME }),
        link: `${origin}${localePath(language, BLOG_PATH)}`,
        description: t.t(`Blog.intro`),
        feedUrl: `${origin}${localePath(language, RSS_PATH)}`,
        language,
      },
      posts.map((post) => {
        const link = `${origin}${postAddress(post)}`
        const { parts } = resolveBody(post.segments, post.headings, figures)
        return {
          title: post.title,
          link,
          description: post.description,
          pubDate: new Date(post.publishedAt),
          contentHtml: feedHtml(parts, link, t),
        }
      }),
    )
    return new Response(body, { headers: { "content-type": "application/rss+xml; charset=utf-8" } })
  },
})
