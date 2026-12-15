import type postgres from "postgres"
import type {
  CatalogCategory,
  CatalogCategoryFields,
  CatalogItem,
  CatalogItemFields,
  CatalogItemRow,
  CatalogLinkSource,
  CatalogPhoto,
  CatalogSourceFields,
  CatalogText,
} from "@domain/catalog"
import {
  createCategory,
  deleteCategory,
  listCategories,
  reorderCategories,
  updateCategory,
} from "./catalog-categories.ts"
import {
  createItem,
  deleteItem,
  listItems,
  readCatalogItem,
  setStatus,
  updateItem,
} from "./catalog-items.ts"
import {
  createSource,
  deleteSource,
  itemLinks,
  listSources,
  markUmamiLinked,
  reorderSources,
  type StoredTrackingLink,
  trackingLink,
  type TrackingLinkMade,
  updateSource,
} from "./catalog-links.ts"
import {
  addPhoto,
  hasItem,
  photoWidth,
  removePhoto,
  reorderPhotos,
  updatePhoto,
} from "./catalog-photos.ts"
import type { CatalogActor } from "./catalog-sql.ts"

export { type CatalogActor, STOCK_COUNTS, stockOf } from "./catalog-sql.ts"
export { readCatalogItem, readCatalogSizes } from "./catalog-items.ts"
export { type StoredTrackingLink, type TrackingLinkMade } from "./catalog-links.ts"

/**
 * The catalog's reads and writes for the admin app. It checks no role: only the operator
 * area calls it, behind its gate. Every write runs in one transaction that locks what it changes
 * (the item, or the categories), checks the version the operator saw, and writes the operator's
 * audit row, so a write and its record are kept or undone together and two operators are served
 * one after the other.
 */
export class PostgresCatalog {
  constructor(private readonly sql: postgres.Sql) {}

  // #region Items

  /** Every item, most recently changed first. */
  listItems(): Promise<CatalogItemRow[]> {
    return listItems(this.sql)
  }

  /** One item, or `null`. */
  getItem(id: string): Promise<CatalogItem | null> {
    return readCatalogItem(this.sql, id)
  }

  /**
   * Adds an item as a draft. A create retried with the same id and fields answers the item the
   * first one made and writes nothing more; any other reuse of an id is refused.
   */
  createItem(
    id: string,
    fields: CatalogItemFields,
    actor: CatalogActor,
  ): Promise<CatalogItem> {
    return createItem(this.sql, id, fields, actor)
  }

  /**
   * Saves every field of the item at `version`: its texts, price, colours, sizes and stock. A
   * published item whose price, sold-out combinations, slug or category changed gets its
   * `catalog.indexnow` job.
   */
  updateItem(
    id: string,
    version: number,
    fields: CatalogItemFields,
    actor: CatalogActor,
  ): Promise<CatalogItem> {
    return updateItem(this.sql, id, version, fields, actor)
  }

  /**
   * Publishes the item at `version`, or hides it. Publishing needs a category; the first publish
   * sets `published_at`, which never moves again. Only a published item can be hidden. A change
   * of status gets the item's `catalog.indexnow` job.
   */
  setStatus(
    id: string,
    version: number,
    status: `published` | `hidden`,
    actor: CatalogActor,
  ): Promise<CatalogItem> {
    return setStatus(this.sql, id, version, status, actor)
  }

  /** Deletes the item at `version`, with its colours, sizes and photos. */
  deleteItem(id: string, version: number, actor: CatalogActor): Promise<void> {
    return deleteItem(this.sql, id, version, actor)
  }

  // #endregion

  // #region Photos

  /** Whether the item exists, before its photo's bytes are stored. */
  hasItem(id: string): Promise<boolean> {
    return hasItem(this.sql, id)
  }

  /**
   * Keeps the photo already stored at `objectKey` as the item's last photo and queues its
   * processing, in one transaction. A photo retried with the same id answers the first one with
   * `added: false`. Answers `null` when the item is gone. Either way the caller deletes the bytes
   * it stored. A photo id another item holds, or is adding at this moment, is `ID_ALREADY_EXISTS`.
   */
  addPhoto(
    itemId: string,
    photoId: string,
    objectKey: string,
    actor: CatalogActor,
  ): Promise<{ photo: CatalogPhoto; added: boolean } | null> {
    return addPhoto(this.sql, itemId, photoId, objectKey, actor)
  }

  /** Saves what the photo shows and which colour, which must be one of the item's. */
  updatePhoto(
    itemId: string,
    photoId: string,
    change: { alt: CatalogText; colourId: string | null },
    actor: CatalogActor,
  ): Promise<CatalogPhoto> {
    return updatePhoto(this.sql, itemId, photoId, change, actor)
  }

  /**
   * Puts the item's photos in the order of `ids`, which must name each of them once; the first is
   * the cover. A list that is not the current set is refused with `ORDER_STALE`.
   */
  reorderPhotos(
    itemId: string,
    ids: readonly string[],
    actor: CatalogActor,
  ): Promise<CatalogPhoto[]> {
    return reorderPhotos(this.sql, itemId, ids, actor)
  }

  /** Removes the photo; the ones after it move up. Its image and every width go with it. */
  removePhoto(itemId: string, photoId: string, actor: CatalogActor): Promise<void> {
    return removePhoto(this.sql, itemId, photoId, actor)
  }

  /**
   * The narrowest width of a catalog photo, for the admin's thumbnails, or its widest, for its
   * lightbox; WebP first, or `null` until one is stored. `final` once every width is made,
   * so the widest no longer changes.
   */
  photoWidth(
    photoId: string,
    which: `narrowest` | `widest`,
  ): Promise<{ objectKey: string; contentType: string; final: boolean } | null> {
    return photoWidth(this.sql, photoId, which)
  }

  // #endregion

  // #region Categories

  /** Every category in order, with how many items each holds. */
  listCategories(): Promise<CatalogCategory[]> {
    return listCategories(this.sql)
  }

  /**
   * Adds a category after the others. A create retried with the same id and fields answers the
   * category the first one made; any other reuse of an id is refused.
   */
  createCategory(
    id: string,
    fields: CatalogCategoryFields,
    actor: CatalogActor,
  ): Promise<CatalogCategory> {
    return createCategory(this.sql, id, fields, actor)
  }

  /** Saves the category's address and name at `version`. */
  updateCategory(
    id: string,
    version: number,
    fields: CatalogCategoryFields,
    actor: CatalogActor,
  ): Promise<CatalogCategory> {
    return updateCategory(this.sql, id, version, fields, actor)
  }

  /** Deletes an empty category at `version`; one that holds items is refused. */
  deleteCategory(id: string, version: number, actor: CatalogActor): Promise<void> {
    return deleteCategory(this.sql, id, version, actor)
  }

  /**
   * Puts the categories in the order of `ids`, which must name each once. Positions change,
   * versions do not: an edit open elsewhere still saves.
   */
  reorderCategories(ids: readonly string[], actor: CatalogActor): Promise<CatalogCategory[]> {
    return reorderCategories(this.sql, ids, actor)
  }

  // #endregion

  // #region Sources

  /** Every tracking link source in order, with how many items have a link for each. */
  listSources(): Promise<CatalogLinkSource[]> {
    return listSources(this.sql)
  }

  /**
   * Adds a source after the others. A create retried with the same id and fields answers the
   * source the first one made; any other reuse of an id is refused.
   */
  createSource(
    id: string,
    fields: CatalogSourceFields,
    actor: CatalogActor,
  ): Promise<CatalogLinkSource> {
    return createSource(this.sql, id, fields, actor)
  }

  /**
   * Saves the source's name and `utm_source` at `version`. Its links keep their addresses and
   * carry the new `utm_source` from the next visit on.
   */
  updateSource(
    id: string,
    version: number,
    fields: CatalogSourceFields,
    actor: CatalogActor,
  ): Promise<CatalogLinkSource> {
    return updateSource(this.sql, id, version, fields, actor)
  }

  /** Deletes the source at `version` and its links, whose addresses then answer 404. */
  deleteSource(id: string, version: number, actor: CatalogActor): Promise<void> {
    return deleteSource(this.sql, id, version, actor)
  }

  /** Puts the sources in the order of `ids`, which must name each once. Versions do not move. */
  reorderSources(ids: readonly string[], actor: CatalogActor): Promise<CatalogLinkSource[]> {
    return reorderSources(this.sql, ids, actor)
  }

  // #endregion

  // #region Tracking links

  /** The item's tracking links, one per source that has one. */
  itemLinks(itemId: string): Promise<StoredTrackingLink[]> {
    return itemLinks(this.sql, itemId)
  }

  /**
   * The item's link for the source, made with `id` and `code` when it has none. A second call, or
   * two at once, answer the first link: `created` says whether this call made it, and only that
   * call writes the audit row. A `code` another link holds is replaced by a new one once; a second
   * clash throws. Answers `null` when the item or the source does not exist.
   */
  trackingLink(
    itemId: string,
    sourceId: string,
    made: { id: string; code: string },
    actor: CatalogActor,
  ): Promise<TrackingLinkMade | null> {
    return trackingLink(this.sql, itemId, sourceId, made, actor)
  }

  /** Records that Umami holds the link, under the link's own id. */
  markUmamiLinked(id: string): Promise<void> {
    return markUmamiLinked(this.sql, id)
  }

  // #endregion
}
