import { type } from "arktype"
import { UUID_PATTERN } from "@spy4x/platform/universal/uuid"
import {
  CATALOG_CATEGORIES_MAX,
  CATALOG_COLOURS_MAX,
  CATALOG_SIZES_MAX,
  CATALOG_SOURCES_MAX,
} from "./shapes.ts"

/**
 * The bodies of the admin catalog routes. Lengths are checked in characters by the parsers in
 * `validation.ts`, not here: arktype counts UTF-16 units.
 *
 * @module
 */

const text = type({ "[string]": `string` })
const uuid = type(UUID_PATTERN)
const range = type({ min: `number.integer`, max: `number.integer`, "+": `reject` })

const itemFields = {
  slug: `string`,
  categoryId: uuid.or(`null`),
  name: text,
  description: text,
  material: text,
  fit: text,
  care: text,
  price: `number.integer`,
  colours: type({ id: uuid, name: text, swatch: `string`, "+": `reject` }).array()
    .atMostLength(CATALOG_COLOURS_MAX),
  sizes: type({
    id: uuid,
    label: `string`,
    "heightCm?": range.or(`null`),
    "weightKg?": range.or(`null`),
    "+": `reject`,
  }).array().atMostLength(CATALOG_SIZES_MAX),
  soldOut: type({ colourId: uuid.or(`null`), sizeId: uuid.or(`null`), "+": `reject` }).array()
    .atMostLength((CATALOG_COLOURS_MAX + 1) * (CATALOG_SIZES_MAX + 1)),
} as const

const versionField = { version: `number.integer >= 1` } as const

/** `POST /api/admin/catalog/items`: a client-made id, so a retry cannot add a second item. */
export const catalogItemCreateSchema = type({ id: uuid, ...itemFields, "+": `reject` })
export type CatalogItemCreateRequest = typeof catalogItemCreateSchema.infer

/** `POST /api/admin/catalog/items/:id`: every field and the version edited. */
export const catalogItemUpdateSchema = type({ ...versionField, ...itemFields, "+": `reject` })

/** `POST /api/admin/catalog/items/:id/status`: publish or hide the item at `version`. */
export const catalogItemStatusSchema = type({
  ...versionField,
  status: `'published' | 'hidden'`,
  "+": `reject`,
})

/** A delete: the version the operator saw. */
export const catalogVersionSchema = type({ ...versionField, "+": `reject` })

/** `POST /api/admin/catalog/categories/order` and `.../photos/order`: every id, in the new order. */
export const catalogOrderSchema = type({
  ids: uuid.array().atMostLength(CATALOG_CATEGORIES_MAX),
  "+": `reject`,
})

/** `POST /api/admin/catalog/items/:id/photos/:photoId`: alt text, colour or both. */
export const catalogPhotoUpdateSchema = type({
  "alt?": text.narrow((alt, ctx) => !Array.isArray(alt) || ctx.mustBe(`a language map`)),
  "colourId?": uuid.or(`null`),
  "+": `reject`,
}).narrow(({ alt, colourId }, ctx) =>
  alt !== undefined || colourId !== undefined || ctx.mustBe(`a change to alt or colourId`)
)

const categoryFields = { slug: `string`, name: text } as const

/** `POST /api/admin/catalog/categories`: a client-made id, so a retry cannot add a second one. */
export const catalogCategoryCreateSchema = type({ id: uuid, ...categoryFields, "+": `reject` })
export type CatalogCategoryCreateRequest = typeof catalogCategoryCreateSchema.infer

/** `POST /api/admin/catalog/categories/:id`: every field and the version edited. */
export const catalogCategoryUpdateSchema = type({
  ...versionField,
  ...categoryFields,
  "+": `reject`,
})

const sourceFields = { slug: `string`, name: `string`, "tone?": `string` } as const

/** `POST /api/admin/catalog/sources`: a client-made id, so a retry cannot add a second one. */
export const catalogSourceCreateSchema = type({ id: uuid, ...sourceFields, "+": `reject` })
export type CatalogSourceCreateRequest = typeof catalogSourceCreateSchema.infer

/** `POST /api/admin/catalog/sources/:id`: every field and the version edited. */
export const catalogSourceUpdateSchema = type({ ...versionField, ...sourceFields, "+": `reject` })

/** `POST /api/admin/catalog/sources/order`: every id, in the new order. */
export const catalogSourceOrderSchema = type({
  ids: uuid.array().atMostLength(CATALOG_SOURCES_MAX),
  "+": `reject`,
})

/** `POST /api/admin/catalog/items/:id/links`: the item's link for one source, made when missing. */
export const catalogTrackingLinkSchema = type({ sourceId: uuid, "+": `reject` })
