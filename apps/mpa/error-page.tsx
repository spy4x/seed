// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { type Context, HttpError } from "@spy4x/preact-server"
import { Button } from "@spy4x/preact-ui/button"
import type { SearchEntry } from "@spy4x/search"
import SearchTheSite from "./islands/search-the-site.tsx"
import { DEFAULT_LANGUAGE, pathLanguage } from "./languages.ts"
import { searchQuery, siteSearchIndex } from "./search.ts"
import { SEARCH_PAGE_PATH } from "./search-paths.ts"
import { SiteLanguage, useSite } from "./use-site.tsx"
import { REPOSITORY_URL, SiteFrame, spaLinks, TRY_ENTRY, TRY_REL } from "./site.tsx"
import type { State } from "./utils.ts"

/** How many pages the 404 page suggests. */
export const NOT_FOUND_SUGGESTIONS = 3

/** The default language's own prefix, which `pathLanguage` leaves in the path: `/en/pricng`. */
const DEFAULT_LANGUAGE_PREFIX = new RegExp(`^/${DEFAULT_LANGUAGE}(?=/|$)`)

/**
 * The words of a missing address the 404 page searches for: `/pricng` gives `pricng`,
 * `/docs/file_upload.html` gives `docs file upload`. Escapes are decoded and the text is
 * NFC-normalized (a malformed escape stays as typed), a leading default-language segment (`/en/`)
 * and a file extension are dropped, and anything that is not a letter, a combining mark or a digit
 * separates words. A word of marks alone is no word, so an address of symbols only gives `""`. Cut
 * as the search page cuts a query.
 *
 * @param path The address without its language prefix, as `pathLanguage` returns it.
 */
export function pathWords(path: string): string {
  let text = path.replace(DEFAULT_LANGUAGE_PREFIX, ``)
  try {
    text = decodeURIComponent(text)
  } catch {
    // A malformed escape: search the address as it was typed.
  }
  const words = text.normalize(`NFC`).replace(/\.[a-z0-9]{1,5}\/?$/i, ``).split(
    /[^\p{L}\p{M}\p{N}]+/u,
  )
  return searchQuery(words.filter((word) => /[\p{L}\p{N}]/u.test(word)).join(` `))
}

/**
 * The site's pages that best match the words of a missing address, in its language, at most
 * {@link NOT_FOUND_SUGGESTIONS}. A failing index leaves the 404 page without suggestions rather
 * than turning it into a 500.
 */
function notFoundSuggestions(
  state: State,
  language: State[`language`],
  query: string,
): SearchEntry[] {
  if (query === ``) return []
  try {
    const { index } = siteSearchIndex({
      language,
      newsletter: state.newsletter,
      notes: state.notes,
      referrals: state.referrals,
    })
    return index.search(query, { limit: NOT_FOUND_SUGGESTIONS }).hits.map((hit) => hit.entry)
  } catch (error) {
    console.error(`404 suggestions failed:`, error)
    return []
  }
}

/**
 * The page for an error no route handled, inside the site's frame and in the language of its
 * address: "Page not found" for the 404 of
 * an unknown address, with the pages that match its words and a way to search the site, and
 * "Something went wrong" for anything else. `pageMiddleware` renders it inside
 * the middleware chain, so it carries the security headers; the website's server has no
 * `routes/_error.tsx`.
 *
 * A server error is logged with the request's method and path. The query is left out: a
 * newsletter page's query holds the visitor's token.
 */
export function renderErrorPage(ctx: Context<State>, error: unknown): Promise<Response> {
  const status = error instanceof HttpError ? error.status : 500
  if (status >= 500) console.error(`${ctx.req.method} ${ctx.url.pathname} failed:`, error)
  const { language, path } = pathLanguage(ctx.url.pathname)
  const notFound = status === 404
  const query = notFound ? pathWords(path) : ``
  return Promise.resolve(ctx.render(
    <SiteLanguage language={language}>
      <ErrorPage
        state={ctx.state}
        path={path}
        notFound={notFound}
        query={query}
        suggestions={notFoundSuggestions(ctx.state, language, query)}
      />
    </SiteLanguage>,
    { status },
  ))
}

/** A suggested page's link: 44 px tall on a phone, as every touch target. */
const SUGGESTION_LINK =
  `inline-flex min-h-11 items-center font-medium text-primary underline sm:min-h-9`

/** Props of {@link ErrorPage}. */
interface ErrorPageProps {
  state: State
  path: string
  notFound: boolean
  /** The words of the missing address, `""` for any other error. */
  query: string
  /** The pages matching `query`, best first. */
  suggestions: readonly SearchEntry[]
}

/** The error page's content, in the language of the address that failed. */
function ErrorPage({ state, path, notFound, query, suggestions }: ErrorPageProps): JSX.Element {
  const { t, href, rich } = useSite()
  const title = t.t(notFound ? `ErrorPage.notFoundTitle` : `ErrorPage.errorTitle`)
  const description = t.t(notFound ? `ErrorPage.notFoundDescription` : `ErrorPage.errorDescription`)
  const spa = spaLinks(state)
  return (
    <SiteFrame state={state} path={path} head={{ title, description, noindex: true }}>
      <section
        aria-labelledby="error-title"
        class="site-glow flex min-h-[60vh] items-center"
        data-e2e="error-page"
        data-analytics-view={notFound ? "not-found" : "error-page"}
      >
        <div class="mx-auto flex w-full max-w-md flex-col items-start gap-6 px-4 py-16">
          <p class="font-mono text-6xl font-semibold text-muted" aria-hidden="true">
            {notFound ? 404 : 500}
          </p>
          <h1 id="error-title" class="text-3xl font-semibold tracking-tight">{title}</h1>
          {notFound && suggestions.length > 0 && (
            <section aria-labelledby="not-found-suggestions" class="flex w-full flex-col gap-2">
              <h2 id="not-found-suggestions" class="text-lg font-semibold">
                {t.t(`ErrorPage.suggestions`)}
              </h2>
              <ul class="flex flex-col gap-2" data-e2e="not-found-suggestions">
                {suggestions.map((entry) => (
                  <li key={entry.href} class="flex flex-col">
                    <a href={entry.href} class={SUGGESTION_LINK}>{entry.label}</a>
                    {entry.detail && <p class="text-sm text-muted text-pretty">{entry.detail}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {notFound && (
            <SearchTheSite
              query={query}
              href={href(
                query === ``
                  ? SEARCH_PAGE_PATH
                  : `${SEARCH_PAGE_PATH}?q=${encodeURIComponent(query)}`,
              )}
              label={t.t(`SearchPage.label`)}
            />
          )}
          <p class="text-muted text-pretty">
            {notFound ? t.t(`ErrorPage.notFoundLead`) : description}
          </p>
          {notFound
            ? (
              <>
                <div class="flex w-full flex-col gap-4 sm:flex-row">
                  <Button
                    href={spa.try}
                    rel={TRY_REL}
                    data-umami-event="try-demo"
                    data-umami-event-from="not-found"
                  >
                    {t.t(TRY_ENTRY.label)}
                  </Button>
                  <Button href={href(`/`)} variant="outline">{t.t(`ErrorPage.home`)}</Button>
                </div>
                <ul class="flex flex-wrap gap-x-6 gap-y-2 font-medium">
                  <li>
                    <a href={href(`/features`)} class="text-primary underline">
                      {t.t(`ErrorPage.features`)}
                    </a>
                  </li>
                  <li>
                    <a
                      href={href(`/for-founders`)}
                      class="text-primary underline"
                      data-umami-event="founders-page"
                      data-umami-event-from="error"
                    >
                      {t.t(`ErrorPage.hire`)}
                    </a>
                  </li>
                </ul>
                <p class="text-sm text-muted">
                  {rich(`ErrorPage.report`, {
                    issues: (text) => (
                      <a href={`${REPOSITORY_URL}/issues`} class="underline">{text}</a>
                    ),
                  })}
                </p>
              </>
            )
            : (
              <div class="flex w-full flex-col gap-4 sm:flex-row">
                <Button href={href(path)}>{t.t(`ErrorPage.retry`)}</Button>
                <Button href={href(`/`)} variant="outline">{t.t(`ErrorPage.home`)}</Button>
              </div>
            )}
        </div>
      </section>
    </SiteFrame>
  )
}
