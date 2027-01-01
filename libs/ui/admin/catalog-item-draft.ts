import type { FieldErrors } from "@spy4x/validation"
import {
  type CatalogCategory,
  catalogCombinationKey,
  catalogCombinations,
  CatalogError,
  type CatalogItem,
  type CatalogItemFields,
  type CatalogLinkSource,
  type CatalogRange,
  type CatalogSettings,
  type CatalogText,
  parseCatalogItemFields,
} from "@domain/catalog"
import type { CatalogFormErrors } from "./catalog.tsx"
import type { WebsiteItemStatsResponse } from "@domain/identity"
import type { Navigate } from "../shell/progressive.tsx"

/** One colour as its fields hold it. */
export interface CatalogColourDraft {
  id: string
  name: CatalogText
  swatch: string
}

/** One size as its fields hold it: the ranges as typed, empty for none. */
export interface CatalogSizeDraft {
  id: string
  label: string
  heightMin: string
  heightMax: string
  weightMin: string
  weightMax: string
}

/** What the item editor's fields hold, as typed. */
export interface CatalogItemDraft {
  name: CatalogText
  description: CatalogText
  material: CatalogText
  fit: CatalogText
  care: CatalogText
  slug: string
  /** Whether the operator typed the slug; until then it follows the default name. */
  slugEdited: boolean
  /** `` for none. */
  categoryId: string
  price: number | null
  colours: CatalogColourDraft[]
  sizes: CatalogSizeDraft[]
  /** The sold-out combinations' keys (`catalogCombinationKey`). */
  soldOut: string[]
}

const rangeText = (range: CatalogRange | null, end: `min` | `max`) =>
  range ? String(range[end]) : ``

/** The fields of `item`, or of a new item when it is `null`. */
export function catalogItemDraft(item: CatalogItem | null): CatalogItemDraft {
  return {
    name: { ...item?.name },
    description: { ...item?.description },
    material: { ...item?.material },
    fit: { ...item?.fit },
    care: { ...item?.care },
    slug: item?.slug ?? ``,
    slugEdited: item !== null,
    categoryId: item?.categoryId ?? ``,
    price: item?.price ?? null,
    colours: item?.colours.map((colour) => ({ ...colour, name: { ...colour.name } })) ?? [],
    sizes: item?.sizes.map((size) => ({
      id: size.id,
      label: size.label,
      heightMin: rangeText(size.heightCm, `min`),
      heightMax: rangeText(size.heightCm, `max`),
      weightMin: rangeText(size.weightKg, `min`),
      weightMax: rangeText(size.weightKg, `max`),
    })) ?? [],
    soldOut: item?.soldOut.map(catalogCombinationKey) ?? [],
  }
}

/** Whether two drafts hold the same item, whatever the slug's origin. */
export function sameCatalogItemDraft(a: CatalogItemDraft, b: CatalogItemDraft): boolean {
  const plain = ({ slugEdited: _, ...rest }: CatalogItemDraft) => JSON.stringify(rest)
  return plain(a) === plain(b)
}

/** A range typed in two fields: `null` for two empty ones, else whole numbers or a refusal. */
function rangeOf(
  min: string,
  max: string,
  field: string,
  noun: `height` | `weight`,
): CatalogRange | null {
  if (min.trim() === `` && max.trim() === ``) return null
  const [low, high] = [min, max].map((text) => Number(text.trim()))
  if (min.trim() === `` || max.trim() === ``) {
    throw new CatalogError(
      `INVALID_REQUEST`,
      `Enter both ends of the ${noun}, or neither.`,
      field,
      { code: `${noun}BothEnds` },
    )
  }
  if (!Number.isInteger(low) || !Number.isInteger(high)) {
    throw new CatalogError(
      `INVALID_REQUEST`,
      `Enter the ${noun} in whole numbers.`,
      field,
      { code: `${noun}WholeNumbers` },
    )
  }
  return { min: low, max: high }
}

/**
 * The draft checked with the API's own rules: the fields to send, or the field a refusal names
 * and its message, so the editor shows it before any request.
 */
export function catalogItemFields(
  draft: CatalogItemDraft,
  languages: readonly string[],
):
  | { ok: true; fields: CatalogItemFields }
  | { ok: false; field: string; message: string; failed?: FieldErrors } {
  try {
    if (draft.price === null) {
      throw new CatalogError(`INVALID_REQUEST`, `Enter the price.`, `price`, { code: `required` })
    }
    const sizes = draft.sizes.map((size) => ({
      id: size.id,
      label: size.label,
      heightCm: rangeOf(size.heightMin, size.heightMax, `size:${size.id}`, `height`),
      weightKg: rangeOf(size.weightMin, size.weightMax, `size:${size.id}`, `weight`),
    }))
    const sold = new Set(draft.soldOut)
    const fields = parseCatalogItemFields({
      slug: draft.slug,
      categoryId: draft.categoryId || null,
      name: draft.name,
      description: draft.description,
      material: draft.material,
      fit: draft.fit,
      care: draft.care,
      price: draft.price,
      colours: draft.colours,
      sizes,
      // A combination of a colour or size removed since it was marked is dropped, not refused.
      soldOut: catalogCombinations(draft.colours, sizes).filter((combination) =>
        sold.has(catalogCombinationKey(combination))
      ),
    }, languages)
    return { ok: true, fields }
  } catch (refusal) {
    if (!(refusal instanceof CatalogError)) throw refusal
    return {
      ok: false,
      field: refusal.field ?? `form`,
      message: refusal.message,
      ...(refusal.fields && { failed: refusal.fields }),
    }
  }
}

/** The photos' part of the editor: uploads on their way and the last refusal. */
export interface CatalogPhotosState {
  /** How many chosen photos are still uploading. */
  uploading: number
  /** A move, a save or a removal is on its way. */
  busy: boolean
  error: string | null
}

export interface CatalogPhotoChange {
  alt?: CatalogText
  colourId?: string | null
}

export interface AdminCatalogItemScreenProps {
  /** The item as saved, or `null` on the create page. */
  item: CatalogItem | null
  settings: CatalogSettings
  categories: readonly CatalogCategory[]
  loading: boolean
  onRetry?: () => void
  notFound: boolean
  value: CatalogItemDraft
  onChange: (value: CatalogItemDraft) => void
  errors: CatalogFormErrors
  saving: boolean
  onSave: () => void
  /** Saves unsaved changes, then publishes. */
  onPublish: () => void
  onHide: () => void
  onDelete: () => void
  photos: CatalogPhotosState
  /**
   * Uploads the chosen photos. Left out while files are off (`FILES=false`): the card shows the
   * item's photos with no Add photos button and no upload rule, since an upload could only fail.
   */
  onUpload?: (files: File[]) => void
  onPhotoMove: (from: number, to: number) => void
  onPhotoSave: (photoId: string, change: CatalogPhotoChange) => void
  onPhotoRemove: (photoId: string) => void
  /** The item's tracking links; left out while items get none. */
  shareLinks?: CatalogShareLinksState
  navigate?: Navigate
}

/** What the item page's "Share links" card shows. */
export interface CatalogShareLinksState {
  sources: readonly CatalogLinkSource[]
  /** The short address of each source that has a link, by source id. */
  links: Readonly<Record<string, string>>
  /** The source whose link is being made and copied. */
  copying: string | null
  /** Makes the source's link when it has none, then copies it. */
  onCopy: (sourceId: string) => void
  /** Whether "Write a post" is offered (`AdminCatalogResponse.posts`). */
  posts: boolean
  /** The source whose post is being written. */
  writing: string | null
  /** The source of the last successful post, cleared when the next attempt starts. */
  postReady: string | null
  /** The post written for each source, by source id. */
  texts: Readonly<Record<string, string>>
  /** Writes the item's post for the source. */
  onWrite: (sourceId: string) => void
  /** Copies the source's written post. */
  onCopyText: (sourceId: string) => void
  /**
   * The item's numbers over the last 30 days, `loading` until they come. Left out, the card
   * shows no numbers. The links work in every state.
   */
  stats?: WebsiteItemStatsResponse | `loading`
}
