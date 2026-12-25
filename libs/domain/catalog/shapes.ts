import { isCurrencyCode } from "@spy4x/platform/universal/money-core"
import type { FieldError, FieldErrors } from "@spy4x/validation"

/**
 * The catalog's limits, settings, data shapes, errors and audit event kinds.
 *
 * @module
 */

// #region Limits
// Each matches its column in migration `2026_12_07_0001_catalog.sql`, counted in characters (an
// emoji is one), as Postgres counts a VARCHAR.

/** The longest address part of an item or a category. */
export const CATALOG_SLUG_MAX_LENGTH = 100
/** An item's or a category's name, in one language. */
export const CATALOG_NAME_MAX_LENGTH = 200
/** An item's description, in one language. */
export const CATALOG_DESCRIPTION_MAX_LENGTH = 5000
/** An item's material, fit or care line, in one language. */
export const CATALOG_DETAIL_MAX_LENGTH = 500
/** A colour's name, in one language. */
export const CATALOG_COLOUR_NAME_MAX_LENGTH = 60
/** A size's label, such as `M` or `Free size`. */
export const CATALOG_SIZE_LABEL_MAX_LENGTH = 40
/** What a photo shows, for people who cannot see it, in one language. */
export const CATALOG_ALT_MAX_LENGTH = 300
export const CATALOG_COLOURS_MAX = 20
export const CATALOG_SIZES_MAX = 20
export const CATALOG_PHOTOS_MAX = 20
export const CATALOG_CATEGORIES_MAX = 100
/** The most items the catalog keeps: its lists have no pages. */
export const CATALOG_ITEMS_MAX = 1000
/** The highest price, in the currency's smallest unit: room for any currency's real prices. */
export const CATALOG_PRICE_MAX = 1_000_000_000_000
/** The most languages a catalog keeps its texts in. */
export const CATALOG_LANGUAGES_MAX = 10
/** A tracking link source's name, such as `Zalo group A`. */
export const CATALOG_SOURCE_NAME_MAX_LENGTH = 60
/** A source's tone note, which a written post for it follows: `Casual, in Vietnamese, emoji ok`. */
export const CATALOG_SOURCE_TONE_MAX_LENGTH = 1000
/** The most sources the catalog keeps: one per place the shop shares its items in. */
export const CATALOG_SOURCES_MAX = 50

/** The photos the admin uploads: what a phone takes, iPhone HEIC included. */
export const CATALOG_PHOTO_TYPES = [`image/jpeg`, `image/png`, `image/webp`, `image/heic`] as const
/** The largest photo taken: 20 MiB, room for a phone's full-size photo. Only its widths are kept. */
export const CATALOG_PHOTO_MAX_BYTES = 20 * 1024 * 1024

/** A slug: lowercase letters and digits in words joined by single hyphens. */
export const CATALOG_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The tallest height a size chart takes, in centimetres. */
export const CATALOG_HEIGHT_MAX_CM = 250
/** The heaviest weight a size chart takes, in kilograms. */
export const CATALOG_WEIGHT_MAX_KG = 300

/**
 * The job that tells IndexNow an item's page changed: it was published or hidden, or its price,
 * sold-out sizes, slug or category changed while published (docs/catalog.md#indexnow).
 */
export const CATALOG_INDEXNOW_JOB = `catalog.indexnow`

/** A tracking link's code: the random, public part of `/s/<code>`. */
export const CATALOG_LINK_CODE_PATTERN = /^[A-Za-z0-9_-]{8,32}$/

// #endregion

// #region Settings

/**
 * How a product's catalog is set up (`CATALOG_CURRENCY`, `CATALOG_LANGUAGES`): the currency every
 * price is in, and the languages its texts are kept in, the default one first. A visitor whose
 * language lacks a text reads the default language's.
 */
export interface CatalogSettings {
  /** An ISO 4217 code, such as `USD` or `VND`. */
  currency: string
  /** BCP 47 tags, the default first, such as `["vi", "en"]`. */
  languages: string[]
}

/** The settings of a catalog that sets nothing: US dollars, English. */
export const CATALOG_DEFAULT_SETTINGS: CatalogSettings = { currency: `USD`, languages: [`en`] }

/**
 * Checks a currency code, in any case and with spaces around it, against the ISO 4217 list of the
 * money library. Throws an `Error` naming the setting.
 */
export function parseCatalogCurrency(value: string): string {
  const code = value.trim().toUpperCase()
  if (!isCurrencyCode(code)) {
    throw new Error(`CATALOG_CURRENCY must be a currency code such as USD or VND`)
  }
  return code
}

/**
 * Checks a comma-separated list of language tags, the default first: each canonical, none
 * twice, one to {@link CATALOG_LANGUAGES_MAX}. Throws an `Error` naming the setting.
 */
export function parseCatalogLanguages(value: string): string[] {
  const fail = (): never => {
    throw new Error(
      `CATALOG_LANGUAGES must be language tags separated by commas, the default first, such as vi,en`,
    )
  }
  const tags = value.split(`,`).map((tag) => tag.trim()).filter((tag) => tag !== ``)
  if (tags.length === 0 || tags.length > CATALOG_LANGUAGES_MAX) fail()
  let canonical: string[] = []
  try {
    canonical = Intl.getCanonicalLocales(tags)
  } catch {
    fail()
  }
  if (canonical.length !== tags.length) fail()
  return canonical
}

/** The language a tag names, in that language, for the admin's field labels: `vi` → `Tiếng Việt`. */
export function catalogLanguageName(tag: string): string {
  try {
    const name = new Intl.DisplayNames([tag], { type: `language` }).of(tag)
    if (!name) return tag
    return name.charAt(0).toLocaleUpperCase(tag) + name.slice(1)
  } catch {
    return tag
  }
}

// #endregion

// #region Shapes

/** One text in each language that has it, by language tag: `{ en: "Brown zip jacket" }`. */
export type CatalogText = Record<string, string>

/**
 * Where an item stands. A draft has never been on the website; a published item is; a hidden one
 * was, and is taken off without losing its address or its first publish date.
 */
export type CatalogItemStatus = `draft` | `published` | `hidden`

export const CATALOG_ITEM_STATUSES: readonly CatalogItemStatus[] = [`draft`, `published`, `hidden`]

/** One colour an item comes in, with the swatch the website draws. */
export interface CatalogColour {
  id: string
  name: CatalogText
  /** `#rrggbb`, lower case. */
  swatch: string
}

/** An inclusive range of whole numbers, such as heights of 160 to 170 cm. */
export interface CatalogRange {
  min: number
  max: number
}

/**
 * One size an item comes in, such as `M` or `Free size`, with the heights and weights it fits
 * when the item has a size chart: the size calculator's input (`recommendSize`).
 */
export interface CatalogSize {
  id: string
  label: string
  heightCm: CatalogRange | null
  weightKg: CatalogRange | null
}

/**
 * One colour and size of an item. `null` stands for the whole of a side the item does not have:
 * an item with sizes and no colours has the combinations `{ colourId: null, sizeId }`.
 */
export interface CatalogCombination {
  colourId: string | null
  sizeId: string | null
}

/**
 * A photo's processing: `ready` once the worker stored its narrowest width, which the admin
 * shows, within a few seconds of the upload. The website shows it once every width is made.
 */
export type CatalogPhotoState = `preparing` | `ready` | `refused`

/** One photo of an item, as the admin app reads it. The first is the item's cover. */
export interface CatalogPhoto {
  id: string
  /** The colour it shows, or `null` for every colour. */
  colourId: string | null
  alt: CatalogText
  state: CatalogPhotoState
}

/** What an operator writes about an item, checked by `parseCatalogItemFields`. */
export interface CatalogItemFields {
  slug: string
  categoryId: string | null
  name: CatalogText
  description: CatalogText
  material: CatalogText
  fit: CatalogText
  care: CatalogText
  /** In the smallest unit of the catalog's currency: cents, or dong. */
  price: number
  colours: CatalogColour[]
  sizes: CatalogSize[]
  /** The combinations that are sold out, one each. */
  soldOut: CatalogCombination[]
}

/** One item as the admin app reads it. */
export interface CatalogItem extends CatalogItemFields {
  id: string
  status: CatalogItemStatus
  /** The first time it went live; it never moves. `null` for a draft. */
  publishedAt: string | null
  photos: CatalogPhoto[]
  createdAt: string
  updatedAt: string
  /** Starts at 1 and grows by one with every save; a save, a status change or a delete names it. */
  version: number
}

/** Whether none, some or all of an item's combinations are sold out. */
export type CatalogStock = `in-stock` | `some-sold-out` | `sold-out`

/** One item in the admin's list. */
export interface CatalogItemRow {
  id: string
  slug: string
  name: CatalogText
  categoryId: string | null
  price: number
  status: CatalogItemStatus
  stock: CatalogStock
  /** The cover photo's id, when it is ready to show. */
  coverId: string | null
  photoCount: number
  publishedAt: string | null
  updatedAt: string
}

/** A category's fields, checked. */
export interface CatalogCategoryFields {
  slug: string
  name: CatalogText
}

/** One category as the admin app reads it. */
export interface CatalogCategory {
  id: string
  slug: string
  name: CatalogText
  /** 0 first. */
  position: number
  /** How many items it holds, whatever their status. */
  itemCount: number
  createdAt: string
  updatedAt: string
  version: number
}

/** A tracking link source's fields, checked. */
export interface CatalogSourceFields {
  name: string
  slug: string
  /** The tone note. Absent, a new source gets none and an edited one keeps its own. */
  tone?: string
}

/** The answer of `GET /api/admin/catalog`: the settings, every category and every item. */
export interface AdminCatalogResponse {
  settings: CatalogSettings
  categories: CatalogCategory[]
  items: CatalogItemRow[]
  /** The tracking links' sources, in order. */
  sources: CatalogLinkSource[]
  /**
   * Whether items get tracking links: the website's address (`MPA_DOMAIN`) is set. Off, the item
   * page shows no "Share links" and the sources page says what to set.
   */
  tracking: boolean
  /**
   * Whether "Write a post" can write an item's post text for a source: the model's key
   * (`CATALOG_AI_API_KEY`) is set.
   */
  posts: boolean
}

/**
 * A place the shop shares its items in, such as a Zalo group. Its `slug` is the
 * `utm_source` of its tracking links.
 */
export interface CatalogLinkSource {
  id: string
  name: string
  slug: string
  /** How a post for this place should sound; `` for no note. */
  tone: string
  /** 0 first. */
  position: number
  /** How many items have a link for it. */
  linkCount: number
  createdAt: string
  updatedAt: string
  version: number
}

/** An item's tracking link for one source, made the first time "Copy link" is pressed. */
export interface CatalogTrackingLink {
  sourceId: string
  /** The short address on the website, `https://<site>/s/<code>`. */
  url: string
  createdAt: string
}

/** One stored width of a published photo, for `responsiveImage` of `@spy4x/platform`. */
export interface PublicCatalogVariant {
  /** The file's name under the photo, such as `960.webp`. */
  file: string
  width: number
  height: number
  type: string
}

/** A published item's photo, once its widths are made. */
export interface PublicCatalogPhoto {
  id: string
  colourId: string | null
  alt: CatalogText
  variants: PublicCatalogVariant[]
}

/** A category as the website reads it: no id, only the ones holding a published item. */
export interface PublicCatalogCategory {
  slug: string
  name: CatalogText
}

/** A size in the website's lists. */
export interface PublicCatalogSize {
  label: string
  /** Every combination holding this size is sold out. */
  soldOut: boolean
}

/** A colour in the website's lists. */
export interface PublicCatalogColour {
  name: CatalogText
  /** `#rrggbb`, lower case. */
  swatch: string
  /** Every combination holding this colour is sold out. */
  soldOut: boolean
}

/** A published item in the website's lists. */
export interface PublicCatalogItemSummary {
  slug: string
  categorySlug: string
  name: CatalogText
  price: number
  stock: CatalogStock
  cover: PublicCatalogPhoto | null
  /** In the item's order. */
  sizes: PublicCatalogSize[]
  /** In the item's order. */
  colours: PublicCatalogColour[]
  publishedAt: string
  updatedAt: string
}

/** A published item on its own page. */
export interface PublicCatalogItem extends PublicCatalogItemSummary {
  description: CatalogText
  material: CatalogText
  fit: CatalogText
  care: CatalogText
  colours: (CatalogColour & PublicCatalogColour)[]
  sizes: (CatalogSize & PublicCatalogSize)[]
  soldOut: CatalogCombination[]
  photos: PublicCatalogPhoto[]
}

/** The answer of `GET /api/catalog`: the settings, the categories and every published item. */
export interface PublicCatalogResponse {
  settings: CatalogSettings
  categories: PublicCatalogCategory[]
  items: PublicCatalogItemSummary[]
}

// #endregion

// #region Errors

export type CatalogErrorCode =
  | `ITEM_NOT_FOUND`
  | `CATEGORY_NOT_FOUND`
  | `PHOTO_NOT_FOUND`
  | `INVALID_REQUEST`
  | `ID_ALREADY_EXISTS`
  | `SLUG_TAKEN`
  | `CATEGORY_REQUIRED`
  | `CATEGORY_NOT_EMPTY`
  | `SOURCE_NOT_FOUND`
  | `TRACKING_OFF`
  | `AI_OFF`
  | `AI_BUDGET_SPENT`
  | `AI_FAILED`
  | `NOT_PUBLISHED`
  | `TOO_MANY`
  | `ORDER_STALE`
  | `PHOTO_TYPE`
  | `PHOTO_TOO_LARGE`
  | `PHOTO_CONTENT`
  | `VERSION_CONFLICT`

/**
 * A refused catalog request. `field` names what it is about, as the editor's field keys do:
 * `slug`, `price`, `categoryId`, `name:en`, `colour:<id>`, `size:<id>`, `alt:vi`.
 */
export class CatalogError extends Error {
  constructor(
    public readonly code: CatalogErrorCode,
    message: string,
    public readonly field: string | null = null,
    /** Why `field` failed, by code, so a screen says it in the person's language. */
    failed?: FieldError,
  ) {
    super(message)
    this.name = `CatalogError`
    if (field !== null && failed) this.fields = { [field]: failed }
  }

  /** {@link field} and why it failed, as the API's `fields` names them; absent for none. */
  readonly fields?: FieldErrors
}

/** A write named a version the item or category has moved past; it carries the current one. */
export class CatalogVersionConflictError extends CatalogError {
  constructor(public readonly currentVersion: number) {
    super(`VERSION_CONFLICT`, `Someone else changed this. Reload to see their changes.`)
    this.name = `CatalogVersionConflictError`
  }
}

// #endregion

// #region Audit
// Every operator change writes one `audit_events` row on the operator, with the item or category
// as its entity; the audit log names them (`@ui/admin-audit-screen.tsx`).

export const CATALOG_ITEM_ENTITY = `catalog_item`
export const CATALOG_CATEGORY_ENTITY = `catalog_category`
export const CATALOG_SOURCE_ENTITY = `catalog_link_source`

/** The `audit_events.event_kind` of each operator change. */
export const CATALOG_AUDIT_KINDS = {
  itemCreated: `catalog.item_created`,
  itemUpdated: `catalog.item_updated`,
  itemPublished: `catalog.item_published`,
  itemHidden: `catalog.item_hidden`,
  itemDeleted: `catalog.item_deleted`,
  photoAdded: `catalog.photo_added`,
  photoUpdated: `catalog.photo_updated`,
  photoRemoved: `catalog.photo_removed`,
  photosReordered: `catalog.photos_reordered`,
  categoryCreated: `catalog.category_created`,
  categoryUpdated: `catalog.category_updated`,
  categoryDeleted: `catalog.category_deleted`,
  categoriesReordered: `catalog.categories_reordered`,
  sourceCreated: `catalog.source_created`,
  sourceUpdated: `catalog.source_updated`,
  sourceDeleted: `catalog.source_deleted`,
  sourcesReordered: `catalog.sources_reordered`,
  linkCreated: `catalog.link_created`,
} as const

export type CatalogAuditKind = typeof CATALOG_AUDIT_KINDS[keyof typeof CATALOG_AUDIT_KINDS]

// #endregion
