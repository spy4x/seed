// Seed's own site: see docs/start-a-product.md
import { h } from "preact"
import { type IconProps, IconSprout } from "@spy4x/preact-icons"
import { PRODUCT_NAME } from "../../libs/domain/brand.ts"

/** The product this website promotes, as every page names it: `PRODUCT_NAME`, defined once. */
export const SITE_NAME = PRODUCT_NAME

/** The product's icon, drawn beside `SITE_NAME` in every brand mark of the website. */
export const SITE_ICON = (props: IconProps) => h(IconSprout, props)

/**
 * Where the source lives: the "View on GitHub" links and the footer point here.
 */
export const REPOSITORY_URL = `https://github.com/spy4x/seed`

/**
 * The website's way into the app: every "try" button opens the app's `/try`, which starts
 * a guest account after confirmation on the public demo and immediately elsewhere.
 * `label` is the button, a key of the `site` catalog
 * (`i18n/site`). A product built on Seed without the public demo says `Try it now` there.
 */
export const TRY_ENTRY = {
  label: `TryEntry.label`,
} as const

/** The author's own site: the person behind Seed in JSON-LD and the "who builds it" links. */
export const AUTHOR_URL = `https://antonshubin.com`

// Seed's own site: see docs/start-a-product.md
/**
 * The product's listings in the app stores. Seed has none, so `/app` shows no store section and
 * answers "Not yet" to the store question. A product with a listing sets its address here, and the
 * page shows one link per store set.
 */
export const STORE_LINKS: { appStore?: string; googlePlay?: string } = {}

/** An address of the app as the pictures' browser frames show it, the same in every language. */
export function appAddress(path: string): string {
  return `app.seedsaas.com${path}`
}
