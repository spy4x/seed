import { asset } from "@spy4x/preact-server"
import type { JSX } from "preact"
import { SUBSCRIBE_TICKET_MIN_AGE_MS } from "@domain/subscribers"
import { REPOSITORY_URL, SITE_NAME } from "../brand.ts"
import { DARK_MEDIA } from "../components/shot.tsx"
import { DEFAULT_LANGUAGE, pathLanguage, siteTranslator } from "../languages.ts"
import type { State } from "../utils.ts"
import { define } from "../utils.ts"

/**
 * The document around every page. `data-theme="ink"` picks the near-black dark palette, which
 * applies only once `/theme.js` adds `dark` for a device that asks for it; without JavaScript the
 * page stays light, and so do its pictures and the browser's frame (`DARK_MEDIA`). The script is a
 * file, not inline, because the content security policy allows scripts from this origin only.
 *
 * The page's language (`State.language`, from its address) sets `lang` and `dir`. The words come
 * from `SiteLanguage` (`use-site.tsx`), which `routes/_layout.tsx` puts around every page: a
 * context provided here would not reach the page, which the renderer renders on its own, before
 * this wrapper.
 */
export default define.page(function App({ Component, state, url }) {
  const translator = siteTranslator(state.language ?? DEFAULT_LANGUAGE)
  return (
    <html lang={translator.language} dir={translator.dir} data-theme="ink" class="h-full">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{SITE_NAME}</title>
        {/* The browser's own frame takes the canvas of the page's palette (`DARK_MEDIA`). */}
        <meta name="theme-color" content="#f3f4f6" media={`not all and ${DARK_MEDIA}`} />
        <meta name="theme-color" content="#080b10" media={DARK_MEDIA} />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <script src="/theme.js"></script>
        <link
          rel="preload"
          href={asset("/fonts/geist-sans-latin-cyrillic.var.woff2")}
          as="font"
          type="font/woff2"
          crossorigin="anonymous"
        />
        {pathLanguage(url.pathname).path === "/" && (
          <link
            rel="preload"
            href={asset("/fonts/geist-mono-latin-cyrillic.var.woff2")}
            as="font"
            type="font/woff2"
            crossorigin="anonymous"
          />
        )}
        {state.newsletter && (
          <script defer src="/newsletter.js" data-min-age={SUBSCRIBE_TICKET_MIN_AGE_MS}></script>
        )}
        <AnalyticsScripts state={state} url={url} />
      </head>
      <body class="theme-base min-h-full bg-canvas font-sans antialiased">
        <Component />
      </body>
    </html>
  )
})

/**
 * Umami's tracker and the website's own events (`/analytics.js`), when analytics is on
 * (`docs/analytics.md`). Both are files from origins the content security policy names, deferred,
 * so no page waits for them or needs them. The tracker counts only on the website's own host and
 * honours Do Not Track. A page whose address carries a token (a newsletter link) loads neither, so
 * the token never reaches the analytics.
 */
function AnalyticsScripts({ state, url }: { state: State; url: URL }): JSX.Element | null {
  const analytics = state.analytics
  if (!analytics || url.searchParams.has("token")) return null
  return (
    <>
      <script
        defer
        src={`${analytics.origin}/script.js`}
        data-website-id={analytics.websiteId}
        data-domains={new URL(state.webAppOrigin).hostname}
        data-do-not-track="true"
        data-exclude-hash="true"
        data-performance="true"
      >
      </script>
      <script
        defer
        src="/analytics.js"
        data-spa-origin={state.spaOrigin}
        data-demo-origin={state.demoOrigin}
        data-repository={REPOSITORY_URL}
      >
      </script>
    </>
  )
}
