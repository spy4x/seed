/**
 * The subscribe page drawn by the real view over a fake API: what a person sees while the form
 * waits for its ticket, and when none can be had.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { stub } from "@std/testing/mock"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { SubscribeView } from "./SubscribeViews.tsx"

const window = new Window({ url: `http://app.localhost/subscribe` })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  location: globalThis.location,
  window: globalThis.window,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    location: window.location,
    window,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ``
  root = null
})

/**
 * Draws the view on fake timers over an API that answers ticket requests with `ticket`, types an
 * address and hands back the fake clock and the posts made.
 */
async function page(ticket: () => Response) {
  const time = new FakeTime()
  const posts: string[] = []
  const fakes = [
    // The fake timers leave `performance.now` alone.
    stub(performance, `now`, () => Date.now()),
    stub(globalThis, `fetch`, (input, init) => {
      if (String(input).endsWith(`/ticket`)) return Promise.resolve(ticket())
      posts.push(String(init?.body))
      return Promise.resolve(Response.json({}, { status: 202 }))
    }),
  ]
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() => render(<SubscribeView />, root!))
  const field = find<HTMLInputElement>(`[data-e2e=subscribe-email]`)
  await act(() => {
    field.value = `ann@example.com`
    field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
  })
  return {
    posts,
    tick: (ms: number) => act(() => time.tickAsync(ms)),
    [Symbol.dispose]() {
      for (const fake of fakes) fake.restore()
      time.restore()
    },
  }
}

function find<E extends Element = HTMLElement>(selector: string): E {
  const element = document.querySelector<E>(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element
}

async function press(): Promise<void> {
  await act(() => {
    find(`form`).dispatchEvent(
      new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

describe(`SubscribeView`, () => {
  it(`stays busy while a new ticket ages, ignores a second press, then sends once`, async () => {
    using form = await page(() => Response.json({ ticket: `signed` }))

    await press()
    await form.tick(1_000)
    expect(find(`[data-e2e=subscribe-submit]`).getAttribute(`aria-busy`)).toBe(`true`)
    await press()
    expect(form.posts).toEqual([])
    await form.tick(1_000)
    // The answer to the post is drawn a turn later.
    await form.tick(0)

    expect(form.posts).toHaveLength(1)
    expect(document.querySelector(`[data-e2e=subscribe-sent]`)).not.toBeNull()
  })

  it(`says nothing was sent and keeps the address when no ticket can be fetched`, async () => {
    using form = await page(() => Response.json({}, { status: 503 }))

    await press()
    await form.tick(5_000)

    expect(form.posts).toEqual([])
    expect(document.body.textContent).toContain(`This form wasn't ready, so nothing was sent.`)
    expect(find<HTMLInputElement>(`[data-e2e=subscribe-email]`).value).toBe(`ann@example.com`)
    expect(document.querySelector(`[data-e2e=subscribe-sent]`)).toBeNull()
  })
})
