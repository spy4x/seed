/**
 * The bot-check box on the forms that mail a typed address, in a browser DOM (happy-dom): nothing
 * without a site key, the website's box for Cloudflare's own script, the app's box drawn through
 * `render`, and the words a person reads when the check fails or expires.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { renderToString } from "preact-render-to-string"
import { BotCheck, BotCheckContext, type BotCheckSetup, type BotCheckWidget } from "./bot-check.tsx"
import { SignInCodeScreen } from "./sign-in-code-screen.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }

beforeAll(() => {
  Object.assign(globalThis, { document: window.document })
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

/** Renders `node` into a fresh element in the page, its effects run. */
async function mount(node: VNode): Promise<HTMLElement> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
  return root
}

/** An app setup that records each widget it is asked to draw and each one it removes. */
function appSetup() {
  const drawn: { box: HTMLElement; widget: BotCheckWidget }[] = []
  let removed = 0
  const setup: BotCheckSetup = {
    siteKey: `1x00000000000000000000AA`,
    render(box, widget) {
      drawn.push({ box, widget })
      return () => removed++
    },
  }
  return { setup, drawn, removed: () => removed }
}

describe(`a dead sign-in code's "Send a new code"`, () => {
  it(`asks for the form's check again, since a new request needs a new token`, async () => {
    const app = appSetup()
    const nothing = () => {}
    const page = await mount(
      <BotCheckContext.Provider value={app.setup}>
        <SignInCodeScreen
          email="ada@example.com"
          onEmailChange={nothing}
          sentTo="ada@example.com"
          dead
          fieldError={null}
          error={null}
          pending={false}
          onSubmit={nothing}
          codeError={null}
          checking={false}
          onCode={nothing}
          resending={false}
          onResend={nothing}
          onDifferentAddress={nothing}
        />
      </BotCheckContext.Provider>,
    )

    expect(app.drawn.map(({ widget }) => widget.action)).toEqual([`sign-in-code`])
    expect(page.querySelector(`[data-e2e=code-dead] [data-e2e=bot-check]`)).not.toBeNull()
  })
})

describe(`BotCheck`, () => {
  it(`draws nothing while the bot check is off`, () => {
    expect(renderToString(<BotCheck action="subscribe" />)).toBe(``)
  })

  it(`gives the website a box Cloudflare's script fills, named for the form`, () => {
    const html = renderToString(
      <BotCheckContext.Provider value={{ siteKey: `1x00000000000000000000AA` }}>
        <BotCheck action="subscribe" />
      </BotCheckContext.Provider>,
    )

    expect(html).toMatch(/class="cf-turnstile[ "]/)
    expect(html).toContain(`data-sitekey="1x00000000000000000000AA"`)
    expect(html).toContain(`data-action="subscribe"`)
    expect(html).toContain(`role="group"`)
    expect(html).toContain(`aria-label="Check that you are a person"`)
    expect(html).toContain(
      `<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`,
    )
  })

  it(`asks the app to draw the widget for the form, and removes it when the form goes`, async () => {
    const app = appSetup()
    const page = await mount(
      <BotCheckContext.Provider value={app.setup}>
        <BotCheck action="sign-up" />
      </BotCheckContext.Provider>,
    )

    expect(app.drawn.map(({ widget }) => widget.action)).toEqual([`sign-up`])
    expect(page.querySelector(`[data-e2e="bot-check"]`)?.contains(app.drawn[0].box)).toBe(true)

    await act(() => render(null, root!))
    expect(app.removed()).toBe(1)
  })

  it(`says the check failed, and clears that once it passes`, async () => {
    const app = appSetup()
    const page = await mount(
      <BotCheckContext.Provider value={app.setup}>
        <BotCheck action="subscribe" />
      </BotCheckContext.Provider>,
    )

    await act(() => app.drawn[0].widget.onProblem(`failed`))
    const alert = page.querySelector(`[data-e2e="bot-check-problem"]`)
    expect(alert?.getAttribute(`role`)).toBe(`alert`)
    expect(alert?.textContent).toBe(
      `The check that you are a person did not work. Reload the page and try again.`,
    )

    await act(() => app.drawn[0].widget.onProblem(null))
    expect(page.querySelector(`[data-e2e="bot-check-problem"]`)).toBeNull()
  })

  it(`says an expired check runs again`, async () => {
    const app = appSetup()
    const page = await mount(
      <BotCheckContext.Provider value={app.setup}>
        <BotCheck action="subscribe" />
      </BotCheckContext.Provider>,
    )

    await act(() => app.drawn[0].widget.onProblem(`expired`))

    expect(page.querySelector(`[data-e2e="bot-check-problem"]`)?.textContent).toBe(
      `The check expired. Wait for it to finish again, then send the form.`,
    )
  })
})
