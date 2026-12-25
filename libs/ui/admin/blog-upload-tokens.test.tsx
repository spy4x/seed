/**
 * The operator area's blog upload tokens: the list page and the create page, driven in a browser
 * DOM (happy-dom): what each shows, which actions they offer, what they send through their
 * callbacks and where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import type { BlogUploadToken } from "@domain/blog"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"
import {
  ADMIN_BLOG_UPLOAD_TOKEN_NEW_PATH,
  AdminBlogUploadTokenNewScreen,
  type AdminBlogUploadTokenNewScreenProps,
  AdminBlogUploadTokensScreen,
  type AdminBlogUploadTokensScreenProps,
} from "./blog-upload-tokens.tsx"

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
  return element?.getAttribute("data-e2e") ?? element?.tagName
}

const OPERATOR = 1
const mine: BlogUploadToken = {
  id: "01920000-0000-7000-8000-000000000001",
  name: "Studio laptop",
  createdBy: OPERATOR,
  createdAt: "2026-10-01T10:00:00.000Z",
  expiresAt: "2026-12-30T10:00:00.000Z",
  lastUsedAt: null,
}
const theirs: BlogUploadToken = {
  id: "01920000-0000-7000-8000-000000000002",
  name: "Editing rig",
  createdBy: 7,
  createdAt: "2026-10-02T10:00:00.000Z",
  expiresAt: "2027-10-02T10:00:00.000Z",
  lastUsedAt: "2026-10-20T10:00:00.000Z",
}
const NO_CONFIRM = { target: null, error: null, pending: false }

function listProps(
  calls: unknown[][],
  props: Partial<AdminBlogUploadTokensScreenProps> = {},
): AdminBlogUploadTokensScreenProps {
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

describe("AdminBlogUploadTokensScreen", () => {
  it("lists each token with who made it, when it was last used and when it expires", async () => {
    await mount(<AdminBlogUploadTokensScreen {...listProps([])} />)
    expect(find("[data-e2e=admin-upload-tokens-title]").textContent).toBe("Blog upload tokens")
    const rows = [...document.querySelectorAll("[data-e2e=admin-upload-tokens-list] tbody tr")]
    expect(rows.map((row) => row.querySelector("[data-e2e=admin-upload-token-name]")?.textContent))
      .toEqual(["Studio laptop", "Editing rig"])
    const cells = (row: Element) => [...row.querySelectorAll("td")].map((cell) => cell.textContent)
    // Own token: "You", and "Never" while unused.
    expect(cells(rows[0]!)[1]).toBe("You")
    expect(cells(rows[0]!)[3]).toBe("Never")
    // Another operator's: a link to their page, and a last use.
    expect(find("[data-e2e=admin-upload-token-creator-7]").getAttribute("href")).toBe("/users/7")
    expect(cells(rows[1]!)[3]).not.toBe("Never")
    expect(rows[1]!.querySelector("td:nth-child(5) time")).not.toBe(null)
  })

  it("offers New token in the page header, opening the create page", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogUploadTokensScreen {...listProps(calls)} />)
    const action = find("[data-e2e=admin-upload-tokens-new]")
    expect(action.getAttribute("href")).toBe(ADMIN_BLOG_UPLOAD_TOKEN_NEW_PATH)
    await click("[data-e2e=admin-upload-tokens-new]")
    expect(calls).toContainEqual(["navigate", ADMIN_BLOG_UPLOAD_TOKEN_NEW_PATH])
  })

  it("hides New token and Revoke from an operator who may not manage tokens, the public demo's admin", async () => {
    await mount(<AdminBlogUploadTokensScreen {...listProps([], { canManage: false })} />)
    expect(has("[data-e2e=admin-upload-tokens-new]")).toBe(false)
    expect(has(`[data-e2e^=admin-upload-token-revoke-]`)).toBe(false)
    await mount(
      <AdminBlogUploadTokensScreen {...listProps([], { tokens: [], canManage: false })} />,
    )
    expect(find("[data-e2e=admin-upload-tokens-empty]").querySelector("a, button")).toBe(null)
  })

  it("says the list is empty in one sentence with New token as its action", async () => {
    await mount(<AdminBlogUploadTokensScreen {...listProps([], { tokens: [] })} />)
    const empty = find("[data-e2e=admin-upload-tokens-empty]")
    expect(empty.textContent).toContain("No upload tokens yet")
    expect(empty.querySelector("a")?.getAttribute("href")).toBe(ADMIN_BLOG_UPLOAD_TOKEN_NEW_PATH)
  })

  it("says it is loading while the list is read", async () => {
    await mount(<AdminBlogUploadTokensScreen {...listProps([], { tokens: null })} />)
    expect(find(`[role=status]`).getAttribute("aria-label")).toBe("Loading upload tokens")
  })

  it("shows a failed read with a way to try again", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminBlogUploadTokensScreen
        {...listProps(calls, { tokens: null, error: "Something went wrong. Try again." })}
      />,
    )
    const error = find("[data-e2e=admin-upload-tokens-error]")
    expect(error.textContent).toContain("Something went wrong. Try again.")
    await click("[data-e2e=admin-upload-tokens-error] button")
    expect(calls).toEqual([["retry"]])
    expect(has(`[role=status][aria-label="Loading upload tokens"]`)).toBe(false)
  })

  it("asks before revoking, names the token, and sends the confirm", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogUploadTokensScreen {...listProps(calls)} />)
    const revoke = find(`[data-e2e=admin-upload-token-revoke-${theirs.id}]`)
    expect(revoke.getAttribute("aria-label")).toBe("Revoke Editing rig")
    await click(`[data-e2e=admin-upload-token-revoke-${theirs.id}]`)
    expect(calls).toEqual([["ask", theirs.id]])

    await mount(
      <AdminBlogUploadTokensScreen
        {...listProps(calls, { confirm: { target: theirs, error: null, pending: false } })}
      />,
    )
    expect(find("[data-e2e=admin-upload-tokens-dialog]").textContent).toContain("Editing rig")
    await click("[data-e2e=admin-upload-tokens-confirm]")
    expect(calls.at(-1)).toEqual(["confirm"])
  })

  it("shows the API's refusal in the dialog, such as a token already revoked", async () => {
    await mount(
      <AdminBlogUploadTokensScreen
        {...listProps([], {
          confirm: { target: theirs, error: "This token no longer exists.", pending: false },
        })}
      />,
    )
    expect(find("[data-e2e=admin-upload-tokens-dialog-error]").textContent).toContain(
      "This token no longer exists.",
    )
  })

  it("moves focus to the list's heading once a revoke succeeds", async () => {
    await mount(
      <AdminBlogUploadTokensScreen
        {...listProps([], { confirm: { target: theirs, error: null, pending: true } })}
      />,
    )
    await mount(
      <AdminBlogUploadTokensScreen {...listProps([], { tokens: [mine], confirm: NO_CONFIRM })} />,
    )
    expect(document.activeElement?.tagName).toBe("H2")
  })
})

const SECRET = "tpu_shown-once-secret0000"
const NO_ERRORS = { name: null, password: null, form: null }

function newProps(
  calls: unknown[][],
  props: Partial<AdminBlogUploadTokenNewScreenProps> = {},
): AdminBlogUploadTokenNewScreenProps {
  return {
    values: { name: "", expiresInDays: 90, password: "" },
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

describe("AdminBlogUploadTokenNewScreen", () => {
  it("is a page titled New upload token with a way back to the list, never a dialog", async () => {
    await mount(<AdminBlogUploadTokenNewScreen {...newProps([])} />)
    expect(find("[data-e2e=admin-upload-token-new-title]").textContent).toBe("New upload token")
    expect(has("dialog")).toBe(false)
    expect(find("[data-e2e=admin-upload-token-cancel]").getAttribute("href")).toBe(
      "/api-tokens/upload",
    )
  })

  it("takes a name, a lifetime of 30, 90 or 365 days and the password, and submits through onCreate", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogUploadTokenNewScreen {...newProps(calls)} />)
    const lifetimes = [...document.querySelectorAll<HTMLInputElement>("[name=expiresInDays]")]
    expect(lifetimes.map((input) => input.value)).toEqual(["30", "90", "365"])
    expect(find("[data-e2e=admin-upload-token-expiry]").textContent).toContain("365 days")
    await type("[data-e2e=admin-upload-token-name-input]", "Studio laptop")
    await act(() => find<HTMLInputElement>("[name=expiresInDays][value='365']").click())
    await type("[data-e2e=admin-upload-token-password]", "Passw0rd!")
    await submit("[data-e2e=admin-upload-token-name-input]")
    expect(calls).toEqual([
      ["value", "name", "Studio laptop"],
      ["value", "expiresInDays", 365],
      ["value", "password", "Passw0rd!"],
      ["create"],
    ])
    expect(find("[data-e2e=admin-upload-token-password]").getAttribute("type")).toBe("password")
  })

  it("moves focus to the name, the first field, when both are refused", async () => {
    await mount(<AdminBlogUploadTokenNewScreen {...newProps([])} />)
    await mount(
      <AdminBlogUploadTokenNewScreen
        {...newProps([], {
          errors: { name: "Fill this in.", password: "Fill this in.", form: null },
        })}
      />,
    )
    expect(focused()).toBe("admin-upload-token-name-input")
  })

  it("moves focus to the password when only it is refused, with the message tied to it", async () => {
    await mount(<AdminBlogUploadTokenNewScreen {...newProps([])} />)
    await mount(
      <AdminBlogUploadTokenNewScreen
        {...newProps([], {
          errors: { name: null, password: "Wrong password. Try again.", form: null },
        })}
      />,
    )
    expect(focused()).toBe("admin-upload-token-password")
    const describedBy = find("[data-e2e=admin-upload-token-password]")
      .getAttribute("aria-describedby") ?? ""
    const texts = describedBy.split(" ").map((id) => document.getElementById(id)?.textContent)
    expect(texts).toContain("Wrong password. Try again.")
  })

  it("shows a refusal no field owns under the form and moves focus to it", async () => {
    await mount(<AdminBlogUploadTokenNewScreen {...newProps([])} />)
    await mount(
      <AdminBlogUploadTokenNewScreen
        {...newProps([], {
          errors: {
            name: null,
            password: null,
            form: "Too many wrong passwords. Wait a while and try again.",
          },
        })}
      />,
    )
    expect(find("[data-e2e=admin-upload-token-error]").textContent).toContain(
      "Too many wrong passwords",
    )
    expect(focused()).toBe("admin-upload-token-error")
  })

  it("shows the new secret once in place of the form, with a copy control that takes focus, and Done", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogUploadTokenNewScreen {...newProps(calls, { secret: SECRET })} />)
    expect(find("[data-e2e=admin-upload-token-new-title]").textContent).toBe("Copy your token")
    expect(find("[data-e2e=admin-upload-token-secret]").textContent).toContain(SECRET)
    expect(has("form")).toBe(false)
    expect(document.activeElement?.closest("[data-e2e=admin-upload-token-secret]")).not.toBe(null)
    expect(document.activeElement?.tagName).toBe("BUTTON")
    await click("[data-e2e=admin-upload-token-done]")
    expect(calls).toEqual([["done"]])
    await mount(<AdminBlogUploadTokenNewScreen {...newProps(calls, { secret: null })} />)
    expect(document.body.textContent).not.toContain(SECRET)
  })
})

describe("the blog upload token screens in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminBlogUploadTokensScreen
          {...listProps([], { confirm: { target: theirs, error: null, pending: false } })}
        />
      </I18nContext.Provider>,
    )
    expect(englishLeft(document.body, [mine.name, theirs.name])).toEqual([])

    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminBlogUploadTokensScreen {...listProps([], { tokens: [] })} />
        <AdminBlogUploadTokenNewScreen {...newProps([])} />
      </I18nContext.Provider>,
    )
    expect(englishLeft(document.body)).toEqual([])

    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminBlogUploadTokenNewScreen {...newProps([], { secret: SECRET })} />
      </I18nContext.Provider>,
    )
    expect(englishLeft(document.body, [SECRET])).toEqual([])
  })
})
