/**
 * The product's name, defined once. `libs/ui/shell/brand.ts` and `apps/mpa/brand.ts` re-export it, so the
 * server's letters, the apps and the website all say the same name. It has no imports, so the SPA's
 * `vite.config.ts` and the Playwright e2e files load it. A product sets its name here.
 */
export const PRODUCT_NAME = `Seed`

/** Product source and strategy issue tracker, fixed at build time. */
export const REPOSITORY_URL = `https://github.com/spy4x/seed`
