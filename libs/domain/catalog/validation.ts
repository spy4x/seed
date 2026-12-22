import { isHexColor } from "@spy4x/platform/universal/color"
import { hasUnstorableTextCharacters } from "@spy4x/platform/universal/text"
import type { FieldError } from "@spy4x/validation"
import type {
  CatalogCategoryCreateRequest,
  CatalogItemCreateRequest,
  CatalogSourceCreateRequest,
} from "./schemas.ts"
import {
  CATALOG_ALT_MAX_LENGTH,
  CATALOG_COLOUR_NAME_MAX_LENGTH,
  CATALOG_DESCRIPTION_MAX_LENGTH,
  CATALOG_DETAIL_MAX_LENGTH,
  CATALOG_HEIGHT_MAX_CM,
  CATALOG_NAME_MAX_LENGTH,
  CATALOG_PHOTO_TYPES,
  CATALOG_PRICE_MAX,
  CATALOG_SIZE_LABEL_MAX_LENGTH,
  CATALOG_SLUG_MAX_LENGTH,
  CATALOG_SLUG_PATTERN,
  CATALOG_SOURCE_NAME_MAX_LENGTH,
  CATALOG_SOURCE_TONE_MAX_LENGTH,
  CATALOG_WEIGHT_MAX_KG,
  type CatalogCategoryFields,
  type CatalogColour,
  type CatalogCombination,
  CatalogError,
  type CatalogItemFields,
  type CatalogRange,
  type CatalogSize,
  type CatalogSourceFields,
  type CatalogStock,
  type CatalogText,
} from "./shapes.ts"

/**
 * Field validation, stock and size chart calculations, and photo and tracking link helpers for
 * the catalog.
 *
 * @module
 */

/** How many characters `text` holds, as Postgres counts them: an emoji is one. */
function characters(text: string): number {
  return Array.from(text).length
}

function invalid(field: string, message: string, failed: FieldError): never {
  throw new CatalogError(`INVALID_REQUEST`, message, field, failed)
}

/** Why `slug` is no address part, by code, or `null` when it is one. */
function slugFailure(slug: string): FieldError | null {
  if (slug === ``) return { code: `required` }
  if (characters(slug) > CATALOG_SLUG_MAX_LENGTH) {
    return { code: `maxLength`, values: { rule: CATALOG_SLUG_MAX_LENGTH } }
  }
  return CATALOG_SLUG_PATTERN.test(slug) ? null : { code: `slug` }
}

/** Why `slug` is no address part, or `null` when it is one. */
export function catalogSlugProblem(slug: string): string | null {
  if (slug === ``) return `Add the address.`
  if (characters(slug) > CATALOG_SLUG_MAX_LENGTH) {
    return `Keep the address to ${CATALOG_SLUG_MAX_LENGTH} characters.`
  }
  if (!CATALOG_SLUG_PATTERN.test(slug)) return `Use lowercase letters, digits and hyphens only.`
  return null
}

/** What {@link parseCatalogText} checks a text against. */
export interface CatalogTextRule {
  /** The field's key; each language's error names `<field>:<language>`. */
  field: string
  /** What the field holds, lower case, for the messages: `name`, `description`. */
  noun: string
  max: number
  /** The default language must have it. */
  required?: boolean
}

/**
 * One text in each of `languages`: trimmed, an empty one left out, at most `rule.max`
 * characters, and present in the default language when `rule.required`. A language the catalog
 * does not keep is refused. Throws {@link CatalogError} naming `<field>:<language>`.
 */
export function parseCatalogText(
  input: CatalogText,
  languages: readonly string[],
  rule: CatalogTextRule,
): CatalogText {
  const result: CatalogText = {}
  for (const [language, value] of Object.entries(input)) {
    if (!languages.includes(language)) {
      invalid(rule.field, `The catalog keeps no texts in "${language}".`, {
        code: `unknownLanguage`,
        values: { language },
      })
    }
    const trimmed = value.trim()
    if (trimmed === ``) continue
    const field = `${rule.field}:${language}`
    if (hasUnstorableTextCharacters(trimmed)) {
      invalid(field, `Remove the NUL or broken character from this field.`, {
        code: `unstorableCharacters`,
      })
    }
    if (characters(trimmed) > rule.max) {
      invalid(field, `Keep the ${rule.noun} to ${rule.max} characters.`, {
        code: `maxLength`,
        values: { rule: rule.max },
      })
    }
    result[language] = trimmed
  }
  if (rule.required && !result[languages[0]]) {
    invalid(`${rule.field}:${languages[0]}`, `Enter the ${rule.noun}.`, { code: `required` })
  }
  return result
}

/** The text in `language`, else in the default language, else in any language, else `""`. */
export function catalogText(
  text: CatalogText,
  languages: readonly string[],
  language = languages[0],
): string {
  return text[language] || text[languages[0]] || Object.values(text).find(Boolean) || ``
}

/** Every combination of an item's colours and sizes, colour by colour. */
export function catalogCombinations(
  colours: readonly Pick<CatalogColour, `id`>[],
  sizes: readonly Pick<CatalogSize, `id`>[],
): CatalogCombination[] {
  const colourIds = colours.length === 0 ? [null] : colours.map((colour) => colour.id)
  const sizeIds = sizes.length === 0 ? [null] : sizes.map((size) => size.id)
  return colourIds.flatMap((colourId) => sizeIds.map((sizeId) => ({ colourId, sizeId })))
}

/** The key of a combination, for sets and form fields: `<colour id or ->/<size id or ->`. */
export function catalogCombinationKey(combination: CatalogCombination): string {
  return `${combination.colourId ?? `-`}/${combination.sizeId ?? `-`}`
}

/** Whether none, some or all of the item's combinations are sold out. */
export function catalogStock(
  item: {
    colours: readonly Pick<CatalogColour, `id`>[]
    sizes: readonly Pick<CatalogSize, `id`>[]
    soldOut: readonly CatalogCombination[]
  },
): CatalogStock {
  const all = catalogCombinations(item.colours, item.sizes)
  const sold = new Set(item.soldOut.map(catalogCombinationKey))
  const count = all.filter((combination) => sold.has(catalogCombinationKey(combination))).length
  return count === 0 ? `in-stock` : count === all.length ? `sold-out` : `some-sold-out`
}

/** A size's height or weight range, checked: whole numbers from 1 to `top`, lowest first. */
function parseRange(
  input: CatalogRange | null | undefined,
  field: string,
  noun: string,
  unit: string,
  top: number,
): CatalogRange | null {
  if (!input) return null
  const { min, max } = input
  if (min < 1 || max > top) {
    invalid(field, `Enter a ${noun} from 1 to ${top} ${unit}.`, {
      code: `range`,
      values: { min: 1, max: top },
    })
  }
  if (min > max) invalid(field, `Put the lower ${noun} first.`, { code: `rangeOrder` })
  return { min, max }
}

/** What the size calculator answers (`recommendSize`). */
export type CatalogSizeAdvice =
  | { kind: `size`; size: CatalogSize }
  | { kind: `between`; smaller: CatalogSize; larger: CatalogSize }

/**
 * The size calculator: which of `sizes` fits a person of `heightCm` and `weightKg`. The sizes are
 * in the item's order, smallest first. The rule:
 *
 * 1. A measure no size has a range for is left out. No size has either range: `null`.
 * 2. A measure some size has a range for, whose value falls in none of them: `null`. The person is
 *    outside the chart, and a guess from the other measure would mislead.
 * 3. A size whose ranges hold every measure that is left: that size, the first one when ranges
 *    overlap.
 * 4. Otherwise the height and the weight point at different sizes (the first size holding each):
 *    `between` those two, the one earlier in the list as `smaller`.
 */
export function recommendSize(
  sizes: readonly CatalogSize[],
  { heightCm, weightKg }: { heightCm: number; weightKg: number },
): CatalogSizeAdvice | null {
  const measures = ([[`heightCm`, heightCm], [`weightKg`, weightKg]] as const)
    .filter(([key]) => sizes.some((size) => size[key]))
  if (measures.length === 0) return null
  const holds = (size: CatalogSize, key: `heightCm` | `weightKg`, value: number) => {
    const range = size[key]
    return range !== null && range.min <= value && value <= range.max
  }
  const firsts = measures.map(([key, value]) => sizes.findIndex((size) => holds(size, key, value)))
  if (firsts.includes(-1)) return null
  const fits = sizes.find((size) => measures.every(([key, value]) => holds(size, key, value)))
  if (fits) return { kind: `size`, size: fits }
  const [smaller, larger] = firsts.toSorted((a, b) => a - b)
  return { kind: `between`, smaller: sizes[smaller], larger: sizes[larger] }
}

/**
 * Trims and checks an item's fields against the catalog's `languages`. Throws
 * {@link CatalogError} with the field it is about: no name in the default language, a slug that is
 * no slug, a price that is negative or too high, a colour without a name or with a swatch that is
 * no `#rrggbb`, a size without a label or named twice, a height or weight range out of bounds or
 * upside down, a colour or size id used twice, or a sold-out combination of a colour or size the
 * item does not have.
 */
export function parseCatalogItemFields(
  input: Omit<CatalogItemCreateRequest, `id`>,
  languages: readonly string[],
): CatalogItemFields {
  const slug = input.slug.trim()
  const slugProblem = catalogSlugProblem(slug)
  if (slugProblem) invalid(`slug`, slugProblem, slugFailure(slug) ?? { code: `slug` })
  const name = parseCatalogText(input.name, languages, {
    field: `name`,
    noun: `name`,
    max: CATALOG_NAME_MAX_LENGTH,
    required: true,
  })
  const description = parseCatalogText(input.description, languages, {
    field: `description`,
    noun: `description`,
    max: CATALOG_DESCRIPTION_MAX_LENGTH,
  })
  const [material, fit, care] = ([`material`, `fit`, `care`] as const).map((field) =>
    parseCatalogText(input[field], languages, {
      field,
      noun: field,
      max: CATALOG_DETAIL_MAX_LENGTH,
    })
  )
  if (input.price < 0) {
    invalid(`price`, `Enter a price of 0 or more.`, { code: `min`, values: { rule: 0 } })
  }
  if (input.price > CATALOG_PRICE_MAX) {
    invalid(`price`, `Enter a lower price.`, { code: `priceTooHigh` })
  }

  const ids = new Set<string>()
  const unique = (id: string, field: string) => {
    if (ids.has(id.toLowerCase())) {
      invalid(field, `Two entries have the same id. Reload the page.`, { code: `duplicateId` })
    }
    ids.add(id.toLowerCase())
  }
  const colours = input.colours.map((colour): CatalogColour => {
    const field = `colour:${colour.id.toLowerCase()}`
    unique(colour.id, field)
    const swatch = colour.swatch.trim().toLowerCase()
    if (!isHexColor(swatch)) invalid(field, `Pick the colour's swatch.`, { code: `hexColor` })
    const colourName = parseCatalogText(colour.name, languages, {
      field,
      noun: `colour name`,
      max: CATALOG_COLOUR_NAME_MAX_LENGTH,
      required: true,
    })
    return { id: colour.id.toLowerCase(), name: colourName, swatch }
  })
  const labels = new Set<string>()
  const sizes = input.sizes.map((size): CatalogSize => {
    const field = `size:${size.id.toLowerCase()}`
    unique(size.id, field)
    const label = size.label.trim()
    if (label === ``) invalid(field, `Enter the size.`, { code: `required` })
    if (hasUnstorableTextCharacters(label)) {
      invalid(field, `Remove the NUL or broken character from this field.`, {
        code: `unstorableCharacters`,
      })
    }
    if (characters(label) > CATALOG_SIZE_LABEL_MAX_LENGTH) {
      invalid(field, `Keep the size to ${CATALOG_SIZE_LABEL_MAX_LENGTH} characters.`, {
        code: `maxLength`,
        values: { rule: CATALOG_SIZE_LABEL_MAX_LENGTH },
      })
    }
    if (labels.has(label.toLowerCase())) {
      invalid(field, `This size is in the list already.`, { code: `duplicateSize` })
    }
    labels.add(label.toLowerCase())
    const heightCm = parseRange(size.heightCm, field, `height`, `cm`, CATALOG_HEIGHT_MAX_CM)
    const weightKg = parseRange(size.weightKg, field, `weight`, `kg`, CATALOG_WEIGHT_MAX_KG)
    return { id: size.id.toLowerCase(), label, heightCm, weightKg }
  })

  const known = new Set(catalogCombinations(colours, sizes).map(catalogCombinationKey))
  const soldKeys = new Set<string>()
  const soldOut: CatalogCombination[] = []
  for (const entry of input.soldOut) {
    const combination = {
      colourId: entry.colourId?.toLowerCase() ?? null,
      sizeId: entry.sizeId?.toLowerCase() ?? null,
    }
    const key = catalogCombinationKey(combination)
    if (!known.has(key)) {
      invalid(`soldOut`, `A sold-out size is not one of this item's.`, { code: `unknownSize` })
    }
    if (soldKeys.has(key)) continue
    soldKeys.add(key)
    soldOut.push(combination)
  }
  return {
    slug,
    categoryId: input.categoryId?.toLowerCase() ?? null,
    name,
    description,
    material,
    fit,
    care,
    price: input.price,
    colours,
    sizes,
    soldOut,
  }
}

/** Trims and checks a category's fields. Throws {@link CatalogError} with the field. */
export function parseCatalogCategoryFields(
  input: Omit<CatalogCategoryCreateRequest, `id`>,
  languages: readonly string[],
): CatalogCategoryFields {
  const slug = input.slug.trim()
  const slugProblem = catalogSlugProblem(slug)
  if (slugProblem) invalid(`slug`, slugProblem, slugFailure(slug) ?? { code: `slug` })
  const name = parseCatalogText(input.name, languages, {
    field: `name`,
    noun: `name`,
    max: CATALOG_NAME_MAX_LENGTH,
    required: true,
  })
  return { slug, name }
}

/** Trims and checks a source's fields. Throws {@link CatalogError} with the field. */
export function parseCatalogSourceFields(
  input: Omit<CatalogSourceCreateRequest, `id`>,
): CatalogSourceFields {
  const name = input.name.trim()
  if (name === ``) invalid(`name`, `Add the name.`, { code: `required` })
  if (hasUnstorableTextCharacters(name)) {
    invalid(`name`, `Remove the NUL or broken character from this field.`, {
      code: `unstorableCharacters`,
    })
  }
  if (characters(name) > CATALOG_SOURCE_NAME_MAX_LENGTH) {
    invalid(`name`, `Keep the name to ${CATALOG_SOURCE_NAME_MAX_LENGTH} characters.`, {
      code: `maxLength`,
      values: { rule: CATALOG_SOURCE_NAME_MAX_LENGTH },
    })
  }
  const slug = input.slug.trim()
  const slugProblem = catalogSlugProblem(slug)
  if (slugProblem) invalid(`slug`, slugProblem, slugFailure(slug) ?? { code: `slug` })
  if (input.tone === undefined) return { name, slug }
  const tone = input.tone.trim()
  if (hasUnstorableTextCharacters(tone)) {
    invalid(`tone`, `Remove the NUL or broken character from this field.`, {
      code: `unstorableCharacters`,
    })
  }
  if (characters(tone) > CATALOG_SOURCE_TONE_MAX_LENGTH) {
    invalid(`tone`, `Keep the tone note to ${CATALOG_SOURCE_TONE_MAX_LENGTH} characters.`, {
      code: `maxLength`,
      values: { rule: CATALOG_SOURCE_TONE_MAX_LENGTH },
    })
  }
  return { name, slug, tone }
}

/**
 * An item's path on the website: `itemPath` (such as `/{category}/{slug}`) with the item's slug
 * and its category's, each encoded, and doubled slashes made one.
 */
export function catalogItemPath(
  itemPath: string,
  { itemSlug, categorySlug }: { itemSlug: string; categorySlug: string | null },
): string {
  return itemPath
    .replaceAll(`{category}`, encodeURIComponent(categorySlug ?? ``))
    .replaceAll(`{slug}`, encodeURIComponent(itemSlug))
    .replace(/\/{2,}/g, `/`)
}

/**
 * The address a tracking link sends a visitor to: the item's page on the website, tagged with the
 * source as `utm_source`, `share` as `utm_medium` and the item as `utm_campaign`. `itemPath` is the
 * website's item address with `{category}` and `{slug}` in it, such as `/{category}/{slug}`.
 * Answers `null` when the address would leave `siteUrl`, so a link can never send a visitor to
 * another site.
 */
export function catalogTaggedItemUrl(
  siteUrl: string,
  itemPath: string,
  { itemSlug, categorySlug, sourceSlug }: {
    itemSlug: string
    categorySlug: string | null
    sourceSlug: string
  },
): string | null {
  const path = catalogItemPath(itemPath, { itemSlug, categorySlug })
  let url: URL
  try {
    url = new URL(path, siteUrl)
  } catch {
    return null
  }
  if (!path.startsWith(`/`) || url.origin !== new URL(siteUrl).origin) return null
  url.searchParams.set(`utm_source`, sourceSlug)
  url.searchParams.set(`utm_medium`, `share`)
  url.searchParams.set(`utm_campaign`, itemSlug)
  return url.href
}

/** What a photo shows, checked against the catalog's languages. */
export function parseCatalogPhotoAlt(alt: CatalogText, languages: readonly string[]): CatalogText {
  return parseCatalogText(alt, languages, {
    field: `alt`,
    noun: `description`,
    max: CATALOG_ALT_MAX_LENGTH,
  })
}

/**
 * The type a photo is uploaded as. A desktop browser that does not know HEIC gives a `.heic` or
 * `.heif` file no type; those go as HEIC, and the API still checks the bytes.
 */
export function catalogPhotoContentType(file: { name: string; type: string }): string {
  if ((CATALOG_PHOTO_TYPES as readonly string[]).includes(file.type)) return file.type
  return /\.hei[cf]$/i.test(file.name) ? `image/heic` : file.type
}

/**
 * Where one upload of a photo keeps its original until the worker has made its widths, under
 * this key, and deleted it. Each upload has a key of its own (`uploadId`), so two uploads of one
 * photo never write or delete each other's bytes. Photos uploaded before had `catalog/<id>`.
 */
export function catalogPhotoObjectKey(id: string, uploadId: string): string {
  return `catalog/${id}/${uploadId}`
}
