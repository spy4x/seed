/**
 * The unsubscribe page of any kind of e-mail, driven in a browser DOM (happy-dom) with the weekly
 * digest's words: the one question, the callback on submit, each outcome and where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import {
  EmailUnsubscribeScreen,
  type EmailUnsubscribeScreenProps,
  type UnsubscribeText,
} from "./unsubscribe-screen.tsx"
import { profilePath } from "../shell/progressive.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  HTMLElement: globalThis.HTMLElement,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    HTMLElement: window.HTMLElement,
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

async function mount(node: VNode): Promise<void> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
}

async function rerender(node: VNode): Promise<void> {
  await act(() => render(node, root!))
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = root?.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

/** What has focus: its `data-e2e`, or its tag name. A string, so a failure never diffs DOM nodes. */
function focused(): string | undefined {
  const element = document.activeElement
  return element?.getAttribute("data-e2e") ?? element?.tagName
}

const text: UnsubscribeText = {
  title: `DigestUnsubscribe.title`,
  question: `DigestUnsubscribe.question`,
  submit: `DigestUnsubscribe.submit`,
  unsubscribing: `DigestUnsubscribe.unsubscribing`,
  unavailable: `DigestUnsubscribe.unavailable`,
  doneTitle: `DigestUnsubscribe.doneTitle`,
  doneText: `DigestUnsubscribe.doneText`,
  invalidTitle: `DigestUnsubscribe.invalidTitle`,
  invalidText: `DigestUnsubscribe.invalidText`,
  settings: `DigestUnsubscribe.settings`,
}
const defaults: EmailUnsubscribeScreenProps = {
  state: "ask",
  pending: false,
  text,
  e2e: "digest-unsubscribe",
  settingsHref: profilePath("notifications"),
}

describe("EmailUnsubscribeScreen in the browser", () => {
  it("asks once, with a heading, a sentence and one submit button", async () => {
    await mount(<EmailUnsubscribeScreen {...defaults} />)

    expect(find("h1, h2").textContent).not.toBe("")
    expect(find("[data-e2e=digest-unsubscribe]").textContent).toContain(
      "Stop getting the weekly digest email?",
    )
    expect(root!.querySelectorAll("button[type=submit]")).toHaveLength(1)
  })

  it("posts nothing until the person submits, then calls the app's callback", async () => {
    const calls: number[] = []
    await mount(<EmailUnsubscribeScreen {...defaults} onSubmit={() => calls.push(1)} />)
    expect(calls).toHaveLength(0)

    const form = find<HTMLFormElement>("form")
    const event = new window.SubmitEvent("submit", { bubbles: true, cancelable: true })
    await act(async () => {
      form.dispatchEvent(event as unknown as Event)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(calls).toHaveLength(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it("disables the form while a submit is pending", async () => {
    await mount(<EmailUnsubscribeScreen {...defaults} pending />)

    expect(find<HTMLFieldSetElement>("fieldset").disabled).toBe(true)
  })

  it("says the digest is off, links to the notifications section and moves focus to the text", async () => {
    await mount(<EmailUnsubscribeScreen {...defaults} />)
    find("[data-e2e=digest-unsubscribe-submit]").focus()

    await rerender(<EmailUnsubscribeScreen {...defaults} state="done" />)

    expect(focused()).toBe("digest-unsubscribe-done-status")
    expect(find<HTMLAnchorElement>("a").getAttribute("href")).toBe(profilePath("notifications"))
  })

  it("offers no link once it is off when the page has no settings address", async () => {
    await mount(<EmailUnsubscribeScreen {...defaults} state="done" settingsHref={undefined} />)

    expect(find("[data-e2e=digest-unsubscribe-done-status]").textContent).not.toBe("")
    expect(root!.querySelector("a")).toBe(null)
  })

  it("names every hook after the e2e prefix it is given", async () => {
    await mount(<EmailUnsubscribeScreen {...defaults} e2e="reminders-unsubscribe" />)
    find("[data-e2e=reminders-unsubscribe]")
    find("[data-e2e=reminders-unsubscribe-submit]")
    expect(root!.querySelector("[data-e2e^=digest-unsubscribe]")).toBe(null)

    await rerender(
      <EmailUnsubscribeScreen {...defaults} e2e="reminders-unsubscribe" state="unavailable" />,
    )
    find("[data-e2e=reminders-unsubscribe-unavailable]")

    await rerender(
      <EmailUnsubscribeScreen {...defaults} e2e="reminders-unsubscribe" state="done" />,
    )
    find("[data-e2e=reminders-unsubscribe-done]")

    await rerender(
      <EmailUnsubscribeScreen {...defaults} e2e="reminders-unsubscribe" state="not-recognised" />,
    )
    find("[data-e2e=reminders-unsubscribe-not-recognised]")
  })

  it("says the link is not recognised and offers no submit", async () => {
    await mount(<EmailUnsubscribeScreen {...defaults} state="not-recognised" />)

    expect(find("[data-e2e=digest-unsubscribe-not-recognised-status]").textContent).not.toBe("")
    expect(root!.querySelector("button[type=submit]")).toBe(null)
  })

  it("says the page is unavailable and keeps the submit button for a retry", async () => {
    await mount(<EmailUnsubscribeScreen {...defaults} />)
    find("[data-e2e=digest-unsubscribe-submit]").focus()

    await rerender(<EmailUnsubscribeScreen {...defaults} state="unavailable" />)

    // A 503 (links switched off) lands here too, so the text never blames the connection.
    expect(find("[data-e2e=digest-unsubscribe-unavailable]").textContent).toBe(
      "We couldn't stop the digest right now. Try again later.",
    )
    expect(focused()).toBe("digest-unsubscribe-unavailable")
    expect(root!.querySelectorAll("button[type=submit]")).toHaveLength(1)
  })
})
