// Seed's own site: see docs/start-a-product.md

/**
 * Spread on an element whose text a translation tool must leave alone, such as a product's name.
 * `translate={false}`, the only form Preact's types accept, renders no attribute on the server,
 * and these pages run no script to set it.
 */
export const NO_TRANSLATE: object = { translate: `no` }

/** A screenshot of a product in `static/shots/`, saved at the desktop widths (`Shot`). */
export interface BuiltWithShot {
  /** The file name's start, such as `pursekin-overview`. */
  name: string
  /** The height at 1280 px wide: the product's own screenshot keeps its shape. */
  height: number
  /** The catalog key of what it shows, for a reader who cannot see it. */
  alt: string
}

/** One product built on Seed, as `/built-with` and the home page's band show it. */
export interface BuiltWithProduct {
  /** The anchor of its entry on `/built-with`. */
  id: string
  name: string
  /** Its own website. */
  site: string
  /** Its site's address as people type it, such as `pursekin.com`. */
  domain: string
  /** A demo that opens without an account, when it has one. */
  demo?: string
  /** Its public repository and its licence, when its code is open. */
  code?: { url: string; licence: string }
  /** Left out when nobody but its owner can see the product. */
  shot?: BuiltWithShot
  /** Catalog keys: what it does, its status, what Seed gave it and what it added. */
  text: { what: string; status: string; gave: string; added: string }
  /** The home page's band: its line, and its one link with the link's catalog key. */
  band: { text: string; link: string; href: string }
}

/** Pursekin, the first product built on Seed, with its open code and its demo. */
export const PURSEKIN = {
  id: `pursekin`,
  name: `Pursekin`,
  site: `https://pursekin.com`,
  domain: `pursekin.com`,
  demo: `https://demo.pursekin.com`,
  code: {
    url: `https://github.com/spy4x/pursekin`,
    licence: `https://www.gnu.org/licenses/agpl-3.0.html`,
  },
  shot: { name: `pursekin-overview`, height: 487, alt: `BuiltWith.pursekinAlt` },
  text: {
    what: `BuiltWith.pursekin`,
    status: `BuiltWith.pursekinStatus`,
    gave: `BuiltWith.pursekinGave`,
    added: `BuiltWith.pursekinAdded`,
  },
  band: {
    text: `BuiltOnSeed.pursekin`,
    link: `BuiltOnSeed.pursekinDemo`,
    href: `https://demo.pursekin.com`,
  },
} as const satisfies BuiltWithProduct

/**
 * Every product built on Seed, the main one first. The next product is one more entry: the page,
 * the band and the structured data all read this list.
 */
export const BUILT_WITH: readonly BuiltWithProduct[] = [
  PURSEKIN,
  {
    // Its repository is a Seed copy (`.seed/commit`), but private, and only its owner signs in:
    // no code link and no screenshot.
    id: `issuemill`,
    name: `Issuemill`,
    site: `https://issuemill.com`,
    domain: `issuemill.com`,
    text: {
      what: `BuiltWith.issuemill`,
      status: `BuiltWith.issuemillStatus`,
      gave: `BuiltWith.issuemillGave`,
      added: `BuiltWith.issuemillAdded`,
    },
    band: {
      text: `BuiltOnSeed.issuemill`,
      link: `BuiltOnSeed.issuemillLink`,
      href: `https://issuemill.com`,
    },
  },
]
