/**
 * The build id the website's build uses, from the first of these that is set. Without any, a
 * time-based id: every new build is a new id. It is decided here, before the build, because the
 * stylesheet's font addresses must carry the id the server runs with, and `website()` would
 * otherwise hash the client files only after the build.
 */
export function buildIdFrom(env: (name: string) => string | undefined): string {
  return env(`DENO_DEPLOYMENT_ID`) ?? env(`GITHUB_SHA`) ?? env(`CI_COMMIT_SHA`) ??
    Date.now().toString(36)
}

/**
 * Adds `?__v=<id>` to every `/fonts/<name>.woff2` address in `css`, so the static server sends the
 * font as immutable for a year. An address that already has a query, and any other url, stays.
 */
export function versionFontUrls(css: string, id: string): string {
  return css.replace(/(\/fonts\/[\w.-]+\.woff2)(?![\w.?-])/g, `$1?__v=${id}`)
}

/**
 * A build-only plugin that versions the font addresses in the compiled stylesheet. It runs after
 * Tailwind has inlined `libs/ui/brand.css`, which the SPA and the admin app share unversioned.
 */
export function fontVersion(id: string) {
  return {
    name: `font-version`,
    apply: `build` as const,
    enforce: `pre` as const,
    transform(code: string, file: string) {
      return /\.css(\?|$)/.test(file) ? versionFontUrls(code, id) : null
    },
  }
}
