import type { MpaConfig } from "./config.ts"
import { createApi, formTicket } from "./api.ts"
import { renderErrorPage } from "./error-page.tsx"
import { DEFAULT_LANGUAGE, pathLanguage, segmentLanguage } from "./languages.ts"
import { createNewsletterStatus } from "./newsletter.ts"
import { BLOG_PATH } from "./blog.ts"
import { define, isPageView, type State } from "./utils.ts"
import { HttpError, type ServeInfo, staticFiles } from "@spy4x/preact-server"
import { FORM_ACTIONS } from "@ui/shell/progressive.tsx"
import { HTTPException } from "hono/http-exception"
import { createSameOriginCheck } from "@spy4x/server/http/same-origin"
import { securityHeaderList, withSecurityHeaders } from "@spy4x/server/http/security-headers"
import { TURNSTILE_ORIGIN } from "@spy4x/server/http/turnstile"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"

const YOUTUBE_EMBED_ORIGIN = `https://www.youtube-nocookie.com`

/**
 * The header set `securityHeaders` of `@spy4x/server` sends; the helper itself is Hono middleware
 * and the MPA's server is not Hono. A page here loads one stylesheet from its own origin and no
 * font, so the policy is the library's strictest: everything from `'self'` only, no plugins and no
 * framing, images aside (below). Its
 * `Referrer-Policy: no-referrer` also covers the newsletter pages, whose address carries a token.
 *
 * Two things widen it. The pricing page's form posts to the MPA, which redirects to the SPA's
 * sign-up, and a browser applies `form-action` to that redirect too: on a domain of its own the
 * MPA therefore allows the SPA's origin there, and the demo's origin when `DEMO_ORIGIN` sets one. With analytics on, the Umami origin is allowed in
 * `script-src` (its tracker) and `connect-src` (the events it sends), and nowhere else. With the
 * bot check on (docs/bot-check.md), Cloudflare's origin is allowed in `script-src` (Turnstile's
 * script) and `frame-src` (its widget); framing the site itself stays forbidden.
 *
 * With `postImages`, `img-src` also allows any `https:` image: a blog post's cover is an `https:`
 * address wherever the operator keeps it, and its body may link images elsewhere too. An image
 * uploaded from the editor is served by the site itself (`/blog/images/`), which `'self'` already
 * allows. Only operators write posts,
 * and an image runs no code. Only the blog's list and post pages get it ({@link isBlogPage});
 * every other page keeps `img-src 'self' data:`.
 *
 * With `embeddable`, another origin may embed the response (`Cross-Origin-Resource-Policy:
 * cross-origin`), such as a feed reader that shows the images of the RSS feed.
 */
async function securityHeaderSet(
  config: MpaConfig,
  { postImages, embeddable = false }: { postImages: boolean; embeddable?: boolean },
): Promise<[string, string][]> {
  const umami = config.analytics?.origin
  // The pricing form's redirect goes to the demo's `/try` when the demo has a host of its own.
  const formAction = [
    ...(config.apiOrigin === config.webAppOrigin ? [] : [config.apiOrigin]),
    ...(config.demoOrigin ? [config.demoOrigin] : []),
  ]
  // Vite's dev server injects the styles it hot-reloads and talks to the page over a WebSocket.
  const dev: boolean = import.meta.env?.DEV ?? false
  const botCheck = config.botCheckSiteKey ? [TURNSTILE_ORIGIN] : []
  const scriptSrc = [...(umami ? [umami] : []), ...botCheck]
  const frameSrc = [...botCheck, ...(postImages ? [YOUTUBE_EMBED_ORIGIN] : [])]
  return await securityHeaderList({
    ...(embeddable ? { crossOriginResourcePolicy: `cross-origin` as const } : {}),
    extraSources: {
      ...(formAction.length ? { formAction } : {}),
      ...(postImages ? { imgSrc: [`https:`] } : {}),
      ...(scriptSrc.length ? { scriptSrc } : {}),
      ...(frameSrc.length ? { frameSrc } : {}),
      ...(umami ? { connectSrc: [umami] } : {}),
      ...(dev
        ? { styleSrc: [`'unsafe-inline'`], connectSrc: [...(umami ? [umami] : []), `ws:`] }
        : {}),
    },
  })
}

/**
 * Whether `pathname` is the blog's list or under `/blog/` in any language: a page that shows
 * posts' images.
 */
export function isBlogPage(pathname: string): boolean {
  const { path } = pathLanguage(pathname)
  return path === BLOG_PATH || path.startsWith(`${BLOG_PATH}/`)
}

/**
 * Puts the security headers on every response: pages, static files, redirects, refusals and the
 * answer to an error a route throws. It goes first in the app, before the static files. The page
 * has no inline script: its islands wake from a script file (`@spy4x/preact-server`), so `'self'`
 * covers it.
 */
export async function securityHeadersMiddleware(config: MpaConfig) {
  const site = await securityHeaderSet(config, { postImages: false })
  const posts = await securityHeaderSet(config, { postImages: true })
  const images = await securityHeaderSet(config, { postImages: false, embeddable: true })
  return define.middleware(async (ctx) => {
    let response: Response
    try {
      response = await ctx.next()
    } catch (error) {
      response = errorResponse(error)
    }
    console.log(`website status=${response.status}`)
    const image = response.headers.get(`content-type`)?.toLowerCase().startsWith(`image/`)
    return withSecurityHeaders(
      response,
      image ? images : isBlogPage(ctx.url.pathname) ? posts : site,
    )
  })
}

/**
 * Runs around every page and action:
 *
 * 1. refuses a post from another site with 403 before anything else runs: the API's own rule
 *    (`Sec-Fetch-Site: same-origin`, and `Origin` equal to `webAppOrigin` or `null`), without its
 *    session cookie check, since the MPA has no session;
 * 2. gives the route an API client bound to this request, which presents an MPA on its own domain
 *    to the API as the API's origin once step 1 has passed;
 * 3. tells the route its language, from the address alone (`pathLanguage`), and whether the
 *    newsletter is on, as `newsletter()` says. It is required, so a
 *    caller cannot leave the status out by accident: the website starts through
 *    {@link newsletterPageMiddleware}, whether the notes are on (`config.notes`, missing counts as
 *    on), and where analytics go, if anywhere. A browser's `GET` of a page while the newsletter is
 *    on asks for a fresh form ticket, unless a recent failure has paused ticket requests;
 * 4. answers a form it cannot read with the status `readFormBody` names (413, 408 or 400);
 * 5. answers any other error, the 404 of an unknown address included, with the error page inside
 *    the site's frame (`error-page.tsx`);
 * 6. lets a browser keep a page but ask again before showing it (`no-cache`, which leaves the
 *    back/forward cache working), and keeps every newsletter answer out of all caches
 *    (`no-store`), since the newsletter pages carry a token in their address.
 *
 * Between steps 1 and 2, a `GET` or `HEAD` of an address that ends in a slash answers 301 to the
 * same address without it, query kept (`/de/pricing/` → `/de/pricing`).
 *
 * Framing is forbidden by {@link securityHeadersMiddleware}, which runs before this one.
 */
export function pageMiddleware(
  config: MpaConfig,
  fetch: typeof globalThis.fetch,
  newsletter: () => boolean,
) {
  let retryTicketsAt = 0
  const crossSiteRefusal = createSameOriginCheck({
    expectedOrigin: config.webAppOrigin,
    requireSessionCookie: false,
  })
  return define.middleware(async (ctx) => {
    if (crossSiteRefusal(ctx.req)) {
      return withPageHeaders(
        new Response("Cross-site request refused", { status: 403 }),
        ctx.url.pathname,
      )
    }
    const { pathname, search } = ctx.url
    if (pathname.endsWith(`/`) && pathname !== `/` && READS.includes(ctx.req.method)) {
      // `ctx.url` and `ctx.redirect` both collapse repeated slashes, so `//evil.com/` stays here.
      return withPageHeaders(
        ctx.redirect(`${pathname.replace(/\/+$/, ``) || `/`}${search}`, 301),
        pathname,
      )
    }
    ctx.state.language = pathLanguage(pathname).language
    ctx.state.webAppOrigin = config.webAppOrigin
    ctx.state.spaOrigin = config.apiOrigin
    ctx.state.demoAdminOrigin = config.demoAdminOrigin
    ctx.state.demoOrigin = config.demoOrigin
    ctx.state.inviteOnly = config.inviteOnly
    // The API turns guest accounts off while sign-up is by invitation; a demo of its own stays.
    ctx.state.canTry = !!config.demoOrigin || (config.guestMode !== false && !config.inviteOnly)
    ctx.state.api = createApi({
      apiUrl: config.apiUrl,
      request: ctx.req,
      remoteAddress: remoteAddress(ctx.info),
      origins: config.webAppOrigin === config.apiOrigin
        ? undefined
        : { page: config.webAppOrigin, api: config.apiOrigin },
      fetch,
    })
    ctx.state.newsletter = newsletter()
    if (ctx.state.newsletter && isPageView(ctx.req) && Date.now() >= retryTicketsAt) {
      ctx.state.formTicket = await formTicket(ctx.state.api)
      if (!ctx.state.formTicket) retryTicketsAt = Date.now() + 5_000
    }
    ctx.state.notes = config.notes !== false
    ctx.state.referrals = config.referrals === true
    ctx.state.analytics = config.analytics
    ctx.state.botCheckSiteKey = config.botCheckSiteKey
    let response: Response
    try {
      response = await ctx.next()
    } catch (error) {
      response = error instanceof HTTPException
        ? new Response(error.message, { status: error.status })
        : await renderErrorPage(ctx, error)
    }
    return withPageHeaders(response, ctx.url.pathname)
  })
}

/**
 * The last resort, in plain text: the answer to an error {@link pageMiddleware} did not turn into
 * the error page, because it came from a static file or from rendering that page. It is what the
 * website's server answers to an error that leaves every middleware (`@spy4x/preact-server`); that
 * answer would leave without the security headers.
 */
function errorResponse(error: unknown): Response {
  if (error instanceof HttpError && error.status < 500) {
    return new Response(error.message, { status: error.status })
  }
  console.error(error)
  const status = error instanceof HttpError ? error.status : 500
  return new Response("Internal server error", { status })
}

function remoteAddress(info: ServeInfo): string {
  const address = info.remoteAddr
  return address.transport === "tcp" || address.transport === "udp" ? address.hostname : ""
}

/** The methods a trailing slash is redirected for: a 301 would turn a `POST` into a `GET`. */
const READS = [`GET`, `HEAD`]

const NEWSLETTER_PATHS: string[] = Object.values(FORM_ACTIONS)

function withPageHeaders(response: Response, pathname: string): Response {
  const headers = new Headers(response.headers)
  if (NEWSLETTER_PATHS.includes(pathLanguage(pathname.replace(/\/+$/, ``) || `/`).path)) {
    headers.set("cache-control", "no-store")
  } else if (headers.get("content-type")?.startsWith("text/html")) {
    headers.set("cache-control", "no-cache")
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

/**
 * Guards the language segment of every page's address (`routes/[[lang]]/_middleware.ts`), before
 * the page or anything else reads it: no segment or a served language goes on, the default
 * language's own prefix answers 301 to the same page without it (`/en/pricing` → `/pricing`, query
 * kept), and anything else is the 404 page.
 */
export const languageMiddleware = define.middleware((ctx) => {
  // The router hands an address without the segment an empty one. An empty segment in the address
  // itself never arrives: the server collapses `//pricing` to `/pricing` before it routes.
  const asked = segmentLanguage(ctx.params.lang || undefined)
  if (asked.kind === `missing`) throw new HttpError(404)
  if (asked.kind === `redirect`) {
    const path = ctx.url.pathname.slice(`/${DEFAULT_LANGUAGE}`.length) || `/`
    return new Response(null, { status: 301, headers: { location: `${path}${ctx.url.search}` } })
  }
  return ctx.next()
})

/** What `staticFiles` sends with a static file whose address carries no build id. */
const NO_STORE = "no-cache, no-store, max-age=0, must-revalidate"

/** How long a browser keeps a static file whose address carries no build id: one hour. */
export const UNVERSIONED_FILE_CACHE = "public, max-age=3600"

/**
 * The server's `staticFiles` (`@spy4x/preact-server`), with a shorter rule for files whose address
 * carries no build id.
 *
 * `staticFiles` sends a file as immutable for a year when its address carries the build id
 * (`?__v=`, which the renderer adds to every `<img>`, the font preloads, the Open Graph image and,
 * at build time, the stylesheet's fonts) or a hashed name (`/assets/`). Any other file, such as the
 * favicon, it sends as never to be stored, so every page view downloads it again. Such a file can
 * change in the next deploy under the same address, so it must not be immutable: a browser keeps it for {@link UNVERSIONED_FILE_CACHE} and
 * then revalidates it with its ETag. In development Vite serves the files and this rule does not
 * apply.
 */
export function staticFilesMiddleware() {
  const serve = staticFiles<State>()
  return define.middleware(async (ctx) => {
    const response = await serve(ctx)
    if (response.headers.get("cache-control") === NO_STORE) {
      response.headers.set("cache-control", UNVERSIONED_FILE_CACHE)
    }
    return response
  })
}

/**
 * Answers `GET /<key>.txt` with the site's IndexNow key as plain text, which is how IndexNow checks
 * that the worker's pings come from this site (docs/blog.md). Without a key it passes every
 * request on, so the address is a 404 like any other.
 */
export function indexNowKeyMiddleware(config: Pick<MpaConfig, "indexNowKey">) {
  const key = config.indexNowKey
  return define.middleware((ctx) => {
    if (!key || ctx.url.pathname !== `/${key}.txt` || !["GET", "HEAD"].includes(ctx.req.method)) {
      return ctx.next()
    }
    return new Response(ctx.req.method === "HEAD" ? null : key, {
      headers: { "content-type": "text/plain; charset=utf-8" },
    })
  })
}

/** How long after a request the answered security.txt stays good; RFC 9116 asks for under a year. */
const SECURITY_TXT_LIFETIME = 180 * ONE_DAY_IN_MILLISECONDS

/**
 * Answers `GET /.well-known/security.txt` (RFC 9116) with the address for reporting a security
 * problem, and the data protection page as its policy when the site has one. Without a contact it
 * passes every request on, so the address is a 404 like any other. `Expires` counts from the
 * request, so the file never goes stale, and the one language is the product's main one: the
 * website's other languages are machine translations, not languages the team reads.
 */
export function securityTxtMiddleware(
  config: Pick<MpaConfig, "securityContact" | "securityPage" | "webAppOrigin">,
  now: () => number = Date.now,
) {
  const { securityContact, securityPage, webAppOrigin } = config
  return define.middleware((ctx) => {
    if (
      !securityContact || ctx.url.pathname !== `/.well-known/security.txt` ||
      !["GET", "HEAD"].includes(ctx.req.method)
    ) {
      return ctx.next()
    }
    const lines = [
      `Contact: ${securityContact}`,
      `Expires: ${new Date(now() + SECURITY_TXT_LIFETIME).toISOString()}`,
      `Preferred-Languages: ${DEFAULT_LANGUAGE}`,
      ...(securityPage ? [`Policy: ${webAppOrigin}${securityPage}`] : []),
    ]
    return new Response(ctx.req.method === "HEAD" ? null : `${lines.join(`\n`)}\n`, {
      headers: { "content-type": "text/plain; charset=utf-8" },
    })
  })
}

/**
 * `pageMiddleware` wired to the API's own word on the newsletter, as the website runs it. The API
 * is asked once here, before the first page, so that page already knows; after that, see
 * `NewsletterStatus.isOn`.
 */
export async function newsletterPageMiddleware(
  config: MpaConfig,
  fetch: typeof globalThis.fetch = globalThis.fetch,
) {
  const newsletter = createNewsletterStatus({ apiUrl: config.apiUrl, fetch })
  await newsletter.refresh()
  return pageMiddleware(config, fetch, newsletter.isOn)
}
