/**
 * The admin app's screens, driven in a browser DOM (happy-dom): what the search sends, what
 * the list and the person's page offer, what the action dialog sends and where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import {
  ADMIN_NO_FILTER,
  ADMIN_SEARCH_MAX_LENGTH,
  type AdminGroupCohort,
  type AdminStats,
  type AdminUserDetail,
  type AdminUserFilter,
  type AdminUserRow,
  AuthAuditEventType,
  UserRole,
} from "@domain/identity"
import { ADMIN_PATHS, ADMIN_SEARCH_DELAY, AdminSignInScreen } from "./frame.tsx"
import { AdminUsersScreen, type AdminUsersScreenProps } from "./users-screen.tsx"
import { AdminUserScreen, type AdminUserScreenProps, auditTone } from "./user-screen.tsx"
import { AdminDashboardScreen, changeTone, countAxisTop, statChange } from "./dashboard-screen.tsx"
import { StrategyCard } from "./strategy-card.tsx"
import { REPOSITORY_URL } from "../../domain/brand.ts"
import { ADMIN_ENGLISH, ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"

import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import adminEn from "@i18n/admin/en.ts"
import adminAr from "@i18n/admin/ar.ts"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
const window = new Window({ url: "http://admin.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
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

/** Renders `node`, into the same root when one is mounted already, as a prop change would. */
async function mount(node: VNode): Promise<HTMLElement> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(node, root!))
  return root
}

/** `node` in the operator's region format for `locale`, so digits group the same on any machine. */
function inRegion(locale: string, node: VNode): VNode {
  const format = createFormatters({ locale, timeZone: `UTC`, hourCycle: `h23` })
  return <FormatContext.Provider value={format}>{node}</FormatContext.Provider>
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

function has(selector: string): boolean {
  return document.querySelector(selector) !== null
}

async function click(selector: string): Promise<void> {
  await act(() => {
    find(selector).dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

/** Presses the button whose text is `text` inside `scope`. */
async function press(scope: string, text: string): Promise<void> {
  const button = [...find(scope).querySelectorAll("button")]
    .find((candidate) => candidate.textContent?.trim() === text)
  if (!button) throw new Error(`no button "${text}" in ${scope}`)
  await act(() => {
    button.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

async function submit(selector: string): Promise<void> {
  const form = find(selector).closest("form")!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** The filter bar's search field. */
const SEARCH = "[data-e2e=filter-search]"

/** Opens the filter bar's menu `id` and chooses the item whose text is `label`. */
async function choose(id: string, label: string): Promise<void> {
  await click(`[data-e2e=filter-${id}]`)
  const item = [...document.querySelectorAll<HTMLElement>("[role=menuitemradio]")]
    .find((candidate) => candidate.textContent?.trim() === label)
  if (!item) throw new Error(`the ${id} menu has no ${label}`)
  await act(() => {
    item.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

/** Presses Enter in the field `selector`. */
async function enter(selector: string): Promise<void> {
  await act(() => {
    find(selector).dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event,
    )
  })
}

function focused(): string | null | undefined {
  const element = document.activeElement
  return element?.getAttribute("data-e2e") ?? element?.tagName
}

const ada: AdminUserRow = {
  id: 42,
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@example.com",
  role: UserRole.VIEWER,
  blockedAt: null,
  createdAt: "2026-10-01T10:00:00.000Z",
  lastSeenAt: "2026-10-14T10:00:00.000Z",
}
const grace: AdminUserRow = {
  ...ada,
  id: 43,
  firstName: "Grace",
  lastName: "Hopper",
  email: "grace@example.com",
  role: UserRole.OPERATOR,
  blockedAt: "2026-10-12T10:00:00.000Z",
}

function listProps(calls: unknown[][], props: Partial<AdminUsersScreenProps> = {}) {
  return {
    filter: ADMIN_NO_FILTER,
    list: { users: [ada, grace], total: 30, page: 1, pageSize: 25 },
    pending: false,
    error: null,
    onSearch: (filter, replace) =>
      void calls.push(replace ? ["search", filter, replace] : ["search", filter]),
    onPage: (page) => void calls.push(["page", page]),
    ...props,
  } satisfies AdminUsersScreenProps
}

describe("the admin user list", () => {
  it("leaves announcing the count to the filter bar, not to the table as well", async () => {
    await mount(<AdminUsersScreen {...listProps([])} />)
    expect(document.querySelector("table") !== null).toBe(true)
    expect(document.querySelector("[data-e2e=data-table-status]") === null).toBe(true)
  })

  it("takes no longer a search than the server reads", async () => {
    await mount(<AdminUsersScreen {...listProps([])} />)
    expect(find(SEARCH).getAttribute("maxlength")).toBe(String(ADMIN_SEARCH_MAX_LENGTH))
  })

  it("sends the typed words once the typing pauses, on page 1, keeping filters and sort", async () => {
    const calls: unknown[][] = []
    const filter = { ...ADMIN_NO_FILTER, role: UserRole.OPERATOR, blocked: "blocked", page: 2 }
    using time = new FakeTime()
    await mount(
      <AdminUsersScreen {...listProps(calls, { filter: filter as AdminUserFilter })} />,
    )
    await type(SEARCH, "  ada")
    await type(SEARCH, "  ada love ")
    await act(() => time.tick(ADMIN_SEARCH_DELAY - 1))
    expect(calls).toEqual([])
    await act(() => time.tick(1))

    // Typing replaces the address instead of adding a history entry per pause.
    expect(calls).toEqual([["search", { ...filter, query: "ada love", page: 1 }, true]])
  })

  it("keeps a trailing space in the field when the trimmed search comes back", async () => {
    const calls: unknown[][] = []
    using time = new FakeTime()
    await mount(<AdminUsersScreen {...listProps(calls)} />)
    await type(SEARCH, "ada ")
    await act(() => time.tick(ADMIN_SEARCH_DELAY))
    const sent = calls[0]?.[1] as AdminUserFilter
    expect(sent.query).toBe("ada")
    await mount(<AdminUsersScreen {...listProps(calls, { filter: sent })} />)

    expect(find<HTMLInputElement>(SEARCH).value).toBe("ada ")
  })

  it("filters at once when a status or role is chosen, back on page 1", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminUsersScreen {...listProps(calls, { filter: { ...ADMIN_NO_FILTER, page: 3 } })} />,
    )
    await choose("blocked", "Blocked")
    await choose("account", "Guests")
    await choose("role", "Operator")

    expect(calls).toEqual([
      ["search", { ...ADMIN_NO_FILTER, blocked: "blocked", page: 1 }],
      ["search", { ...ADMIN_NO_FILTER, account: "guest", page: 1 }],
      ["search", { ...ADMIN_NO_FILTER, role: UserRole.OPERATOR, page: 1 }],
    ])
  })

  it("shows a chosen role as a chip whose remove button drops that filter", async () => {
    const calls: unknown[][] = []
    const filter: AdminUserFilter = { ...ADMIN_NO_FILTER, role: UserRole.OPERATOR }
    await mount(<AdminUsersScreen {...listProps(calls, { filter })} />)
    expect(find("[data-e2e=filter-role]").getAttribute("aria-label")).toBe("Role: Operator")
    await click("[aria-label='Remove the Operator filter']")

    expect(calls).toEqual([["search", { ...filter, role: null, page: 1 }]])
  })

  it("starts each menu with an Any item that drops that filter, as its chip's remove does", async () => {
    const calls: unknown[][] = []
    const filter: AdminUserFilter = {
      ...ADMIN_NO_FILTER,
      blocked: "blocked",
      account: "guest",
      role: UserRole.OPERATOR,
      page: 2,
    }
    await mount(<AdminUsersScreen {...listProps(calls, { filter })} />)
    await choose("blocked", "Any status")
    await choose("account", "Any account")
    await choose("role", "Any role")

    const { account: _account, ...noAccount } = filter
    expect(calls).toEqual([
      ["search", { ...filter, blocked: "any", page: 1 }],
      ["search", { ...noAccount, page: 1 }],
      ["search", { ...filter, role: null, page: 1 }],
    ])
  })

  it("clears every filter but keeps the search and sort, and offers Clear only while one is set", async () => {
    const calls: unknown[][] = []
    await mount(<AdminUsersScreen {...listProps(calls)} />)
    expect(has("[data-e2e=filter-clear]")).toBe(false)

    const filter: AdminUserFilter = {
      ...ADMIN_NO_FILTER,
      query: "ada",
      blocked: "active",
      account: "full",
      sort: [{ key: "role", direction: "asc" }],
    }
    await mount(<AdminUsersScreen {...listProps(calls, { filter })} />)
    await click("[data-e2e=filter-clear]")

    expect(calls).toEqual([["search", {
      ...ADMIN_NO_FILTER,
      query: "ada",
      sort: [{ key: "role", direction: "asc" }],
    }]])
  })

  it("sorts by a pressed column alone while the list is in its default order, on page 1", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminUsersScreen {...listProps(calls, { filter: { ...ADMIN_NO_FILTER, page: 2 } })} />,
    )
    expect(find("th[aria-sort]").textContent).toBe("Created")
    await press("[data-e2e=admin-users-list] thead", "Last seen")

    expect(calls).toEqual([["search", {
      ...ADMIN_NO_FILTER,
      sort: [{ key: "lastSeenAt", direction: "asc" }],
      page: 1,
    }]])
  })

  it("adds a pressed column after a sort the operator chose, as the least significant", async () => {
    const calls: unknown[][] = []
    const filter: AdminUserFilter = {
      ...ADMIN_NO_FILTER,
      sort: [{ key: "role", direction: "asc" }],
    }
    await mount(<AdminUsersScreen {...listProps(calls, { filter })} />)
    await press("[data-e2e=admin-users-list] thead", "Last seen")

    expect(calls).toEqual([["search", {
      ...filter,
      sort: [{ key: "role", direction: "asc" }, { key: "lastSeenAt", direction: "asc" }],
    }]])
  })

  it("keeps each person's last sign-in and join date under the name, for a phone", async () => {
    await mount(<AdminUsersScreen {...listProps([])} />)
    const dates = find("[data-e2e=admin-user-phone-dates]").textContent ?? ""
    expect(dates).toContain("Last seen")
    expect(dates).toContain("Created")
    expect(dates).toContain("2026")
  })

  it("offers no sorting by status, which the server cannot sort by", async () => {
    await mount(<AdminUsersScreen {...listProps([])} />)
    const status = [...document.querySelectorAll("th")]
      .find((th) => th.textContent?.trim() === "Status")
    expect(status?.querySelector("button")).toBe(null)
  })

  it("links each person to their page and marks who is blocked", async () => {
    await mount(<AdminUsersScreen {...listProps([])} />)

    expect(find("[data-e2e=admin-user-42]").getAttribute("href")).toBe(ADMIN_PATHS.user(42))
    expect(find("[data-e2e=admin-user-42]").textContent).toBe("Ada Lovelace")
    const row = (id: number) => find(`[data-e2e=admin-user-${id}]`).closest("tr")!
    expect(row(43).querySelector("[data-e2e=admin-user-blocked]")).not.toBe(null)
    expect(row(42).querySelector("[data-e2e=admin-user-blocked]")).toBe(null)
  })

  it("asks the app for the next page and then moves focus to the list", async () => {
    const calls: unknown[][] = []
    await mount(<AdminUsersScreen {...listProps(calls)} />)
    const next = [...document.querySelectorAll("nav button")]
      .find((button) => button.textContent?.trim() === "2")
    if (!next) throw new Error("the pagination has no page 2")
    await act(() => {
      next.dispatchEvent(new window.MouseEvent("click", { bubbles: true }) as unknown as Event)
    })
    expect(calls).toEqual([["page", 2]])

    await mount(
      <AdminUsersScreen
        {...listProps(calls, { list: { users: [ada], total: 30, page: 2, pageSize: 25 } })}
      />,
    )
    expect(focused()).toBe("admin-users-list")
  })

  it("leaves focus where it was when the first page arrives after loading", async () => {
    await mount(<AdminUsersScreen {...listProps([], { list: null })} />)
    find(SEARCH).focus()
    await mount(<AdminUsersScreen {...listProps([])} />)
    expect(focused()).toBe("filter-search")
  })

  it("keeps focus in the search field when a search from page 2 brings back page 1", async () => {
    const calls: unknown[][] = []
    const onPage2 = { list: { users: [ada], total: 30, page: 2, pageSize: 25 } }
    await mount(<AdminUsersScreen {...listProps(calls, onPage2)} />)
    find(SEARCH).focus()
    await type(SEARCH, "ada")
    await enter(SEARCH)
    await mount(
      <AdminUsersScreen {...listProps(calls, { filter: { ...ADMIN_NO_FILTER, query: "ada" } })} />,
    )
    expect(calls[0]?.[0]).toBe("search")
    expect(focused()).toBe("filter-search")
  })

  it("shows the address's search in the field when history goes back to it", async () => {
    await mount(
      <AdminUsersScreen {...listProps([], { filter: { ...ADMIN_NO_FILTER, query: "ada" } })} />,
    )
    using _time = new FakeTime()
    await type(SEARCH, "half-typed")
    await mount(
      <AdminUsersScreen {...listProps([], { filter: { ...ADMIN_NO_FILTER, query: "grace" } })} />,
    )
    expect(find<HTMLInputElement>(SEARCH).value).toBe("grace")
  })

  it("keeps the search field usable while a search is pending, so focus stays in it", async () => {
    await mount(<AdminUsersScreen {...listProps([], { pending: true })} />)
    const field = find<HTMLInputElement>(SEARCH)
    expect(field.closest("fieldset")?.disabled ?? false).toBe(false)
    expect(field.matches(":disabled")).toBe(false)
  })

  it("gives the list the house focus ring, and shows the count in the filter bar", async () => {
    await mount(<AdminUsersScreen {...listProps([])} />)
    expect(find("[data-e2e=admin-users-list]").className.split(" ")).toEqual(
      expect.arrayContaining([
        "focus-visible:outline-hidden",
        "focus-visible:ring-2",
        "focus-visible:ring-focus",
      ]),
    )
    expect(find("[data-e2e=admin-users-filters] [data-e2e=admin-users-count]").textContent)
      .toBe("30 people")
  })

  it("says so under an h2, the level after the page's h1, when nobody matches, without a dashed box", async () => {
    await mount(
      <AdminUsersScreen
        {...listProps([], { list: { users: [], total: 0, page: 1, pageSize: 25 } })}
      />,
    )
    expect(find("[data-e2e=admin-users-list] h2").textContent).toBe("Nobody matches")
    expect(has("[data-e2e^=admin-user-4]")).toBe(false)
    expect(has(".border-dashed")).toBe(false)
  })

  it("clears the filters from the empty state as the bar does, keeping the search, and only while one is set", async () => {
    const calls: unknown[][] = []
    const none = { users: [], total: 0, page: 1, pageSize: 25 }
    await mount(
      <AdminUsersScreen
        {...listProps(calls, { list: none, filter: { ...ADMIN_NO_FILTER, query: "zed" } })}
      />,
    )
    expect(has("[data-e2e=admin-users-clear]")).toBe(false)

    const filter: AdminUserFilter = {
      ...ADMIN_NO_FILTER,
      query: "zed",
      role: UserRole.OPERATOR,
      account: "full",
      page: 2,
    }
    await mount(<AdminUsersScreen {...listProps(calls, { list: none, filter })} />)
    find("[data-e2e=admin-users-clear]").focus()
    await click("[data-e2e=admin-users-clear]")
    expect(focused()).toBe("filter-search")
    expect(calls).toEqual([["search", { ...ADMIN_NO_FILTER, query: "zed", page: 1 }]])
  })

  it("shows a loading state until the list comes, and the API's message when it fails", async () => {
    await mount(<AdminUsersScreen {...listProps([], { list: null })} />)
    expect(has("[role=status][aria-label='Loading people']")).toBe(true)

    await mount(<AdminUsersScreen {...listProps([], { list: null, error: "The list is down" })} />)
    expect(has("[role=status][aria-label='Loading people']")).toBe(false)
    expect(document.body.textContent).toContain("The list is down")
  })
})

const detail: AdminUserDetail = {
  user: ada,
  methods: [{
    method: "password",
    email: "ada@example.com",
    provenAt: null,
    createdAt: "2026-10-01T10:00:00.000Z",
  }],
  sessions: [{
    id: 9,
    deviceName: "Firefox on Linux",
    ipHint: "203.0.113.x",
    createdAt: "2026-10-01T10:00:00.000Z",
    lastUsedAt: "2026-10-14T10:00:00.000Z",
  }],
  groups: [{ id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002", name: "Personal", role: 4 }],
  audits: [{
    id: 1,
    eventType: AuthAuditEventType.USER_UNBLOCKED,
    identifier: "operator:7",
    ip: "203.0.113.9",
    createdAt: "2026-10-13T10:00:00.000Z",
  }],
  trialUsedAt: null,
  twoFactorOn: false,
  preferences: {
    value: {
      theme: "dark",
      language: null,
      locale: "en-GB",
      timeZone: "Europe/Berlin",
      hourCycle: null,
      firstDay: null,
      overview: [],
    },
    version: 3,
    updatedAt: "2026-10-12T10:00:00.000Z",
    firstTimeZone: "Europe/Berlin",
    firstLocale: "de-DE",
  },
}

const operator = { id: 7, role: UserRole.OPERATOR }

function userProps(calls: unknown[][], props: Partial<AdminUserScreenProps> = {}) {
  return {
    detail,
    error: null,
    operator,
    tab: "overview",
    onTab: (tab) => void calls.push(["tab", tab]),
    dialog: null,
    onOpenDialog: (action) => void calls.push(["open", action]),
    onCloseDialog: () => void calls.push(["close"]),
    actionError: null,
    pending: false,
    onAction: (action) => void calls.push(["action", action]),
    ...props,
  } satisfies AdminUserScreenProps
}

describe("one person in the admin app", () => {
  it("draws each tab's focus ring inside the tab, where the sideways-scrolling row cannot cut it", async () => {
    await mount(<AdminUserScreen {...userProps([])} />)
    expect(document.querySelector("[role=tablist]")?.className).toContain("overflow-x-auto")
    for (const tab of document.querySelectorAll("[role=tab]")) {
      expect(tab.className).toContain("focus-visible:ring-inset")
      expect(tab.className).toContain("focus-visible:ring-offset-0")
      expect(tab.className).not.toContain("focus-visible:ring-offset-2")
    }
  })

  it("shows the person in a header card and their account on the Overview tab", async () => {
    await mount(<AdminUserScreen {...userProps([])} />)

    expect(find("[data-e2e=admin-user-title]").textContent).toBe("Ada Lovelace")
    expect(find("[data-e2e=admin-user-card]").textContent).toContain("Viewer")
    expect(find("[role=tab][aria-selected=true]").textContent).toBe("Overview")
    expect(find("[role=tabpanel]").textContent).toContain("ada@example.com")
  })

  it(`draws the header card's facts with FactList`, async () => {
    await mount(<AdminUserScreen {...userProps([])} />)
    const list = find(`[data-e2e=admin-user-card] [data-e2e=fact-list]`)
    expect(list.tagName).toBe(`DL`)
    const terms = [...list.querySelectorAll(`dt`)].map((term) => term.textContent?.trim())
    expect(terms).toEqual([`Created`, `Last seen`, `Sessions`, `Groups`])
  })

  it("says on the Overview whether the person has used their billing trial, and on which day", async () => {
    await mount(<AdminUserScreen {...userProps([])} />)
    expect(find("[role=tabpanel]").textContent).toContain("Billing trialNot used")

    const trialUsedAt = "2026-10-12T10:00:00.000Z"
    await mount(<AdminUserScreen {...userProps([], { detail: { ...detail, trialUsedAt } })} />)
    const panel = find("[role=tabpanel]")
    expect(panel.textContent).toContain("Billing trialUsed on Oct 12, 2026")
    expect(panel.querySelector(`time[datetime="${trialUsedAt}"]`)).not.toBeNull()
  })

  it("says on the Overview whether the person has a second factor on", async () => {
    await mount(<AdminUserScreen {...userProps([])} />)
    expect(find("[data-e2e=admin-user-two-factor]").textContent).toContain("Off")

    await mount(
      <AdminUserScreen {...userProps([], { detail: { ...detail, twoFactorOn: true } })} />,
    )
    expect(find("[data-e2e=admin-user-two-factor]").textContent).toContain("On")
  })

  it("shows the person's language and region read-only on the Overview, with their time now", async () => {
    const now = new Date("2026-10-17T12:05:00.000Z")
    await mount(<AdminUserScreen {...userProps([], { now })} />)

    const panel = find("[role=tabpanel]")
    expect(panel.textContent).toContain("Language and region")
    expect(find("[data-e2e=admin-user-preferences-theme]").textContent).toContain("Dark")
    expect(find("[data-e2e=admin-user-preferences-time-zone]").textContent).toContain(
      // The zone keeps its own direction inside an Arabic sentence, its parentheses in place.
      "\u2068Berlin, Europe\u00a0· GMT+2\u2069",
    )
    expect(find("[data-e2e=admin-user-preferences-time-zone]").textContent).toMatch(
      /(14:05|2:05\spm) there now/i,
    )
    expect(panel.querySelector("[data-e2e=admin-user-preferences-time-zone] button")).toBeNull()
  })

  it("shows each tab's own content: sign-in methods, sessions, groups and activity", async () => {
    const shown = async (tab: string, selector: string) => {
      await mount(<AdminUserScreen {...userProps([], { tab })} />)
      return find(`[role=tabpanel] ${selector}`).textContent
    }
    expect(await shown("methods", "[data-e2e=admin-user-methods]")).toContain("Password")
    expect(await shown("sessions", "[data-e2e=admin-user-sessions]")).toContain(
      "Firefox on Linux",
    )
    expect(await shown("groups", "[data-e2e=admin-user-groups]")).toContain("Owner")
    const activity = await shown("activity", "[data-e2e=admin-user-audits]")
    expect(activity).toContain("Unblocked by an operator")
    expect(activity).toContain("operator:7")
  })

  it("lists a passkey read-only by its name and dates, with no proof badge", async () => {
    const passkey = {
      method: "passkey",
      email: null,
      provenAt: null,
      createdAt: "2026-10-02T10:00:00.000Z",
      passkey: { name: "Chrome on macOS", lastUsedAt: "2026-10-14T10:00:00.000Z" },
    }
    await mount(
      <AdminUserScreen
        {...userProps([], { tab: "methods", detail: { ...detail, methods: [passkey] } })}
      />,
    )

    const row = find("[role=tabpanel] [data-e2e=admin-user-methods] li")
    expect(row.textContent).toContain("Passkey")
    expect(find("[data-e2e=admin-user-passkey]").textContent).toMatch(
      /^Chrome on macOS · Added .+ · Last used .+/,
    )
    expect(row.textContent).not.toMatch(/proven/i)
    expect(row.querySelector("button")).toBeNull()
  })

  it("reads a passkey rename in the activity as from the old name to the new one", async () => {
    const renamed = {
      id: 2,
      eventType: AuthAuditEventType.SIGN_IN_METHOD_RENAMED,
      identifier: "passkey name=MacBook Air from=Work laptop",
      ip: "203.0.113.5",
      createdAt: "2026-10-14T10:00:00.000Z",
    }
    const signedIn = {
      ...renamed,
      id: 3,
      eventType: AuthAuditEventType.SIGNED_IN,
      identifier: "passkey name=MacBook Air",
      ip: null,
    }
    const linked = {
      ...signedIn,
      id: 4,
      eventType: AuthAuditEventType.SIGN_IN_METHOD_LINKED,
      identifier: "google ada@example.com",
    }
    // Only a rename's identifier names an old name: any other passkey row reads as one name.
    const removed = {
      ...signedIn,
      id: 5,
      eventType: AuthAuditEventType.SIGN_IN_METHOD_UNLINKED,
      identifier: "passkey name=Desk from=home",
    }
    // A new name with ` from=` in it: the split is at the last one.
    const fromInName = {
      ...renamed,
      id: 6,
      identifier: "passkey name=Desk from=home from=Work laptop",
    }
    await mount(
      <AdminUserScreen
        {...userProps([], {
          tab: "activity",
          detail: { ...detail, audits: [renamed, signedIn, linked, removed, fromInName] },
        })}
      />,
    )

    const entry = find(`[data-e2e=admin-audit-${AuthAuditEventType.SIGN_IN_METHOD_RENAMED}]`)
    expect(entry.textContent).toContain("Passkey renamed")
    expect(entry.textContent).toContain(
      'From "\u2068Work laptop\u2069" to "\u2068MacBook Air\u2069" · from 203.0.113.5',
    )
    expect(find(`[data-e2e=admin-audit-${AuthAuditEventType.SIGNED_IN}]`).textContent)
      .toContain('Passkey "\u2068MacBook Air\u2069"')
    const renames = document.querySelectorAll(
      `[data-e2e=admin-audit-${AuthAuditEventType.SIGN_IN_METHOD_RENAMED}]`,
    )
    expect(renames[1].textContent).toContain(
      'From "\u2068Work laptop\u2069" to "\u2068Desk from=home\u2069"',
    )
    // An identifier of another shape is shown as stored.
    expect(find(`[data-e2e=admin-audit-${AuthAuditEventType.SIGN_IN_METHOD_LINKED}]`).textContent)
      .toContain("google ada@example.com")
    expect(find(`[data-e2e=admin-audit-${AuthAuditEventType.SIGN_IN_METHOD_UNLINKED}]`).textContent)
      .toContain('Passkey "\u2068Desk from=home\u2069"')
  })

  it("lists the e-mail link as when it was last used, with no proof badge (#391)", async () => {
    const link = {
      method: "email-link",
      email: null,
      provenAt: null,
      createdAt: "2026-10-02T10:00:00.000Z",
      lastUsedAt: "2026-10-14T10:00:00.000Z",
    }
    await mount(
      <AdminUserScreen
        {...userProps([], { tab: "methods", detail: { ...detail, methods: [link] } })}
      />,
    )

    const row = find("[role=tabpanel] [data-e2e=admin-user-methods] li")
    expect(row.textContent).toContain("Email code")
    expect(find("[data-e2e=admin-user-email-link]").textContent).toMatch(/^Last used .+/)
    expect(row.textContent).not.toMatch(/proven/i)
  })

  it("names a sign-in and a sign-up by e-mail link in the activity's titles (#391)", async () => {
    const signedUp = {
      id: 2,
      eventType: AuthAuditEventType.SIGNED_UP,
      identifier: "email-link",
      ip: "203.0.113.5",
      createdAt: "2026-10-14T10:00:00.000Z",
    }
    const signedIn = { ...signedUp, id: 3, eventType: AuthAuditEventType.SIGNED_IN }
    await mount(
      <AdminUserScreen
        {...userProps([], { tab: "activity", detail: { ...detail, audits: [signedUp, signedIn] } })}
      />,
    )

    const up = find(`[data-e2e=admin-audit-${AuthAuditEventType.SIGNED_UP}]`).textContent
    const into = find(`[data-e2e=admin-audit-${AuthAuditEventType.SIGNED_IN}]`).textContent
    expect(up).toContain("Signed up with an email link")
    expect(into).toContain("Signed in with an email link")
    // The title names the method, so the stored identifier is not repeated under it.
    expect(into).not.toContain("email-link")
    expect(into).toContain("from 203.0.113.5")
  })

  it("names a person's own new and removed profile picture in the activity's titles (#453)", async () => {
    const changed = {
      id: 4,
      eventType: AuthAuditEventType.PROFILE_UPDATED,
      identifier: "picture",
      ip: null,
      createdAt: "2026-10-14T10:00:00.000Z",
    }
    const removed = { ...changed, id: 5, identifier: "picture-removed" }
    await mount(
      <AdminUserScreen
        {...userProps([], { tab: "activity", detail: { ...detail, audits: [changed, removed] } })}
      />,
    )

    const rows = [
      ...document.querySelectorAll(`[data-e2e=admin-audit-${AuthAuditEventType.PROFILE_UPDATED}]`),
    ]
      .map((row) => row.textContent ?? "")
    expect(rows.length).toBe(2)
    expect(rows[0]).toContain("Profile picture changed")
    expect(rows[1]).toContain("Profile picture removed")
    // The title says what happened, so no line under it repeats the stored identifier.
    expect(rows[0]).not.toMatch(/picture$/)
    expect(rows[1]).not.toContain("picture-removed")
    for (const row of rows) expect(row).not.toContain("Profile changed")
  })

  it("colours each activity entry by what happened, the block alone as a danger", async () => {
    const tones = {
      neutral: [
        AuthAuditEventType.SIGNED_IN,
        AuthAuditEventType.API_TOKEN_USED,
        AuthAuditEventType.SIGN_IN_METHODS_KEPT,
      ],
      success: [AuthAuditEventType.SIGNED_UP, AuthAuditEventType.USER_UNBLOCKED],
      warning: [
        AuthAuditEventType.SESSIONS_ENDED,
        AuthAuditEventType.API_TOKEN_REFUSED,
        AuthAuditEventType.UNCONFIRMED_ADDRESS_TAKEN,
        AuthAuditEventType.EMAIL_CHANGED,
      ],
      danger: [AuthAuditEventType.USER_BLOCKED],
    }
    for (const [tone, events] of Object.entries(tones)) {
      for (const event of events) expect([event, auditTone(event)]).toEqual([event, tone])
    }
    const everyEvent = Object.values(AuthAuditEventType).filter((value) =>
      typeof value === "number"
    )
    expect(everyEvent.filter((event) => auditTone(event) === "danger")).toEqual([
      AuthAuditEventType.USER_BLOCKED,
    ])
    expect(auditTone(999 as AuthAuditEventType)).toBe("neutral")

    await mount(<AdminUserScreen {...userProps([], { tab: "activity" })} />)
    const entry = find(`[data-e2e=admin-audit-${AuthAuditEventType.USER_UNBLOCKED}]`)
    expect(entry.querySelector("[data-timeline-dot]")?.getAttribute("data-timeline-dot"))
      .toBe("success")
    expect(entry.textContent).toContain("operator:7 · from 203.0.113.9")
  })

  it("says so on an empty tab, without a dashed box", async () => {
    await mount(
      <AdminUserScreen
        {...userProps([], { tab: "sessions", detail: { ...detail, sessions: [] } })}
      />,
    )

    expect(find("[role=tabpanel] [data-e2e=admin-user-sessions]").textContent).toContain(
      "Not signed in anywhere.",
    )
    expect(has(".border-dashed")).toBe(false)
  })

  it("asks the app to open a tab when it is pressed", async () => {
    const calls: unknown[][] = []
    await mount(<AdminUserScreen {...userProps(calls)} />)
    await press("[role=tablist]", "Activity")

    expect(calls).toEqual([["tab", "activity"]])
  })

  it("adds a module's tab after the page's own and opens it from the address", async () => {
    const phones = "Two phones"
    const extraTabs = [{ id: "devices", label: "Devices", content: <p>{phones}</p> }]
    await mount(<AdminUserScreen {...userProps([], { extraTabs, tab: "devices" })} />)

    const labels = [...document.querySelectorAll("[role=tab]")].map((tab) => tab.textContent)
    expect(labels[0]).toBe("Overview")
    expect(labels.at(-1)).toBe("Devices")
    expect(labels.filter((label) => label === "Devices")).toHaveLength(1)
    expect(find("[role=tabpanel]").textContent).toBe("Two phones")
  })

  it("opens the Overview for a tab the page does not have", async () => {
    await mount(<AdminUserScreen {...userProps([], { tab: "no-such-tab" })} />)
    expect(find("[role=tab][aria-selected=true]").textContent).toBe("Overview")
  })

  it("offers Block and End all sessions for a lower role, and opens the chosen dialog", async () => {
    const calls: unknown[][] = []
    await mount(<AdminUserScreen {...userProps(calls)} />)

    expect(has("[data-e2e=admin-unblock-open]")).toBe(false)
    await click("[data-e2e=admin-block-open]")
    await click("[data-e2e=admin-end-sessions-open]")
    expect(calls).toEqual([["open", "block"], ["open", "end-sessions"]])
  })

  it("offers Unblock, not Block, for a blocked person", async () => {
    await mount(
      <AdminUserScreen
        {...userProps([], { detail: { ...detail, user: { ...ada, blockedAt: grace.blockedAt } } })}
      />,
    )
    expect(has("[data-e2e=admin-unblock-open]")).toBe(true)
    expect(has("[data-e2e=admin-block-open]")).toBe(false)
    expect(has("[data-e2e=admin-user-blocked-notice]")).toBe(true)
  })

  it("offers no action on the operator's own account, without a line saying so, or on an equal role", async () => {
    await mount(
      <AdminUserScreen
        {...userProps([], {
          detail: { ...detail, user: { ...ada, id: 7, role: UserRole.OPERATOR } },
        })}
      />,
    )
    expect(has("[data-e2e=admin-block-open]")).toBe(false)
    // The "You" badge says whose page it is; a sentence on what cannot happen is left out.
    expect(has("[data-e2e=admin-user-no-actions]")).toBe(false)
    expect(find("[data-e2e=admin-user-card]").textContent).not.toContain("your own account")

    await mount(
      <AdminUserScreen {...userProps([], { detail: { ...detail, user: grace } })} />,
    )
    expect(has("[data-e2e=admin-unblock-open]")).toBe(false)
    expect(has("[data-e2e=admin-end-sessions-open]")).toBe(false)
    expect(find("[data-e2e=admin-user-no-actions]").textContent).toContain("yours or higher")
  })

  it("confirms a block in a confirm dialog that names the person and the consequence, without a password", async () => {
    const calls: unknown[][] = []
    await mount(<AdminUserScreen {...userProps(calls, { dialog: "block" })} />)

    const dialog = find("[data-e2e=admin-action-dialog]")
    expect(dialog.getAttribute("role")).toBe("alertdialog")
    const titleId = dialog.getAttribute("aria-labelledby")!
    expect(document.getElementById(titleId)!.textContent).toBe("Block Ada Lovelace?")
    const question = document.getElementById(dialog.getAttribute("aria-describedby")!)!
    expect(question.textContent).toContain("every way in is refused")
    expect(has("[data-e2e=admin-action-dialog] input")).toBe(false)
    expect(find("[data-e2e=admin-action-submit]").textContent).toBe("Block")
    await click("[data-e2e=admin-action-submit]")
    expect(calls).toEqual([["action", "block"]])
  })

  it("shows why the API refused the action inside its dialog", async () => {
    const message = "You cannot do this to someone whose role is yours or higher"
    await mount(
      <AdminUserScreen {...userProps([], { dialog: "end-sessions", actionError: message })} />,
    )
    expect(find("[data-e2e=admin-action-dialog]").textContent).toContain(message)
  })
})

const days = (count: (index: number) => number) =>
  Array.from({ length: 30 }, (_, index) => ({
    day: `2026-09-${String(index + 1).padStart(2, "0")}`,
    count: count(index),
  }))

const stats: AdminStats = {
  generatedAt: "2026-09-30T12:00:00.000Z",
  people: 1234,
  blocked: 3,
  newThisWeek: { current: 12, previous: 9 },
  activeToday: { current: 40, previous: 41 },
  activeThisWeek: { current: 300, previous: 300 },
  groups: 77,
  notes: 5678,
  signUpsPerDay: days((index) => index % 3),
  activePerDay: days((index) => index === 7 ? 45 : 40),
}

describe("the admin dashboard", () => {
  it("says a change as its sign and size against the period before, grouped for the locale", () => {
    const t = ADMIN_ENGLISH
    expect(statChange(t, { current: 12, previous: 9 }, 7, `en`)).toBe("+3 vs previous 7 days")
    expect(statChange(t, { current: 1040, previous: 2041 }, 1, `en`)).toBe("−1,001 vs yesterday")
    expect(statChange(t, { current: 1040, previous: 2041 }, 1, `de-DE`)).toBe("−1.001 vs yesterday")
    expect(statChange(t, { current: 5, previous: 5 }, 1, `en`)).toBe("No change vs yesterday")
  })

  it("colours growth as good, a drop as a warning and no change as neutral", () => {
    expect(changeTone({ current: 2, previous: 1 })).toBe("positive")
    expect(changeTone({ current: 1, previous: 2 })).toBe("warning")
    expect(changeTone({ current: 1, previous: 1 })).toBe("neutral")
  })

  it("ends a count chart's axis on a round top, also for a count that is no number", () => {
    expect([[], [0, 1, 2], [5], [6, 3], [9], [11], [40], [51], [1_200]].map(countAxisTop))
      .toEqual([5, 5, 5, 10, 10, 20, 50, 100, 2_000])
    expect(countAxisTop([Number.NaN])).toBe(5)
  })

  it("returns focus to the selected cadence on retry and leaves later focus alone", async () => {
    const card = (failed: boolean) => (
      <StrategyCard reports={null} failed={failed} onRetry={() => {}} />
    )
    await mount(card(true))
    await click("[role=radio][aria-checked=false]")
    const weekly = find("[role=radio][aria-checked=true]")
    const retry = "[role=alert] + button"
    find(retry).focus()
    await click(retry)
    await mount(card(false))
    expect(document.activeElement === weekly).toBe(true)
    const daily = find("[role=radio][aria-checked=false]")
    daily.focus()
    await mount(<StrategyCard reports={[]} failed={false} onRetry={() => {}} />)
    expect(document.activeElement === daily).toBe(true)
  })

  it("keeps missing days unavailable in the strategy chart and links issue numbers", async () => {
    const reports = ["2026-11-30", "2026-11-28"].map((start) => ({
      cadence: "daily" as const,
      start,
      end: start,
      signUps: 3,
      started: 0,
      ended: 0,
      issues: [42],
      previous: null,
      action: "none" as const,
    }))
    await mount(<StrategyCard reports={reports} failed={false} onRetry={() => {}} />)
    expect(document.querySelector("table")?.textContent).toContain("Unavailable")
    expect(document.querySelector("a")?.href).toBe(`${REPOSITORY_URL}/issues/42`)
    expect(document.querySelector("select")?.value).toBe("2026-11-30")
  })

  it("labels the sign-up chart's axis with whole numbers from 0 to the round top", async () => {
    await mount(<AdminDashboardScreen stats={stats} error={null} onRetry={() => {}} />)

    const labels = document.querySelectorAll(
      "[data-e2e=admin-chart-sign-ups] [aria-hidden=true] > span",
    )
    const axis = [...labels].map((label) => label.textContent ?? ``)
      .filter((label) => /^[\d,.]+$/.test(label))
    expect(axis).toEqual([`0`, `1`, `2`, `3`, `4`, `5`])
  })

  it("shows the noon count without comparing 12 hours with yesterday's 24", async () => {
    const noon = { ...stats, activeToday: { current: 12, previous: 24 } }
    await mount(<AdminDashboardScreen stats={noon} error={null} onRetry={() => {}} />)
    const cards = find("[data-e2e=admin-dashboard-stats]").textContent
    expect(cards).not.toContain(`yesterday`)
    expect(cards).toContain(`Active today (UTC)12`)
    expect(cards).toContain(`Active in the last 7 days300`)
    expect(cards).toContain(`+3 vs previous 7 days`)
    expect(cards).not.toContain(`No change`)
  })

  it("shows zero at UTC midnight and no trend when a read-only visitor returns days later", async () => {
    // The same person's September 22 visit disappears when they return on September 30.
    const midnight = {
      ...stats,
      generatedAt: `2026-09-30T00:00:00.000Z`,
      activeToday: { current: 0, previous: 1 },
      activeThisWeek: { current: 1, previous: 2 },
      activePerDay: days((index) => [19, 21, 28].includes(index) ? 1 : 0),
    }
    const returned = {
      ...stats,
      activeToday: { current: 1, previous: 1 },
      activeThisWeek: { current: 2, previous: 1 },
      activePerDay: days((index) => index === 19 || index >= 28 ? 1 : 0),
    }
    for (const snapshot of [midnight, returned]) {
      await mount(<AdminDashboardScreen stats={snapshot} error={null} onRetry={() => {}} />)
      const cards = find("[data-e2e=admin-dashboard-stats]").textContent
      expect(cards?.match(/vs previous 7 days/g)).toHaveLength(1)
      expect(cards).not.toContain(`yesterday`)
      expect(cards).toContain(`Active today (UTC)${snapshot.activeToday.current}`)
      expect(cards).toContain(`Active in the last 7 days${snapshot.activeThisWeek.current}`)
      expect(cards).toContain(`only the latest visit time`)
      expect(cards).toContain(`earlier read-only visits can disappear`)
      expect(has(`[data-e2e=admin-chart-active]`)).toBe(false)
      expect(document.body.textContent).not.toContain(`Busiest day`)
    }
  })

  it("shows the stat cards and the sign-ups total", async () => {
    await mount(
      inRegion(`en-US`, <AdminDashboardScreen stats={stats} error={null} onRetry={() => {}} />),
    )

    const cards = find("[data-e2e=admin-dashboard-stats]").textContent
    for (const text of ["1,234", "3 blocked", "+3 vs previous 7 days", "5,678", "77"]) {
      expect(cards).toContain(text)
    }
    expect(find("[data-e2e=admin-chart-sign-ups]").textContent).toContain("30 in 30 days")
    expect(has("[data-e2e=admin-chart-sign-ups] svg")).toBe(true)
  })

  it("groups the stat cards' digits and changes in the operator's region format", async () => {
    const grown = {
      ...stats,
      newThisWeek: { current: 2400, previous: 1200 },
      signUpsPerDay: days((index) => index === 0 ? 1300 : 0),
    }
    const cards = () => find("[data-e2e=admin-dashboard-stats]").textContent
    const chart = () => find("[data-e2e=admin-chart-sign-ups]").textContent

    await mount(
      inRegion(`de-DE`, <AdminDashboardScreen stats={grown} error={null} onRetry={() => {}} />),
    )
    for (const text of ["1.234", "5.678", "2.400", "+1.200 vs previous 7 days"]) {
      expect(cards()).toContain(text)
    }
    expect(chart()).toContain("1.300 in 30 days")

    await mount(
      inRegion(`en-US`, <AdminDashboardScreen stats={grown} error={null} onRetry={() => {}} />),
    )
    for (const text of ["1,234", "5,678", "2,400", "+1,200 vs previous 7 days"]) {
      expect(cards()).toContain(text)
    }
    expect(chart()).toContain("1,300 in 30 days")
  })

  describe("the retention section", () => {
    const WEEKS = [1, 2, 4, 8]
    const cohort = (groups: number, active: (number | null)[], weekOf = `2026-09-07`) => ({
      weekOf,
      groups,
      active,
    })
    const withGroups = (cohorts: AdminGroupCohort[]): AdminStats => ({
      ...stats,
      groupActivity: {
        active: { current: 7, previous: 5 },
        activeTogether: { current: 3, previous: 3 },
        paying: 1_204,
        newPaying: { current: 9, previous: 4 },
        cancelled: { current: 6, previous: 2 },
        cohorts,
      },
    })
    const show = (value: AdminStats, locale = `en-US`) =>
      mount(
        inRegion(locale, <AdminDashboardScreen stats={value} error={null} onRetry={() => {}} />),
      )
    const rows = () => [...document.querySelectorAll(`[data-e2e=admin-retention-row]`)]
    const share = (row: Element, week: number) =>
      (row.querySelector(`[data-week="${week}"]`)?.textContent ?? ``).replace(`Week ${week}`, ``)

    it("leaves the section out when the API sends no group numbers", async () => {
      await show(stats)
      expect(has(`[data-e2e=admin-dashboard-retention]`)).toBe(false)
      expect(document.body.textContent).not.toContain(`Retention`)
    })

    it("shows active groups and groups used together, each beside last week's number", async () => {
      await show(withGroups([]))
      const text = find(`[data-e2e=admin-dashboard-retention]`).textContent
      for (
        const part of [
          `Retention`,
          `Active groups`,
          `+2 vs previous 7 days`,
          `Used together`,
          `No change vs previous 7 days`,
        ]
      ) expect(text).toContain(part)
    })

    it("shows paying groups, new ones and cancelled ones, each new week beside the last", async () => {
      await show(withGroups([]))
      const text = find(`[data-e2e=admin-dashboard-retention]`).textContent
      for (
        const part of [
          `Paying groups1,204`,
          `Started paying9+5 vs previous 7 days`,
          `Cancelled6+4 vs previous 7 days`,
        ]
      ) expect(text).toContain(part)
    })

    it("colours more cancellations as a warning and fewer as good, unlike new paying groups", async () => {
      const value = (label: string) =>
        [...document.querySelectorAll(`[data-e2e=admin-dashboard-retention] .tabular-nums`)]
          .find((node) => node.previousElementSibling?.textContent === label)!.className
      const more = withGroups([])
      await show(more)
      expect(value(`Cancelled`)).toContain(`text-warning`)
      expect(value(`Started paying`)).toContain(`text-success`)
      await show({
        ...more,
        groupActivity: { ...more.groupActivity!, cancelled: { current: 1, previous: 2 } },
      })
      expect(value(`Cancelled`)).toContain(`text-success`)
    })

    it("reads a week that has not ended as Not yet, never 0 %", async () => {
      await show(withGroups([cohort(4, [null, null, null, null])]))
      const [row] = rows()
      expect(WEEKS.map((week) => share(row, week))).toEqual(Array(4).fill(`Not yet`))
      expect(row.textContent).not.toContain(`0%`)
    })

    it("shows the share of a week that ended, then Not yet for the next one", async () => {
      await show(withGroups([cohort(4, [3, null, null, null])]))
      expect(WEEKS.map((week) => share(rows()[0], week))).toEqual([
        `75%`,
        `Not yet`,
        `Not yet`,
        `Not yet`,
      ])
    })

    it("rounds a share to a whole percent and reads all active groups as 100%", async () => {
      await show(withGroups([cohort(3, [1, 3, 2, 0], `2026-09-07`)]))
      expect(WEEKS.map((week) => share(rows()[0], week))).toEqual([`33%`, `100%`, `67%`, `0%`])
    })

    it("shows a dash and No groups for a week with no sign-ups, never 0 % or NaN", async () => {
      await show(
        withGroups([cohort(0, [0, 0, 0, 0]), cohort(0, [null, null, null, null], `2026-09-14`)]),
      )
      const [ended, current] = rows()
      expect(ended.textContent).not.toContain(`0%`)
      expect(ended.textContent).not.toContain(`NaN`)
      expect(WEEKS.map((week) => share(ended, week))).toEqual(Array(4).fill(`–No groups`))
      expect(share(current, 1)).toBe(`Not yet`)
    })

    it("groups a large count in the operator's region format, one row per week in order", async () => {
      await show(
        withGroups([
          cohort(12_345, [6_000, 5_000, 4_000, 3_000], `2026-09-07`),
          cohort(2, [1, 1, null, null], `2026-09-14`),
        ]),
      )
      expect(rows().map((row) => row.querySelector(`th`)?.textContent)).toEqual([
        `Sep 7`,
        `Sep 14`,
      ])
      expect(rows()[0].textContent).toContain(`12,345`)
      expect(share(rows()[0], 1)).toBe(`49%`)
    })

    it("marks week 8, its header and every cell, for a reader who sees no colour", async () => {
      await show(withGroups([cohort(4, [1, 1, 1, 1]), cohort(4, [1, 1, 1, null], `2026-09-14`)]))
      const marked = [...document.querySelectorAll(`[data-highlight]`)]
      expect(marked.length).toBe(3)
      expect(marked[0].tagName).toBe(`TH`)
      expect(marked[0].textContent).toBe(`Week 8`)
      expect(marked.slice(1).map((cell) => cell.getAttribute(`data-week`))).toEqual([`8`, `8`])
      const note = find(`#${marked[0].getAttribute(`aria-describedby`)}`)
      expect(note.textContent).toContain(`Week 8 is the one that counts`)
    })

    it("lines up the counts and shares by their last digit on a wide screen", async () => {
      await show(withGroups([cohort(1240, [1, 1, 1, 1])]))
      const ends = (selector: string) =>
        [...document.querySelectorAll(selector)].map((cell) =>
          cell.classList.contains(`sm:text-end`)
        )
      expect(ends(`[data-e2e=admin-dashboard-retention] thead th`)).toEqual([
        false,
        true,
        true,
        true,
        true,
        true,
      ])
      expect(ends(`[data-e2e=admin-retention-row] td`)).toEqual([true, true, true, true, true])
    })

    it("reads in Arabic: Not yet in Arabic and the share in the Arabic locale's format, in the week's order", async () => {
      const translator = createTranslator({
        language: `ar`,
        catalogs: [{ source: adminEn, translation: adminAr }],
      })
      await mount(
        <I18nContext.Provider value={translator}>
          {inRegion(
            `ar`,
            <AdminDashboardScreen
              stats={withGroups([cohort(4, [3, null, null, null])])}
              error={null}
              onRetry={() => {}}
            />,
          )}
        </I18nContext.Provider>,
      )
      const text = find(`[data-e2e=admin-dashboard-retention]`).textContent
      expect(text).toContain(adminAr[`AdminDashboard.retentionNotYet`])
      expect(text).not.toContain(`Not yet`)
      const percent = new Intl.NumberFormat(`ar`, { style: `percent` }).format(0.75)
      expect(rows()[0].querySelector(`[data-week="1"]`)?.textContent).toContain(percent)
      expect(rows()[0].querySelector(`[data-week="2"]`)?.textContent).toContain(
        adminAr[`AdminDashboard.retentionNotYet`],
      )
    })
  })

  it("shows a loading state, then the API's message with a Try again that reads again", async () => {
    const calls: string[] = []
    await mount(<AdminDashboardScreen stats={null} error={null} onRetry={() => {}} />)
    expect(has("[data-e2e=admin-dashboard-loading]")).toBe(true)

    await mount(
      <AdminDashboardScreen
        stats={null}
        error="The numbers are down"
        onRetry={() => void calls.push("retry")}
      />,
    )
    expect(has("[data-e2e=admin-dashboard-loading]")).toBe(false)
    expect(find("[data-e2e=admin-dashboard-error]").textContent).toContain("The numbers are down")
    await press("main, body", "Try again")
    expect(calls).toEqual(["retry"])
  })
})

/** The text of each element with no child element: a parent's text runs its children together. */
const leafTexts = (scope: Element) =>
  [...scope.querySelectorAll(`*`)].filter((element) => element.children.length === 0)
    .map((element) => element.textContent ?? ``)

describe("the admin dashboard's estimated counts", () => {
  const large: AdminStats = { ...stats, people: 123_456, notes: 9_876_543 }
  const cards = async (value: AdminStats) => {
    await mount(
      inRegion(`en-US`, <AdminDashboardScreen stats={value} error={null} onRetry={() => {}} />),
    )
    return leafTexts(find("[data-e2e=admin-dashboard-stats]"))
  }

  it("shows only the estimated figure as about two significant digits", async () => {
    const texts = await cards({ ...large, approximate: ["people"] })
    expect(texts).toContain("About 120,000")
    expect(texts).toContain("77")
    expect(texts).toContain("9,876,543")
    expect(texts.filter((text) => text.startsWith("About"))).toEqual(["About 120,000"])
  })

  it("rounds each listed figure and keeps the unlisted one exact", async () => {
    const texts = await cards({ ...large, approximate: ["groups", "notes"] })
    expect(texts.filter((text) => text.startsWith("About"))).toEqual([
      "About 77",
      "About 9,900,000",
    ])
    expect(texts).toContain("123,456")
  })

  it("says About nowhere when every figure is counted", async () => {
    const texts = await cards(large)
    expect(texts).toContain("123,456")
    expect(texts.filter((text) => text.startsWith("About"))).toEqual([])
  })
})

describe("the admin dashboard with the notes switched", () => {
  it("shows the Notes card with the notes on or left out", async () => {
    for (const notes of [true, undefined]) {
      await mount(
        <AdminDashboardScreen stats={stats} error={null} onRetry={() => {}} notes={notes} />,
      )
      expect(find("[data-e2e=admin-dashboard-stats]").textContent).toContain("Notes")
    }
  })

  it("leaves the Notes card out with the notes off, and no card names notes", async () => {
    await mount(
      <AdminDashboardScreen stats={stats} error={null} onRetry={() => {}} notes={false} />,
    )
    const cards = leafTexts(find("[data-e2e=admin-dashboard-stats]"))
    expect(cards.filter((text) => /\b(notes?|tags?|files?)\b/i.test(text))).toEqual([])
    expect(cards).toContain("Groups")
  })
})

const DEMO = { email: "demo-admin@example.com", password: "try-the-admin-panel" }

describe("the admin sign-in", () => {
  it("sends the login and password, with no sign-up and no provider", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminSignInScreen
        step="credentials"
        busy={false}
        error={null}
        onSignIn={(credentials) => void calls.push(["sign-in", credentials])}
        onOneTimeCode={(code) => void calls.push(["code", code])}
      />,
    )
    expect(document.querySelectorAll("[data-e2e=auth-form-mode-switch]").length).toBe(0)
    expect(document.body.textContent).not.toContain("Sign up")
    expect(document.body.textContent).not.toContain("Google")
    await type("input[name=login]", "ops@example.com")
    await type("input[name=password]", "correct-horse")
    await submit("input[name=password]")

    expect(calls).toEqual([["sign-in", { login: "ops@example.com", password: "correct-horse" }]])
  })

  it("sends the authenticator code on the code step", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminSignInScreen
        step="one-time-code"
        busy={false}
        error={null}
        onSignIn={() => void calls.push(["sign-in"])}
        onOneTimeCode={(code) => void calls.push(["code", code])}
      />,
    )
    await type("input[name=otp]", "123456")
    await submit("input[name=otp]")

    expect(calls).toEqual([["code", "123456"]])
    expect(document.body.textContent).toContain(`use a recovery code to sign in to the main app`)
    expect(has(`input[name=code]`)).toBe(false)
  })

  it("shows the public demo's account and signs in with it in one press", async () => {
    const calls: unknown[][] = []
    const demoAdmin = { email: "demo-admin@example.com", password: "try-the-admin-panel" }
    await mount(
      <AdminSignInScreen
        step="credentials"
        busy={false}
        error={null}
        onSignIn={(credentials) => void calls.push(["sign-in", credentials])}
        onOneTimeCode={() => {}}
        demoAdmin={demoAdmin}
      />,
    )
    expect(find("[data-e2e=admin-demo-email]").textContent).toBe(demoAdmin.email)
    expect(find("[data-e2e=admin-demo-password]").textContent).toBe(demoAdmin.password)
    await press("[data-e2e=admin-demo-notice]", "Sign in as the demo admin")

    expect(calls).toEqual([["sign-in", { login: demoAdmin.email, password: demoAdmin.password }]])
  })

  it("shows no demo account outside the demo or on the code step", async () => {
    const demoAdmin = { email: "demo-admin@example.com", password: "try-the-admin-panel" }
    const screen = (props: { step: "credentials" | "one-time-code"; busy: boolean }) => (
      <AdminSignInScreen
        {...props}
        error={null}
        onSignIn={() => {}}
        onOneTimeCode={() => {}}
        demoAdmin={demoAdmin}
      />
    )
    await mount(
      <AdminSignInScreen
        step="credentials"
        busy={false}
        error={null}
        onSignIn={() => {}}
        onOneTimeCode={() => {}}
      />,
    )
    expect(has("[data-e2e=admin-demo-notice]")).toBe(false)
    await mount(screen({ step: "one-time-code", busy: false }))
    expect(has("[data-e2e=admin-demo-notice]")).toBe(false)
  })

  it("keeps focus on the demo button while it waits and ignores a second press", async () => {
    const calls: unknown[][] = []
    const screen = (busy: boolean) => (
      <AdminSignInScreen
        step="credentials"
        busy={busy}
        error={null}
        onSignIn={(credentials) => void calls.push([credentials])}
        onOneTimeCode={() => {}}
        demoAdmin={DEMO}
      />
    )
    await mount(screen(false))
    const button = find<HTMLButtonElement>("[data-e2e=admin-demo-sign-in]")
    button.focus()
    await click("[data-e2e=admin-demo-sign-in]")
    await mount(screen(true))

    expect(button.disabled).toBe(false)
    expect(button.getAttribute("aria-busy")).toBe("true")
    expect(button.getAttribute("aria-disabled")).toBe("true")
    expect(document.activeElement).toBe(button)
    await click("[data-e2e=admin-demo-sign-in]")
    expect(calls.length).toBe(1)
  })

  it("names both copy buttons and copies the value each one sits beside", async () => {
    const copied: string[] = []
    const clipboard = { writeText: (text: string) => (copied.push(text), Promise.resolve()) }
    Object.defineProperty(window.navigator, "clipboard", { value: clipboard, configurable: true })
    const original = Object.getOwnPropertyDescriptor(globalThis, "navigator")
    Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true })
    try {
      await mount(
        <AdminSignInScreen
          step="credentials"
          busy={false}
          error={null}
          onSignIn={() => {}}
          onOneTimeCode={() => {}}
          demoAdmin={DEMO}
        />,
      )
      expect(find("[data-e2e=admin-demo-copy-email]").getAttribute("aria-label")).toBe("Copy email")
      expect(find("[data-e2e=admin-demo-copy-password]").getAttribute("aria-label")).toBe(
        "Copy password",
      )
      await click("[data-e2e=admin-demo-copy-email]")
      await click("[data-e2e=admin-demo-copy-password]")
      expect(copied).toEqual([DEMO.email, DEMO.password])
    } finally {
      if (original) Object.defineProperty(globalThis, "navigator", original)
    }
  })

  describe("where a failed sign-in shows its error", () => {
    const NOTICE_ERROR = "[data-e2e=admin-demo-error]"
    const CARD = "[data-e2e=admin-sign-in]"
    const screen = (error: string | null, demoAdmin: typeof DEMO | null = DEMO) => (
      <AdminSignInScreen
        step="credentials"
        busy={false}
        error={error}
        onSignIn={() => {}}
        onOneTimeCode={() => {}}
        demoAdmin={demoAdmin}
      />
    )
    const inCard = (text: string) => find(CARD).textContent!.includes(text)
    const fillAndSubmit = async () => {
      await type("input[name=login]", "someone")
      await type("input[name=password]", "secret-password")
      await submit("input[name=login]")
    }

    it("shows nothing after a demo press with no error", async () => {
      await mount(screen(null))
      await click("[data-e2e=admin-demo-sign-in]")
      expect(has(NOTICE_ERROR)).toBe(false)
      const alerts = [...document.querySelectorAll("[role=alert]")].map((e) => e.textContent)
      expect(alerts.join("")).toBe("")
    })

    it("shows the error in the demo notice, announced, after a demo press", async () => {
      await mount(screen(null))
      await click("[data-e2e=admin-demo-sign-in]")
      await mount(screen("Wrong password"))
      expect(find("[data-e2e=admin-demo-notice]").textContent).toContain("Wrong password")
      expect(find(NOTICE_ERROR).getAttribute("role")).toBe("alert")
      expect(inCard("Wrong password")).toBe(false)
    })

    it("shows the error in the card after the form's own submit", async () => {
      await mount(screen(null))
      await fillAndSubmit()
      await mount(screen("Wrong password"))
      expect(inCard("Wrong password")).toBe(true)
      expect(has(NOTICE_ERROR)).toBe(false)
    })

    it("moves the error to the card when the form is submitted after a demo failure", async () => {
      await mount(screen(null))
      await click("[data-e2e=admin-demo-sign-in]")
      await mount(screen("Demo failed"))
      await fillAndSubmit()
      await mount(screen("Form failed"))
      expect(inCard("Form failed")).toBe(true)
      expect(has(NOTICE_ERROR)).toBe(false)
      expect(document.body.textContent).not.toContain("Demo failed")
    })

    it("shows the error in the card when there is no demo account", async () => {
      await mount(screen("Wrong password", null))
      expect(inCard("Wrong password")).toBe(true)
      expect(has("[data-e2e=admin-demo-notice]")).toBe(false)
    })

    it("shows the error in the card on the code step even after a demo press", async () => {
      await mount(screen(null))
      await click("[data-e2e=admin-demo-sign-in]")
      await mount(
        <AdminSignInScreen
          step="one-time-code"
          busy={false}
          error="Wrong code"
          onSignIn={() => {}}
          onOneTimeCode={() => {}}
          demoAdmin={DEMO}
        />,
      )
      expect(inCard("Wrong code")).toBe(true)
      expect(has("[data-e2e=admin-demo-notice]")).toBe(false)
    })
  })
})

describe("the dashboard and the people in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminDashboardScreen stats={stats} error={null} onRetry={() => {}} />
        <AdminUsersScreen {...listProps([])} />
        <AdminUserScreen {...userProps([])} />
        <AdminUserScreen {...userProps([], { tab: "methods" })} />
        <AdminUserScreen {...userProps([], { tab: "sessions" })} />
        <AdminUserScreen {...userProps([], { tab: "groups" })} />
        <AdminUserScreen {...userProps([], { tab: "activity" })} />
      </I18nContext.Provider>,
    )
    expect(englishLeft(document.body, [
      ...[`Ada Lovelace`, `AL`, `Grace Hopper`, `GH`, /[a-z]+@example\.com/g],
      ...[`Firefox on Linux`, `Personal`, `operator:7`, `English (United Kingdom)`],
    ])).toEqual([])
  })
})
