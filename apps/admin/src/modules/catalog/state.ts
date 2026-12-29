import { signal } from "@preact/signals"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { copyToClipboard } from "@spy4x/platform/browser/clipboard"
import {
  type AdminCatalogResponse,
  CATALOG_PHOTO_MAX_BYTES,
  CATALOG_PHOTO_TYPES,
  CATALOG_PHOTOS_MAX,
  type CatalogCategory,
  CatalogError,
  type CatalogItem,
  type CatalogLinkSource,
  type CatalogPhoto,
  catalogPhotoContentType,
  type CatalogTrackingLink,
  parseCatalogCategoryFields,
  parseCatalogSourceFields,
} from "@domain/catalog"
import type { WebsiteItemStatsResponse } from "@domain/identity"
import type { CatalogSourceDraft } from "@ui/admin/catalog-sources.tsx"
import {
  ADMIN_CATALOG_NO_FILTER,
  type AdminCatalogFilter,
  type CatalogCategoryDraft,
  type CatalogFormErrors,
} from "@ui/admin/catalog.tsx"
import {
  type CatalogItemDraft,
  catalogItemDraft,
  catalogItemFields,
  type CatalogPhotoChange,
  type CatalogPhotosState,
  sameCatalogItemDraft,
} from "@ui/admin/catalog-item-draft.ts"
import { type AdminFetch, post, refusalText } from "../../state.ts"
import { adminText } from "../../i18n.ts"

const API = `/api/admin/catalog`

/**
 * How many times an open item is read again while a photo is being prepared and none becomes
 * ready: a minute's worth. A photo that becomes ready starts the count again, so a large batch is
 * followed to its last photo.
 */
export const CATALOG_PREPARING_READS = 30

/** The item editor: which item it has open (`null` for a new one) and what its fields hold. */
export interface CatalogItemEditorState {
  id: string | null
  createId?: string
  /** The item as saved, once read. */
  item: CatalogItem | null
  loading: boolean
  notFound: boolean
  value: CatalogItemDraft
  errors: CatalogFormErrors
  saving: boolean
  photos: CatalogPhotosState
  /** The item's tracking links' addresses, by source id. */
  links: Record<string, string>
  /** The source whose link is being made and copied. */
  copying: string | null
  /** The post text written for each source, by source id. */
  texts: Record<string, string>
  /** The source whose post is being written. */
  writing: string | null
  /** The source of the last successful post, cleared when the next attempt starts. */
  postReady: string | null
  /** The item's numbers for its share links, `loading` until {@link readItemStats} has them. */
  stats: WebsiteItemStatsResponse | `loading`
}

export interface CatalogCategoryEditorState {
  id: string | null
  createId?: string
  value: CatalogCategoryDraft
  errors: CatalogFormErrors
  saving: boolean
}

const BLANK_CATEGORY: CatalogCategoryDraft = { name: {}, slug: ``, slugEdited: false }

function categoryDraft(category: CatalogCategory | null): CatalogCategoryDraft {
  return category
    ? { name: { ...category.name }, slug: category.slug, slugEdited: true }
    : BLANK_CATEGORY
}

export interface CatalogSourceEditorState {
  id: string | null
  /** The id a new source is created with, drawn on its first save and kept for every retry. */
  createId?: string
  value: CatalogSourceDraft
  errors: CatalogFormErrors
  saving: boolean
}

const BLANK_SOURCE: CatalogSourceDraft = { name: ``, slug: ``, slugEdited: false, tone: `` }

function sourceDraft(source: CatalogLinkSource | null): CatalogSourceDraft {
  return source
    ? { name: source.name, slug: source.slug, slugEdited: true, tone: source.tone }
    : BLANK_SOURCE
}

const NO_PHOTO_WORK: CatalogPhotosState = { uploading: 0, busy: false, error: null }

/**
 * The catalog module's state: the catalog's lists, the item editor with its photos, and the
 * category editor. Every call goes through the app's `request`, which signs the app out on a 401.
 * A save checks the fields with the API's own rules first, so a wrong value is named under its
 * field; a refusal of the API's own shows under the form, on its field when it names one. After
 * every write the lists are read again.
 */
export function createCatalogState(
  request: AdminFetch,
  toasts: ToastStore,
  newId: () => string = uuidV7,
  copy: (text: string) => Promise<boolean> = copyToClipboard,
) {
  const catalog = signal<AdminCatalogResponse | null>(null)
  const error = signal<string | null>(null)
  const busy = signal(false)
  /** The list's search and chips, kept while the operator opens an item and comes back. */
  const listFilter = signal<AdminCatalogFilter>(ADMIN_CATALOG_NO_FILTER)
  const itemEditor = signal<CatalogItemEditorState>(blankItem(null))
  const categoryEditor = signal<CatalogCategoryEditorState>({
    id: null,
    value: BLANK_CATEGORY,
    errors: {},
    saving: false,
  })
  const sourceEditor = signal<CatalogSourceEditorState>({
    id: null,
    value: BLANK_SOURCE,
    errors: {},
    saving: false,
  })
  let initialLoad: Promise<void> | undefined
  let preparingReads = 0
  /** How many times an item was opened, so a save knows when its editor was left. */
  let opened = 0
  let categoryOpened = 0

  function blankItem(id: string | null): CatalogItemEditorState {
    return {
      id,
      item: null,
      loading: id !== null,
      notFound: false,
      value: catalogItemDraft(null),
      errors: {},
      saving: false,
      photos: NO_PHOTO_WORK,
      links: {},
      copying: null,
      texts: {},
      writing: null,
      postReady: null,
      stats: `loading`,
    }
  }

  const languages = () => catalog.value?.settings.languages ?? []
  const toast = (body: string) => toasts.success({ body, dataE2E: `catalog-toast` })
  /** The errors of a refusal: on its field when it names one, else under the form. */
  const refusalErrors = (result: { error: { message: string; details?: unknown } }) => {
    const field = (result.error.details as { field?: string } | undefined)?.field
    return { [field ?? `form`]: result.error.message }
  }
  /** A check's refusal before any request, in the operator's language. */
  const parseRefusal = (refusal: CatalogError) =>
    refusalText({ message: refusal.message, fields: refusal.fields })
  /** Applies `patch` to the item editor when it still has `id` open. */
  const patchItem = (id: string | null, patch: Partial<CatalogItemEditorState>) => {
    if (itemEditor.value.id === id) itemEditor.value = { ...itemEditor.value, ...patch }
  }

  const state = {
    catalog,
    listFilter,
    error,
    busy,
    itemEditor,
    categoryEditor,
    sourceEditor,

    load(): Promise<void> {
      if (initialLoad) return initialLoad
      if (!catalog.value) error.value = null
      const read = request<AdminCatalogResponse>(API).then((result) => {
        initialLoad = undefined
        if (result.ok) {
          catalog.value = result.data
          error.value = null
        } else error.value = result.error.message
      })
      if (!catalog.value) initialLoad = read
      return read
    },

    // #region Items

    /** Opens the editor on item `id`, or on a new item when it is `null`, and reads the item. */
    async openItem(id: string | null): Promise<void> {
      preparingReads = 0
      const visit = ++opened
      itemEditor.value = blankItem(id)
      if (catalog.value === null) await state.load()
      if (visit === opened && catalog.value && id !== null) await state.readItem(id)
    },

    /** Reads the open item again; the fields follow it unless they hold unsaved changes. */
    async readItem(id: string): Promise<void> {
      const visit = opened
      const result = await request<{ item: CatalogItem; links?: CatalogTrackingLink[] }>(
        `${API}/items/${id}`,
      )
      const open = itemEditor.value
      if (visit !== opened || open.id !== id) return
      if (!result.ok) {
        patchItem(id, { loading: false, notFound: result.status === 404 })
        if (result.status !== 404) patchItem(id, { errors: { form: result.error.message } })
        return
      }
      // The draft and its version stay together, even while a save can still be refused.
      const base = open.item && !sameCatalogItemDraft(open.value, catalogItemDraft(open.item))
        ? open.item
        : null
      patchItem(id, {
        item: base ? { ...base, photos: result.data.item.photos } : result.data.item,
        loading: false,
        notFound: false,
        value: base ? open.value : catalogItemDraft(result.data.item),
        links: Object.fromEntries(
          (result.data.links ?? []).map((link) => [link.sourceId, link.url]),
        ),
      })
    },

    /**
     * Reads the open item's share-link numbers from Stats. It runs on its own after the item is
     * read, so the editor never waits for Umami; when our API fails, the card says the numbers are
     * unavailable rather than showing zeros.
     */
    async readItemStats(id: string): Promise<void> {
      const result = await request<WebsiteItemStatsResponse>(
        `/api/admin/website-stats/items/${id}`,
      )
      patchItem(id, { stats: result.ok ? result.data : { state: `failed` } })
    },

    /**
     * Copies the open item's link for the source, made on the API the first time; a second press
     * gets the same link. The link shows in its row even when the clipboard refuses it.
     */
    async copyLink(sourceId: string): Promise<boolean> {
      const { id, copying } = itemEditor.value
      if (id === null || copying !== null) return false
      patchItem(id, { copying: sourceId })
      const result = await request<{ link: CatalogTrackingLink }>(
        `${API}/items/${id}/links`,
        post({ sourceId }),
      )
      if (!result.ok) {
        patchItem(id, { copying: null })
        toasts.error({
          title: adminText().t(`AdminCatalog.linkNotMade`),
          body: result.error.message,
          dataE2E: `catalog-toast`,
        })
        return false
      }
      const { url } = result.data.link
      patchItem(id, { copying: null, links: { ...itemEditor.value.links, [sourceId]: url } })
      if (await copy(url)) {
        toasts.success({
          title: adminText().t(`AdminCatalog.linkCopied`),
          body: url,
          dataE2E: `catalog-link-copied`,
        })
        return true
      }
      toasts.error({
        title: adminText().t(`AdminCatalog.copyFailed`),
        body: adminText().t(`AdminCatalog.copyFailedText`),
        dataE2E: `catalog-toast`,
      })
      return false
    },

    /**
     * Writes the open item's post for the source and keeps its text. A refusal leaves the source's
     * earlier text as it was and says why in a toast.
     */
    async writePost(sourceId: string): Promise<boolean> {
      const { id, writing } = itemEditor.value
      if (id === null || writing !== null) return false
      patchItem(id, { writing: sourceId, postReady: null })
      const result = await request<{ text: string }>(`${API}/items/${id}/posts`, post({ sourceId }))
      if (!result.ok) {
        patchItem(id, { writing: null })
        toasts.error({
          title: adminText().t(`AdminCatalog.postNotWritten`),
          body: result.error.message,
          dataE2E: `catalog-toast`,
        })
        return false
      }
      patchItem(id, {
        writing: null,
        postReady: sourceId,
        texts: { ...itemEditor.value.texts, [sourceId]: result.data.text },
      })
      return true
    },

    /** Copies the post written for the source. */
    async copyPost(sourceId: string): Promise<boolean> {
      const text = itemEditor.value.texts[sourceId]
      if (text === undefined) return false
      if (await copy(text)) {
        toast(adminText().t(`AdminCatalog.textCopied`))
        return true
      }
      toasts.error({
        title: adminText().t(`AdminCatalog.copyTextFailed`),
        body: adminText().t(`AdminCatalog.copyTextFailedText`),
        dataE2E: `catalog-toast`,
      })
      return false
    },

    /**
     * Reads the open item again while one of its photos is being prepared, at most
     * {@link CATALOG_PREPARING_READS} times. Answers whether it read.
     */
    async readWhilePreparing(): Promise<boolean> {
      const { id, item } = itemEditor.value
      const preparing = item?.photos.some((photo) => photo.state === `preparing`)
      if (id === null || !preparing || preparingReads >= CATALOG_PREPARING_READS) return false
      preparingReads++
      const waiting = (photos?: readonly CatalogPhoto[]) =>
        photos?.filter((photo) => photo.state === `preparing`).length ?? 0
      const before = waiting(item?.photos)
      await state.readItem(id)
      if (waiting(itemEditor.value.item?.photos) < before) preparingReads = 0
      return true
    },

    editItem(value: CatalogItemDraft): void {
      itemEditor.value = { ...itemEditor.value, value }
    },

    /** Whether the fields hold something not saved, for the guard that asks before leaving. */
    itemUnsaved(): boolean {
      const { value, item, saving } = itemEditor.value
      return !saving && !sameCatalogItemDraft(value, catalogItemDraft(item))
    },

    /**
     * Adds or saves the item. Answers its id once saved, else `null`. A save that answers, saved
     * or refused, after another item or this one afresh opened leaves that editor alone and
     * answers `null`, so no one is sent to the saved item.
     */
    async saveItem(): Promise<string | null> {
      const open = itemEditor.value
      if (open.saving) return null
      const checked = catalogItemFields(open.value, languages())
      if (!checked.ok) {
        itemEditor.value = {
          ...open,
          errors: {
            [checked.field]: refusalText({ message: checked.message, fields: checked.failed }),
          },
        }
        return null
      }
      const editor = opened
      const id = open.item?.id ?? open.createId ?? newId()
      itemEditor.value = { ...open, createId: open.item ? undefined : id, errors: {}, saving: true }
      const result = open.item
        ? await request<{ item: CatalogItem }>(
          `${API}/items/${id}`,
          post({ ...checked.fields, version: open.item.version }),
        )
        : await request<{ item: CatalogItem }>(`${API}/items`, post({ id, ...checked.fields }))
      const stayed = opened === editor
      if (!result.ok) {
        if (stayed) patchItem(open.id, { saving: false, errors: refusalErrors(result) })
        return null
      }
      if (stayed) {
        itemEditor.value = {
          ...itemEditor.value,
          id,
          item: result.data.item,
          value: catalogItemDraft(result.data.item),
          saving: false,
        }
      }
      void state.load()
      toast(
        open.item
          ? adminText().t(`AdminCatalog.doneItemSaved`)
          : adminText().t(`AdminCatalog.doneDraftSaved`),
      )
      return stayed ? id : null
    },

    /** Saves unsaved changes, then publishes the item. Answers whether it went through. */
    async publish(): Promise<boolean> {
      if (state.itemUnsaved() && await state.saveItem() === null) return false
      return await state.setStatus(`published`, adminText().t(`AdminCatalog.donePublished`))
    },

    hide(): Promise<boolean> {
      return state.setStatus(`hidden`, adminText().t(`AdminCatalog.doneHidden`))
    },

    async setStatus(status: `published` | `hidden`, done: string): Promise<boolean> {
      const open = itemEditor.value
      if (!open.item || open.saving) return false
      const editor = opened
      patchItem(open.id, { saving: true, errors: {} })
      const result = await request<{ item: CatalogItem }>(
        `${API}/items/${open.item.id}/status`,
        post({ version: open.item.version, status }),
      )
      if (editor !== opened) {
        if (result.ok) void state.load()
        return false
      }
      if (!result.ok) {
        patchItem(open.id, { saving: false, errors: refusalErrors(result) })
        return false
      }
      const { value } = itemEditor.value
      patchItem(open.id, {
        saving: false,
        item: result.data.item,
        value: sameCatalogItemDraft(value, catalogItemDraft(open.item))
          ? catalogItemDraft(result.data.item)
          : value,
      })
      void state.load()
      toast(done)
      return true
    },

    /** Deletes the open item. Answers whether it went through. */
    async deleteItem(): Promise<boolean> {
      const open = itemEditor.value
      if (!open.item || open.saving) return false
      patchItem(open.id, { saving: true, errors: {} })
      const result = await request(
        `${API}/items/${open.item.id}/delete`,
        post({ version: open.item.version }),
      )
      if (!result.ok) {
        patchItem(open.id, { saving: false, errors: refusalErrors(result) })
        return false
      }
      itemEditor.value = blankItem(null)
      await state.load()
      toast(adminText().t(`AdminCatalog.doneItemDeleted`))
      return true
    },

    // #endregion

    // #region Photos

    /**
     * Uploads `files` to the open item one after another, in the order chosen. A file of a type,
     * size or count the catalog does not take is refused in words before any upload.
     */
    async upload(files: readonly File[]): Promise<void> {
      const { item } = itemEditor.value
      if (!item) return
      const room = Math.max(
        0,
        CATALOG_PHOTOS_MAX - item.photos.length - itemEditor.value.photos.uploading,
      )
      const problems: string[] = []
      const take: File[] = []
      for (const file of files) {
        const type = catalogPhotoContentType(file)
        if (!(CATALOG_PHOTO_TYPES as readonly string[]).includes(type)) {
          problems.push(adminText().t(`AdminCatalogItem.photoWrongType`, { file: file.name }))
        } else if (file.size > CATALOG_PHOTO_MAX_BYTES) {
          problems.push(
            adminText().t(`AdminCatalogItem.photoTooLarge`, {
              file: file.name,
              size: CATALOG_PHOTO_MAX_BYTES / 1024 / 1024,
            }),
          )
        } else if (take.length >= room) {
          problems.push(
            adminText().t(`AdminCatalogItem.photoLeftOut`, {
              file: file.name,
              count: CATALOG_PHOTOS_MAX,
            }),
          )
        } else take.push(file)
      }
      const setPhotos = (patch: Partial<CatalogPhotosState>) =>
        patchItem(item.id, { photos: { ...itemEditor.value.photos, ...patch } })
      setPhotos({ uploading: itemEditor.value.photos.uploading + take.length, error: null })
      for (const file of take) {
        const result = await request<{ photo: CatalogPhoto }>(
          `${API}/items/${item.id}/photos?id=${newId()}`,
          {
            method: `POST`,
            headers: { "content-type": catalogPhotoContentType(file) },
            body: file,
          },
        )
        if (!result.ok) problems.push(`${file.name}: ${result.error.message}`)
        setPhotos({ uploading: Math.max(0, itemEditor.value.photos.uploading - 1) })
      }
      setPhotos({ error: problems.length > 0 ? problems.join(` `) : null })
      preparingReads = 0
      await state.readItem(item.id)
      void state.load()
      if (take.length > problems.length) {
        toast(adminText().t(`AdminCatalog.donePhotosAdded`, { count: take.length }))
      }
    },

    /** One photo write, then the item again; a refusal shows above the photos. */
    async photoWrite(path: string, body: unknown, done?: string): Promise<boolean> {
      const { item, photos } = itemEditor.value
      if (!item || photos.busy) return false
      patchItem(item.id, { photos: { ...photos, busy: true, error: null } })
      const result = await request(`${API}/items/${item.id}/photos${path}`, post(body))
      await state.readItem(item.id)
      patchItem(item.id, {
        photos: {
          ...itemEditor.value.photos,
          busy: false,
          error: result.ok ? null : result.error.message,
        },
      })
      if (result.ok && done) toast(done)
      void state.load()
      return result.ok
    },

    /** Moves the photo at `from` to `to`; the first is the cover. */
    movePhoto(from: number, to: number): Promise<boolean> {
      const ids = itemEditor.value.item?.photos.map((photo) => photo.id) ?? []
      if (from === to || !ids[from] || to < 0 || to >= ids.length) return Promise.resolve(false)
      const [moved] = ids.splice(from, 1)
      ids.splice(to, 0, moved)
      return state.photoWrite(
        `/order`,
        { ids },
        to === 0 ? adminText().t(`AdminCatalog.doneCover`) : undefined,
      )
    },

    savePhoto(photoId: string, change: CatalogPhotoChange) {
      return state.photoWrite(`/${photoId}`, change, adminText().t(`AdminCatalog.donePhotoSaved`))
    },

    removePhoto(photoId: string): Promise<boolean> {
      return state.photoWrite(
        `/${photoId}/delete`,
        undefined,
        adminText().t(`AdminCatalog.donePhotoRemoved`),
      )
    },

    // #endregion

    // #region Categories

    /** The category with `id`, once the catalog is read. */
    findCategory(id: string): CatalogCategory | null {
      return catalog.value?.categories.find((category) => category.id === id) ?? null
    },

    /** Opens the category editor on `id`, or on a new category when it is `null`. */
    openCategory(id: string | null): void {
      categoryOpened++
      categoryEditor.value = {
        id,
        value: categoryDraft(id === null ? null : state.findCategory(id)),
        errors: {},
        saving: false,
      }
    },

    editCategory(value: CatalogCategoryDraft): void {
      categoryEditor.value = { ...categoryEditor.value, value }
    },

    categoryUnsaved(): boolean {
      const { id, value, saving } = categoryEditor.value
      if (saving) return false
      const saved = categoryDraft(id === null ? null : state.findCategory(id))
      return JSON.stringify([value.name, value.slug]) !== JSON.stringify([saved.name, saved.slug])
    },

    /** Adds or saves the category. Answers whether it went through. */
    async saveCategory(): Promise<boolean> {
      const open = categoryEditor.value
      if (open.saving) return false
      const body = { name: open.value.name, slug: open.value.slug }
      try {
        parseCatalogCategoryFields(body, languages())
      } catch (refusal) {
        if (!(refusal instanceof CatalogError)) throw refusal
        categoryEditor.value = {
          ...open,
          errors: { [refusal.field ?? `form`]: parseRefusal(refusal) },
        }
        return false
      }
      const editor = categoryOpened
      const category = open.id === null ? null : state.findCategory(open.id)
      const id = category?.id ?? open.createId ?? newId()
      categoryEditor.value = {
        ...open,
        createId: category ? undefined : id,
        errors: {},
        saving: true,
      }
      const result = category
        ? await request(`${API}/categories/${id}`, post({ ...body, version: category.version }))
        : await request(`${API}/categories`, post({ id, ...body }))
      if (!result.ok) {
        if (categoryOpened !== editor) return false
        categoryEditor.value = {
          ...categoryEditor.value,
          saving: false,
          errors: refusalErrors(result),
        }
        return false
      }
      await state.load()
      if (categoryOpened !== editor) return false
      state.openCategory(id)
      toast(
        category
          ? adminText().t(`AdminCatalog.doneCategorySaved`)
          : adminText().t(`AdminCatalog.doneCategoryAdded`),
      )
      return true
    },

    /** Moves the category one place up or down. */
    async moveCategory(id: string, by: -1 | 1): Promise<void> {
      const list = catalog.value?.categories
      const from = list?.findIndex((category) => category.id === id) ?? -1
      if (!list || from < 0 || busy.value) return
      const to = from + by
      if (to < 0 || to >= list.length) return
      const ids = list.map((category) => category.id)
      ;[ids[from], ids[to]] = [ids[to], ids[from]]
      await state.write(`${API}/categories/order`, { ids })
    },

    deleteCategory(category: CatalogCategory): Promise<boolean> {
      return state.write(
        `${API}/categories/${category.id}/delete`,
        { version: category.version },
        adminText().t(`AdminCatalog.doneCategoryDeleted`),
      )
    },

    /** One move or deletion, then the lists again; a refusal shows above the list. */
    async write(path: string, body: unknown, done?: string): Promise<boolean> {
      if (busy.value) return false
      busy.value = true
      const result = await request(path, post(body))
      if (result.ok && done) toast(done)
      await state.load()
      if (!result.ok) error.value = result.error.message
      busy.value = false
      return result.ok
    },
    // #endregion

    // #region Sources

    /** The source with `id`, once the catalog is read. */
    findSource(id: string): CatalogLinkSource | null {
      return catalog.value?.sources.find((source) => source.id === id) ?? null
    },

    /** Opens the source editor on `id`, or on a new source when it is `null`. */
    openSource(id: string | null): void {
      sourceEditor.value = {
        id,
        value: sourceDraft(id === null ? null : state.findSource(id)),
        errors: {},
        saving: false,
      }
    },

    editSource(value: CatalogSourceDraft): void {
      sourceEditor.value = { ...sourceEditor.value, value }
    },

    sourceUnsaved(): boolean {
      const { id, value, saving } = sourceEditor.value
      if (saving) return false
      const saved = sourceDraft(id === null ? null : state.findSource(id))
      return value.name !== saved.name || value.slug !== saved.slug || value.tone !== saved.tone
    },

    /** Adds or saves the source. Answers whether it went through. */
    async saveSource(): Promise<boolean> {
      const open = sourceEditor.value
      if (open.saving) return false
      const body = { name: open.value.name, slug: open.value.slug, tone: open.value.tone }
      try {
        parseCatalogSourceFields(body)
      } catch (refusal) {
        if (!(refusal instanceof CatalogError)) throw refusal
        sourceEditor.value = {
          ...open,
          errors: { [refusal.field ?? `form`]: parseRefusal(refusal) },
        }
        return false
      }
      const source = open.id === null ? null : state.findSource(open.id)
      // A retry after a lost answer sends the same id, so the API answers the source it made.
      const id = source?.id ?? open.createId ?? newId()
      sourceEditor.value = { ...open, createId: source ? undefined : id, errors: {}, saving: true }
      const result = source
        ? await request(`${API}/sources/${id}`, post({ ...body, version: source.version }))
        : await request(`${API}/sources`, post({ id, ...body }))
      if (!result.ok) {
        sourceEditor.value = { ...sourceEditor.value, saving: false, errors: refusalErrors(result) }
        return false
      }
      await state.load()
      state.openSource(id)
      toast(
        adminText().t(source ? `AdminCatalog.doneSourceSaved` : `AdminCatalog.doneSourceAdded`),
      )
      return true
    },

    /** Moves the source one place up or down. */
    async moveSource(id: string, by: -1 | 1): Promise<void> {
      const list = catalog.value?.sources
      const from = list?.findIndex((source) => source.id === id) ?? -1
      if (!list || from < 0 || busy.value) return
      const to = from + by
      if (to < 0 || to >= list.length) return
      const ids = list.map((source) => source.id)
      ;[ids[from], ids[to]] = [ids[to], ids[from]]
      await state.write(`${API}/sources/order`, { ids })
    },

    deleteSource(source: CatalogLinkSource): Promise<boolean> {
      return state.write(
        `${API}/sources/${source.id}/delete`,
        { version: source.version },
        adminText().t(`AdminCatalog.doneSourceDeleted`),
      )
    },
    // #endregion
  }
  return state
}

export type CatalogState = ReturnType<typeof createCatalogState>
