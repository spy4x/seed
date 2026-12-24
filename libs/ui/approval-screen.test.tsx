/**
 * The approval page as the API sends it: server-rendered HTML that never gets a script, parsed in
 * a browser DOM (happy-dom).
 */
import { expect } from "@std/expect"
import { afterAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import type { VNode } from "preact"
import { render } from "preact-render-to-string"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { ApiTokenAccess } from "@domain/api-tokens"
import {
  APPROVAL_DEAD_ENDS,
  ApprovalDeadEnd,
  type ApprovalDeadEndKind,
  ApprovalScreen,
  type ApprovalScreenProps,
} from "./approval-screen.tsx"
import { englishLeft, PSEUDO } from "./i18n-testing.ts"

const window = new Window()
afterAll(() => window.happyDOM.close())

const ONE = [{ id: "g1", name: "Home" }]
const TWO = [...ONE, { id: "g2", name: "Work" }]
const PROPS: ApprovalScreenProps = {
  action: "/authorize?state=1",
  consentId: "c1",
  app: "claude.ai",
  selfName: "Claude",
  signedInAs: "ada@example.com",
  redirectHost: "claude.ai",
  loopback: false,
  accessEnds: "Mar 1",
  replaces: null,
  groups: TWO,
  mayWrite: true,
  notes: true,
  needsCode: true,
}

/** What the page shows as it is: the brand, the names people and the app chose, an address. */
const DATA = ["Seed", "claude.ai", "Claude", "ada@example.com", "Home", "Work"]

/** The page `node` renders to, read as a browser without scripts reads it. */
function page(node: VNode) {
  const root = window.document.createElement("div")
  root.innerHTML = render(node)
  return root
}

const screen = (props: Partial<ApprovalScreenProps> = {}) =>
  page(<ApprovalScreen {...PROPS} {...props} />)

describe("the approval page", () => {
  it("asks for the group, the access, the password and the code, then approves before it cancels", () => {
    const controls = [...screen().querySelectorAll("form input:not([type=hidden]), form button")]
    const order = controls.map((control) =>
      control.getAttribute("value") === "deny" || control.getAttribute("value") === "approve"
        ? control.getAttribute("value")
        : control.getAttribute("name")
    )
    expect([...new Set(order)])
      .toEqual(["groupId", "access", "password", "code", "approve", "deny"])
  })

  it("lets Cancel through with nothing filled in, and Approve only with every choice made", () => {
    const root = screen()
    expect(root.querySelector("[value=deny]")!.hasAttribute("formnovalidate")).toBe(true)
    expect(root.querySelector("[value=approve]")!.hasAttribute("formnovalidate")).toBe(false)
    for (const name of ["groupId", "password", "code"]) {
      expect([name, root.querySelector(`[name=${name}]`)!.hasAttribute("required")])
        .toEqual([name, true])
    }
  })

  it("chooses no group for a person with several, and states the only one", () => {
    expect(screen().querySelector("[name=groupId][checked]")).toBe(null)
    const only = screen({ groups: ONE })
    expect(only.querySelectorAll("[type=radio][name=groupId]")).toHaveLength(0)
    expect(only.querySelector("[name=groupId]")!.getAttribute("value")).toBe("g1")
    expect(only.querySelector("[data-e2e=approval-group]")!.textContent).toContain("Home")
  })

  it("moves focus to the first wrong field, keeps the choices and gives no secret back", () => {
    const focused = (props: Partial<ApprovalScreenProps>) =>
      [...screen(props).querySelectorAll("[autofocus]")].map((field) => field.getAttribute("name"))
    expect(focused({})).toEqual([])
    expect(focused({ error: "groupMissing" })).toEqual(["groupId"])
    expect(focused({ error: "passwordInvalid" })).toEqual(["password"])
    expect(focused({ error: "codeInvalid" })).toEqual(["password"])

    const chosen = { groupId: "g2", access: ApiTokenAccess.WRITE }
    const root = screen({ error: "passwordInvalid", chosen })
    const checked = [...root.querySelectorAll("[checked]")].map((radio) =>
      radio.getAttribute("value")
    )
    expect(checked).toEqual(["g2", String(ApiTokenAccess.WRITE)])
    const password = root.querySelector("[name=password]")!
    expect(password.hasAttribute("value")).toBe(false)
    const said = password.getAttribute("aria-describedby")!.split(" ")
      .map((id) => root.querySelector(`#${id}`)?.textContent)
    expect(said.some((text) => text)).toBe(true)
  })

  it("warns only when the code goes to a program on the person's own computer", () => {
    const warning = "ApprovalPage.loopbackTitle"
    const pseudo = (loopback: boolean) =>
      page(
        <I18nContext.Provider value={PSEUDO}>
          <ApprovalScreen {...PROPS} loopback={loopback} />
        </I18nContext.Provider>,
      ).textContent
    const title = PSEUDO.t(warning)
    expect(pseudo(true)).toContain(title)
    expect(pseudo(false)).not.toContain(title)
  })

  it("leaves no English outside the catalog, on the form and on every dead end", () => {
    const nodes = [
      <ApprovalScreen key="choice" {...PROPS} loopback replaces="Jan 1" error="locked" />,
      <ApprovalScreen key="stated" {...PROPS} groups={ONE} error="codeInvalid" />,
      ...Object.keys(APPROVAL_DEAD_ENDS).map((kind) => (
        <ApprovalDeadEnd kind={kind as ApprovalDeadEndKind} app="claude.ai" />
      )),
    ]
    for (const node of nodes) {
      const root = page(<I18nContext.Provider value={PSEUDO}>{node}</I18nContext.Provider>)
      expect(englishLeft(root as unknown as Element, DATA)).toEqual([])
    }
  })
})
