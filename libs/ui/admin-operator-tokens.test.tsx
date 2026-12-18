/**
 * The operator area's operator tokens: the list page and the create page, driven in a browser DOM
 * (happy-dom): what each shows, which actions they offer, what they send through their callbacks
 * and where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { ApiTokenAccess } from "@domain/api-tokens"
import { UserRole } from "@domain/identity"
import type { OperatorToken } from "@domain/operator-tokens"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { ADMIN_PSEUDO, englishLeft } from "./i18n-testing.ts"
import { ADMIN_OPERATOR_TOKENS_PATH } from "./admin-api-tokens-screen.tsx"
import {
  ADMIN_OPERATOR_TOKEN_NEW_PATH,
  AdminOperatorTokenNewScreen,
  type AdminOperatorTokenNewScreenProps,
  AdminOperatorTokensScreen,
  type AdminOperatorTokensScreenProps,
  operatorTokenRoles,
} from "./admin-operator-tokens.tsx"

const window = new Window({ url: "http://admin.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    location: window.location,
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
async function mount(node: VNode): Promise<void> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(node, root!))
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
      new window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: 0,
      }) as unknown as Event,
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

async function submit(selector: string): Promise<void> {
  const form = find(selector).closest("form")!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

function focused(): string | null | undefined {
  const element = document.activeElement
  return element?.getAttribute("data-e2e") ?? element?.getAttribute("name") ?? element?.tagName
}

/** The texts an element's `aria-describedby` points at. */
function describedBy(selector: string): (string | null | undefined)[] {
  return (find(selector).getAttribute("aria-describedby") ?? "").split(" ")
    .map((id) => document.getElementById(id)?.textContent)
}

const OPERATOR = 1
const mine: OperatorToken = {
  id: "01920000-0000-7000-8000-000000000001",
  name: "Support bot",
  role: UserRole.OPERATOR,
  access: ApiTokenAccess.READ,
  createdBy: OPERATOR,
  createdAt: "2026-10-01T10:00:00.000Z",
  expiresAt: "2026-12-30T10:00:00.000Z",
  lastUsedAt: null,
}
const theirs: OperatorToken = {
  id: "01920000-0000-7000-8000-000000000002",
  name: "Billing agent",
  role: UserRole.SUPERVISOR,
  access: ApiTokenAccess.WRITE,
  createdBy: 7,
  createdAt: "2026-10-02T10:00:00.000Z",
  expiresAt: "2027-10-02T10:00:00.000Z",
  lastUsedAt: "2026-10-20T10:00:00.000Z",
}
const NO_CONFIRM = { target: null, error: null, pending: false }

function listProps(
  calls: unknown[][],
  props: Partial<AdminOperatorTokensScreenProps> = {},
): AdminOperatorTokensScreenProps {
  return {
    tokens: [mine, theirs],
    pending: false,
    error: null,
    operatorId: OPERATOR,
    canManage: true,
    confirm: NO_CONFIRM,
    onAsk: (token) => void calls.push(["ask", token.id]),
    onCloseConfirm: () => void calls.push(["close"]),
    onConfirm: () => void calls.push(["confirm"]),
    onRetry: () => void calls.push(["retry"]),
    navigate: (to) => void calls.push(["navigate", to]),
    ...props,
  }
}

describe("operatorTokenRoles", () => {
  it("offers an operator only the operator role", () => {
    expect(operatorTokenRoles(UserRole.OPERATOR)).toEqual([UserRole.OPERATOR])
  })

  it("offers a supervisor the operator and supervisor roles", () => {
    expect(operatorTokenRoles(UserRole.SUPERVISOR)).toEqual([
      UserRole.OPERATOR,
      UserRole.SUPERVISOR,
    ])
  })

  it("offers an administrator all three roles", () => {
    expect(operatorTokenRoles(UserRole.ADMIN)).toEqual([
      UserRole.OPERATOR,
      UserRole.SUPERVISOR,
      UserRole.ADMIN,
    ])
  })
})

describe("AdminOperatorTokensScreen", () => {
  it("lists each token with its role, access, maker, last use and expiry", async () => {
    await mount(<AdminOperatorTokensScreen {...listProps([])} />)
    expect(find("[data-e2e=admin-operator-tokens-title]").textContent).toBe("Operator tokens")
    const rows = [...document.querySelectorAll("[data-e2e=admin-operator-tokens-list] tbody tr")]
    expect(
      rows.map((row) => row.querySelector("[data-e2e=admin-operator-token-name]")?.textContent),
    ).toEqual(["Support bot", "Billing agent"])
    const cells = (row: Element) => [...row.querySelectorAll("td")].map((cell) => cell.textContent)
    expect(cells(rows[0]!).slice(1, 5)).toEqual(["Operator", "Read only", "You", "Never"])
    expect(cells(rows[1]!).slice(1, 3)).toEqual(["Supervisor", "Read and write"])
    expect(find("[data-e2e=admin-operator-token-creator-7]").getAttribute("href")).toBe("/users/7")
    expect(cells(rows[1]!)[4]).not.toBe("Never")
    expect(rows[1]!.querySelector("td:nth-child(6) time")).not.toBe(null)
  })

  it("offers New token in the page header, opening the create page", async () => {
    const calls: unknown[][] = []
    await mount(<AdminOperatorTokensScreen {...listProps(calls)} />)
    const action = find("[data-e2e=admin-operator-tokens-new]")
    expect(action.getAttribute("href")).toBe(ADMIN_OPERATOR_TOKEN_NEW_PATH)
    await click("[data-e2e=admin-operator-tokens-new]")
    expect(calls).toContainEqual(["navigate", ADMIN_OPERATOR_TOKEN_NEW_PATH])
  })

  it("hides New token and Revoke from the public demo's admin", async () => {
    await mount(<AdminOperatorTokensScreen {...listProps([], { canManage: false })} />)
    expect(has("[data-e2e=admin-operator-tokens-new]")).toBe(false)
    expect(has(`[data-e2e^=admin-operator-token-revoke-]`)).toBe(false)
    await mount(
      <AdminOperatorTokensScreen {...listProps([], { tokens: [], canManage: false })} />,
    )
    expect(find("[data-e2e=admin-operator-tokens-empty]").querySelector("a, button")).toBe(null)
  })

  it("says the list is empty in one sentence with New token as its action", async () => {
    await mount(<AdminOperatorTokensScreen {...listProps([], { tokens: [] })} />)
    const empty = find("[data-e2e=admin-operator-tokens-empty]")
    expect(empty.textContent).toContain("No operator tokens yet")
    expect(empty.querySelector("a")?.getAttribute("href")).toBe(ADMIN_OPERATOR_TOKEN_NEW_PATH)
  })

  it("says it is loading while the list is read", async () => {
    await mount(<AdminOperatorTokensScreen {...listProps([], { tokens: null })} />)
    expect(find(`[role=status]`).getAttribute("aria-label")).toBe("Loading operator tokens")
  })

  it("shows a failed read with a way to try again", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminOperatorTokensScreen
        {...listProps(calls, { tokens: null, error: "Something went wrong. Try again." })}
      />,
    )
    expect(find("[data-e2e=admin-operator-tokens-error]").textContent).toContain(
      "Something went wrong. Try again.",
    )
    await click("[data-e2e=admin-operator-tokens-error] button")
    expect(calls).toEqual([["retry"]])
  })

  it("asks before revoking, names the token, and sends the confirm only from the dialog", async () => {
    const calls: unknown[][] = []
    await mount(<AdminOperatorTokensScreen {...listProps(calls)} />)
    const revoke = find(`[data-e2e=admin-operator-token-revoke-${theirs.id}]`)
    expect(revoke.getAttribute("aria-label")).toBe("Revoke Billing agent")
    await click(`[data-e2e=admin-operator-token-revoke-${theirs.id}]`)
    expect(calls).toEqual([["ask", theirs.id]])

    await mount(
      <AdminOperatorTokensScreen
        {...listProps(calls, { confirm: { target: theirs, error: null, pending: false } })}
      />,
    )
    const dialog = find("[data-e2e=admin-operator-tokens-dialog]")
    expect(dialog.textContent).toContain("Revoke this operator token")
    expect(dialog.textContent).toContain("Billing agent")
    await click("[data-e2e=admin-operator-tokens-confirm]")
    expect(calls.at(-1)).toEqual(["confirm"])
  })

  it("shows the API's refusal in the dialog, such as a token already revoked", async () => {
    await mount(
      <AdminOperatorTokensScreen
        {...listProps([], {
          confirm: { target: theirs, error: "This token was already revoked.", pending: false },
        })}
      />,
    )
    expect(find("[data-e2e=admin-operator-tokens-dialog-error]").textContent).toContain(
      "This token was already revoked.",
    )
  })

  it("moves focus to the list's heading once a revoke succeeds", async () => {
    await mount(
      <AdminOperatorTokensScreen
        {...listProps([], { confirm: { target: theirs, error: null, pending: true } })}
      />,
    )
    await mount(
      <AdminOperatorTokensScreen {...listProps([], { tokens: [mine], confirm: NO_CONFIRM })} />,
    )
    expect(document.activeElement?.tagName).toBe("H2")
  })
})

const SECRET = "tpo_sentinel"
const NO_ERRORS = { name: null, role: null, password: null, form: null }
const EMPTY = {
  name: "",
  role: UserRole.OPERATOR,
  access: ApiTokenAccess.READ,
  expiresInDays: 90,
  password: "",
} as const

function newProps(
  calls: unknown[][],
  props: Partial<AdminOperatorTokenNewScreenProps> = {},
): AdminOperatorTokenNewScreenProps {
  return {
    values: EMPTY,
    roles: [UserRole.OPERATOR, UserRole.SUPERVISOR],
    onValueChange: (field, value) => void calls.push(["value", field, value]),
    errors: NO_ERRORS,
    pending: false,
    secret: null,
    onCreate: () => void calls.push(["create"]),
    onDone: () => void calls.push(["done"]),
    navigate: (to) => void calls.push(["navigate", to]),
    ...props,
  }
}

function radios(name: string): { value: string; checked: boolean }[] {
  return [...document.querySelectorAll<HTMLInputElement>(`[name=${name}]`)]
    .map((input) => ({ value: input.value, checked: input.checked }))
}

describe("AdminOperatorTokenNewScreen", () => {
  it("is a page titled New operator token with a way back to the list, never a dialog", async () => {
    await mount(<AdminOperatorTokenNewScreen {...newProps([])} />)
    expect(find("[data-e2e=admin-operator-token-new-title]").textContent).toBe(
      "New operator token",
    )
    expect(has("dialog")).toBe(false)
    expect(find("[data-e2e=admin-operator-token-cancel]").getAttribute("href")).toBe(
      ADMIN_OPERATOR_TOKENS_PATH,
    )
  })

  it("offers only the roles it is given, the lowest picked, and read-only access first", async () => {
    await mount(<AdminOperatorTokenNewScreen {...newProps([])} />)
    expect(radios("role")).toEqual([
      { value: String(UserRole.OPERATOR), checked: true },
      { value: String(UserRole.SUPERVISOR), checked: false },
    ])
    expect(find("[data-e2e=admin-operator-token-role]").textContent).toContain("Supervisor")
    expect(radios("access")).toEqual([
      { value: String(ApiTokenAccess.READ), checked: true },
      { value: String(ApiTokenAccess.WRITE), checked: false },
    ])
  })

  it("takes a name, role, access, lifetime and password, and submits through onCreate", async () => {
    const calls: unknown[][] = []
    await mount(<AdminOperatorTokenNewScreen {...newProps(calls)} />)
    expect(radios("expiresInDays").map((radio) => radio.value)).toEqual(["30", "90", "365"])
    await type("[data-e2e=admin-operator-token-name-input]", "Support bot")
    await act(() => find<HTMLInputElement>(`[name=role][value='${UserRole.SUPERVISOR}']`).click())
    await act(() =>
      find<HTMLInputElement>(`[name=access][value='${ApiTokenAccess.WRITE}']`).click()
    )
    await act(() => find<HTMLInputElement>("[name=expiresInDays][value='365']").click())
    await type("[data-e2e=admin-operator-token-password]", "Passw0rd!")
    await submit("[data-e2e=admin-operator-token-name-input]")
    expect(calls).toEqual([
      ["value", "name", "Support bot"],
      ["value", "role", UserRole.SUPERVISOR],
      ["value", "access", ApiTokenAccess.WRITE],
      ["value", "expiresInDays", 365],
      ["value", "password", "Passw0rd!"],
      ["create"],
    ])
    expect(find("[data-e2e=admin-operator-token-password]").getAttribute("type")).toBe("password")
  })

  it("moves focus to the name, the first field, when every field is refused", async () => {
    await mount(<AdminOperatorTokenNewScreen {...newProps([])} />)
    await mount(
      <AdminOperatorTokenNewScreen
        {...newProps([], {
          errors: {
            name: "Fill this in.",
            role: "Too high.",
            password: "Fill this in.",
            form: null,
          },
        })}
      />,
    )
    expect(focused()).toBe("admin-operator-token-name-input")
  })

  it("puts a role above the operator's own under the role, tied to it, and moves focus there", async () => {
    const message = "A token's role can be no higher than your own."
    await mount(<AdminOperatorTokenNewScreen {...newProps([])} />)
    await mount(
      <AdminOperatorTokenNewScreen
        {...newProps([], { errors: { ...NO_ERRORS, role: message } })}
      />,
    )
    expect(focused()).toBe("role")
    expect(describedBy(`[name=role][value='${UserRole.OPERATOR}']`)).toContain(message)
    expect(has("[data-e2e=admin-operator-token-error]")).toBe(false)
  })

  it("moves focus to the password when only it is refused, with the message tied to it", async () => {
    await mount(<AdminOperatorTokenNewScreen {...newProps([])} />)
    await mount(
      <AdminOperatorTokenNewScreen
        {...newProps([], { errors: { ...NO_ERRORS, password: "Wrong password. Try again." } })}
      />,
    )
    expect(focused()).toBe("admin-operator-token-password")
    expect(describedBy("[data-e2e=admin-operator-token-password]")).toContain(
      "Wrong password. Try again.",
    )
  })

  it("shows a refusal no field owns under the form and moves focus to it", async () => {
    await mount(<AdminOperatorTokenNewScreen {...newProps([])} />)
    await mount(
      <AdminOperatorTokenNewScreen
        {...newProps([], {
          errors: { ...NO_ERRORS, form: "Too many wrong passwords. Wait a while and try again." },
        })}
      />,
    )
    expect(find("[data-e2e=admin-operator-token-error]").textContent).toContain(
      "Too many wrong passwords",
    )
    expect(focused()).toBe("admin-operator-token-error")
  })

  it("shows the new secret once, left to right, in place of the form, then Done", async () => {
    const calls: unknown[][] = []
    await mount(<AdminOperatorTokenNewScreen {...newProps(calls, { secret: SECRET })} />)
    expect(find("[data-e2e=admin-operator-token-new-title]").textContent).toBe("Copy your token")
    const shown = find("[data-e2e=admin-operator-token-secret]")
    expect(shown.textContent).toContain(SECRET)
    expect(shown.querySelector("code")?.getAttribute("dir")).toBe("ltr")
    expect(has("form")).toBe(false)
    expect(document.activeElement?.closest("[data-e2e=admin-operator-token-secret]")).not.toBe(
      null,
    )
    await click("[data-e2e=admin-operator-token-done]")
    expect(calls).toEqual([["done"]])
    await mount(<AdminOperatorTokenNewScreen {...newProps(calls, { secret: null })} />)
    expect(document.body.textContent).not.toContain(SECRET)
  })
})

describe("the operator token screens in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminOperatorTokensScreen
          {...listProps([], { confirm: { target: theirs, error: null, pending: false } })}
        />
      </I18nContext.Provider>,
    )
    expect(englishLeft(document.body, [mine.name, theirs.name])).toEqual([])

    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminOperatorTokensScreen {...listProps([], { tokens: [] })} />
        <AdminOperatorTokenNewScreen {...newProps([])} />
      </I18nContext.Provider>,
    )
    expect(englishLeft(document.body)).toEqual([])

    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminOperatorTokenNewScreen {...newProps([], { secret: SECRET })} />
      </I18nContext.Provider>,
    )
    expect(englishLeft(document.body, [SECRET])).toEqual([])
  })
})
