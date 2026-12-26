// Seed's own site: see docs/start-a-product.md
import { PRODUCT_NAME } from "../../domain/brand.ts"

/**
 * The product's name, as the apps show it: the SPA's brand mark and web app manifest, both apps'
 * tab titles ({@link pageTitle}) and the admin app's brand mark. The browser specs read it too, so a
 * product that renames itself passes them unchanged. It is defined in `libs/domain/brand.ts`, which
 * has no imports, and re-exported here by a relative path, so the Vite config and Playwright load it.
 */
export { PRODUCT_NAME }

/**
 * A browser tab's title: the given parts, then the product's name, joined by ` · `
 * (`Notes · <product>`, `Users · Admin · <product>`). An empty part is left out, so a page with no
 * name reads the product's name alone.
 */
export function pageTitle(...parts: (string | null | undefined)[]): string {
  return [...parts, PRODUCT_NAME].filter(Boolean).join(` · `)
}
