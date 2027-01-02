/**
 * The people actions on the admin screens, driven in a browser DOM (happy-dom): the "You"
 * row, a person without a name shown once, the CSV export link, the role picker, the reset link,
 * ending one session from the Sessions tab, and which profile pictures are asked for and what an
 * unready one says.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import {
  ADMIN_NO_FILTER,
  ADMIN_PICTURE_PATH,
  type AdminUserDetail,
  type AdminUserFilter,
  type AdminUserRow,
  AuthAuditEventType,
  DEFAULT_PREFERENCES,
  PictureState,
  UserRole,
} from "@domain/identity"
import { AdminUsersScreen, type AdminUsersScreenProps } from "./users-screen.tsx"
import {
  adminUserPageCommands,
  AdminUserScreen,
  type AdminUserScreenProps,
} from "./user-screen.tsx"

import { I18nContext } from "@spy4x/preact-ui/i18n"
import { ADMIN_ENGLISH, ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"
const window = new Window({ url: "http://admin.localhost/" })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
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

/**
 * Mounts `node` and returns the `src` of every `<img>` it made, in order: the pictures a browser
 * would ask for. happy-dom loads no image, so an `Avatar` swaps its `<img>` for the initials at
 * once; the elements are kept from their creation, so a swapped one still counts.
 */
async function mountAsking(node: VNode): Promise<string[]> {
  const images: Element[] = []
  // Preact makes every element with `createElementNS`.
  const create = document.createElementNS
  document.createElementNS = ((namespace: string | null, tag: string, options?: unknown) => {
    const element = create.call(document, namespace, tag, options as ElementCreationOptions)
    if (tag.toLowerCase() === "img") images.push(element)
    return element
  }) as typeof document.createElementNS
  try {
    await mount(node)
  } finally {
    document.createElementNS = create
  }
  return images.map((image) => image.getAttribute("src") ?? "")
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

async function submit(selector: string): Promise<void> {
  const form = find(selector).closest("form")!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** How often `text` occurs in the text of `selector`. */
function occurrences(selector: string, text: string): number {
  return (find(selector).textContent ?? "").split(text).length - 1
}

const ada: AdminUserRow = {
  id: 42,
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@example.com",
  role: UserRole.VIEWER,
  blockedAt: null,
  createdAt: "2026-10-01T10:00:00.000Z",
  lastSeenAt: null,
}
const nameless: AdminUserRow = { ...ada, id: 44, firstName: "", lastName: "", email: "x@a.test" }
const PICTURE = "0190a000-0000-7000-8000-0000000000a1"
const me: AdminUserRow = { ...ada, id: 7, firstName: "Olga", lastName: "Ops", email: "o@a.test" }

function listProps(props: Partial<AdminUsersScreenProps> = {}) {
  return {
    filter: ADMIN_NO_FILTER,
    list: { users: [ada, nameless, me], total: 3, page: 1, pageSize: 25 },
    pending: false,
    error: null,
    onSearch: () => {},
    onPage: () => {},
    ...props,
  } satisfies AdminUsersScreenProps
}

describe("the admin user list, with the people actions", () => {
  it("sorts from the phone menu on page one, keeping secondary rules only for direction changes", async () => {
    const filter: AdminUserFilter = {
      query: "ada",
      blocked: "blocked",
      account: "full",
      role: UserRole.OPERATOR,
      page: 3,
      sort: [],
    }
    const calls: AdminUserFilter[] = []
    const onSearch = (next: AdminUserFilter) => calls.push(next)
    await mount(<AdminUsersScreen {...listProps({ filter, onSearch })} />)
    const trigger = "[data-e2e=filter-sort]"
    expect(find(trigger).textContent).toContain("Created, Newest first")
    await click(trigger)
    async function choose(label: string) {
      const item = [...document.querySelectorAll<HTMLElement>("[role=menuitemradio]")]
        .find((button) => button.textContent === label)
      if (!item) throw new Error(`Missing sort choice: ${label}`)
      await act(() => item.click())
    }
    await choose("Oldest first")
    await choose("Person")
    await choose("Last seen")
    await choose("Role")
    const first = { ...filter, page: 1 }
    expect(calls).toEqual([
      { ...first, sort: [{ key: "createdAt", direction: "asc" }] },
      { ...first, sort: [{ key: "name", direction: "asc" }] },
      { ...first, sort: [{ key: "lastSeenAt", direction: "desc" }] },
      { ...first, sort: [{ key: "role", direction: "asc" }] },
    ])
    const tie = { key: "name", direction: "desc" } as const
    const sorted = { ...filter, sort: [...calls[3].sort, tie] }
    await mount(<AdminUsersScreen {...listProps({ filter: sorted, onSearch })} />)
    expect(find(trigger).textContent).toContain("Role, Viewer first")
    await choose("Role")
    await choose("Viewer first")
    await choose("Admin first")
    await choose("Created")
    expect(calls.slice(4)).toEqual([
      { ...first, sort: [{ key: "role", direction: "desc" }, tie] },
      { ...first, sort: [{ key: "createdAt", direction: "desc" }] },
    ])
  })

  it("shows a person who set no name by their address once, and a named one with both", async () => {
    await mount(<AdminUsersScreen {...listProps()} />)

    expect(find("[data-e2e=admin-user-44]").textContent).toBe("x@a.test")
    expect(occurrences("[data-e2e=admin-users-list]", "x@a.test")).toBe(1)
    expect(occurrences("[data-e2e=admin-users-list]", "ada@example.com")).toBe(1)
    expect(find("[data-e2e=admin-user-42]").textContent).toBe("Ada Lovelace")
  })

  it("asks only for the pictures that are ready, so the others show initials", async () => {
    const users = [
      { ...ada, pictureId: PICTURE, pictureState: PictureState.Ready },
      { ...nameless, pictureId: `${PICTURE.slice(0, -1)}2`, pictureState: PictureState.Preparing },
      { ...me, pictureId: `${PICTURE.slice(0, -1)}3`, pictureState: PictureState.Refused },
    ]
    const asked = await mountAsking(
      <AdminUsersScreen {...listProps({ list: { users, total: 3, page: 1, pageSize: 25 } })} />,
    )
    expect(asked).toEqual([`${ADMIN_PICTURE_PATH}/${PICTURE}`])
  })

  it("marks the operator's own row as You, and no other row", async () => {
    await mount(<AdminUsersScreen {...listProps({ operatorId: 7 })} />)

    const marks = [...document.querySelectorAll("[data-e2e=admin-user-you]")]
    expect(marks.map((mark) => mark.closest("tr")?.textContent?.includes("Olga Ops"))).toEqual([
      true,
    ])

    await mount(<AdminUsersScreen {...listProps({ operatorId: undefined })} />)
    expect(has("[data-e2e=admin-user-you]")).toBe(false)
  })

  it("offers the filtered list as a CSV download, and no button without a link", async () => {
    const href = "/api/admin/users/export.csv?q=ada"
    await mount(<AdminUsersScreen {...listProps({ exportHref: href })} />)

    const link = find<HTMLAnchorElement>("[data-e2e=admin-users-export]")
    expect(link.tagName).toBe("A")
    expect(link.getAttribute("href")).toBe(href)
    expect(link.hasAttribute("download")).toBe(true)

    await mount(<AdminUsersScreen {...listProps({ exportHref: undefined })} />)
    expect(has("[data-e2e=admin-users-export]")).toBe(false)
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
  sessions: [
    {
      id: 9,
      deviceName: "Firefox on Linux",
      ipHint: "203.0.113.x",
      createdAt: "2026-10-01T10:00:00.000Z",
      lastUsedAt: "2026-10-14T10:00:00.000Z",
    },
    {
      id: 10,
      deviceName: "Safari on iPhone",
      ipHint: null,
      createdAt: "2026-10-02T10:00:00.000Z",
      lastUsedAt: "2026-10-15T10:00:00.000Z",
    },
  ],
  groups: [],
  audits: [],
  trialUsedAt: null,
  twoFactorOn: false,
  preferences: {
    value: DEFAULT_PREFERENCES,
    version: 0,
    updatedAt: null,
    firstTimeZone: null,
    firstLocale: null,
  },
}

const operator = { id: 7, role: UserRole.OPERATOR }
const administrator = { id: 7, role: UserRole.ADMIN }

function userProps(calls: unknown[][], props: Partial<AdminUserScreenProps> = {}) {
  return {
    detail,
    error: null,
    operator,
    tab: "overview",
    onTab: () => {},
    dialog: null,
    onOpenDialog: (action, sessionId) =>
      void calls.push(sessionId === undefined ? ["open", action] : ["open", action, sessionId]),
    onCloseDialog: () => void calls.push(["close"]),
    actionError: null,
    pending: false,
    onAction: (action, input) => void calls.push(["action", action, input]),
    ...props,
  } satisfies AdminUserScreenProps
}

describe("one person in the admin app, with the people actions", () => {
  it("shows the address under the name only when the person has a name", async () => {
    await mount(<AdminUserScreen {...userProps([])} />)
    expect(occurrences("[data-e2e=page-header]", "ada@example.com")).toBe(1)

    await mount(
      <AdminUserScreen
        {...userProps([], {
          detail: { ...detail, user: { ...nameless, email: "ada@example.com" } },
        })}
      />,
    )
    expect(find("[data-e2e=admin-user-title]").textContent).toBe("ada@example.com")
    expect(occurrences("[data-e2e=page-header]", "ada@example.com")).toBe(1)
  })

  it("offers Change role to an administrator only, and opens its dialog", async () => {
    await mount(<AdminUserScreen {...userProps([])} />)
    expect(has("[data-e2e=admin-change-role-open]")).toBe(false)

    const calls: unknown[][] = []
    await mount(<AdminUserScreen {...userProps(calls, { operator: administrator })} />)
    await click("[data-e2e=admin-change-role-open]")
    expect(calls).toEqual([["open", "change-role"]])
  })

  it("marks the current role and sends the selected role only once while pending", async () => {
    const calls: unknown[][] = []
    const props = userProps(calls, { operator: administrator, dialog: "change-role" })
    await mount(<AdminUserScreen {...props} />)
    expect(find(`[data-e2e=admin-action-dialog] h2`).textContent).toBe(`Change Ada Lovelace's role`)
    const radios = [...document.querySelectorAll<HTMLInputElement>("[name=role]")]
    // Drawn as choice chips: each radio hides inside a chip a thumb can hit.
    expect(radios.map((radio) => radio.className)).toEqual(["sr-only", "sr-only", "sr-only"])
    expect(
      [...find("[data-e2e=admin-role-picker]").querySelectorAll("label")]
        .every((label) => label.className.includes("min-h-11")),
    ).toBe(true)
    expect(radios.map((radio) => [radio.value, radio.checked, radio.closest(`label`)?.textContent]))
      .toEqual([
        [String(UserRole.VIEWER), true, `Viewer (now)`],
        [String(UserRole.OPERATOR), false, `Operator`],
        [String(UserRole.SUPERVISOR), false, `Supervisor`],
      ])
    // The role the person has already changes nothing, so the button waits for another.
    expect(find<HTMLButtonElement>("[data-e2e=admin-action-submit]").disabled).toBe(true)

    await act(() => {
      radios[2].click()
    })
    expect(find<HTMLButtonElement>("[data-e2e=admin-action-submit]").disabled).toBe(false)
    await submit("[data-e2e=admin-action-submit]")
    expect(calls).toEqual([["action", "change-role", { role: UserRole.SUPERVISOR }]])

    await mount(<AdminUserScreen {...props} pending />)
    const button = find<HTMLButtonElement>("[data-e2e=admin-action-submit]")
    await submit("[data-e2e=admin-action-submit]")
    expect(calls).toHaveLength(1)
    expect(button.textContent).toBe("Changing…")
    expect(button.getAttribute("aria-busy")).toBe("true")
  })

  it("names the reset address and refuses to send a second link while pending", async () => {
    const calls: unknown[][] = []
    await mount(<AdminUserScreen {...userProps(calls)} />)
    await click("[data-e2e=admin-password-reset-open]")
    expect(calls).toEqual([["open", "password-reset"]])

    const props = userProps(calls, { dialog: "password-reset" })
    await mount(<AdminUserScreen {...props} />)
    expect(find("[data-e2e=admin-action-dialog]").textContent).toContain("ada@example.com")
    await click("[data-e2e=admin-action-submit]")
    expect(calls).toEqual([["open", "password-reset"], ["action", "password-reset", undefined]])

    await mount(<AdminUserScreen {...props} pending />)
    const button = find<HTMLButtonElement>("[data-e2e=admin-action-submit]")
    await act(() => button.click())
    expect(calls).toHaveLength(2)
    expect(button.textContent).toBe("Sending…")
    expect(button.getAttribute("aria-busy")).toBe("true")
  })

  it("offers to remove a profile picture only when there is one, and sends the removal", async () => {
    await mount(<AdminUserScreen {...userProps([])} />)
    expect(has("[data-e2e=admin-remove-picture-open]")).toBe(false)
    expect(find("[data-e2e=admin-user-picture]").textContent).toContain("None")

    const calls: unknown[][] = []
    const pictured = {
      ...detail,
      user: { ...ada, pictureId: "0190a000-0000-7000-8000-0000000000a1" },
    }
    await mount(<AdminUserScreen {...userProps(calls, { detail: pictured })} />)
    // happy-dom loads no image, so the Avatar falls back to initials: the row stops saying None.
    expect(find("[data-e2e=admin-user-picture]").textContent).not.toContain("None")
    await click("[data-e2e=admin-remove-picture-open]")
    expect(calls).toEqual([["open", "remove-picture"]])

    await mount(
      <AdminUserScreen {...userProps(calls, { detail: pictured, dialog: "remove-picture" })} />,
    )
    const dialog = find("[data-e2e=admin-action-dialog]").textContent
    expect(dialog).toContain("Remove their profile picture?")
    expect(dialog).toContain("Their initials show instead, everywhere. They can upload a new one.")
    await click("[data-e2e=admin-action-submit]")
    expect(calls.at(-1)).toEqual(["action", "remove-picture", undefined])
  })

  for (
    const [label, pictureState, shown, words] of [
      ["ready", PictureState.Ready, true, null],
      ["still being prepared", PictureState.Preparing, false, "Preparing the picture…"],
      ["refused", PictureState.Refused, false, "This picture could not be used."],
    ] as const
  ) {
    it(`a picture ${label}: the page asks for it only once ready, names its state and offers its removal`, async () => {
      const user = { ...ada, pictureId: PICTURE, pictureState }
      const asked = await mountAsking(
        <AdminUserScreen {...userProps([], { detail: { ...detail, user } })} />,
      )

      // The header's mark and the row's avatar both ask for it, or neither does.
      expect(asked).toEqual(
        shown ? [`${ADMIN_PICTURE_PATH}/${PICTURE}`, `${ADMIN_PICTURE_PATH}/${PICTURE}`] : [],
      )
      const state = document.querySelector("[data-e2e=admin-user-picture-state]")
      expect(state?.textContent ?? null).toBe(words)
      expect(find("[data-e2e=admin-user-picture]").textContent).not.toContain("None")
      expect(has("[data-e2e=admin-remove-picture-open]")).toBe(true)
    })
  }

  it("asks for no picture and names no state for a person without one", async () => {
    expect(await mountAsking(<AdminUserScreen {...userProps([])} />)).toEqual([])
    expect(has("[data-e2e=admin-user-picture-state]")).toBe(false)
  })

  it("disables the reset link, saying why, for a person with no password address", async () => {
    const noPassword = {
      ...detail,
      methods: [{ ...detail.methods[0], method: "oauth:github" }],
    }
    await mount(<AdminUserScreen {...userProps([], { detail: noPassword })} />)

    const item = find<HTMLButtonElement>("[data-e2e=admin-password-reset-open]")
    expect(item.disabled || item.getAttribute("aria-disabled") === "true").toBe(true)
    expect(item.textContent).toContain("Needs a password sign-in with an email")
  })

  const enrolled = { ...detail, twoFactorOn: true }

  for (
    const [target, screen, shown] of [
      ["a lower role with two-factor on", { detail: enrolled }, true],
      ["a lower role with two-factor off", {}, false],
      [
        "a blocked lower role with two-factor on",
        { detail: { ...enrolled, user: { ...ada, blockedAt: "2026-10-10T10:00:00.000Z" } } },
        true,
      ],
      [
        "the operator's own role",
        { detail: { ...enrolled, user: { ...ada, role: UserRole.OPERATOR } } },
        false,
      ],
      [
        "a higher role",
        { detail: { ...enrolled, user: { ...ada, role: UserRole.ADMIN } } },
        false,
      ],
      ["the operator themselves", { detail: { ...enrolled, user: { ...ada, id: 7 } } }, false],
    ] as const
  ) {
    it(`${shown ? "offers" : "does not offer"} Turn off two-factor for ${target}`, async () => {
      await mount(<AdminUserScreen {...userProps([], screen)} />)
      expect(has("[data-e2e=admin-reset-totp-open]")).toBe(shown)
    })
  }

  it("opens the Turn off two-factor dialog from the entry after the password reset", async () => {
    const calls: unknown[][] = []
    await mount(<AdminUserScreen {...userProps(calls, { detail: enrolled })} />)
    const entries = [...document.querySelectorAll("[data-e2e$=-open]")]
      .map((entry) => entry.getAttribute("data-e2e"))
    expect(entries[entries.indexOf("admin-password-reset-open") + 1]).toBe("admin-reset-totp-open")

    await click("[data-e2e=admin-reset-totp-open]")
    expect(calls).toEqual([["open", "reset-totp"]])
  })

  it("says whose two-factor is turned off, by name and address, and sends the action once", async () => {
    const calls: unknown[][] = []
    const actionError = "This user has no confirmed authenticator"
    await mount(
      <AdminUserScreen
        {...userProps(calls, { detail: enrolled, dialog: "reset-totp", actionError })}
      />,
    )

    const dialog = find("[data-e2e=admin-action-dialog]")
    expect(dialog.querySelector("h2")?.textContent).toBe("Turn off two-factor for Ada Lovelace?")
    expect(dialog.textContent).toContain("They're signed out everywhere right away")
    expect(dialog.textContent).toContain(actionError)
    const person = dialog.querySelector("[data-e2e=admin-action-person]")
    expect(person?.textContent).toBe("ada@example.com")

    await click("[data-e2e=admin-action-submit]")
    expect(calls).toEqual([["action", "reset-totp", undefined]])
  })

  it("repeats no address in the dialog for a person shown by their address", async () => {
    await mount(
      <AdminUserScreen
        {...userProps([], { detail: { ...enrolled, user: nameless }, dialog: "reset-totp" })}
      />,
    )
    expect(has("[data-e2e=admin-action-dialog]")).toBe(true)
    expect(has("[data-e2e=admin-action-person]")).toBe(false)
  })

  it("neither sends again nor cancels while two-factor is being turned off", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminUserScreen
        {...userProps(calls, { detail: enrolled, dialog: "reset-totp", pending: true })}
      />,
    )
    const submit = find("[data-e2e=admin-action-submit]")
    expect(submit.getAttribute("aria-busy")).toBe("true")
    expect(submit.textContent).toContain("Turning off…")

    await click("[data-e2e=admin-action-submit]")
    await click("[data-e2e=confirm-dialog-cancel]")
    expect(calls).toEqual([])
  })

  it("ends one session from its row, or all of them, from the Sessions tab", async () => {
    const calls: unknown[][] = []
    await mount(<AdminUserScreen {...userProps(calls, { tab: "sessions" })} />)

    const ends = [...document.querySelectorAll("[data-e2e=admin-session-end-open]")]
    expect(ends.map((end) => end.getAttribute("aria-label"))).toEqual([
      "End the session on Firefox on Linux",
      "End the session on Safari on iPhone",
    ])
    await click("[data-e2e=admin-session-10] [data-e2e=admin-session-end-open]")
    await click("[data-e2e=admin-sessions-end-all-open]")
    expect(calls).toEqual([["open", "end-session", 10], ["open", "end-sessions"]])
  })

  it("offers no session's end on the operator's own account", async () => {
    await mount(
      <AdminUserScreen
        {...userProps([], { tab: "sessions", detail: { ...detail, user: { ...ada, id: 7 } } })}
      />,
    )
    expect(has("[data-e2e=admin-user-sessions]")).toBe(true)
    expect(has("[data-e2e=admin-session-end-open]")).toBe(false)
    expect(has("[data-e2e=admin-sessions-end-all-open]")).toBe(false)
  })

  it("names the device in the dialog that ends one session, and sends its id", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminUserScreen {...userProps(calls, { dialog: "end-session", dialogSessionId: 9 })} />,
    )
    expect(find("[data-e2e=admin-action-session]").textContent).toBe(
      "Firefox on Linux · 203.0.113.x",
    )
    await click("[data-e2e=admin-action-submit]")
    expect(calls).toEqual([["action", "end-session", { sessionId: 9 }]])
  })

  it("titles the new audit events on the Activity tab and names who acted", async () => {
    const audits = [
      [AuthAuditEventType.USER_ROLE_CHANGED, "operator:7 from viewer to operator"],
      [AuthAuditEventType.PASSWORD_RESET_SENT, "operator:7"],
      [AuthAuditEventType.USERS_EXPORTED, "operator:7 q=ada"],
      [AuthAuditEventType.PICTURE_REMOVED_BY_OPERATOR, "operator:7"],
      [AuthAuditEventType.WEEKLY_DIGEST_TURNED_OFF_BY_OPERATOR, "operator:7"],
      [AuthAuditEventType.OPERATOR_TOKEN_MCP_CALL, "token-1 tool=list_jobs"],
    ] as const
    await mount(
      <AdminUserScreen
        {...userProps([], {
          tab: "activity",
          detail: {
            ...detail,
            audits: audits.map(([eventType, identifier], index) => ({
              id: index + 1,
              eventType,
              identifier,
              ip: null,
              createdAt: "2026-10-13T10:00:00.000Z",
            })),
          },
        })}
      />,
    )
    const text = find("[data-e2e=admin-user-audits]").textContent
    for (
      const title of [
        "Role changed",
        "operator:7 from viewer to operator",
        "Password-reset email sent by an operator",
        "User list exported",
        "Profile picture removed by an operator",
        "Weekly digest turned off by an operator",
        "Agent used a tool with an operator token",
        "operator:7 q=ada",
      ]
    ) {
      expect([title, text?.includes(title)]).toEqual([title, true])
    }
  })
})

const hostile = `<b>م${"x".repeat(200)}`
const billed = {
  ...detail,
  groups: [
    { id: "g-1", name: "Acme", role: 4, billingContinues: true },
    { id: "g-2", name: "Member only", role: 2, billingContinues: false },
    { id: "g-3", name: "Never asked", role: 4 },
    { id: "g/4", name: hostile, role: 4, billingContinues: true },
  ],
}
const WARNING = "[data-e2e=admin-block-billing]"

describe("the block dialog of an owner who is still billed", () => {
  it("lists only the billed groups, in order, as text, after a refusal", async () => {
    const actionError = "This user is already blocked"
    await mount(
      <AdminUserScreen {...userProps([], { detail: billed, dialog: "block", actionError })} />,
    )

    const links = [...find(WARNING).querySelectorAll("a")]
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Acme", "/billing/g-1"],
      [hostile, "/billing/g%2F4"],
    ])
    expect(find(WARNING).textContent).toContain("charges can continue")
    const text = find("[data-e2e=admin-action-dialog]").textContent ?? ""
    expect(text.indexOf(actionError)).toBeGreaterThan(-1)
    expect(text.indexOf(actionError)).toBeLessThan(text.indexOf("Blocking doesn't cancel"))
  })

  it("stays as before with no billed group", async () => {
    await mount(<AdminUserScreen {...userProps([], { dialog: "block" })} />)
    const before = find("[data-e2e=admin-action-dialog]").textContent
    const groups = billed.groups.slice(1, 3)
    await mount(
      <AdminUserScreen {...userProps([], { detail: { ...detail, groups }, dialog: "block" })} />,
    )

    expect(has(WARNING)).toBe(false)
    expect(find("[data-e2e=admin-action-dialog]").textContent).toBe(before)
  })

  it("warns in no other action's dialog", async () => {
    const others = "unblock end-sessions end-session change-role password-reset reset-totp " +
      "delete-guest unlink-telegram remove-picture view-as"
    for (const dialog of others.split(" ") as AdminUserScreenProps["dialog"][]) {
      const props = { detail: billed, dialog, operator: administrator }
      await mount(<AdminUserScreen {...userProps([], props)} />)
      expect([dialog, has("[data-e2e=admin-action-dialog]"), has(WARNING)])
        .toEqual([dialog, true, false])
    }
  })

  it("opens a group's billing page without blocking", async () => {
    const calls: unknown[][] = []
    const navigate = (href: string) => void calls.push(["navigate", href])
    await mount(
      <AdminUserScreen {...userProps(calls, { detail: billed, dialog: "block", navigate })} />,
    )
    await click("[data-e2e=admin-block-billing-g-1]")
    expect(calls).toEqual([["navigate", "/billing/g-1"]])
  })
})

describe("the person's actions in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminUserScreen {...userProps([], { dialog: "password-reset" })} />
        <AdminUserScreen {...userProps([], { operator: administrator, dialog: "change-role" })} />
        <AdminUserScreen {...userProps([], { dialog: "end-session", dialogSessionId: 9 })} />
        <AdminUserScreen {...userProps([], { detail: billed, dialog: "block" })} />
        <AdminUserScreen {...userProps([], { dialog: "end-sessions" })} />
        <AdminUserScreen
          {...userProps([], { detail: { ...detail, twoFactorOn: true }, dialog: "reset-totp" })}
        />
      </I18nContext.Provider>,
    )
    expect(has(WARNING)).toBe(true)
    expect(englishLeft(document.body, [
      `Ada Lovelace`,
      `AL`,
      `ada@example.com`,
      `Firefox on Linux`,
      `Acme`,
      hostile,
    ])).toEqual([])
  })
})

describe("the person page's palette commands", () => {
  const DATA_EXPORTS = { id: `data-exports`, key: `AdminPersonTab.dataExports` }

  /** The commands for `page`, with every tab and dialog they ask for recorded in `calls`. */
  function commands(
    page: Partial<Parameters<typeof adminUserPageCommands>[1]>,
    calls: unknown[][] = [],
  ) {
    return adminUserPageCommands(ADMIN_ENGLISH, {
      detail,
      operator,
      extraTabs: [DATA_EXPORTS],
      ...page,
    }, {
      onTab: (tab) => void calls.push([`tab`, tab]),
      onOpenDialog: (action) => void calls.push([`open`, action]),
    })
  }
  const actionIds = (page: Partial<Parameters<typeof adminUserPageCommands>[1]>) =>
    commands(page).map((command) => command.id).filter((id) => !id.startsWith(`user-tab-`))

  it("lists a command per tab, the modules' tabs included, before the menu's actions", () => {
    expect(commands({ operator: administrator }).map((command) => command.label)).toEqual([
      "Overview",
      "Sign-in methods",
      "Sessions",
      "Groups",
      "Activity",
      "Data exports",
      "Block",
      "End all sessions",
      "Change role",
      "Send password-reset email",
    ])
  })

  it("offers nothing while the person is not shown", () => {
    expect(commands({ detail: null })).toEqual([])
  })

  it("offers no action on the operator themselves, nor on a role at or above theirs", () => {
    expect(actionIds({ detail: { ...detail, user: { ...ada, id: operator.id } } })).toEqual([])
    expect(actionIds({ detail: { ...detail, user: { ...ada, role: UserRole.OPERATOR } } }))
      .toEqual([])
    expect(actionIds({ detail: { ...detail, user: { ...ada, role: UserRole.ADMIN } } }))
      .toEqual([])
  })

  it("offers Unblock and not Block for a blocked person", () => {
    const blocked = { ...detail, user: { ...ada, blockedAt: "2026-10-10T10:00:00.000Z" } }
    expect(actionIds({ detail: blocked })).toEqual([
      `user-unblock`,
      `user-end-sessions`,
      `user-password-reset`,
    ])
  })

  it("offers Change role to an administrator only", () => {
    expect(actionIds({ operator })).not.toContain(`user-change-role`)
    expect(actionIds({ operator: administrator })).toContain(`user-change-role`)
  })

  it("offers no password reset without an address to send it to", () => {
    expect(actionIds({ detail: { ...detail, methods: [] } })).not.toContain(`user-password-reset`)
  })

  it("only opens the confirmation of Block, End all sessions and Change role, as the menu does", () => {
    const calls: unknown[][] = []
    for (const command of commands({ operator: administrator }, calls)) command.run()
    expect(calls).toEqual([
      [`tab`, `overview`],
      [`tab`, `methods`],
      [`tab`, `sessions`],
      [`tab`, `groups`],
      [`tab`, `activity`],
      [`tab`, `data-exports`],
      [`open`, `block`],
      [`open`, `end-sessions`],
      [`open`, `change-role`],
      [`open`, `password-reset`],
    ])
  })

  it("finds Block by its English name and by Russian words", () => {
    const block = commands({}).find((command) => command.id === `user-block`)!
    expect(block.englishWords).toEqual([`Block`])
    expect(block.aliases).toContain(`заблокировать`)
  })
})
