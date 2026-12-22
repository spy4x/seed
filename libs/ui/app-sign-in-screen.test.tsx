/**
 * The page a provider sends an app sign-in back to, driven in a browser DOM (happy-dom): what it
 * says in a browser that is not the app, what it says while the app finishes, and where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { AppSignInScreen } from "./app-sign-in-screen.tsx"

const window = new Window({ url: "http://app.localhost/app-sign-in?code=c" })
const own = {
  document: globalThis.document,
  getComputedStyle: globalThis.getComputedStyle,
  location: globalThis.location,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    getComputedStyle: window.getComputedStyle.bind(window),
    // A link asks whether its address is this page's own before it hands a click to the router.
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

async function mount(node: VNode): Promise<void> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
}

function find(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element
}

describe("AppSignInScreen", () => {
  it("sends a browser that is not the app back to the app, or to sign in here", async () => {
    const routed: string[] = []
    await mount(<AppSignInScreen state="open-app" navigate={(path) => void routed.push(path)} />)

    expect(find("h1").textContent).toBe("Finish in the app")
    expect(document.activeElement).toBe(find("h1"))
    expect(find("[data-e2e=app-sign-in]").textContent)
      .toContain("You started this sign-in in the app. Go back to the app to finish it.")
    const link = find("a")
    expect([link.textContent?.trim(), link.getAttribute("href")])
      .toEqual(["Sign in here instead", "/sign-in"])

    await act(() =>
      void link.dispatchEvent(
        new window.MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
        }) as unknown as Event,
      )
    )

    expect(routed).toEqual(["/sign-in"])
  })

  it("says the app is signing the person in, with nothing to press", async () => {
    await mount(<AppSignInScreen state="pending" />)

    expect(find("h1").textContent).toBe("Signing you in…")
    expect(document.activeElement).toBe(find("h1"))
    expect(document.querySelectorAll("a, button").length).toBe(0)
  })
})
