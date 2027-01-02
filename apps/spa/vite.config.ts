/// <reference lib="deno.ns" />
import { build, defineConfig } from "vite"
import { fromFileUrl, join } from "@std/path"
import deno from "@deno/vite-plugin"
import preact from "@preact/preset-vite"
import tailwindcss from "@tailwindcss/vite"
import { themeBootstrapScript } from "@spy4x/preact-signals/theme"
import {
  denoModuleIds,
  npmSpecifiers,
  preactThemeCss,
  requireComponentCss,
  serviceWorker,
  webManifest,
} from "@spy4x/preact-theme/vite"
import { nginxAddHeaders, securityHeaderList } from "@spy4x/server/http/security-headers"
import { PROVIDER_AVATAR_ORIGINS } from "@domain/identity"
import { PRODUCT_NAME } from "@ui/shell/brand.ts"

const SW_ENTRY = fromFileUrl(new URL("./src/sw.ts", import.meta.url))

/**
 * The nginx variable that holds the origin of the error tracker, or nothing. The container sets it
 * when it starts (`csp-connect.sh`), because the tracker differs per deployment and the image is
 * built once.
 */
const ERROR_TRACKER_VARIABLE = "$csp_error_tracker"

/**
 * The nginx variable that holds Cloudflare's origin while the bot check is on, or nothing
 * (`csp-connect.sh`, docs/bot-check.md): the page loads Turnstile's script and frames its widget.
 */
const BOT_CHECK_VARIABLE = "$csp_bot_check"

/**
 * The nginx variable that holds the origin of Umami while the app's events are on, or nothing
 * (`csp-connect.sh`, docs/analytics.md): `track` posts its events there.
 */
const UMAMI_VARIABLE = "$csp_umami"

/**
 * What the SPA loads from another origin, added to the defaults of the library's policy:
 *
 * - the error tracker the reporter posts to, when the deployment has one;
 * - Umami, where the app sends its product events, when the deployment turns them on;
 * - Cloudflare's Turnstile script, and its widget's frame, when the bot check is on;
 * - the Google and GitHub image hosts, for the provider's picture of the person on "Create a new
 *   account?". The API drops a picture from any other host before it reaches the page.
 *
 * The API and its WebSocket are on the SPA's own origin (the proxy routes `/api` and `/ws`), so
 * `'self'` covers them, as it covers the service worker, the web manifest and the fonts
 * (`public/fonts`).
 */
const EXTRA_SOURCES = {
  connectSrc: [ERROR_TRACKER_VARIABLE, UMAMI_VARIABLE],
  scriptSrc: [BOT_CHECK_VARIABLE],
  frameSrc: [BOT_CHECK_VARIABLE],
  imgSrc: [...PROVIDER_AVATAR_ORIGINS],
}

/**
 * Selectors, escaped as in the built CSS, that the build must contain: two only
 * preact-components renders, then two no file of this app uses, so only a scan of libs/ui emits
 * them. A container build once lost libs/ui's classes and still exited 0 (libs/ui/sources.css
 * says why).
 */
const REQUIRED_SELECTORS = [
  ".lg\\:w-64",
  ".focus\\:not-sr-only",
  ".sm\\:justify-end",
  ".sm\\:flex-wrap",
]

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    // One id per Deno module, so a context such as the date format's loads once and the screens
    // read the copy the app provides (spy4x/preact-components#785). It must come before `deno()`.
    denoModuleIds(),
    npmSpecifiers({ readTextFile: Deno.readTextFile }),
    deno(),
    preact(),
    preactThemeCss(),
    tailwindcss(),
    // Fails the build when its CSS lacks preact-components' classes or libs/ui's.
    requireComponentCss({ selectors: REQUIRED_SELECTORS }),
    // A build writes `dist/sw.js`, named after a hash of the built files. The dev server serves the
    // same worker from memory at `/sw.js`, so the e2e specs that run against it have one.
    serviceWorker({
      entry: SW_ENTRY,
      build,
      plugins: [deno()],
      readDir: Deno.readDir,
      readFile: Deno.readFile,
    }),
    webManifest({
      writeTextFile: Deno.writeTextFile,
      manifest: {
        name: PRODUCT_NAME,
        short_name: PRODUCT_NAME,
        // The light palette's canvas, as index.html's light theme-color: a manifest holds one.
        theme_color: `#f3f4f6`,
        background_color: `#f3f4f6`,
        icons: [
          {
            src: `/img/android/android-launchericon-192-192.png`,
            sizes: `192x192`,
            type: `image/png`,
          },
          {
            src: `/img/android/android-launchericon-512-512.png`,
            sizes: `512x512`,
            type: `image/png`,
          },
          {
            src: `/img/pwa/maskable-192.png`,
            sizes: `192x192`,
            type: `image/png`,
            purpose: `maskable`,
          },
          {
            src: `/img/pwa/maskable-512.png`,
            sizes: `512x512`,
            type: `image/png`,
            purpose: `maskable`,
          },
        ],
      },
    }),
    {
      // Paints the stored (or system) light/dark choice before the first frame, so a dark reader
      // never sees a light flash. `index.html` cannot call the library, so the build injects it.
      name: "theme-bootstrap",
      transformIndexHtml: () => [{
        tag: "script",
        children: themeBootstrapScript(),
        injectTo: "head-prepend" as const,
      }],
    },
    {
      // nginx serves the built page, so it sends the security headers: the ones `securityHeaders`
      // of @spy4x/server sends, as one `add_header … always;` line each. The policy holds the hash
      // of each inline block of the built `index.html`, so the file nginx includes is written from
      // that page after every build, next to `dist` (`nginx.conf` says where it goes), or next to
      // the folder `--outDir` names, so builds into different folders never meet. The hook
      // is the one that runs once the page is written and never after a failed build, whose own
      // error it would otherwise hide.
      name: "nginx-security-headers",
      apply: "build" as const,
      writeBundle: async ({ dir }) => {
        if (!dir) throw new Error("The SPA's build has no output folder")
        const page = await Deno.readTextFile(join(dir, "index.html"))
        const headers = await securityHeaderList({ shellHtml: page, extraSources: EXTRA_SOURCES })
        // The app host stays out of search results: the website is what people should find.
        // robots.txt lets crawlers fetch the pages so they see this header (Google reads no
        // noindex on a page robots.txt blocks).
        headers.push([`X-Robots-Tag`, `noindex, nofollow`])
        await Deno.writeTextFile(
          join(dir, "../security-headers.conf"),
          "# Written by the SPA's build (apps/spa/vite.config.ts) from the built index.html.\n" +
            "# Do not edit: change EXTRA_SOURCES in apps/spa/vite.config.ts and build again.\n" +
            nginxAddHeaders(headers, {
              allowedVariables: [ERROR_TRACKER_VARIABLE, BOT_CHECK_VARIABLE, UMAMI_VARIABLE],
            }),
        )
      },
    },
  ],
  resolve: {
    // Vite, not the Deno plugin, must load libs/ui: the Deno plugin compiles JSX for React, so a
    // screen loaded through it fails at runtime with "React is not defined".
    alias: [{
      find: /^@ui\//,
      replacement: fromFileUrl(new URL("../../libs/ui/", import.meta.url)),
    }, {
      // The catalogs, `i18n/<namespace>/<language>.ts`, resolved like `@ui/`.
      find: /^@i18n\//,
      replacement: fromFileUrl(new URL("../../i18n/", import.meta.url)),
    }],
  },
  build: {
    // Maps for the error tracker, which turns a minified stack trace back into source lines. Hidden:
    // no bundle names its map, and dockerfile.prod uploads the maps and keeps them out of nginx.
    sourcemap: `hidden`,
  },
  // Vite's default cache is the repository root's node_modules/.vite, which the admin app's dev
  // server uses too: whichever starts second rewrites the other's pre-bundled dependencies, and a
  // page asking for one it dropped gets "Outdated Optimize Dep" and stays blank. One cache each.
  // It stays under node_modules, so the dev worker leaves it alone (`/@fs`, sw-options.ts) and
  // Docker skips it, and its last folder stays `.vite`: @spy4x/preact-theme's Vite plugin finds
  // pre-bundled files by their "/.vite/deps/" path.
  cacheDir: fromFileUrl(new URL("../../node_modules/.cache/spa/.vite", import.meta.url)),
  optimizeDeps: {
    // These come in through the Deno plugin's resolver, which the dev server's dependency scan
    // does not follow: tailwind-merge (through the JSR package @spy4x/preact-cn) and
    // arktype (through @spy4x/validation and its siblings). Found late, each triggers a re-bundle
    // that leaves a page that loaded meanwhile blank ("Outdated Optimize Dep"), so they are named
    // up front.
    include: ["tailwind-merge", "arktype"],
  },
  server: {
    host: "0.0.0.0",
    watch: {
      ignored: [
        "!../../libs/domain/**",
        "!../../libs/platform/**",
        "!../../libs/ui/**",
        "!../../i18n/**",
      ],
    },
  },
})
