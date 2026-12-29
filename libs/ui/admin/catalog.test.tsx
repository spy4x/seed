/**
 * The catalog's admin pages, driven in a browser DOM (happy-dom): the list and its empty
 * states, the categories' menus and editor, the tracking link sources' menus and editor,
 * and the item editor's language tabs, address, stock grid, sizes, publishing, photos and share
 * links, with where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { useState } from "preact/hooks"
import { act } from "preact/test-utils"
import type {
  AdminCatalogResponse,
  CatalogCategory,
  CatalogItem,
  CatalogItemRow,
  CatalogLinkSource,
} from "@domain/catalog"
import type { WebsiteItemStatsResponse } from "@domain/identity"
import {
  ADMIN_CATALOG_NO_FILTER,
  ADMIN_CATALOG_SEARCH_MAX_LENGTH,
  AdminCatalogCategoriesScreen,
  type AdminCatalogCategoriesScreenProps,
  AdminCatalogCategoryEditorScreen,
  type AdminCatalogFilter,
  AdminCatalogScreen,
  catalogSettingsLine,
  filterCatalogItems,
} from "./catalog.tsx"
import { AdminCatalogItemScreen } from "./catalog-item.tsx"
import {
  type AdminCatalogItemScreenProps,
  type CatalogItemDraft,
  catalogItemDraft,
  catalogItemFields,
  type CatalogShareLinksState,
} from "./catalog-item-draft.ts"
import {
  AdminCatalogSourceEditorScreen,
  AdminCatalogSourcesScreen,
  type AdminCatalogSourcesScreenProps,
  TRACKING_OFF_NOTICE,
} from "./catalog-sources.tsx"
import { ADMIN_ENGLISH, ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"
import { I18nContext } from "@spy4x/preact-ui/i18n"

const window = new Window({ url: "http://admin.localhost/catalog" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  location: globalThis.location,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    // The links' own-origin check reads it, so a link's click goes through `navigate`.
    location: window.location,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
})

async function mount(node: VNode): Promise<HTMLElement> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(node, root!))
  return root
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

async function clickOn(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

/** The button whose text starts with `text`; inside the open dialog if any. */
function button(text: string): HTMLButtonElement {
  const scope = document.querySelector("dialog[open]") ?? document
  const found = [...scope.querySelectorAll("button")]
    .find((candidate) => candidate.textContent?.trim().startsWith(text))
  if (!found) throw new Error(`no button "${text}"`)
  return found as unknown as HTMLButtonElement
}

async function type(field: HTMLInputElement, value: string): Promise<void> {
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

/** The text of what `field`'s `aria-describedby` names: its hint, and its error if any. */
function description(field: Element): string {
  return (field.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "").join(" ")
}

/**
 * Types a Russian name, then an Arabic one, into `name`: the address `slug` spells the first in
 * Latin, and stays empty for the second, unrefused, with its hint `hint` as its description.
 */
async function expectLatinAddress(
  name: HTMLInputElement,
  slug: () => HTMLInputElement,
  hint: string,
): Promise<void> {
  await type(name, "Футболка")
  expect(slug().value).toBe("futbolka")
  await type(name, "قميص قطني")
  expect(slug().value).toBe("")
  expect(slug().getAttribute("aria-invalid")).not.toBe("true")
  expect(description(slug())).toBe(ADMIN_ENGLISH.t(hint))
}

/** Lets effects that wait a task run. */
async function settle(): Promise<void> {
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
}

const NOW = "2026-10-28T10:00:00.000Z"
const TOPS = "0195f0b4-3c1e-7a00-8000-0000000000c1"
const ITEM = "0195f0b4-3c1e-7a00-8000-0000000000a1"
const RED = "0195f0b4-3c1e-7a00-8000-0000000000b1"
const SMALL = "0195f0b4-3c1e-7a00-8000-0000000000b2"
const PHOTOS = ["0195f0b4-3c1e-7a00-8000-0000000000d1", "0195f0b4-3c1e-7a00-8000-0000000000d2"]
const SETTINGS = { currency: "VND", languages: ["vi", "en"] }

function categoryOf(overrides: Partial<CatalogCategory> = {}): CatalogCategory {
  return {
    id: TOPS,
    slug: "ao",
    name: { vi: "Áo", en: "Tops" },
    position: 0,
    itemCount: 1,
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    ...overrides,
  }
}

const ROW: CatalogItemRow = {
  id: ITEM,
  slug: "ao-thun",
  name: { vi: "Áo thun" },
  categoryId: TOPS,
  price: 250_000,
  status: "published",
  stock: "sold-out",
  coverId: null,
  photoCount: 2,
  publishedAt: NOW,
  updatedAt: NOW,
}

/** The list screen over its own filter. */
/** The list screen holding its own filter, as the app's state does; `calls` gets each new one. */
function ListScreen(
  { catalog, calls = [] }: { catalog: AdminCatalogResponse; calls?: AdminCatalogFilter[] },
) {
  const [filter, setFilter] = useState<AdminCatalogFilter>(ADMIN_CATALOG_NO_FILTER)
  return (
    <AdminCatalogScreen
      catalog={catalog}
      error={null}
      onRetry={() => {}}
      filter={filter}
      onFilter={(next) => {
        calls.push(next)
        setFilter(next)
      }}
    />
  )
}

/** The filter bar's search field. */
const SEARCH = "[data-e2e=filter-search]"

/** The open menu's item whose label is `label`, before its count. */
function menuItem(label: string): HTMLElement {
  const item = [...document.querySelectorAll<HTMLElement>("[role=menuitemradio]")]
    .find((candidate) => candidate.textContent?.trim().startsWith(label))
  if (!item) throw new Error(`the open menu has no ${label}`)
  return item
}

/** The addresses of the {@link ROWS} the list shows, found by their links' item ids. */
function slugs(): string[] {
  return [...document.querySelectorAll("[data-e2e=catalog-edit]")].map((link) => {
    const id = link.getAttribute("href")?.split("/").at(-1)
    return ROWS.find((row) => row.id === id)?.slug ?? `unknown ${id}`
  })
}

/** Three items: a sold-out tee on the website, a draft hat with no category, a hidden jacket. */
const ROWS: CatalogItemRow[] = [
  ROW,
  {
    ...ROW,
    id: RED,
    slug: "mu-len",
    name: { vi: "Mũ len", en: "Wool hat" },
    categoryId: null,
    status: "draft",
    stock: "in-stock",
  },
  {
    ...ROW,
    id: SMALL,
    slug: "jacket",
    name: { vi: "Áo khoác" },
    status: "hidden",
    stock: "some-sold-out",
  },
]

describe("the catalog list", () => {
  const catalog = (patch: Partial<AdminCatalogResponse> = {}): AdminCatalogResponse => ({
    settings: SETTINGS,
    categories: [categoryOf()],
    items: [ROW],
    sources: [],
    tracking: true,
    posts: false,
    ...patch,
  })

  it("names each item's category, price, photos and stock, and its status", async () => {
    await mount(<ListScreen catalog={catalog()} />)
    const row = find("[data-e2e=catalog-row]")
    expect(row.textContent).toContain("Áo thun")
    expect(row.textContent).toContain("Áo · ₫250,000 · 2 photos · Sold out")
    expect(row.textContent).toContain("On the website")
  })

  it("sends a new catalog to its categories first", async () => {
    await mount(
      <ListScreen catalog={catalog({ categories: [], items: [] })} />,
    )
    expect(document.body.textContent).toContain("Start with a category")
    expect(find("a[href='/catalog/categories/new']").textContent).toBe("Add category")
  })

  it("filters by status, sold-out sizes and a search that ignores accents, case and word order", () => {
    const all = catalog({ items: ROWS })
    const ids = (filter: Partial<AdminCatalogFilter>) =>
      filterCatalogItems(all, { ...ADMIN_CATALOG_NO_FILTER, ...filter }).items.map((one) =>
        one.slug
      )

    expect(filterCatalogItems(all, ADMIN_CATALOG_NO_FILTER).counts).toEqual({
      draft: 1,
      published: 1,
      hidden: 1,
      soldOut: 2,
    })
    expect(ids({ query: "AO" })).toEqual(["ao-thun", "jacket"])
    expect(ids({ query: "thun ao" })).toEqual(["ao-thun"])
    expect(ids({ query: "khoac" })).toEqual(["jacket"])
    expect(ids({ query: "wool" })).toEqual(["mu-len"])
    expect(ids({ query: "tops" })).toEqual(["ao-thun", "jacket"])
    expect(ids({ query: "mu-len" })).toEqual(["mu-len"])
    expect(ids({ status: "draft" })).toEqual(["mu-len"])
    expect(ids({ soldOut: true })).toEqual(["ao-thun", "jacket"])
    // Each status and the sold-out toggle count what they would show beside the other filters.
    expect(filterCatalogItems(all, { ...ADMIN_CATALOG_NO_FILTER, soldOut: true }).counts.draft)
      .toBe(0)
    expect(filterCatalogItems(all, { ...ADMIN_CATALOG_NO_FILTER, status: "hidden" }).counts.soldOut)
      .toBe(1)
  })

  it("takes a search no longer than the list's limit", async () => {
    await mount(<ListScreen catalog={catalog()} />)
    expect(find(SEARCH).getAttribute("maxlength")).toBe(String(ADMIN_CATALOG_SEARCH_MAX_LENGTH))
  })

  it("counts each status in its menu and the sold-out sizes on their toggle", async () => {
    await mount(<ListScreen catalog={catalog({ items: ROWS })} />)
    await clickOn(find("[data-e2e=filter-status]"))
    expect(menuItem("On the website").textContent).toBe("On the website1")
    expect(menuItem("Draft").textContent).toBe("Draft1")
    expect(find("[aria-pressed]").textContent).toBe("Sold-out sizes 2")
    expect(find("[data-e2e=catalog-count]").textContent).toBe("3 items")
  })

  it("filters as the status menu, the sold-out toggle and each keystroke change", async () => {
    const calls: AdminCatalogFilter[] = []
    await mount(<ListScreen catalog={catalog({ items: ROWS })} calls={calls} />)
    await clickOn(find("[data-e2e=filter-status]"))
    await clickOn(menuItem("Draft"))
    expect(calls.at(-1)).toEqual({ ...ADMIN_CATALOG_NO_FILTER, status: "draft" })
    expect(slugs()).toEqual(["mu-len"])
    // No draft is sold out, so the toggle is hidden.
    expect(document.querySelector("[aria-pressed]")).toBeNull()
    await clickOn(find("[aria-label='Remove the Draft filter']"))

    await clickOn(find("[aria-pressed]"))
    expect(calls.at(-1)).toEqual({ ...ADMIN_CATALOG_NO_FILTER, soldOut: true })
    await clickOn(find("[data-e2e=filter-status]"))
    await clickOn(menuItem("Draft"))
    expect(calls.at(-1)).toEqual({ ...ADMIN_CATALOG_NO_FILTER, status: "draft", soldOut: true })
    expect(slugs()).toEqual([])

    await clickOn(find("[aria-label='Remove the Draft filter']"))
    await type(find(SEARCH), "khoac")
    // No pause: the catalog is filtered in the browser, so every keystroke filters at once.
    expect(calls.at(-1)).toEqual({ ...ADMIN_CATALOG_NO_FILTER, soldOut: true, query: "khoac" })
    expect(slugs()).toEqual(["jacket"])
  })

  it("clears the filters but keeps the search, and offers Clear only while one is set", async () => {
    const calls: AdminCatalogFilter[] = []
    await mount(<ListScreen catalog={catalog({ items: ROWS })} calls={calls} />)
    expect(document.querySelector("[data-e2e=filter-clear]")).toBeNull()
    await type(find(SEARCH), "ao")
    await clickOn(find("[aria-pressed]"))
    await clickOn(find("[data-e2e=filter-clear]"))

    expect(calls.at(-1)).toEqual({ ...ADMIN_CATALOG_NO_FILTER, query: "ao" })
    expect(slugs()).toEqual(["ao-thun", "jacket"])
  })

  it("starts the status menu with Any status, which drops the filter as its chip's remove does", async () => {
    const calls: AdminCatalogFilter[] = []
    await mount(<ListScreen catalog={catalog({ items: ROWS })} calls={calls} />)
    await clickOn(find("[data-e2e=filter-status]"))
    await clickOn(menuItem("Draft"))
    await clickOn(find("[data-e2e=filter-status]"))
    await clickOn(menuItem("Any status"))
    expect(calls.at(-1)).toEqual(ADMIN_CATALOG_NO_FILTER)
    expect(slugs()).toHaveLength(3)
  })

  it("offers to clear the filters that match nothing, keeping the search, under an h2", async () => {
    const calls: AdminCatalogFilter[] = []
    await mount(<ListScreen catalog={catalog({ items: ROWS })} calls={calls} />)
    await type(find(SEARCH), "x")
    await clickOn(find("[data-e2e=filter-status]"))
    await clickOn(menuItem("Draft"))
    expect(find("[data-e2e=catalog-count]").textContent).toBe("0 items")
    expect(find("[data-e2e=catalog-nothing] h2").textContent).toBe("Nothing matches")
    await clickOn(find("[data-e2e=catalog-clear]"))
    expect(calls.at(-1)).toEqual({ ...ADMIN_CATALOG_NO_FILTER, query: "x", status: null })
    expect(find<HTMLInputElement>(SEARCH).value).toBe("x")
  })

  it("offers no Clear button in the empty state when only the search is set", async () => {
    await mount(<ListScreen catalog={catalog({ items: ROWS })} />)
    await type(find(SEARCH), "nothing like this")
    expect(find("[data-e2e=catalog-nothing]").textContent).toContain("Nothing matches")
    expect(document.querySelector("[data-e2e=catalog-clear]")).toBeNull()
  })

  it("hides the sold-out toggle when no item is sold out and it is off", async () => {
    const instock = ROWS.map((row) => ({ ...row, stock: "in-stock" as const }))
    await mount(<ListScreen catalog={catalog({ items: instock })} />)
    expect(document.querySelector("[aria-pressed]")).toBeNull()
  })

  it("keeps the sold-out toggle, pressed, when it is on and no item is sold out", async () => {
    const instock = ROWS.map((row) => ({ ...row, stock: "in-stock" as const }))
    await mount(
      <AdminCatalogScreen
        catalog={catalog({ items: instock })}
        error={null}
        onRetry={() => {}}
        filter={{ ...ADMIN_CATALOG_NO_FILTER, soldOut: true }}
        onFilter={() => {}}
      />,
    )
    expect(find("[aria-pressed]").getAttribute("aria-pressed")).toBe("true")
  })

  it("says the catalog's currency and languages in words", () => {
    expect(catalogSettingsLine(ADMIN_ENGLISH, SETTINGS)).toBe(
      "Prices in VND · Texts in Tiếng Việt and English",
    )
  })
})

describe("the categories list", () => {
  function props(calls: unknown[][]): AdminCatalogCategoriesScreenProps {
    return {
      categories: [
        categoryOf(),
        categoryOf({ id: ITEM, slug: "mu", name: { vi: "Mũ" }, itemCount: 0 }),
      ],
      languages: SETTINGS.languages,
      error: null,
      busy: false,
      onRetry: () => {},
      onMove: (id, by) => calls.push(["move", id, by]),
      onDelete: (category) => calls.push(["delete", category.id]),
    }
  }
  const row = (index: number) => document.querySelectorAll("[data-e2e=catalog-category-row]")[index]

  it("offers no deletion of a category that holds items", async () => {
    await mount(<AdminCatalogCategoriesScreen {...props([])} />)
    await clickOn(row(0).querySelector("[data-e2e=catalog-category-menu]")!)
    const remove = row(0).querySelector<HTMLButtonElement>("[data-e2e=catalog-category-delete]")!
    expect(remove.textContent).toBe("Move its items out to delete it")
    expect(remove.getAttribute("aria-disabled") ?? String(remove.disabled)).toBe("true")
  })

  it("deletes an empty category only after the dialog that names it is confirmed", async () => {
    const calls: unknown[][] = []
    await mount(<AdminCatalogCategoriesScreen {...props(calls)} />)
    await clickOn(row(1).querySelector("[data-e2e=catalog-category-menu]")!)
    await clickOn(row(1).querySelector("[data-e2e=catalog-category-delete]")!)
    expect(document.body.textContent).toContain(`Delete "Mũ"?`)
    expect(calls).toEqual([])
    await clickOn(button("Delete category"))
    expect(calls).toEqual([["delete", ITEM]])
  })
})

describe("the category editor", () => {
  it("fills the address from the default name until it is typed, and focuses a refused field", async () => {
    function Harness({ errors }: { errors: Record<string, string> }) {
      const [value, setValue] = useState({ name: {}, slug: "", slugEdited: false })
      return (
        <AdminCatalogCategoryEditorScreen
          category={null}
          languages={SETTINGS.languages}
          loading={false}
          notFound={false}
          value={value}
          onChange={setValue}
          errors={errors}
          saving={false}
          onSave={() => {}}
        />
      )
    }
    await mount(<Harness errors={{}} />)
    const [vi, en] = [
      ...document.querySelectorAll<HTMLInputElement>("[data-e2e=catalog-category-name]"),
    ]
    await type(vi, "Áo khoác")
    await type(en, "Jackets")
    expect(find<HTMLInputElement>("[data-e2e=catalog-category-slug]").value).toBe("ao-khoac")
    await mount(<Harness errors={{ "name:en": "Keep it shorter." }} />)
    expect(document.activeElement).toBe(en)
  })

  it("spells a Cyrillic name's address in Latin, and leaves an Arabic one's empty with its hint", async () => {
    function Harness() {
      const [value, setValue] = useState({ name: {}, slug: "", slugEdited: false })
      return (
        <AdminCatalogCategoryEditorScreen
          category={null}
          languages={SETTINGS.languages}
          loading={false}
          notFound={false}
          value={value}
          onChange={setValue}
          errors={{}}
          saving={false}
          onSave={() => {}}
        />
      )
    }
    await mount(<Harness />)
    await expectLatinAddress(
      find<HTMLInputElement>("[data-e2e=catalog-category-name]"),
      () => find<HTMLInputElement>("[data-e2e=catalog-category-slug]"),
      `AdminCatalogCategory.slugHint`,
    )
  })
})

const ITEM_SAVED: CatalogItem = {
  id: ITEM,
  slug: "ao-thun",
  categoryId: TOPS,
  name: { vi: "Áo thun", en: "T-shirt" },
  description: {},
  material: {},
  fit: {},
  care: {},
  price: 250_000,
  colours: [{ id: RED, name: { vi: "Đỏ" }, swatch: "#aa0000" }],
  sizes: [{ id: SMALL, label: "S", heightCm: null, weightKg: null }],
  soldOut: [],
  status: "draft",
  publishedAt: null,
  photos: PHOTOS.map((id) => ({ id, colourId: null, alt: {}, state: "ready" as const })),
  createdAt: NOW,
  updatedAt: NOW,
  version: 3,
}

/** The item editor over its own state, recording every call but `onChange`. */
function ItemEditor(
  { calls, item = null, errors = {}, draft, reorder = false, shareLinks }: {
    calls: unknown[][]
    item?: CatalogItem | null
    errors?: Record<string, string>
    draft?: (value: CatalogItemDraft) => void
    /** Moves the photos as the app does, instead of only recording the move. */
    reorder?: boolean
    shareLinks?: CatalogShareLinksState
  },
) {
  const [value, setValue] = useState(catalogItemDraft(item))
  const [current, setCurrent] = useState(item)
  const [busy, setBusy] = useState(false)
  const props: AdminCatalogItemScreenProps = {
    item: reorder ? current : item,
    settings: SETTINGS,
    categories: [categoryOf()],
    loading: false,
    notFound: false,
    value,
    onChange: (next) => {
      draft?.(next)
      setValue(next)
    },
    errors,
    saving: false,
    onSave: () => calls.push(["save"]),
    onPublish: () => calls.push(["publish"]),
    onHide: () => calls.push(["hide"]),
    onDelete: () => calls.push(["delete"]),
    photos: { uploading: 0, busy, error: null },
    onUpload: (files) => calls.push(["upload", files.length]),
    onPhotoMove: (from, to) => {
      calls.push(["move", from, to])
      if (!reorder || !current) return
      // As the app does: busy while the API answers, then the new order. A browser drops focus
      // from a node it moves, so the moved row loses it here too.
      setBusy(true)
      setTimeout(() => {
        ;(document.activeElement as HTMLElement | null)?.blur()
        const photos = [...current.photos]
        photos.splice(to, 0, ...photos.splice(from, 1))
        setCurrent({ ...current, photos })
        setBusy(false)
      })
    },
    onPhotoSave: (id, change) => calls.push(["photo", id, change]),
    onPhotoRemove: (id) => calls.push(["remove", id]),
    shareLinks,
    navigate: (to: string) => calls.push(["navigate", to]),
  }
  return <AdminCatalogItemScreen {...props} />
}

const ZALO = "0195f0b4-3c1e-7a00-8000-0000000000e1"
const FRIENDS = "0195f0b4-3c1e-7a00-8000-0000000000e2"

function sourceOf(overrides: Partial<CatalogLinkSource> = {}): CatalogLinkSource {
  return {
    id: ZALO,
    name: "Zalo group A",
    slug: "zalo-a",
    tone: "",
    position: 0,
    linkCount: 3,
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    ...overrides,
  }
}

describe("the link sources list", () => {
  function props(calls: unknown[][], patch: Partial<AdminCatalogSourcesScreenProps> = {}) {
    return {
      sources: [
        sourceOf(),
        sourceOf({ id: FRIENDS, name: "Friends", slug: "friends", position: 1, linkCount: 0 }),
      ],
      tracking: true,
      error: null,
      busy: false,
      onRetry: () => {},
      onMove: (id: string, by: -1 | 1) => calls.push(["move", id, by]),
      onDelete: (source: CatalogLinkSource) => calls.push(["delete", source.id]),
      ...patch,
    }
  }
  const row = (index: number) => document.querySelectorAll("[data-e2e=catalog-source-row]")[index]

  it("names each source's utm_source and how many links it has", async () => {
    await mount(<AdminCatalogSourcesScreen {...props([])} />)
    expect(row(0).textContent).toContain("Zalo group A")
    expect(row(0).textContent).toContain("utm_source=zalo-a · 3 links")
    expect(row(1).textContent).toContain("utm_source=friends · 0 links")
    expect(document.body.textContent).not.toContain(ADMIN_ENGLISH.t(TRACKING_OFF_NOTICE))
  })

  it("deletes a source only after the dialog says its shared links stop working", async () => {
    const calls: unknown[][] = []
    await mount(<AdminCatalogSourcesScreen {...props(calls)} />)
    await clickOn(row(0).querySelector("[data-e2e=catalog-source-menu]")!)
    await clickOn(row(0).querySelector("[data-e2e=catalog-source-delete]")!)
    expect(find("dialog[open]").textContent).toContain(`Delete "Zalo group A"?`)
    expect(find("dialog[open]").textContent).toContain("Its 3 links stop working")
    expect(calls).toEqual([])
    await clickOn(button("Delete source"))
    expect(calls).toEqual([["delete", ZALO]])
  })

  it("moves a source down from its menu", async () => {
    const calls: unknown[][] = []
    await mount(<AdminCatalogSourcesScreen {...props(calls)} />)
    await clickOn(row(0).querySelector("[data-e2e=catalog-source-menu]")!)
    expect(row(0).querySelector("[data-e2e=catalog-source-up]")).toBeNull()
    await clickOn(row(0).querySelector("[data-e2e=catalog-source-down]")!)
    expect(calls).toEqual([["move", ZALO, 1]])
  })

  it("says what to set while items get no links, and offers a first source", async () => {
    await mount(<AdminCatalogSourcesScreen {...props([], { tracking: false, sources: [] })} />)
    expect(find("[data-e2e=catalog-sources-tracking-off]").textContent).toBe(
      ADMIN_ENGLISH.t(TRACKING_OFF_NOTICE),
    )
    expect(document.body.textContent).toContain("No sources yet")
  })
})

describe("the link source editor", () => {
  it("fills the source tag from the name until it is typed, and focuses a refused field", async () => {
    function Harness({ errors }: { errors: Record<string, string> }) {
      const [value, setValue] = useState({ name: "", slug: "", slugEdited: false, tone: "" })
      return (
        <AdminCatalogSourceEditorScreen
          source={null}
          loading={false}
          notFound={false}
          value={value}
          onChange={setValue}
          errors={errors}
          saving={false}
          onSave={() => {}}
        />
      )
    }
    await mount(<Harness errors={{}} />)
    const name = find<HTMLInputElement>("[data-e2e=catalog-source-name]")
    const slug = find<HTMLInputElement>("[data-e2e=catalog-source-slug]")
    await type(name, "Nhóm Zalo A")
    expect(slug.value).toBe("nhom-zalo-a")
    await type(slug, "zalo-a")
    await type(name, "Zalo group A")
    expect(slug.value).toBe("zalo-a")
    await mount(<Harness errors={{ slug: "Another source has this utm_source. Pick another." }} />)
    expect(document.activeElement === slug).toBe(true)
  })

  it("spells a Cyrillic name's tag in Latin, and leaves an Arabic one's empty with its hint", async () => {
    function Harness() {
      const [value, setValue] = useState({ name: "", slug: "", slugEdited: false, tone: "" })
      return (
        <AdminCatalogSourceEditorScreen
          source={null}
          loading={false}
          notFound={false}
          value={value}
          onChange={setValue}
          errors={{}}
          saving={false}
          onSave={() => {}}
        />
      )
    }
    await mount(<Harness />)
    await expectLatinAddress(
      find<HTMLInputElement>("[data-e2e=catalog-source-name]"),
      () => find<HTMLInputElement>("[data-e2e=catalog-source-slug]"),
      `AdminCatalogSource.slugHint`,
    )
  })

  it("shows the stored tone, reports a change, shows its error and focuses it when refused", async () => {
    function Harness({ errors }: { errors: Record<string, string> }) {
      const [value, setValue] = useState({
        name: "Zalo group A",
        slug: "zalo-a",
        slugEdited: true,
        tone: "Casual, emoji ok",
      })
      return (
        <AdminCatalogSourceEditorScreen
          source={sourceOf()}
          loading={false}
          notFound={false}
          value={value}
          onChange={setValue}
          errors={errors}
          saving={false}
          onSave={() => {}}
        />
      )
    }
    await mount(<Harness errors={{}} />)
    const tone = find<HTMLTextAreaElement>("[data-e2e=catalog-source-tone]")
    expect(tone.dir).toBe("auto")
    expect(tone.tagName).toBe("TEXTAREA")
    expect(tone.value).toBe("Casual, emoji ok")
    expect(tone.maxLength).toBe(1000)
    expect(tone.required).toBe(false)
    expect(description(tone)).toBe(ADMIN_ENGLISH.t(`AdminCatalogSource.toneHint`))
    await type(tone as unknown as HTMLInputElement, "Formal")
    expect(tone.value).toBe("Formal")
    await mount(<Harness errors={{ tone: "Keep the tone note to 1000 characters." }} />)
    expect(description(find("[data-e2e=catalog-source-tone]"))).toContain(
      "Keep the tone note to 1000 characters.",
    )
    expect(document.activeElement === find("[data-e2e=catalog-source-tone]")).toBe(true)
  })

  it("says a used source's links keep their addresses, in the right number", async () => {
    const editor = (linkCount: number) => (
      <AdminCatalogSourceEditorScreen
        source={sourceOf({ linkCount })}
        loading={false}
        notFound={false}
        value={{ name: "Zalo group A", slug: "zalo-a", slugEdited: true, tone: "" }}
        onChange={() => {}}
        errors={{}}
        saving={false}
        onSave={() => {}}
      />
    )
    const note = () => document.querySelector("[data-e2e=catalog-source-links-note]")
    await mount(editor(1))
    expect(note()?.textContent).toContain("Its link stays the same")
    await mount(editor(3))
    expect(note()?.textContent).toContain("Its 3 links stay the same")
    await mount(editor(0))
    expect(note() === null).toBe(true)
  })
})

describe("the item editor's share links", () => {
  const LINK = "https://shop.example/s/AbCdEfGh_-1"
  const share = (calls: unknown[][], patch: Partial<CatalogShareLinksState> = {}) => ({
    sources: [sourceOf(), sourceOf({ id: FRIENDS, name: "Friends", slug: "friends" })],
    links: { [ZALO]: LINK },
    copying: null,
    onCopy: (sourceId: string) => calls.push(["copy", sourceId]),
    posts: false,
    writing: null,
    postReady: null,
    texts: {},
    onWrite: (sourceId: string) => calls.push(["write", sourceId]),
    onCopyText: (sourceId: string) => calls.push(["copy text", sourceId]),
    ...patch,
  })
  const write = (row: Element) =>
    row.querySelector<HTMLButtonElement>("[data-e2e=catalog-item-link-write]")
  const rows = () => [...document.querySelectorAll("[data-e2e=catalog-item-link]")]

  it("copies a source's link with its own named button, and shows a link once made", async () => {
    const calls: unknown[][] = []
    await mount(<ItemEditor calls={calls} item={ITEM_SAVED} shareLinks={share(calls)} />)
    const [zalo, friends] = rows()
    expect(zalo.querySelector("[data-e2e=catalog-item-link-url]")!.textContent).toBe(LINK)
    expect(friends.querySelector("[data-e2e=catalog-item-link-url]")!.textContent)
      .toBe("No link yet")
    const copy = friends.querySelector<HTMLButtonElement>("[data-e2e=catalog-item-link-copy]")!
    expect(copy.getAttribute("aria-label")).toBe("Copy link for Friends")
    expect(copy.type).toBe("button")
    await clickOn(copy)
    expect(calls).toEqual([["copy", FRIENDS]])
  })

  it("lets the other buttons wait while one link is being made", async () => {
    const calls: unknown[][] = []
    await mount(
      <ItemEditor calls={calls} item={ITEM_SAVED} shareLinks={share(calls, { copying: ZALO })} />,
    )
    const friends = rows()[1].querySelector<HTMLButtonElement>("[data-e2e=catalog-item-link-copy]")!
    expect(friends.disabled).toBe(true)
    expect(document.body.textContent).toContain(
      "The links work once the item is on the website.",
    )
  })

  it("offers a named Write a post button beside Copy link only while posts are on", async () => {
    const calls: unknown[][] = []
    await mount(<ItemEditor calls={calls} item={ITEM_SAVED} shareLinks={share(calls)} />)
    expect(write(rows()[0]) === null).toBe(true)
    expect(document.querySelector("[data-e2e=catalog-item-post]") === null).toBe(true)
    await mount(
      <ItemEditor calls={calls} item={ITEM_SAVED} shareLinks={share(calls, { posts: true })} />,
    )
    const button = write(rows()[1])!
    expect(button.getAttribute("aria-label")).toBe("Write a post for Friends")
    expect(button.type).toBe("button")
    expect(button.textContent).toBe("Write a post")
    await clickOn(button)
    expect(calls).toEqual([["write", FRIENDS]])
  })

  it("shows Writing… on the one source being written and holds the other Write buttons", async () => {
    const calls: unknown[][] = []
    await mount(
      <ItemEditor
        calls={calls}
        item={ITEM_SAVED}
        shareLinks={share(calls, { posts: true, writing: ZALO })}
      />,
    )
    const [zalo, friends] = rows()
    expect(write(zalo)!.textContent).toContain("Writing…")
    expect(write(friends)!.disabled).toBe(true)
    // Copying a link is independent of writing.
    expect(zalo.querySelector<HTMLButtonElement>("[data-e2e=catalog-item-link-copy]")!.disabled)
      .toBe(false)
  })

  it("announces writing and success in place, but never a failed rewrite (#2609)", async () => {
    const calls: unknown[][] = []
    const show = (patch: Partial<CatalogShareLinksState>) =>
      mount(
        <ItemEditor
          calls={calls}
          item={ITEM_SAVED}
          shareLinks={share(calls, { posts: true, ...patch })}
        />,
      )
    await show({})
    const status = find("[data-e2e=catalog-item-links] [role=status]")
    expect(status.getAttribute("aria-live")).toBe("polite")
    expect(status.getAttribute("aria-atomic")).toBe("true")
    expect(status.textContent).toBe("")
    const button = write(rows()[0])!
    button.focus()
    await show({ writing: ZALO })
    expect(status.textContent).toBe("Writing a post for Zalo group A…")
    await clickOn(button)
    expect(calls).toEqual([])
    const texts = { [ZALO]: "First" }
    await show({ texts, postReady: ZALO })
    expect(status.textContent).toBe("Post for Zalo group A is ready.")
    expect(status.classList.contains("sr-only")).toBe(false)
    expect(document.activeElement).toBe(button)
    await show({ texts, writing: ZALO })
    expect(status.textContent).toBe("Writing a post for Zalo group A…")
    await show({ texts })
    expect(status.textContent).toBe("")
    expect(find<HTMLTextAreaElement>("[data-e2e=catalog-item-post]").value).toBe("First")
    await show({ texts: { ...texts, [FRIENDS]: "Second" }, postReady: FRIENDS })
    expect(status.textContent).toBe("")
    expect(rows()[1].querySelector("[role=status]")!.textContent).toBe("Post for Friends is ready.")
  })

  it("shows a written text in a labelled read-only block with a Copy text button", async () => {
    const calls: unknown[][] = []
    await mount(
      <ItemEditor
        calls={calls}
        item={ITEM_SAVED}
        shareLinks={share(calls, { posts: true, texts: { [FRIENDS]: "Áo mới về!\nGiá 100k" } })}
      />,
    )
    const [zalo, friends] = rows()
    expect(zalo.querySelector("[data-e2e=catalog-item-post]") === null).toBe(true)
    const text = friends.querySelector<HTMLTextAreaElement>("[data-e2e=catalog-item-post]")!
    expect(text.value).toBe("Áo mới về!\nGiá 100k")
    expect(text.readOnly).toBe(true)
    expect(text.dir).toBe("auto")
    expect(text.getAttribute("aria-label")).toBe("Post for Friends")
    expect(text.rows).toBeGreaterThan(6)
    expect(write(friends)!.textContent).toBe("Write again")
    expect(write(friends)!.getAttribute("aria-label")).toBe("Write again for Friends")
    expect(write(zalo)!.textContent).toBe("Write a post")
    const copy = friends.querySelector("[data-e2e=catalog-item-post-copy]")!
    expect(copy.getAttribute("aria-label")).toBe("Copy text for Friends")
    await clickOn(copy)
    expect(calls).toEqual([["copy text", FRIENDS]])
  })

  it("hides a text it has when posts are off", async () => {
    const calls: unknown[][] = []
    await mount(
      <ItemEditor
        calls={calls}
        item={ITEM_SAVED}
        shareLinks={share(calls, { texts: { [FRIENDS]: "Hello" }, postReady: FRIENDS })}
      />,
    )
    expect(document.querySelector("[data-e2e=catalog-item-post]") === null).toBe(true)
    expect(document.querySelector("[data-e2e=catalog-item-links] [role=status]")).toBeNull()
  })

  it("shows the last 30 days per link and in the header, with a way to Stats", async () => {
    const calls: unknown[][] = []
    const stats: WebsiteItemStatsResponse = {
      state: "ready",
      views: 120,
      orderClicks: 1,
      // Friends has no row: a source Umami has no numbers for reads "No visits yet".
      sources: [{ slug: "zalo-a", visits: 34, orderClicks: 3 }],
    }
    await mount(<ItemEditor calls={calls} item={ITEM_SAVED} shareLinks={share(calls, { stats })} />)
    expect(find("[data-e2e=catalog-item-stats]").textContent)
      .toBe("Last 30 days: 120 views · 1 order click")
    expect(find("[data-e2e=catalog-item-stats]").getAttribute("role")).toBe("status")
    const [zalo, friends] = rows()
    expect(zalo.querySelector("[data-e2e=catalog-item-link-stats]")!.textContent)
      .toBe("34 visits · 3 order clicks")
    expect(friends.querySelector("[data-e2e=catalog-item-link-stats]")!.textContent)
      .toBe("No visits yet")
    const seeStats = find("[data-e2e=catalog-item-see-stats]")
    expect(seeStats.getAttribute("href")).toBe("/stats")
    await clickOn(seeStats)
    expect(calls).toContainEqual(["navigate", "/stats"])
  })

  it("keeps every link and Copy usable while the numbers load, are off or unavailable", async () => {
    const states: [WebsiteItemStatsResponse | "loading", string][] = [
      ["loading", "Loading this item's stats…"],
      [{ state: "off", missing: ["UMAMI_API_URL"] }, "Turn on stats to see visits per link."],
      [{ state: "failed" }, "Numbers unavailable right now."],
    ]
    for (const [stats, line] of states) {
      const calls: unknown[][] = []
      await mount(
        <ItemEditor calls={calls} item={ITEM_SAVED} shareLinks={share(calls, { stats })} />,
      )
      expect(find("[data-e2e=catalog-item-stats]").textContent).toBe(line)
      expect(document.querySelector("[data-e2e=catalog-item-link-stats]") === null).toBe(true)
      expect(rows()[0].querySelector("[data-e2e=catalog-item-link-url]")!.textContent).toBe(LINK)
      await clickOn(rows()[1].querySelector("[data-e2e=catalog-item-link-copy]")!)
      expect(calls).toEqual([["copy", FRIENDS]])
      await act(() => render(null, root!))
    }
  })

  it("offers a first source when there are none, and shows nothing on a new item", async () => {
    await mount(<ItemEditor calls={[]} item={ITEM_SAVED} shareLinks={share([], { sources: [] })} />)
    expect(find("[data-e2e=catalog-item-source-new]").getAttribute("href"))
      .toBe("/catalog/sources/new")
    await act(() => render(null, root!))
    await mount(<ItemEditor calls={[]} item={null} shareLinks={share([])} />)
    expect(document.querySelector("[data-e2e=catalog-item-links]") === null).toBe(true)
  })
})

describe("the item editor", () => {
  it("keeps the name per language and fills the address from the default one", async () => {
    let last: CatalogItemDraft | null = null
    await mount(<ItemEditor calls={[]} draft={(value) => (last = value)} />)
    await type(find("[data-e2e=catalog-item-name]"), "Áo khoác zip")
    const tabs = [...document.querySelectorAll("[data-e2e=catalog-item-language]")]
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Tiếng Việt (default)", "English"])
    await clickOn(tabs[1])
    await type(find("[data-e2e=catalog-item-name]"), "Zip jacket")
    expect(last!.name).toEqual({ vi: "Áo khoác zip", en: "Zip jacket" })
    expect(last!.slug).toBe("ao-khoac-zip")
  })

  it("spells a Cyrillic name's address in Latin, and leaves an Arabic one's empty with its hint", async () => {
    await mount(<ItemEditor calls={[]} />)
    await expectLatinAddress(
      find<HTMLInputElement>("[data-e2e=catalog-item-name]"),
      () => find<HTMLInputElement>("[data-e2e=catalog-item-slug]"),
      `AdminCatalogItem.slugHint`,
    )
  })

  it("opens the tab of a refused text and puts focus on it", async () => {
    await mount(<ItemEditor calls={[]} errors={{ "description:en": "Keep it shorter." }} />)
    await settle()
    expect(document.activeElement?.getAttribute("data-e2e")).toBe("catalog-item-description")
    expect(document.activeElement?.getAttribute("lang")).toBe("en")
  })

  it("marks a colour and size sold out when its box is unticked", async () => {
    let last: CatalogItemDraft | null = null
    await mount(<ItemEditor calls={[]} item={ITEM_SAVED} draft={(value) => (last = value)} />)
    const box = find<HTMLInputElement>("[data-e2e=catalog-item-in-stock]")
    expect(box.getAttribute("aria-label")).toBe("Đỏ, S: in stock")
    expect(box.checked).toBe(true)
    box.checked = false
    await act(() => {
      box.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event)
    })
    expect(last!.soldOut).toEqual([`${RED}/${SMALL}`])
  })

  it("puts focus on a new size's label", async () => {
    await mount(<ItemEditor calls={[]} item={ITEM_SAVED} />)
    await clickOn(find("[data-e2e=catalog-item-add-size]"))
    const labels = document.querySelectorAll("[data-e2e=catalog-item-size-label]")
    expect(labels).toHaveLength(2)
    expect(document.activeElement).toBe(labels[1])
  })

  it("asks for photos only once the item is saved", async () => {
    await mount(<ItemEditor calls={[]} />)
    expect(find("[data-e2e=catalog-item-photos-later]").textContent).toContain("Save the draft")
    expect(document.querySelector("[data-e2e=catalog-item-publish]")).toBeNull()
  })

  it("publishes a saved draft only after the dialog is confirmed", async () => {
    const calls: unknown[][] = []
    await mount(<ItemEditor calls={calls} item={ITEM_SAVED} />)
    await clickOn(find("[data-e2e=catalog-item-publish]"))
    expect(calls).toEqual([])
    await clickOn(button("Publish"))
    expect(calls).toEqual([["publish"]])
  })

  const alt = { vi: `Áo`, en: `Shirt` }
  for (
    const { name, colourId, descriptions, colours, change, initial = alt } of [
      {
        name: `send only the colour after a description refresh`,
        colours: [RED],
        change: { colourId: RED },
      },
      {
        name: `send only descriptions after a colour refresh`,
        descriptions: [`Back`],
        change: { alt: { ...alt, en: `Back` } },
      },
      {
        name: `clear only the colour`,
        colourId: RED,
        colours: [``],
        change: { colourId: null },
      },
      {
        name: `clear one description and keep the other language`,
        descriptions: [``],
        change: { alt: { ...alt, en: `` } },
      },
      {
        name: `send both changed fields`,
        descriptions: [`Front`],
        colours: [RED],
        change: { alt: { ...alt, en: `Front` }, colourId: RED },
      },
      { name: `close without saving untouched fields` },
      {
        name: `leave a missing description absent after reverting to empty`,
        initial: { vi: alt.vi },
        descriptions: [`Back`, ``],
      },
      {
        name: `close without saving reverted fields`,
        descriptions: [`Back`, alt.en],
        colours: [RED, ``],
      },
    ]
  ) {
    it(`photo details: ${name}`, async () => {
      const calls: unknown[][] = []
      const photo = { ...ITEM_SAVED.photos[0], alt: initial, colourId: colourId ?? null }
      const item = { ...ITEM_SAVED, photos: [photo] }
      await mount(<ItemEditor calls={calls} item={item} />)
      await clickOn(find(`[data-e2e=catalog-item-photo-menu]`))
      await clickOn(find(`[data-e2e=catalog-item-photo-edit]`))
      const updated = { ...photo, alt: { en: `New` }, colourId: RED }
      await mount(<ItemEditor calls={calls} item={{ ...item, photos: [updated] }} />)
      for (const text of descriptions ?? []) {
        await type(find<HTMLInputElement>(`[data-e2e=catalog-item-photo-alt][lang=en]`), text)
      }
      for (const id of colours ?? []) {
        const select = find<HTMLSelectElement>(`[data-e2e=catalog-item-photo-colour]`)
        select.value = id
        await act(() => {
          select.dispatchEvent(new window.Event(`change`, { bubbles: true }) as unknown as Event)
        })
      }
      await clickOn(find(`[data-e2e=catalog-item-photo-save]`))
      expect(calls).toEqual(change ? [[`photo`, photo.id, change]] : [])
      expect(document.querySelector(`[data-e2e=catalog-item-photo-dialog]`)).toBeNull()
    })
  }

  it("makes a photo the cover from its row's menu, named for the photo, and keeps focus on it", async () => {
    const calls: unknown[][] = []
    await mount(<ItemEditor calls={calls} item={ITEM_SAVED} reorder />)
    const menus = () => [...document.querySelectorAll("[data-e2e=catalog-item-photo-menu]")]
    expect(menus().map((menu) => menu.getAttribute("aria-label"))).toEqual([
      "More actions for Photo 1, the cover",
      "More actions for Photo 2",
    ])
    const second = menus()[1].closest("[data-e2e=catalog-item-photo]")!
    await clickOn(menus()[1])
    const cover = second.querySelector("[data-e2e=catalog-item-photo-cover]")!
    expect(cover.textContent).toBe("Make cover: Photo 2")
    expect(second.querySelector("[data-e2e=catalog-item-photo-remove]")?.textContent).toBe(
      "Remove: Photo 2",
    )
    await clickOn(cover)
    await settle()
    await settle()

    expect(calls).toEqual([["move", 1, 0]])
    const row = document.activeElement?.closest("[data-e2e=catalog-item-photo]")
    expect(document.activeElement).toBe(menus()[0])
    expect(row?.querySelector("img")?.getAttribute("src")).toContain(PHOTOS[1])
  })

  it("marks the cover with a badge and a ring, and names its thumbnail as the cover", async () => {
    await mount(<ItemEditor calls={[]} item={ITEM_SAVED} />)
    const rows = [...document.querySelectorAll("[data-e2e=catalog-item-photo]")]
    const open = rows.map((row) => row.querySelector("[data-e2e=catalog-item-photo-open]")!)

    expect(open.map((one) => one.getAttribute("aria-label"))).toEqual([
      "Open full size: Photo 1, the cover",
      "Open full size: Photo 2",
    ])
    expect(rows.map((row) => row.querySelector("[data-e2e=catalog-item-photo-cover-badge]")))
      .toEqual([expect.anything(), null])
    expect(rows[0].querySelector("[data-e2e=catalog-item-photo-cover-badge]")!.textContent)
      .toBe("Cover")
    expect(open.map((one) => one.className.includes("--color-selected"))).toEqual([true, false])
    // Focus is an outline inside the picture, never a second ring like the cover's.
    for (const one of open) {
      expect(one.className).toContain("focus-visible:-outline-offset-2")
      expect(one.className).not.toMatch(/focus-visible:ring/)
    }
  })

  it("opens a photo full size, moves with the arrow keys, and closes back to the photo", async () => {
    await mount(<ItemEditor calls={[]} item={ITEM_SAVED} />)
    const second = document.querySelectorAll<HTMLElement>("[data-e2e=catalog-item-photo-open]")[1]
    second.focus()
    await clickOn(second)
    const dialog = find<HTMLDialogElement>("dialog[open]")
    const shown = () => dialog.querySelector("img")?.getAttribute("src")
    expect(shown()).toBe(`/api/admin/catalog/photos/${PHOTOS[1]}/full`)
    // A browser moves focus into the dialog; happy-dom does not, so the test does.
    dialog.querySelector("button")!.focus()

    await act(() => {
      dialog.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: "ArrowRight",
          bubbles: true,
        }) as unknown as Event,
      )
    })
    expect(shown()).toBe(`/api/admin/catalog/photos/${PHOTOS[0]}/full`)
    expect(dialog.getAttribute("aria-label")).toBe("Photo 1, the cover")

    await act(() => dialog.close())
    await settle()
    expect(document.querySelector("dialog[open]")).toBeNull()
    expect(document.activeElement).toBe(second)

    // Closed for good: the next photo opens it again.
    await clickOn(document.querySelectorAll("[data-e2e=catalog-item-photo-open]")[0])
    expect(find("dialog[open] img").getAttribute("src"))
      .toBe(`/api/admin/catalog/photos/${PHOTOS[0]}/full`)
  })

  it("keeps showing the same photo in the lightbox when an earlier photo becomes ready", async () => {
    const firstPreparing = { ...ITEM_SAVED.photos[0], state: "preparing" as const }
    await mount(
      <ItemEditor
        calls={[]}
        item={{ ...ITEM_SAVED, photos: [firstPreparing, ITEM_SAVED.photos[1]] }}
      />,
    )
    await clickOn(find("[data-e2e=catalog-item-photo-open]"))
    const shown = () => find("dialog[open] img").getAttribute("src")
    expect(shown()).toBe(`/api/admin/catalog/photos/${PHOTOS[1]}/full`)

    // The earlier photo finishes preparing while the lightbox is open.
    await mount(<ItemEditor calls={[]} item={ITEM_SAVED} />)
    expect(shown()).toBe(`/api/admin/catalog/photos/${PHOTOS[1]}/full`)

    // Arrow keys still move from the photo being viewed to the newly ready earlier one.
    const dialog = find<HTMLDialogElement>("dialog[open]")
    dialog.querySelector("button")!.focus()
    await act(() => {
      dialog.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: "ArrowLeft",
          bubbles: true,
        }) as unknown as Event,
      )
    })
    expect(shown()).toBe(`/api/admin/catalog/photos/${PHOTOS[0]}/full`)

    // Removing the photo currently open closes the lightbox instead of showing another.
    await mount(
      <ItemEditor calls={[]} item={{ ...ITEM_SAVED, photos: [ITEM_SAVED.photos[1]] }} />,
    )
    expect(document.querySelector("dialog[open]")).toBeNull()
  })

  it("shows a zoom glyph on a photo that opens, and no lightbox or glyph on one being prepared", async () => {
    const preparing = { ...ITEM_SAVED.photos[1], state: "preparing" as const }
    await mount(
      <ItemEditor calls={[]} item={{ ...ITEM_SAVED, photos: [ITEM_SAVED.photos[0], preparing] }} />,
    )
    const rows = [...document.querySelectorAll("[data-e2e=catalog-item-photo]")]
    expect(rows.map((row) => row.querySelector("[data-e2e=catalog-item-photo-open]") !== null))
      .toEqual([true, false])
    expect(rows[1].textContent).toContain("Preparing")
    // The zoom glyph says "opens full size" on a phone too, so only a photo that opens wears it.
    expect(rows.map((row) => row.querySelector("[data-e2e=catalog-item-photo-zoom]") !== null))
      .toEqual([true, false])
    expect(rows[0].querySelector("[data-e2e=catalog-item-photo-zoom]")!.getAttribute("aria-hidden"))
      .toBe("true")
  })

  it("gives the stock boxes and the small buttons a 44px tap area on a phone", async () => {
    await mount(<ItemEditor calls={[]} item={ITEM_SAVED} />)
    const box = find("[data-e2e=catalog-item-in-stock]").closest("label")!
    expect(box.className).toContain("size-11")
    for (
      const hook of [
        "catalog-item-add-colour",
        "catalog-item-add-size",
        "catalog-item-remove-colour",
        "catalog-item-remove-size",
      ]
    ) {
      expect(find(`[data-e2e=${hook}]`).className).toContain("min-h-11")
    }
    expect(find("[data-e2e=catalog-item-photo-menu]").className).toContain("size-11")
  })

  it("shows the price as the website will, with its separators", async () => {
    await mount(<ItemEditor calls={[]} item={ITEM_SAVED} />)
    expect(document.body.textContent).toContain("Shown as ₫250,000")
  })
})

describe("the item editor's checks", () => {
  const draft = (patch: Partial<CatalogItemDraft>) => ({
    ...catalogItemDraft(ITEM_SAVED),
    ...patch,
  })

  it("takes a size's height range only with both ends", () => {
    const size = {
      id: SMALL,
      label: "S",
      heightMin: "150",
      heightMax: "",
      weightMin: "",
      weightMax: "",
    }
    expect(catalogItemFields(draft({ sizes: [size] }), SETTINGS.languages)).toEqual({
      ok: false,
      field: `size:${SMALL}`,
      message: "Enter both ends of the height, or neither.",
      failed: { [`size:${SMALL}`]: { code: "heightBothEnds" } },
    })
    const whole = catalogItemFields(
      draft({ sizes: [{ ...size, heightMax: "162" }] }),
      SETTINGS.languages,
    )
    expect(whole.ok && whole.fields.sizes[0].heightCm).toEqual({ min: 150, max: 162 })
  })

  it("drops a sold-out mark of a colour that was removed", () => {
    const checked = catalogItemFields(
      draft({ colours: [], soldOut: [`${RED}/${SMALL}`] }),
      SETTINGS.languages,
    )
    expect(checked.ok && checked.fields.soldOut).toEqual([])
  })

  it("asks for a price", () => {
    expect(catalogItemFields(draft({ price: null }), SETTINGS.languages)).toMatchObject({
      ok: false,
      field: "price",
    })
  })
})

describe("the catalog in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    const categories = [categoryOf(), categoryOf({ id: ITEM, slug: "mu", name: { vi: "Mũ" } })]
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <ListScreen
          catalog={{
            settings: SETTINGS,
            categories,
            items: ROWS,
            sources: [],
            tracking: true,
            posts: false,
          }}
        />
        <AdminCatalogCategoriesScreen
          categories={categories}
          languages={SETTINGS.languages}
          error={null}
          busy={false}
          onRetry={() => {}}
          onMove={() => {}}
          onDelete={() => {}}
        />
        <AdminCatalogCategoryEditorScreen
          category={null}
          languages={SETTINGS.languages}
          loading={false}
          notFound={false}
          value={{ name: {}, slug: "", slugEdited: false }}
          onChange={() => {}}
          errors={{}}
          saving={false}
          onSave={() => {}}
        />
      </I18nContext.Provider>,
    )
    await clickOn(document.querySelectorAll("[data-e2e=catalog-category-menu]")[1])
    const data = [`Áo thun`, `Mũ len`, `Áo khoác`, /\b(ao|mu)\b/g]
    expect(englishLeft(document.body, data)).toEqual([])
  })
})

describe("the link sources in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    const zalo = sourceOf()
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminCatalogSourcesScreen
          sources={[zalo, sourceOf({ id: FRIENDS, name: "Friends", slug: "friends" })]}
          tracking={false}
          error={null}
          busy={false}
          onRetry={() => {}}
          onMove={() => {}}
          onDelete={() => {}}
        />
        <AdminCatalogSourceEditorScreen
          source={zalo}
          loading={false}
          notFound={false}
          value={{ name: zalo.name, slug: zalo.slug, slugEdited: true, tone: zalo.tone }}
          onChange={() => {}}
          errors={{}}
          saving={false}
          onSave={() => {}}
        />
      </I18nContext.Provider>,
    )
    await clickOn(document.querySelectorAll("[data-e2e=catalog-source-menu]")[1])
    await clickOn(document.querySelectorAll("[data-e2e=catalog-source-delete]")[0])
    expect(document.querySelector("dialog[open]")).not.toBeNull()
    const data = [/Zalo group A/g, /Friends/g, /utm_source=[a-z-]+/g, /zalo-a/g, /MPA_DOMAIN/g]
    expect(englishLeft(document.body, data)).toEqual([])
  })
})

describe("the item editor in en-XA", () => {
  const pseudo = (node: VNode) =>
    <I18nContext.Provider value={ADMIN_PSEUDO}>{node}</I18nContext.Provider>
  // The item's, the category's, the colour's and the sources' own words, the languages' names in
  // their own language, and the links and their utm_source tags.
  const data = [
    /Áo thun|Đỏ|English|Tiếng Việt|Zalo group A|Friends|VND/g,
    /https:\/\/\S+/g,
    /utm_source=[a-z-]+/g,
  ]

  it("shows no English outside the catalog, from loading to a saved item's menus and dialogs", async () => {
    const calls: unknown[][] = []
    const left: string[] = []
    const props = { item: null, settings: SETTINGS, categories: [], value: catalogItemDraft(null) }
    const screen = { ...props, onChange: () => {}, errors: {}, saving: false, onSave: () => {} }
    const actions = { onPublish: () => {}, onHide: () => {}, onDelete: () => {} }
    const photos = {
      photos: { uploading: 2, busy: false, error: null },
      onUpload: () => {},
      onPhotoMove: () => {},
      onPhotoSave: () => {},
      onPhotoRemove: () => {},
    }
    for (const state of [{ loading: true, notFound: false }, { loading: false, notFound: true }]) {
      await mount(
        pseudo(<AdminCatalogItemScreen {...screen} {...actions} {...photos} {...state} />),
      )
      left.push(...englishLeft(document.body, data))
    }
    // A new item: no photos yet, then a colour and a size with no names.
    await mount(pseudo(<ItemEditor key="new" calls={calls} shareLinks={{ ...emptyShare }} />))
    left.push(...englishLeft(document.body, data))
    await clickOn(find("[data-e2e=catalog-item-add-colour]"))
    await clickOn(find("[data-e2e=catalog-item-add-size]"))
    left.push(...englishLeft(document.body, data))
    // A saved draft with its share links and their numbers, the menu of a photo, then the publish dialog.
    const sources = [sourceOf(), sourceOf({ id: FRIENDS, name: "Friends", slug: "friends" })]
    const share = {
      ...emptyShare,
      sources,
      links: { [ZALO]: "https://shop.example/s/AbCd" },
      texts: { [ZALO]: "" },
      stats: {
        state: "ready",
        views: 120,
        orderClicks: 9,
        sources: [{ slug: "zalo-a", visits: 34, orderClicks: 3 }],
      },
    } satisfies CatalogShareLinksState
    await mount(
      pseudo(<ItemEditor key="saved" calls={calls} item={ITEM_SAVED} shareLinks={share} />),
    )
    await clickOn(document.querySelectorAll("[data-e2e=catalog-item-photo-menu]")[1])
    left.push(...englishLeft(document.body, data))
    await clickOn(find("[data-e2e=catalog-item-publish]"))
    expect(document.querySelector("dialog[open]")).not.toBeNull()
    left.push(...englishLeft(document.body, data))
    expect(left).toEqual([])
  })
})

const emptyShare: CatalogShareLinksState = {
  sources: [],
  links: {},
  copying: null,
  onCopy: () => {},
  posts: true,
  writing: null,
  postReady: null,
  texts: {},
  onWrite: () => {},
  onCopyText: () => {},
}
