/// <reference lib="deno.ns" />
import { defineConfig } from "vite"
import { fromFileUrl } from "@std/path"
import deno from "@deno/vite-plugin"
import preact from "@preact/preset-vite"
import tailwindcss from "@tailwindcss/vite"
import { themeBootstrapScript } from "@spy4x/preact-signals/theme"
import {
  denoModuleIds,
  npmSpecifiers,
  preactThemeCss,
  requireComponentCss,
} from "@spy4x/preact-theme/vite"
import { nginxAddHeaders, securityHeaderList } from "@spy4x/server/http/security-headers"
import { blogFigureExample } from "@domain/blog"
import { checkAdminEntryBudget } from "./src/bundle-budget.ts"

const BUILT_PAGE = fromFileUrl(new URL("./dist/index.html", import.meta.url))
const SECURITY_HEADERS = fromFileUrl(new URL("./security-headers.conf", import.meta.url))
const FIGURE_FOLDER = new URL("../../libs/ui/blog/islands/", import.meta.url)

/** First figure tag for the blog editor's body hint, known at build time so the hint never jumps. */
async function figureExample(): Promise<string | null> {
  const names: string[] = []
  try {
    for await (const entry of Deno.readDir(FIGURE_FOLDER)) {
      if (entry.isFile) names.push(entry.name)
    }
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return null
    throw error
  }
  return blogFigureExample(names)
}

/**
 * What the admin app loads from another origin, added to the defaults of the library's policy:
 * nothing. The API is on the app's own origin (the proxy routes `/api`), and so are the fonts
 * (`public/fonts`), so `'self'` covers both. Unlike the SPA, the app has no service worker, no web
 * manifest and no error tracker, so nothing differs per deployment.
 */
const EXTRA_SOURCES = {}

/**
 * Selectors, escaped as in the built CSS, that the build must contain: two only
 * preact-components renders, then two no file of this app uses, so only a scan of libs/ui emits
 * them.
 */
const REQUIRED_SELECTORS = [
  ".lg\\:w-64",
  ".focus\\:not-sr-only",
  ".sm\\:justify-end",
  ".sm\\:flex-wrap",
]

// https://vite.dev/config/
export default defineConfig({
  define: {
    __BLOG_FIGURE_EXAMPLE__: JSON.stringify(await figureExample()),
  },
  plugins: [
    // One id per Deno module, as in the SPA (apps/spa/vite.config.ts says why). Before `deno()`.
    denoModuleIds(),
    npmSpecifiers({ readTextFile: Deno.readTextFile }),
    deno(),
    preact(),
    preactThemeCss(),
    tailwindcss(),
    // Fails the build when its CSS lacks preact-components' classes or libs/ui's, as in the SPA.
    requireComponentCss({ selectors: REQUIRED_SELECTORS }),
    {
      // Paints the stored (or system) light/dark choice before the first frame, as in the SPA.
      name: "theme-bootstrap",
      transformIndexHtml: () => [{
        tag: "script",
        children: themeBootstrapScript(),
        injectTo: "head-prepend" as const,
      }],
    },
    {
      // nginx sends the security headers, written from the built page after every build, as the
      // SPA's build does (apps/spa/vite.config.ts explains why).
      name: "nginx-security-headers",
      apply: "build" as const,
      writeBundle: async () => {
        const page = await Deno.readTextFile(BUILT_PAGE)
        const headers = await securityHeaderList({ shellHtml: page, extraSources: EXTRA_SOURCES })
        await Deno.writeTextFile(
          SECURITY_HEADERS,
          "# Written by the admin app's build (apps/admin/vite.config.ts) from the built index.html.\n" +
            "# Do not edit: change EXTRA_SOURCES in apps/admin/vite.config.ts and build again.\n" +
            nginxAddHeaders(headers),
        )
      },
    },
    {
      // Keeps the admin entry chunk small so every operator does not download all module pages
      // before seeing the first screen (apps/admin/src/bundle-budget.ts).
      name: "admin-bundle-budget",
      apply: "build" as const,
      writeBundle: (_options, bundle) => {
        const encoder = new TextEncoder()
        const chunks = Object.values(bundle).flatMap((item) =>
          item.type === "chunk" && item.fileName.endsWith(".js")
            ? [{
              fileName: item.fileName,
              isEntry: item.isEntry,
              bytes: encoder.encode(item.code).byteLength,
            }]
            : []
        )
        checkAdminEntryBudget(chunks)
      },
    },
  ],
  resolve: {
    // Vite, not the Deno plugin, must load libs/ui: the Deno plugin compiles JSX for React.
    alias: [{
      find: /^@ui\//,
      replacement: fromFileUrl(new URL("../../libs/ui/", import.meta.url)),
    }, {
      // The catalogs, `i18n/<namespace>/<language>.ts`, resolved like `@ui/`.
      find: /^@i18n\//,
      replacement: fromFileUrl(new URL("../../i18n/", import.meta.url)),
    }],
  },
  // Its own cache, apart from the SPA's dev server (see the SPA's vite.config.ts).
  cacheDir: fromFileUrl(new URL("../../node_modules/.cache/admin/.vite", import.meta.url)),
  optimizeDeps: {
    // Found late through the Deno plugin's resolver, each would re-bundle and blank a page that
    // loaded meanwhile; the SPA names them up front for the same reason.
    include: ["tailwind-merge", "arktype"],
  },
  server: {
    host: "0.0.0.0",
    // The SPA's dev server takes 5173.
    port: 5174,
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
