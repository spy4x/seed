/**
 * The approval page as the API sends it: server-rendered HTML that never gets a script, parsed in
 * a browser DOM (happy-dom).
 */
import { expect } from "@std/expect"
import { afterAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import type { VNode } from "preact"
import { render } from "preact-render-to-string"
import { compile } from "tailwindcss"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { ApiTokenAccess } from "@domain/api-tokens"
import ar from "@i18n/app/ar.ts"
import en from "@i18n/app/en.ts"
import ru from "@i18n/app/ru.ts"
import {
  APPROVAL_DEAD_ENDS,
  ApprovalDeadEnd,
  type ApprovalDeadEndKind,
  ApprovalScreen,
  type ApprovalScreenProps,
} from "./approval-screen.tsx"
import { englishLeft, PSEUDO } from "../shell/i18n-testing.ts"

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

  it("says when the person created the credentials, in place of the name an app gives itself", () => {
    const text = (props: Partial<ApprovalScreenProps>) => screen(props).textContent
    expect(text({})).toContain("calls itself “Claude”")
    const own = text({ app: "My bot", selfName: "My bot", credentialsCreated: "Jan 28, 2027" })
    expect(own).toContain("You created these credentials on Jan 28, 2027")
    expect(own).not.toContain("calls itself")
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

  it(`lets long group names wrap and selects the group whose name was clicked`, async () => {
    const prefix = `Research`.repeat(8)
    const groups = TWO.map(({ id, name }) => ({ id, name: prefix + name }))
    const root = screen({ groups })
    const css = await compile(`@tailwind utilities;`)
    const style = window.document.createElement(`style`)
    window.document.body.append(style, root)
    try {
      for (const { id, name } of groups) {
        const radio = root.querySelector(`input[name=groupId][value=${id}]`)!
        const text = radio.closest(`label`)!.querySelector(`bdi`)!
        expect(text.textContent).toBe(name)
        text.click()
        expect(new window.FormData(root.querySelector(`form`)!).get(`groupId`)).toBe(id)
        style.textContent = css.build([...text.classList])
        const computed = window.getComputedStyle(text)
        expect(computed.whiteSpace).toBe(`normal`)
        expect(computed.overflowWrap).toBe(`anywhere`)
      }
    } finally {
      root.remove()
      style.remove()
    }
  })

  it("dates the earlier approval beside each group it belongs to", () => {
    const groups = [...ONE, { ...TWO[1], replaces: "Jan 1" }]
    const root = screen({ groups })
    const said = root.querySelectorAll("[data-e2e=approval-replaces]")
    expect(said).toHaveLength(1)
    expect(said[0].textContent).toContain("Work")
    expect(said[0].textContent).toContain("Jan 1")
    expect(root.querySelector("[value=g2]")!.getAttribute("aria-describedby")).toBe(said[0].id)
    expect(root.querySelector("[value=g1]")!.hasAttribute("aria-describedby")).toBe(false)
  })

  it("moves focus to the first wrong field, keeps the choices and gives no secret back", () => {
    const focused = (props: Partial<ApprovalScreenProps>) =>
      [...screen(props).querySelectorAll("[autofocus]")].map((field) => field.getAttribute("name"))
    expect(focused({})).toEqual([])
    expect(focused({ error: "groupMissing" })).toEqual(["groupId"])
    expect(focused({ error: "passwordInvalid" })).toEqual(["password"])
    expect(focused({ error: "codeMissing" })).toEqual(["code"])
    expect(focused({ error: "codeInvalid" })).toEqual(["code"])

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

  it("shows an error no field owns above the form, and gives it the focus", () => {
    for (const error of [{ retryAfterSeconds: 60 }, "failed"] as const) {
      const root = screen({ error })
      const focused = [...root.querySelectorAll("[autofocus]")]
      expect(focused.map((element) => element.getAttribute("data-e2e"))).toEqual(["approval-error"])
      const [notice] = focused
      expect(notice.getAttribute("tabindex")).toBe("-1")
      expect(notice.textContent).not.toBe("")
      expect(notice.closest("form")).toBe(null)
      const position = notice.compareDocumentPosition(root.querySelector("form")!)
      expect(position & window.Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    }
  })

  it("says how long a locked person waits, never less than the wait and in hours from two on", () => {
    const table: [number, string][] = [
      [1, "1 minute"],
      [60, "1 minute"],
      [61, "2 minutes"],
      [900, "15 minutes"],
      [7140, "119 minutes"],
      [7141, "2 hours"],
      [7200, "2 hours"],
      [7201, "3 hours"],
      [86400, "24 hours"],
    ]
    for (const [retryAfterSeconds, wait] of table) {
      const notice = screen({ error: { retryAfterSeconds } })
        .querySelector("[data-e2e=approval-error]")!
      expect([retryAfterSeconds, notice.textContent])
        .toEqual([retryAfterSeconds, `Too many wrong attempts. Try again in ${wait}.`])
    }
  })

  it("puts the wait in the plural form its number takes", () => {
    const table = [
      ["ru", ru, 60, "через 1 минуту."],
      ["ru", ru, 120, "через 2 минуты."],
      ["ru", ru, 900, "через 15 минут."],
      ["ru", ru, 7200, "через 2 часа."],
      ["ru", ru, 18_000, "через 5 часов."],
      ["ar", ar, 60, "بعد دقيقة واحدة."],
      ["ar", ar, 120, "بعد دقيقتين."],
      ["ar", ar, 180, "بعد 3 دقائق."],
      ["ar", ar, 900, "بعد 15 دقيقة."],
      ["ar", ar, 7200, "بعد ساعتين."],
      ["ar", ar, 86_400, "بعد 24 ساعة."],
    ] as const
    for (const [language, translation, retryAfterSeconds, wait] of table) {
      const t = createTranslator({ language, catalogs: [{ source: en, translation }] })
      const notice = page(
        <I18nContext.Provider value={t}>
          <ApprovalScreen {...PROPS} error={{ retryAfterSeconds }} />
        </I18nContext.Provider>,
      ).querySelector("[data-e2e=approval-error]")!
      // Arabic sets each value apart with two invisible direction marks.
      expect(notice.textContent!.replace(/[\u2068\u2069]/g, "")).toContain(wait)
    }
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

  it("leads to the person's credentials from each dead end that new ones would fix", () => {
    const leads = Object.keys(APPROVAL_DEAD_ENDS).filter((kind) => {
      const link = page(<ApprovalDeadEnd kind={kind as ApprovalDeadEndKind} app="claude.ai" />)
        .querySelector("a[href='/profile/api-tokens']")
      return link?.textContent?.trim() === "Open app credentials"
    })
    expect(leads).toEqual(["unknown", "untrusted", "redirectOwn", "notYours"])
  })

  it("tells the person to wait only for an app whose details failed to load", () => {
    const waits = Object.keys(APPROVAL_DEAD_ENDS).filter((kind) =>
      /wait|minute/i.test(
        page(<ApprovalDeadEnd kind={kind as ApprovalDeadEndKind} app="claude.ai" />).textContent!,
      )
    )
    expect(waits).toEqual(["unreachable"])
  })

  it("leaves no English outside the catalog, on the form and on every dead end", () => {
    const nodes = [
      <ApprovalScreen key="choice" {...PROPS} loopback error={{ retryAfterSeconds: 900 }} />,
      <ApprovalScreen
        key="stated"
        {...PROPS}
        groups={[{ ...ONE[0], replaces: "Jan 1" }]}
        error="codeInvalid"
      />,
      <ApprovalScreen
        key="own"
        {...PROPS}
        credentialsCreated="Jan 2"
        error={{ retryAfterSeconds: 7200 }}
      />,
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
