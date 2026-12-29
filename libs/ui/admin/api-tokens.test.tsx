/**
 * The operator area's API tokens page and the person's tokens, devices and notifications tabs,
 * driven in a browser DOM (happy-dom): what each shows, which actions they offer, and what
 * the confirm dialog sends.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { createFormatters } from "@spy4x/time/format"
import {
  type AdminApiToken,
  type AdminApiTokenFilter,
  type AdminApiTokenListResponse,
  ApiTokenAccess,
} from "@domain/api-tokens"
import { NotificationKind } from "@domain/notifications"
import {
  AdminApiTokensScreen,
  type AdminApiTokensScreenProps,
  type AdminTokensConfirm,
  type AdminTokensConfirmState,
} from "./api-tokens-screen.tsx"
import {
  AdminPersonDevicesPanel,
  AdminPersonNotificationsPanel,
  AdminPersonTokensPanel,
} from "./api-tokens-tabs.tsx"

/** A day as the screens write it on this device: the default formatter, with no person's settings. */
const day = (at: string) => createFormatters().date(at)

import { I18nContext } from "@spy4x/preact-ui/i18n"
import { ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"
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

function has(selector: string): boolean {
  return document.querySelector(selector) !== null
}

function text(selector: string): string {
  return find(selector).textContent?.replace(/\s+/g, " ").trim() ?? ""
}

async function click(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

/** Presses the button whose text is `label` inside `scope`. */
async function press(scope: string, label: string): Promise<void> {
  const button = [...find(scope).querySelectorAll("button")]
    .find((candidate) => candidate.textContent?.trim() === label)
  if (!button) throw new Error(`no button "${label}" in ${scope}`)
  await click(button)
}

/**
 * Opens the filter bar's menu `id` and chooses the item whose text is `text`: its label, then
 * its count when it shows one.
 */
async function choose(id: string, text: string): Promise<void> {
  await click(find(`[data-e2e=filter-${id}]`))
  const item = [...document.querySelectorAll<HTMLElement>("[role=menuitemradio]")]
    .find((candidate) => candidate.textContent?.trim() === text)
  if (!item) throw new Error(`the ${id} menu has no ${text}`)
  await click(item)
}

const OPERATOR_ID = 7

const live: AdminApiToken = {
  id: "01920000-0000-7000-8000-000000000001",
  name: "CI deploys",
  groupId: "01920000-0000-7000-8000-0000000000aa",
  groupName: "Family",
  access: ApiTokenAccess.WRITE,
  state: "live",
  createdAt: "2026-10-01T10:00:00.000Z",
  expiresAt: "2027-01-01T00:00:00.000Z",
  lastUsedAt: "2026-10-15T10:00:00.000Z",
  revokedAt: null,
  owner: { id: 42, firstName: "Ada", lastName: "Lovelace", email: "ada@example.com" },
}
const revoked: AdminApiToken = {
  ...live,
  id: "01920000-0000-7000-8000-000000000002",
  name: "Old script",
  access: ApiTokenAccess.READ,
  state: "revoked",
  lastUsedAt: null,
  revokedAt: "2026-10-10T10:00:00.000Z",
  groupName: null,
}
const mine: AdminApiToken = {
  ...live,
  id: "01920000-0000-7000-8000-000000000003",
  name: "My own",
  owner: { id: OPERATOR_ID, firstName: "", lastName: "", email: "ops@example.com" },
}

const app: AdminApiToken = {
  ...live,
  id: "01920000-0000-7000-8000-000000000004",
  name: "Gemini",
  app: { host: "gemini.example.com", selfName: "Helper" },
}

const page: AdminApiTokenListResponse = {
  tokens: [live, revoked, mine],
  total: 3,
  page: 1,
  pageSize: 25,
  counts: { live: 2, expired: 0, revoked: 1 },
}

const NO_CONFIRM: AdminTokensConfirmState = { target: null, error: null, pending: false }

/** The page with `overrides`, recording every filter, page, ask and confirm it reports. */
function tokensPage(overrides: Partial<AdminApiTokensScreenProps> = {}) {
  const events: unknown[][] = []
  const props: AdminApiTokensScreenProps = {
    filter: { kind: null, state: null, page: 1 },
    list: page,
    pending: false,
    error: null,
    operatorId: OPERATOR_ID,
    onFilter: (filter: AdminApiTokenFilter) => events.push(["filter", filter]),
    onPage: (to: number) => events.push(["page", to]),
    confirm: NO_CONFIRM,
    onAsk: (target: AdminTokensConfirm) => events.push(["ask", target]),
    onCloseConfirm: () => events.push(["close"]),
    onConfirm: () => events.push(["confirm"]),
    ...overrides,
  }
  return { node: <AdminApiTokensScreen {...props} />, events }
}

describe("the API tokens page", () => {
  it("leaves announcing the count to the filter bar, not to the table as well", async () => {
    await mount(tokensPage().node)
    expect(document.querySelector("table") !== null).toBe(true)
    expect(document.querySelector("[data-e2e=data-table-status]") === null).toBe(true)
  })

  it("shows each token's owner, name, group and access, state and dates", async () => {
    await mount(tokensPage().node)
    const list = text(`[data-e2e="admin-api-tokens-list"]`)
    expect(text(`thead`)).toContain(`Token or app`)

    expect(text(`[data-e2e="admin-api-token-owner-42"]`)).toBe("Ada Lovelace")
    expect(find(`[data-e2e="admin-api-token-owner-42"]`).getAttribute("href")).toBe(
      "/users/42?tab=api-tokens",
    )
    for (
      const shown of [
        "ada@example.com",
        "CI deploys",
        "Family",
        "Read and write",
        "Read only",
        "Deleted group",
        day("2026-10-01T10:00:00.000Z"),
        day("2027-01-01T00:00:00.000Z"),
        "Never",
        `Revoked ${day("2026-10-10T10:00:00.000Z")}`,
      ]
    ) expect(list).toContain(shown)
    expect(has(`[data-e2e="admin-api-token-state-live"]`)).toBe(true)
    expect(has(`[data-e2e="admin-api-token-state-revoked"]`)).toBe(true)
    expect(text(`[data-e2e="admin-api-tokens-filters"] [data-e2e="admin-api-tokens-count"]`))
      .toBe("3 tokens and apps")
  })

  it("marks an app with a badge, its host and the name it gives itself, and a token with none", async () => {
    // One whose verified name is its host, and one whose credentials are gone.
    const named = { ...app, id: `${app.id}5`, name: "gemini.example.com" }
    const orphan = { ...app, id: `${app.id}6`, app: { host: null, selfName: null } }
    await mount(tokensPage({ list: { ...page, tokens: [app, live, named, orphan] } }).node)

    const cells = [...document.querySelectorAll("[data-e2e=admin-api-token-cell]")]
      .map((cell) => cell.textContent)
    const badge = "[data-e2e=admin-api-token-app]"
    expect(cells.length).toBe(4)
    expect(document.querySelectorAll(badge).length).toBe(3)
    expect(cells[0]).toContain("App")
    expect(cells[0]).toContain("gemini.example.com")
    expect(cells[0]).toContain("Calls itself “Helper”")
    expect(cells[1]).not.toContain("Calls itself")
    expect(cells[2]?.split("gemini.example.com").length).toBe(2)
    expect(cells[3]).not.toContain("Calls itself")
  })

  it("filters by kind on page 1 and keeps the state, and a new state keeps the kind", async () => {
    const { node, events } = tokensPage({ filter: { kind: "app", state: "live", page: 2 } })
    await mount(node)

    await choose("kind", "Token")
    await choose("kind", "Any kind")
    await choose("state", "Any state")
    expect(events).toEqual([
      ["filter", { kind: "token", state: "live", page: 1 }],
      ["filter", { kind: null, state: "live", page: 1 }],
      ["filter", { kind: "app", state: null, page: 1 }],
    ])
  })

  it("links the upload tokens, operator tokens and app credentials from More actions", async () => {
    await mount(tokensPage().node)
    await click(find(`[data-e2e="admin-api-tokens-menu"]`))
    expect(find(`[data-e2e="admin-api-tokens-upload"]`).getAttribute("href"))
      .toBe("/api-tokens/upload")
    expect(text(`[data-e2e="admin-api-tokens-operator"]`)).toBe("Operator tokens")
    expect(find(`[data-e2e="admin-api-tokens-operator"]`).getAttribute("href"))
      .toBe("/api-tokens/operator")
    expect(text(`[data-e2e="admin-api-tokens-apps"]`)).toBe("App credentials")
    expect(find(`[data-e2e="admin-api-tokens-apps"]`).getAttribute("href"))
      .toBe("/api-tokens/apps")
  })

  it(`directs the operator to their profile only for their own live tokens and apps`, async () => {
    const tokens: AdminApiToken[] = [
      live,
      mine,
      { ...app, owner: mine.owner },
      { ...revoked, owner: mine.owner },
      { ...mine, id: `${mine.id}5`, state: `expired` },
    ]
    await mount(tokensPage({ list: { ...page, tokens } }).node)
    const cells = document.querySelectorAll(`tbody td:last-child`)
    const hint = `Manage this in your app profile.`
    expect([...cells].map((cell) => cell.textContent)).toEqual([`Revoke`, hint, hint, ``, ``])
  })

  it("offers revoke on someone else's live token only, never on a revoked one or the operator's", async () => {
    const { node, events } = tokensPage()
    await mount(node)

    expect(has(`[data-e2e="admin-api-token-revoke-${live.id}"]`)).toBe(true)
    expect(has(`[data-e2e="admin-api-token-revoke-${revoked.id}"]`)).toBe(false)
    expect(has(`[data-e2e="admin-api-token-revoke-${mine.id}"]`)).toBe(false)
    await click(find(`[data-e2e="admin-api-token-revoke-${live.id}"]`))
    expect(events).toEqual([["ask", { kind: "revoke", token: live }]])
  })

  it("filters by a chosen state on page 1, the State menu counting each state", async () => {
    const { node, events } = tokensPage({ filter: { kind: null, state: null, page: 3 } })
    await mount(node)

    await choose("state", "Revoked1")
    expect(events).toEqual([["filter", { kind: null, state: "revoked", page: 1 }]])
  })

  it("drops the state filter with its chip's remove button, back on page 1", async () => {
    const { node, events } = tokensPage({ filter: { kind: null, state: "revoked", page: 2 } })
    await mount(node)

    expect(find("[data-e2e=filter-state]").getAttribute("aria-label")).toBe("State: Revoked")
    await click(find("[aria-label='Remove the Revoked filter']"))
    expect(events).toEqual([["filter", { kind: null, state: null, page: 1 }]])
  })

  it("starts the state menu with Any state, which drops the filter as its chip's remove does", async () => {
    const { node, events } = tokensPage({ filter: { kind: null, state: "revoked", page: 2 } })
    await mount(node)

    await choose("state", "Any state")
    expect(events).toEqual([["filter", { kind: null, state: null, page: 1 }]])
  })

  it("says loading, then shows an error in place of the list", async () => {
    await mount(tokensPage({ list: null }).node)
    expect(has(`[role="status"][aria-label="Loading tokens and apps"]`)).toBe(true)

    await mount(tokensPage({ list: null, error: "Something went wrong. Try again." }).node)
    expect(has(`[role="status"]`)).toBe(false)
    expect(document.body.textContent).toContain("Something went wrong. Try again.")
  })

  it("explains an empty list by the state picked, under an h2 after the page's h1", async () => {
    const empty = { ...page, tokens: [], total: 0 }
    await mount(tokensPage({ list: empty, filter: { kind: null, state: "expired", page: 1 } }).node)
    expect(find("h2").textContent).toBe("No expired tokens or apps")

    // A kind hides rows too, so the list neither claims there are none nor hides how to see them.
    for (const state of [null, "live"] as const) {
      await mount(tokensPage({ list: empty, filter: { kind: "app", state, page: 1 } }).node)
      expect(find("h2").textContent).toBe("Nothing matches")
      expect(document.body.textContent).toContain("Pick another state or kind to see the rest.")
    }
  })

  it("confirms a revoke in a dialog naming the token and its owner, then sends it", async () => {
    const confirm = {
      target: { kind: "revoke", token: live },
      error: null,
      pending: false,
    } as const
    const { node, events } = tokensPage({ confirm })
    await mount(node)

    const dialog = text(`[data-e2e="admin-api-tokens-dialog"]`)
    expect(dialog).toContain("Revoke this API token")
    expect(dialog).toContain("CI deploys, owned by Ada Lovelace, stops working right away")
    await click(find(`[data-e2e="admin-api-tokens-confirm"]`))
    expect(events).toEqual([["confirm"]])
  })

  it("asks about an app's access in its own words", async () => {
    const confirm = {
      target: { kind: "revoke", token: app },
      error: null,
      pending: false,
    } as const
    await mount(tokensPage({ confirm }).node)

    const dialog = text(`[data-e2e="admin-api-tokens-dialog"]`)
    expect(dialog).toContain("Revoke this app's access")
    expect(dialog).toContain("Gemini, approved by Ada Lovelace, loses access right away.")
  })

  it("shows the API's refusal inside the dialog", async () => {
    const confirm = {
      target: { kind: "revoke", token: live },
      error: "You cannot do this to a person at or above your role",
      pending: false,
    } as const
    await mount(tokensPage({ confirm }).node)
    expect(text(`[data-e2e="admin-api-tokens-dialog"]`)).toContain(
      "You cannot do this to a person at or above your role",
    )
  })

  it("asks for the next page and moves focus to the list once it arrives, not on the first", async () => {
    const many = { ...page, total: 30 }
    const first = tokensPage({ list: many })
    await mount(first.node)
    expect(document.activeElement === find(`[data-e2e="admin-api-tokens-list"]`)).toBe(false)
    await press("nav", "2")
    expect(first.events).toEqual([["page", 2]])
    await mount(tokensPage({ list: { ...many, page: 2 } }).node)
    expect(document.activeElement === find(`[data-e2e="admin-api-tokens-list"]`)).toBe(true)
  })

  it("moves focus to the token list once a revoke goes through", async () => {
    const sending = { target: { kind: "revoke", token: live }, error: null, pending: true } as const
    await mount(tokensPage({ confirm: sending }).node)
    await mount(tokensPage({ confirm: NO_CONFIRM }).node)
    expect(document.activeElement === find(`[data-e2e="admin-api-tokens-list"]`)).toBe(true)
  })

  it("leaves focus alone when the revoke dialog is cancelled or refused", async () => {
    const asking = { target: { kind: "revoke", token: live }, error: null, pending: false } as const
    await mount(tokensPage({ confirm: asking }).node)
    await mount(tokensPage({ confirm: NO_CONFIRM }).node)
    expect(document.activeElement === find(`[data-e2e="admin-api-tokens-list"]`)).toBe(false)

    const sending = { ...asking, pending: true } as const
    const refused = { ...asking, error: "Something went wrong. Try again." } as const
    await mount(tokensPage({ confirm: sending }).node)
    await mount(tokensPage({ confirm: refused }).node)
    expect(document.activeElement === find(`[data-e2e="admin-api-tokens-list"]`)).toBe(false)
  })

  it("on a phone, shows the owner and state under the token name and a 44 px Revoke", async () => {
    await mount(tokensPage().node)
    const row = find(`[data-e2e="admin-api-token-revoke-${live.id}"]`).closest("tr")!
    const phone = row.querySelector(`[data-e2e="admin-api-token-phone"]`)!
    expect(phone.className).toContain("sm:hidden")
    expect(phone.textContent).toContain("Owner: Ada Lovelace")
    expect(phone.textContent).toContain("ada@example.com")
    expect(phone.textContent).toContain("Live")
    expect(find(`[data-e2e="admin-api-token-revoke-${live.id}"]`).className).toContain(
      "max-sm:min-h-11",
    )
    const table = find(`[data-e2e="admin-api-tokens-list"]`).querySelector(`[class*="hidden"]`)!
    expect(table.className).toContain(
      "max-sm:[&_:is(th,td):is(:nth-child(1),:nth-child(3),:nth-child(4),:nth-child(5))]:hidden",
    )
  })

  it("draws the empty list without a dashed box", async () => {
    const empty = { ...page, tokens: [], total: 0 }
    await mount(tokensPage({ list: empty }).node)
    expect(has(`.border-dashed`)).toBe(false)
  })
})

const actions = (events: unknown[][]) => ({
  operatorId: OPERATOR_ID,
  confirm: NO_CONFIRM,
  onAsk: (target: AdminTokensConfirm) => events.push(["ask", target]),
  onCloseConfirm: () => events.push(["close"]),
  onConfirm: () => events.push(["confirm"]),
})

describe("the person's tabs", () => {
  it("lists the person's tokens without an owner column, revoke on the live one", async () => {
    const events: unknown[][] = []
    await mount(
      <AdminPersonTokensPanel
        data={[live, revoked]}
        error={null}
        userId={42}
        {...actions(events)}
      />,
    )
    const panel = text(`[data-e2e="admin-person-api-tokens"]`)
    expect(panel).toContain("CI deploys")
    expect(panel).toContain("Old script")
    expect(panel).not.toContain("Owner")
    expect(has(`[data-e2e="admin-api-token-revoke-${revoked.id}"]`)).toBe(false)
    await click(find(`[data-e2e="admin-api-token-revoke-${live.id}"]`))
    expect(events).toEqual([["ask", { kind: "revoke", token: live }]])
  })

  it("says so when the person has no tokens, and loads before that", async () => {
    await mount(
      <AdminPersonTokensPanel data={null} error={null} userId={42} {...actions([])} />,
    )
    expect(has(`[aria-label="Loading API tokens and apps"]`)).toBe(true)
    await mount(<AdminPersonTokensPanel data={[]} error={null} userId={42} {...actions([])} />)
    expect(text(`[data-e2e="admin-person-api-tokens"]`)).toBe("No API tokens or apps.")
  })

  it("moves focus to the person's token count once a revoke goes through", async () => {
    const sending = { target: { kind: "revoke", token: live }, error: null, pending: true } as const
    const panel = (confirm: AdminTokensConfirmState) => (
      <AdminPersonTokensPanel
        data={[live, revoked]}
        error={null}
        userId={42}
        {...actions([])}
        confirm={confirm}
      />
    )
    await mount(panel(sending))
    await mount(panel(NO_CONFIRM))
    const count = find(`[data-e2e="admin-person-api-tokens-count"]`)
    expect(count.textContent).toBe("2 tokens and apps")
    expect(count.getAttribute("tabindex")).toBe("-1")
    expect(document.activeElement === count).toBe(true)
  })

  it("moves focus to the person's device count once a removal goes through", async () => {
    const at = "2026-10-01T10:00:00.000Z"
    const sending = {
      target: { kind: "remove-device", userId: 42, deviceId: 5, label: "phone123" },
      error: null,
      pending: true,
    } as const
    const panel = (confirm: AdminTokensConfirmState) => (
      <AdminPersonDevicesPanel
        data={[{ id: 6, label: "laptop9", createdAt: at, updatedAt: at }]}
        error={null}
        userId={42}
        {...actions([])}
        confirm={confirm}
      />
    )
    await mount(panel(sending))
    await mount(panel(NO_CONFIRM))
    const count = find(`[data-e2e="admin-person-devices-count"]`)
    expect(count.textContent).toBe("1 device")
    expect(count.getAttribute("tabindex")).toBe("-1")
    expect(document.activeElement === count).toBe(true)
  })

  it("lists the person's devices by name and asks to remove one by that name", async () => {
    const events: unknown[][] = []
    const device = {
      id: 5,
      label: "Safari on iPhone",
      createdAt: "2026-10-01T10:00:00.000Z",
      updatedAt: "2026-10-14T10:00:00.000Z",
    }
    await mount(
      <AdminPersonDevicesPanel data={[device]} error={null} userId={42} {...actions(events)} />,
    )
    expect(text(`[data-e2e="admin-person-device-5"]`)).toContain("Safari on iPhone")
    const remove = find(`[data-e2e="admin-person-device-remove-5"]`)
    expect(remove.getAttribute("aria-label")).toBe("Remove Safari on iPhone")
    await click(remove)
    expect(events).toEqual([[
      "ask",
      { kind: "remove-device", userId: 42, deviceId: 5, label: "Safari on iPhone" },
    ]])
  })

  it("names a device without a name Unknown device, in the row and the remove", async () => {
    const events: unknown[][] = []
    const at = "2026-10-01T10:00:00.000Z"
    await mount(
      <AdminPersonDevicesPanel
        data={[{ id: 5, label: "", createdAt: at, updatedAt: at }]}
        error={null}
        userId={42}
        {...actions(events)}
      />,
    )
    expect(text(`[data-e2e="admin-person-device-5"]`)).toContain("Unknown device")
    await click(find(`[data-e2e="admin-person-device-remove-5"]`))
    expect(events).toEqual([[
      "ask",
      { kind: "remove-device", userId: 42, deviceId: 5, label: "Unknown device" },
    ]])
  })

  it("offers no remove on the operator's own devices", async () => {
    const at = "2026-10-01T10:00:00.000Z"
    await mount(
      <AdminPersonDevicesPanel
        data={[{ id: 5, label: "phone123", createdAt: at, updatedAt: at }]}
        error={null}
        userId={OPERATOR_ID}
        {...actions([])}
      />,
    )
    expect(has(`[data-e2e="admin-person-device-5"]`)).toBe(true)
    expect(has(`[data-e2e="admin-person-device-remove-5"]`)).toBe(false)
  })

  it("confirms a device removal in a dialog naming the device", async () => {
    const events: unknown[][] = []
    const confirm = {
      target: { kind: "remove-device", userId: 42, deviceId: 5, label: "Safari on iPhone" },
      error: null,
      pending: false,
    } as const
    await mount(
      <AdminPersonDevicesPanel
        data={[]}
        error={null}
        userId={42}
        {...actions(events)}
        confirm={confirm}
      />,
    )
    expect(text(`[data-e2e="admin-person-devices"]`)).toBe("No devices get push notifications.")
    expect(text(`[data-e2e="admin-api-tokens-dialog"]`)).toContain(
      "Safari on iPhone stops getting push notifications.",
    )
    await click(find(`[data-e2e="admin-api-tokens-confirm"]`))
    expect(events).toEqual([["confirm"]])
  })

  it("lists notifications by kind with their read state and the counts", async () => {
    await mount(
      <AdminPersonNotificationsPanel
        data={{
          notifications: [
            { id: "2", kind: "group.removed", createdAt: "2026-10-15T10:00:00.000Z", readAt: null },
            {
              id: "1",
              kind: "some.future_kind",
              createdAt: "2026-10-14T10:00:00.000Z",
              readAt: "2026-10-14T11:00:00.000Z",
            },
          ],
          total: 60,
          unread: 1,
        }}
        error={null}
      />,
    )
    expect(text(`[data-e2e="admin-person-notifications-count"]`)).toBe(
      "60 notifications, 1 unread. The newest 2 are below.",
    )
    expect(text(`[data-e2e="admin-person-notification-2"]`)).toContain("Removed from a group")
    expect(text(`[data-e2e="admin-person-notification-2"]`)).toContain("Unread")
    expect(text(`[data-e2e="admin-person-notification-1"]`)).toContain("some.future_kind")
    expect(text(`[data-e2e="admin-person-notification-1"]`)).toContain("Read")
  })

  it("labels every known notification kind and shows unknown or prototype names as stored", async () => {
    const cases: [string, string][] = [
      [NotificationKind.InvitationReceived, `Invitation received`],
      [NotificationKind.RoleChanged, `Group role changed`],
      [NotificationKind.RemovedFromGroup, `Removed from a group`],
      [NotificationKind.OwnershipReceived, `Group handed over`],
      [NotificationKind.DataExportReady, `Data export ready`],
      [`some.future_kind`, `some.future_kind`],
      [`toString`, `toString`],
    ]
    await mount(
      <AdminPersonNotificationsPanel
        data={{
          notifications: cases.map(([kind], index) => ({
            id: String(index + 1),
            kind,
            createdAt: `2026-10-15T10:00:00.000Z`,
            readAt: null,
          })),
          total: cases.length,
          unread: cases.length,
        }}
        error={null}
      />,
    )
    cases.forEach(([kind, label], index) => {
      const row = text(`[data-e2e="admin-person-notification-${index + 1}"]`)
      expect({ kind, label: row.startsWith(label) ? label : row }).toEqual({ kind, label })
    })
  })

  it("shows a tab's read error in place of its list", async () => {
    await mount(<AdminPersonNotificationsPanel data={null} error="User not found" />)
    expect(document.body.textContent).toContain("User not found")
    expect(has(`[role="status"]`)).toBe(false)
  })
})

describe("the API tokens screens in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        {tokensPage().node}
        <AdminPersonTokensPanel
          data={[live, revoked]}
          error={null}
          userId={42}
          {...actions([])}
        />
        <AdminPersonNotificationsPanel
          data={{
            notifications: [
              {
                id: "2",
                kind: "group.removed",
                createdAt: "2026-10-15T10:00:00.000Z",
                readAt: null,
              },
            ],
            total: 60,
            unread: 1,
          }}
          error={null}
        />
      </I18nContext.Provider>,
    )
    expect(
      englishLeft(document.body, [
        `Ada Lovelace`,
        `AL`,
        `ada@example.com`,
        `ops@example.com`,
        live.name,
        revoked.name,
        mine.name,
        `Family`,
      ]),
    ).toEqual([])
  })
})
