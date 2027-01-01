import { Fragment, type JSX } from "preact"
import { asset, type Context, Head } from "@spy4x/preact-server"
import {
  type BlogTranslation,
  isoVideoDuration,
  type PublicBlogPost,
  type PublicBlogPostSummary,
  type PublicBlogPostVideo,
} from "@domain/blog"
import { IconChevronDown } from "@spy4x/preact-icons"
import { Breadcrumbs } from "@spy4x/preact-ui/breadcrumbs"
import { Button } from "@spy4x/preact-ui/button"
import { languageName } from "@spy4x/preact-ui/language-picker"
import { useFormat } from "@spy4x/preact-ui/format"
import { OnThisPage } from "@spy4x/preact-ui/on-this-page"
import { PostList } from "@spy4x/preact-ui/post-list"
import { TldrBox } from "@spy4x/preact-ui/tldr-box"
import {
  blogPostingJsonLd,
  breadcrumbListJsonLd,
  type JsonLdPerson,
} from "@spy4x/platform/universal/seo"
import {
  BLOG_PATH,
  blogId,
  postAddress,
  postPath,
  postVideoThumbnailPath,
  readComments,
  readPost,
  TOC_MIN_MINUTES,
} from "../../../blog.ts"
import { YouTubeVideo } from "../../../islands/youtube-video.tsx"
import { coverImage, listCoverImage, ogCard } from "../../../blog-covers.ts"
import { postShotSizes, sizePictures } from "../../../body-pictures.ts"
import { CtaBand } from "../../../components/cta-band.tsx"
import { featurePage } from "../../../features-data.tsx"
import {
  AUTHOR_URL,
  NewsletterForm,
  OG_IMAGE_SIZE,
  PERSON_JSON_LD,
  sectionLinks,
  SITE_NAME,
  SiteFrame,
  type SitePageHead,
  spaLinks,
} from "../../../site.tsx"
import { define, type State } from "../../../utils.ts"
import { figureCatalog, localePath, pathLanguage, siteTranslator } from "../../../languages.ts"
import {
  postFigures,
  resolveBody,
  type ResolvedBody,
  warnHiddenFigures,
} from "@ui/blog/post-figures.tsx"
import { PostComments } from "../../../components/post-comments.tsx"
import { PostSegments } from "../../../components/post-segments.tsx"
import { useSite } from "../../../use-site.tsx"
import { BLOG_PATHS } from "@ui/shell/progressive.tsx"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"

/** What the page says for a post that is not live, or an address that never was one. */
export function postNotFound(t: Translator<string>): { title: string; description: string } {
  return { title: t.t(`Blog.notFoundTitle`), description: t.t(`Blog.notFoundLead`) }
}

/** {@link postNotFound} in English. */
export const POST_NOT_FOUND = postNotFound(siteEnglishText())

/**
 * One live post: its trail, title, dates and reading time, cover, key points and body, then one
 * call to action (the newsletter with a ticket, else the demo) and up to three posts to read next.
 * A draft, a scheduled post and an unknown address answer 404 with {@link POST_NOT_FOUND}.
 *
 * A post is written in one language and lives at that language's address (`/de/blog/<slug>` for
 * German); another language's address redirects there for good, so a link from before posts had a
 * language still works. A slug the post had before "Change URL" redirects to its current address
 * for good too, in every language, while the post is live. Its page names its live
 * translations as language versions (`hreflang`) and links them by name under the byline, and
 * names nothing when it has none.
 */
export const handler = define.handlers({
  async GET(ctx) {
    const found = await readPost(ctx.state.api, ctx.params.slug ?? ``)
    if (!found) return renderNotFound(ctx)
    if (`moved` in found) return ctx.redirect(postAddress(found.moved), 301)
    const { post, readNext } = found
    if (post.language !== ctx.state.language) return ctx.redirect(postAddress(post), 301)
    const origin = ctx.state.webAppOrigin
    const t = siteTranslator(ctx.state.language)
    const [figures, sizeOf, comments] = await Promise.all([
      postFigures(),
      postShotSizes(),
      readComments(ctx.state.api, post.slug),
    ])
    const body = resolveBody(post.segments, post.headings, figures)
    warnHiddenFigures(post.slug, body.problems)
    const parts = body.parts.map((part) =>
      part.kind === `html` ? { ...part, html: sizePictures(part.html, sizeOf) } : part
    )
    return ctx.render(
      <SiteFrame
        state={ctx.state}
        path={postPath(post.slug)}
        head={{
          title: post.seoTitle ?? post.title,
          description: post.description,
          ogType: `article`,
          image: shareImage(origin, post),
          jsonLd: postJsonLd(t, origin, post),
          alternates: [post, ...post.translations].map((version) => ({
            language: version.language,
            path: postPath(version.slug),
          })),
          elsewhere: BLOG_PATH,
        }}
        footerNewsletter={false}
      >
        <Head>
          <meta property="article:published_time" content={post.publishedAt} />
          {post.updatedAt && <meta property="article:modified_time" content={post.updatedAt} />}
          {post.topic && <meta property="article:section" content={post.topic} />}
        </Head>
        <PostBody post={post} parts={parts} />
        <PostComments
          comments={comments}
          writeHref={`${ctx.state.spaOrigin}${BLOG_PATHS.comment(post.slug)}`}
          gutter={GUTTER}
          column={COLUMN}
        />
        {ctx.state.formTicket ? <NewsletterBand ticket={ctx.state.formTicket} /> : (
          <CtaBand
            title={t.t(`Blog.ctaTitle`, { site: SITE_NAME })}
            {...spaLinks(ctx.state).cta}
          />
        )}
        <ReadNext posts={readNext} />
      </SiteFrame>,
    )
  },
})

/**
 * The picture a link to the post shows: a Seed post's card (its title over its cover), else its
 * cover, else nothing, and the site's own image is shared.
 */
function shareImage(origin: string, post: PublicBlogPost): SitePageHead[`image`] {
  const card = ogCard(post)
  if (card) return { url: absolute(origin, card.src), alt: post.title, ...card }
  const cover = coverImage(post)
  return cover ? { url: absolute(origin, cover.src), alt: post.coverAlt ?? `` } : undefined
}

/** The post's structured data: the `BlogPosting`, its trail, and `VideoObject` when it has one. */
function postJsonLd(t: Translator<string>, origin: string, post: PublicBlogPost): unknown[] {
  const cover = coverImage(post)
  const url = `${origin}${postAddress(post)}`
  const blog = `${origin}${localePath(post.language, BLOG_PATH)}`
  const nodes: unknown[] = [
    blogPostingJsonLd({
      url,
      headline: post.title,
      description: post.description,
      // A file's size is known; a product's https cover is named alone.
      image: post.coverFile !== null && cover
        ? { url: absolute(origin, cover.src), width: cover.width, height: cover.height }
        : post.coverUrl ?? { url: `${origin}${asset(`/og/home.png`)}`, ...OG_IMAGE_SIZE },
      datePublished: new Date(post.publishedAt),
      dateModified: post.updatedAt === null ? undefined : new Date(post.updatedAt),
      author: postAuthor(post),
      publisher: { id: PERSON_JSON_LD["@id"] },
      section: post.topic ?? undefined,
      inLanguage: post.language,
      readingMinutes: post.readingMinutes,
      blog: {
        id: blogId(origin, post.language),
        name: t.t(`Blog.name`, { site: SITE_NAME }),
        url: blog,
      },
    }),
    breadcrumbListJsonLd(url, [
      { name: SITE_NAME, href: `${origin}${localePath(post.language, `/`)}` },
      { name: t.t(`Blog.title`), href: blog },
      { name: post.title },
    ]),
  ]
  if (post.video) {
    const thumbnailUrl = post.video.hasThumbnail
      ? `${origin}${postVideoThumbnailPath(post.slug)}`
      : cover
      ? absolute(origin, cover.src)
      : `${origin}${asset(`/og/home.png`)}`
    nodes.push({
      "@context": `https://schema.org`,
      "@type": `VideoObject`,
      "@id": `${url}#video`,
      name: post.video.title,
      description: post.video.description,
      inLanguage: post.language,
      thumbnailUrl,
      uploadDate: post.video.uploadDate,
      embedUrl: `https://www.youtube-nocookie.com/embed/${post.video.youtubeId}`,
      contentUrl: `https://www.youtube.com/watch?v=${post.video.youtubeId}`,
      ...(post.video.durationSeconds !== null
        ? { duration: isoVideoDuration(post.video.durationSeconds) }
        : {}),
      ...(post.video.transcript !== null ? { transcript: post.video.transcript } : {}),
    })
  }
  return nodes
}

/**
 * The post's author for its structured data: the name and the page it links to. A link on the
 * site author's own domain ({@link AUTHOR_URL}) is that person, so the author also carries their
 * `@id`, the one {@link PERSON_JSON_LD} and the site author's own site give them. A post with no
 * author name is by the site, and carries no link or `@id`: the link belongs to a named person.
 */
export function postAuthor(
  post: Pick<PublicBlogPost, `authorName` | `authorUrl`>,
): JsonLdPerson {
  const name = post.authorName ?? SITE_NAME
  if (post.authorName === null || post.authorUrl === null) return { name }
  const own = new URL(post.authorUrl).origin === new URL(AUTHOR_URL).origin
  return own
    ? { id: PERSON_JSON_LD[`@id`], name, url: post.authorUrl }
    : { name, url: post.authorUrl }
}

/**
 * The page's side gutter, around a post's column. The article, the newsletter and "Read next" all
 * sit in one centred column of 32 rem inside it, so the three start at one left edge.
 */
const GUTTER = `px-4 sm:px-6 lg:px-8`

/**
 * The post's reading column, inside {@link GUTTER}: 32 rem, about 65 characters of body text per
 * line. Not `65ch`: the site's font measures a `ch` wider than its average letter.
 */
const COLUMN = `mx-auto w-full max-w-lg`

/** How wide the cover is drawn: the column's 512 px from 544 px, else the screen less its gutters. */
const COVER_SIZES = `(min-width: 544px) 512px, calc(100vw - 32px)`

/** `src` as a full address: a file cover is a path on this website. */
function absolute(origin: string, src: string): string {
  return src.startsWith(`/`) ? `${origin}${src}` : src
}

/**
 * The article itself. A post of {@link TOC_MIN_MINUTES} minutes or more with sections gets "On this
 * page": below 1280 px a closed disclosure under the post's header; from 1280 px beside it in the
 * right margin.
 */
function PostBody(
  { post, parts }: { post: PublicBlogPost; parts: ResolvedBody[`parts`] },
): JSX.Element {
  const { t, rich, href } = useSite()
  const format = useFormat().utc()
  const blog = href(BLOG_PATH)
  const time = (iso: string) => (text: string) => <time dateTime={iso}>{text}</time>
  const sections = post.readingMinutes >= TOC_MIN_MINUTES
    ? post.headings.filter(({ depth }) => depth === 2)
    : []
  const toc = sections.length > 0
  const links = sectionLinks(sections.map(({ id, text }) => ({ label: text, href: `#${id}` })))
  const cover = coverImage(post)
  const feature = post.relatedFeature === null ? undefined : featurePage(post.relatedFeature)
  return (
    <div class={`${GUTTER} py-12 lg:py-16`}>
      <div
        class={`${COLUMN} ${
          // The reading column stays centred, in line with the blocks below; the list sits beside it.
          toc
            ? "xl:grid xl:max-w-7xl xl:grid-cols-[minmax(0,1fr)_32rem_minmax(0,1fr)] xl:gap-12"
            : ""}`}
      >
        <article class="flex min-w-0 flex-col gap-6 xl:col-start-2" data-e2e="blog-post">
          <header class="flex flex-col gap-4">
            <Breadcrumbs
              label={t.t(`Blog.breadcrumb`)}
              items={[
                { label: t.t(`Blog.title`), href: blog },
                ...(post.topic
                  ? [{
                    label: post.topic,
                    href: `${blog}?${new URLSearchParams({ topic: post.topic })}`,
                  }]
                  : []),
              ]}
            />
            <h1 class="text-3xl font-semibold tracking-tight text-balance lg:text-4xl">
              {post.title}
            </h1>
            <p class="flex flex-wrap gap-x-1 gap-y-1 text-sm text-muted" data-e2e="blog-post-meta">
              <span>
                {rich(`Blog.published`, { time: time(post.publishedAt) }, {
                  date: format.date(post.publishedAt),
                })}
              </span>
              {post.updatedAt && (
                <span>
                  {rich(`Blog.updated`, { time: time(post.updatedAt) }, {
                    date: format.date(post.updatedAt),
                  })}
                </span>
              )}
              <span>{t.t(`Blog.minutes`, { count: post.readingMinutes })}</span>
              {post.authorName && (
                <span>
                  ·{` `}
                  {post.authorUrl
                    ? (
                      <a
                        href={post.authorUrl}
                        rel="author"
                        class="rounded-sm underline underline-offset-4 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"
                        data-e2e="blog-post-author"
                      >
                        {post.authorName}
                      </a>
                    )
                    : post.authorName}
                </span>
              )}
            </p>
            {feature && (
              <p class="text-sm" data-e2e="blog-post-feature">
                <a
                  href={href(`/features/${feature.slug}`)}
                  class="inline-flex min-h-11 items-center rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus sm:min-h-0"
                >
                  {t.t(`Blog.relatedFeature`, { site: SITE_NAME, name: t.t(feature.name) })}
                </a>
              </p>
            )}
            {post.translations.length > 0 && (
              <p class="text-sm text-muted" data-e2e="blog-post-translations">
                {rich(`Blog.alsoIn`, {
                  links: () => <TranslationLinks translations={post.translations} />,
                })}
              </p>
            )}
          </header>
          <TldrBox items={post.tldr} />
          {post.video
            ? <PostVideo slug={post.slug} video={post.video} cover={cover} />
            : cover && (
              <img
                src={cover.src}
                srcset={cover.srcset}
                sizes={cover.srcset && COVER_SIZES}
                alt={post.coverAlt ?? ``}
                width={cover.width}
                height={cover.height}
                loading="eager"
                fetchpriority="high"
                decoding="async"
                class="blog-cover aspect-video w-full rounded-card border border-subtle bg-surface object-cover"
                data-e2e="blog-post-cover"
              />
            )}
          {toc && (
            <div class="xl:hidden" data-e2e="blog-post-toc-inline">
              <OnThisPage links={links} openFrom="xl" />
            </div>
          )}
          <PostSegments
            parts={parts}
            language={post.language}
            messages={figureCatalog(post.language)}
          />
        </article>
        {toc && (
          <aside class="hidden xl:col-start-3 xl:block" data-e2e="blog-post-toc">
            <OnThisPage links={links} openFrom="xl" />
          </aside>
        )}
      </div>
    </div>
  )
}

/**
 * The post's published YouTube video with a local poster (thumbnail, cover fallback, or external
 * link when neither exists) and an optional collapsed transcript disclosure.
 */
function PostVideo(
  { slug, video, cover }: {
    slug: string
    video: PublicBlogPostVideo
    cover: ReturnType<typeof coverImage>
  },
): JSX.Element {
  const { t } = useSite()
  const poster = video.hasThumbnail
    ? { src: postVideoThumbnailPath(slug), width: 1280, height: 720 }
    : cover
    ? {
      src: cover.src,
      ...(cover.srcset ? { srcset: cover.srcset, sizes: COVER_SIZES } : {}),
      width: cover.width,
      height: cover.height,
    }
    : null
  return (
    <div class="flex flex-col gap-3" data-e2e="blog-post-video">
      {poster
        ? (
          <YouTubeVideo
            videoId={video.youtubeId}
            poster={poster}
            title={video.title}
            playLabel={t.t(`Blog.videoPlay`)}
            eager
            class="aspect-video rounded-card border border-subtle bg-surface"
            data-e2e="blog-post-video-player"
          />
        )
        : (
          <a
            href={`https://www.youtube.com/watch?v=${video.youtubeId}`}
            rel="noopener noreferrer"
            class="inline-flex min-h-11 items-center rounded-card border border-subtle bg-surface px-4 py-3 text-sm font-medium text-primary underline underline-offset-4 hover:bg-surface/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
            data-e2e="blog-post-video-link"
          >
            {t.t(`Blog.videoWatch`)}: {video.title}
          </a>
        )}
      {video.transcript && (
        <details
          id="video-transcript"
          class="group/transcript rounded-card border border-subtle bg-surface"
          data-e2e="blog-post-video-transcript"
        >
          <summary class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-card px-4 py-3 text-sm font-medium text-foreground group-open/transcript:rounded-b-none [&::-webkit-details-marker]:hidden focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus">
            <span id="video-transcript-label" class="min-w-0">{t.t(`Blog.videoTranscript`)}</span>
            <IconChevronDown
              class="size-5 shrink-0 text-muted motion-safe:transition-transform motion-safe:duration-200 group-open/transcript:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div
            role="region"
            tabindex={0}
            aria-labelledby="video-transcript-label"
            class="max-h-96 space-y-3 overflow-y-auto border-t border-subtle px-4 py-4 text-sm leading-6 text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
          >
            {video.transcript.split(/\n{2,}/).map((paragraph, index) => (
              <p key={index} dir="auto" class="break-words [overflow-wrap:anywhere]">
                {paragraph}
              </p>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}

/**
 * The post's live translations, each named in its own language and linked at its own address, as
 * a list in the page's language: "Deutsch, Español and Français".
 *
 * Each name sits in an unbreakable group with the list words around it, so no line ends on a
 * lone "and" or Arabic "و" and none starts with a comma. A separator splits in three: leading
 * punctuation stays with the name before it, whitespace stays outside as the place to break, and
 * the rest ("and ", "و", "和") goes with the name after it.
 */
function TranslationLinks(
  { translations }: { translations: readonly BlogTranslation[] },
): JSX.Element {
  const { language } = useSite()
  const parts = new Intl.ListFormat(language, { type: `conjunction` })
    .formatToParts(translations.map(({ language }) => languageName(language)))
  const groups: { space: string; before: string; name: string; after: string }[] = []
  let space = ``
  let before = ``
  for (const part of parts) {
    if (part.type === `element`) {
      groups.push({ space, before, name: part.value, after: `` })
      space = before = ``
      continue
    }
    const [, punctuation, gap, rest] = part.value.match(/^(\p{P}*)(\s*)(.*)$/su)!
    groups[groups.length - 1].after += punctuation
    space += gap
    before += rest
  }
  return (
    <>
      {groups.map(({ space, before, name, after }, index) => {
        const version = translations[index]
        return (
          <Fragment key={version.language}>
            {space}
            <span class="whitespace-nowrap">
              {before}
              <a
                href={postAddress(version)}
                hreflang={version.language}
                lang={version.language}
                class="rounded-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"
              >
                {name}
              </a>
              {after}
            </span>
          </Fragment>
        )
      })}
    </>
  )
}

/**
 * The newsletter as the post's one call to action: in the post's column, under a heading the size
 * of "Read next", so it reads as part of the post and not as a second title.
 */
function NewsletterBand({ ticket }: { ticket: string }): JSX.Element {
  const { t } = useSite()
  return (
    <section
      aria-labelledby="post-news"
      class={`site-glow border-t border-subtle ${GUTTER} py-12 lg:py-16`}
    >
      <div class={`${COLUMN} flex flex-col gap-4`} data-e2e="blog-post-newsletter">
        <h2 id="post-news" class="text-2xl font-semibold tracking-tight text-balance">
          {t.t(`Blog.newsTitle`)}
        </h2>
        <p class="text-muted text-pretty">{t.t(`Blog.newsLead`)}</p>
        <div class="max-w-md">
          <NewsletterForm id="post" ticket={ticket} />
        </div>
      </div>
    </section>
  )
}

/**
 * Up to three posts to read next, then the way back to all of them. It always follows a band (the
 * newsletter or the demo's call to action) whose bottom padding is the one gap between the two.
 */
function ReadNext({ posts }: { posts: readonly PublicBlogPostSummary[] }): JSX.Element {
  const { t, href } = useSite()
  return (
    <section
      aria-labelledby={posts.length > 0 ? "read-next" : undefined}
      aria-label={posts.length > 0 ? undefined : t.t(`Blog.morePosts`)}
      class={`${GUTTER} pb-12 lg:pb-16`}
      data-e2e="blog-read-next"
    >
      <div class={`${COLUMN} flex flex-col gap-4`}>
        {posts.length > 0 && (
          <>
            <h2 id="read-next" class="text-2xl font-semibold tracking-tight">
              {t.t(`Blog.readNext`)}
            </h2>
            <PostList
              class="blog-covers"
              headingLevel={3}
              posts={posts.map((post) => ({
                href: href(postPath(post.slug)),
                title: post.title,
                description: post.description,
                publishedAt: post.publishedAt,
                readMinutes: post.readingMinutes,
                lang: post.language,
                image: listCoverImage(post),
              }))}
            />
          </>
        )}
        <a
          href={href(BLOG_PATH)}
          class="self-start font-medium text-primary underline underline-offset-4"
        >
          {t.t(`Blog.allPosts`)}
        </a>
      </div>
    </section>
  )
}

/** The 404 of a post that is not live: why, and the way to the posts that are. */
function renderNotFound(ctx: Context<State>): Response | Promise<Response> {
  const t = siteTranslator(ctx.state.language)
  const notFound = postNotFound(t)
  return ctx.render(
    <SiteFrame
      state={ctx.state}
      path={pathLanguage(ctx.url.pathname).path}
      head={{ ...notFound, noindex: true }}
    >
      <section
        aria-labelledby="post-missing"
        class="site-glow flex min-h-[60vh] items-center"
        data-e2e="blog-post-missing"
        data-analytics-view="not-found"
      >
        <div class="mx-auto flex w-full max-w-md flex-col items-start gap-6 px-4 py-16">
          <p class="font-mono text-6xl font-semibold text-muted" aria-hidden="true">404</p>
          <h1 id="post-missing" class="text-3xl font-semibold tracking-tight">
            {notFound.title}
          </h1>
          <p class="text-muted text-pretty">{notFound.description}</p>
          <Button href={localePath(ctx.state.language, BLOG_PATH)}>{t.t(`Blog.allPosts`)}</Button>
        </div>
      </section>
    </SiteFrame>,
    { status: 404 },
  )
}
