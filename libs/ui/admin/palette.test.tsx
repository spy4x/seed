/**
 * `AdminSearchPalette` in a browser DOM (happy-dom), alone and inside `AdminShell`: how it opens,
 * which commands it lists for the operator's state, the words that find them, and what picking a
 * row asks the admin app to do.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { IconHome, IconUsers } from "@spy4x/preact-icons"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import app from "@i18n/app/en.ts"
import appRu from "@i18n/app/ru.ts"
import admin from "@i18n/admin/en.ts"
import adminRu from "@i18n/admin/ru.ts"
import { ADMIN_ENGLISH } from "../shell/i18n-testing.ts"
import { passTime } from "../shell/clock-testing.ts"
import {
  type AdminGoTo,
  type AdminSearchChoice,
  AdminSearchPalette,
  type AdminSearchPaletteProps,
} from "./palette.tsx"
import { AdminShell } from "./frame.tsx"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { createPaletteRecent } from "@platform/palette-recent.ts"

const GROUP = `0199c3a0-0000-7000-8000-000000000001`

/** The operator area's catalogs in Russian, as the admin app reads them for a Russian operator. */
const RU = createTranslator({
  language: `ru`,
  catalogs: [{ source: app, translation: appRu }, { source: admin, translation: adminRu }],
})

const window = new Window({ url: "http://admin.localhost/" })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
  Element: globalThis.Element,
  HTMLElement: globalThis.HTMLElement,
}

beforeAll(() => {
  // The palette locks the page's scroll after reading its style; its hotkey listener tests its
  // target with `instanceof Element` and `HTMLElement`, and the rail places a tooltip only on an
  // element it recognises.
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    getComputedStyle: window.getComputedStyle.bind(window),
    Element: window.Element,
    HTMLElement: window.HTMLElement,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null
/** The clock the palette's pauses run on, so a test moves it instead of sleeping. */
let time: FakeTime

beforeEach(() => {
  time = new FakeTime()
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
  time.restore()
})

/** Dashboard, Users and Groups shown; the blog, the catalog and the rest are off. */
const GO_TO: readonly AdminGoTo[] = [
  { id: `dashboard`, key: `AdminNav.dashboard`, href: `/`, keys: `g d` },
  { id: `users`, key: `AdminNav.users`, href: `/users`, keys: `g u` },
  { id: `groups`, key: `AdminNav.groups`, href: `/groups`, keys: `g g` },
]

function palette(picked: AdminSearchChoice[], overrides: Partial<AdminSearchPaletteProps> = {}) {
  return (
    <AdminSearchPalette
      goTo={GO_TO}
      listFilter={false}
      theme="system"
      singleKeys
      onSelect={(choice) => void picked.push(choice)}
      {...overrides}
    />
  )
}

async function mount(node: VNode, t = ADMIN_ENGLISH): Promise<void> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(<I18nContext.Provider value={t}>{node}</I18nContext.Provider>, root!))
}

/** The palette alone, with what it hands the app. */
async function mountPalette(
  overrides: Partial<AdminSearchPaletteProps> = {},
  t = ADMIN_ENGLISH,
): Promise<AdminSearchChoice[]> {
  const picked: AdminSearchChoice[] = []
  await mount(palette(picked, overrides), t)
  return picked
}

/** Moves the clock past the palette's pause in typing, letting its search and renders finish. */
async function settle(): Promise<void> {
  await act(() => passTime(time, 260))
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

function dialog(): HTMLDialogElement {
  return find<HTMLDialogElement>("dialog[data-e2e=search]")
}

async function pressCtrlK(target: Element = document.body): Promise<void> {
  await act(() => {
    target.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "k",
        code: "KeyK",
        ctrlKey: true,
        bubbles: true,
      }) as unknown as Event,
    )
  })
  await settle()
}

async function type(value: string): Promise<void> {
  const field = find<HTMLInputElement>("[data-e2e=search] input")
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
  await settle()
}

/** Presses Enter in the field, picking the highlighted row. */
async function pressEnter(): Promise<void> {
  await act(() => {
    find("[data-e2e=search] input").dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event,
    )
  })
  await settle()
}

/** The list as an operator reads it: each heading, then its rows' words. */
function listed(): string[] {
  return [...document.querySelectorAll("[data-e2e=search] [role=listbox] > li")].flatMap(
    (item) => {
      const group = item.querySelector("[role=group]")
      if (!group) return [text(item)]
      const heading = group.querySelector("[role=presentation]")?.textContent?.trim() ?? ""
      return [`# ${heading}`, ...[...group.querySelectorAll("[role=option]")].map(text)]
    },
  )
}

function text(row: Element): string {
  return [...row.querySelectorAll("span, div")]
    // A label with matched runs in `<mark>` still reads as one part; hidden words are not read.
    .filter((part) =>
      !part.hasAttribute("hidden") && [...part.children].every((child) => child.tagName === "MARK")
    )
    .map((part) => part.textContent?.trim())
    .filter(Boolean)
    .join(" | ")
}

/** The `aria-keyshortcuts` of the row whose label starts with `label`. */
function keysOf(label: string): string | null | undefined {
  return [...document.querySelectorAll("[data-e2e=search] [role=option]")]
    .find((candidate) => text(candidate).startsWith(label))?.getAttribute("aria-keyshortcuts")
}

/** Clicks the row whose label starts with `label`. */
async function pick(label: string): Promise<void> {
  const row = [...document.querySelectorAll("[data-e2e=search] [role=option]")]
    .find((candidate) => text(candidate).startsWith(label))
  if (!row) throw new Error(`no row starts with ${label}: ${listed().join(", ")}`)
  await act(() => {
    row.dispatchEvent(new window.MouseEvent("click", { bubbles: true }) as unknown as Event)
  })
  await settle()
}

describe("AdminSearchPalette", () => {
  it("opens on Ctrl K with focus in its field, and not on /, which a list's search takes", async () => {
    await mountPalette()
    await act(() => {
      document.body.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "/", code: "Slash", bubbles: true }) as never,
      )
    })
    await settle()
    expect(dialog().open).toBe(false)

    await pressCtrlK()

    expect(dialog().open).toBe(true)
    expect(document.activeElement).toBe(find("[data-e2e=search] input"))
  })

  it("lists Go to for the modules shown, then Settings and Account, before anything is typed", async () => {
    await mountPalette()
    await pressCtrlK()

    expect(listed()).toEqual([
      "# Go to",
      "Dashboard",
      "Users",
      "Groups",
      "# Settings",
      "Theme | System",
      "Single-key shortcuts | On",
      "Keyboard shortcuts",
      "# Account",
      "Sign out",
    ])
  })

  it('shows no "> for commands" hint, since every row is a command', async () => {
    await mountPalette()
    await pressCtrlK()

    expect(dialog().textContent).not.toContain("for commands")
  })

  it("adds Search this list with its / key on a list page", async () => {
    await mountPalette({ listFilter: true })
    await pressCtrlK()

    expect(keysOf("Search this list")).toBe("/")
    expect(keysOf("Keyboard shortcuts")).toBe("?")
    await pick("Search this list")
    expect(dialog().open).toBe(false)
  })

  it("lists the open page's commands first under This page, with their keys, and hands back their id", async () => {
    const picked = await mountPalette({
      page: [
        { id: `user-block`, label: `Block`, aliases: [`ban`] },
        { id: `page-action-new`, label: `New post`, kbd: `c` },
      ],
    })
    await pressCtrlK()

    expect(listed().slice(0, 4)).toEqual(["# This page", "Block", "New post", "# Go to"])
    expect(keysOf("New post")).toBe("C")
    await type("ban")
    await pick("Block")
    expect(picked).toEqual([{ kind: "command", id: `user-block` }])
  })

  it("has no This page heading on a page without commands", async () => {
    await mountPalette({ page: [] })
    await pressCtrlK()

    expect(listed()).not.toContain("# This page")
  })

  it("finds a command by an English word, a typo, Russian and the wrong keyboard layout", async () => {
    await mountPalette({}, RU)
    await pressCtrlK()
    const top = () => listed()[1]

    for (const query of ["users", "usres", "пользователи", "гыукы"]) {
      await type(query)
      expect(top(), query).toBe(RU.t(`AdminNav.users`))
    }
    await type("logout")
    expect(top()).toBe(RU.t(`AdminFrame.signOut`))
  })

  it("offers Find user and Find group for part of an e-mail, and opens the filtered users list", async () => {
    const picked = await mountPalette()
    await pressCtrlK()

    await type("  ann@exa ")

    expect(listed()).toEqual([
      "# Quick find",
      "Find user “ann@exa”",
      "Find group “ann@exa”",
    ])
    await pick("Find user")
    expect(picked).toEqual([{ kind: "page", href: "/users?q=ann%40exa" }])
  })

  it("opens the filtered groups list from Find group", async () => {
    const picked = await mountPalette()
    await pressCtrlK()
    await type("acme")

    await pick("Find group")

    expect(picked).toEqual([{ kind: "page", href: "/groups?q=acme" }])
  })

  it("offers no Find user while the users module is off", async () => {
    await mountPalette({ goTo: GO_TO.filter((entry) => entry.id !== `users`) })
    await pressCtrlK()

    await type("ann@exa")

    expect(listed()).toEqual(["# Quick find", "Find group “ann@exa”"])
  })

  it("changes the theme from its submenu at once and stays open", async () => {
    const picked = await mountPalette()
    await pressCtrlK()

    await pick("Theme")
    await pick("Dark")

    expect(picked).toEqual([{ kind: "theme", theme: "dark" }])
    expect(dialog().open).toBe(true)
  })

  it("pins Theme → Dark as Best match for dark, and Enter turns the theme dark with the palette open", async () => {
    const picked = await mountPalette()
    await pressCtrlK()

    await type("dark")
    expect(listed().slice(0, 2)).toEqual(["# Best match", "Theme → Dark"])
    await act(() => {
      find("[data-e2e=search] input").dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event,
      )
    })

    expect(picked).toEqual([{ kind: "theme", theme: "dark" }])
    expect(dialog().open).toBe(true)
  })

  it("pins the open page's command as Best match for the start of its name, and runs it on Enter", async () => {
    const picked = await mountPalette({ page: [{ id: "user-block", label: "Block user" }] })
    await pressCtrlK()

    await type("block")
    expect(listed().slice(0, 2)).toEqual(["# Best match", "Block user"])
    await act(() => {
      find("[data-e2e=search] input").dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event,
      )
    })

    expect(picked).toEqual([{ kind: "command", id: "user-block" }])
  })

  it("lists the operator's last picks under Recent before anything is typed, and none without storage", async () => {
    const entries = new Map<string, string>()
    const store = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => void entries.set(key, value),
      removeItem: (key: string) => void entries.delete(key),
    }
    const recent = { storageKey: "recent", storage: () => store }
    await mountPalette({ recent })
    await pressCtrlK()
    await pick("Groups")
    await pressCtrlK()

    expect(listed().slice(0, 2)).toEqual(["# Recent", "Groups"])
    expect(listed().filter((row) => row === "Groups")).toHaveLength(1)

    await act(() => render(null, root!))
    await mountPalette()
    await pressCtrlK()
    expect(listed()[0]).toBe("# Go to")
  })

  it("lists a theme row picked before under Recent, with nothing typed", async () => {
    const entries = new Map<string, string>()
    const store = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => void entries.set(key, value),
      removeItem: (key: string) => void entries.delete(key),
    }
    const recent = { storageKey: "recent", storage: () => store }
    await mountPalette({ recent })
    await pressCtrlK()
    await type("dark")
    await act(() => {
      find("[data-e2e=search] input").dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event,
      )
    })

    await act(() => render(null, root!))
    await mountPalette({ recent })
    await pressCtrlK()

    expect(listed().slice(0, 2)).toEqual(["# Recent", "Theme → Dark"])
    expect(listed().filter((row) => row.startsWith("Theme →"))).toHaveLength(1)
  })

  it("lists a user opened outside the palette under Recent, and Enter opens their page", async () => {
    const recent = createPaletteRecent(memoryStorage())
    recent.open({ kind: `user`, id: `42`, name: `Ada Lovelace` })
    const picked = await mountPalette({ recent, opened: recent.opened.value })
    await pressCtrlK()

    expect(listed().slice(0, 3)).toEqual(["# Recent", "Ada Lovelace | User", "# Go to"])
    await pressEnter()
    expect(picked).toEqual([{ kind: "page", href: "/users/42" }])
  })

  it("lists a group opened outside the palette under Recent, and Enter opens its page", async () => {
    const recent = createPaletteRecent(memoryStorage())
    recent.open({ kind: `group`, id: GROUP, name: `Family` })
    const picked = await mountPalette({ recent, opened: recent.opened.value })
    await pressCtrlK()

    expect(listed().slice(0, 3)).toEqual(["# Recent", "Family | Group", "# Go to"])
    await pressEnter()
    expect(picked).toEqual([{ kind: "page", href: `/groups/${GROUP}` }])
  })

  it("lists no opened user or group for a typed query", async () => {
    const recent = createPaletteRecent(memoryStorage())
    recent.open({ kind: `user`, id: `42`, name: `Ada Lovelace` })
    recent.open({ kind: `group`, id: GROUP, name: `Family` })
    await mountPalette({ recent, opened: recent.opened.value })
    await pressCtrlK()
    await type("Ada")

    expect(listed().some((row) => row.startsWith("Ada Lovelace"))).toBe(false)
    await type("Family")
    expect(listed().some((row) => row.startsWith("Family"))).toBe(false)
  })

  it("lists no theme row before anything is typed, only the Theme command", async () => {
    await mountPalette()
    await pressCtrlK()

    expect(listed().some((row) => row.startsWith("Theme →"))).toBe(false)
    expect(listed().some((row) => row.startsWith("Theme"))).toBe(true)
  })

  it("turns the single-key shortcuts off and on, and stays open", async () => {
    const picked = await mountPalette()
    await pressCtrlK()
    await pick("Single-key shortcuts")
    expect([picked, dialog().open]).toEqual([[{ kind: "single-keys", on: false }], true])

    const again = await mountPalette({ singleKeys: false })
    await pressCtrlK()
    await pick("Single-key shortcuts | Off")
    expect(again).toEqual([{ kind: "single-keys", on: true }])
  })

  it("asks for the shortcuts dialog and for sign-out after closing", async () => {
    const picked = await mountPalette()
    await pressCtrlK()
    await pick("Keyboard shortcuts")
    expect(dialog().open).toBe(false)
    await pressCtrlK()
    await pick("Sign out")

    expect(picked).toEqual([{ kind: "shortcuts" }, { kind: "sign-out" }])
  })
})

/** A stand-in for a page's content: data to the shell, so never translated. */
const PAGE = `page`

describe("AdminShell's Search entry", () => {
  const shell = (search?: VNode) => (
    <AdminShell
      navItems={[
        { name: `Dashboard`, href: `/`, Icon: IconHome },
        { name: `Users`, href: `/users`, Icon: IconUsers },
      ]}
      currentPath="/"
      operator={{ name: `Ann`, email: null }}
      onSignOut={() => {}}
      search={search}
    >
      <p>{PAGE}</p>
    </AdminShell>
  )

  it("opens the palette from the rail, naming Ctrl K only", async () => {
    await mount(shell(palette([])))
    const entry = find("[data-e2e=shell-search-rail] [aria-keyshortcuts]")
    expect(entry.getAttribute("aria-keyshortcuts")).toBe("Control+K")

    await act(() => {
      entry.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }) as never,
      )
    })
    await settle()

    expect(dialog().open).toBe(true)
  })

  it("draws no Search entry without a palette", async () => {
    await mount(shell())
    expect(document.querySelector("[data-e2e=shell-search-rail]")).toBeNull()
  })
})
