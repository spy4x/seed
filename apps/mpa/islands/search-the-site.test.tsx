import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import { options } from "preact"
import { renderToString } from "preact-render-to-string"
import SearchTheSite from "./search-the-site.tsx"

const props = { query: `compare shipfst`, href: `/search?q=compare+shipfst`, label: `Search` }

type Navigate = (to: string) => void

/** The button's `navigate` port, taken from the element the island draws on the server. */
function navigateOf(): Navigate {
  let navigate: Navigate | undefined
  const previous = options.vnode
  options.vnode = (vnode) => {
    const port = (vnode.props as { navigate?: Navigate }).navigate
    if (port) navigate = port
    previous?.(vnode)
  }
  try {
    renderToString(<SearchTheSite {...props} />)
  } finally {
    options.vnode = previous
  }
  if (!navigate) throw new Error(`SearchTheSite draws no element with a navigate port`)
  return navigate
}

const own = { document: globalThis.document, location: globalThis.location }
const assigned: string[] = []

/** Runs `body` with `location.assign` recording and `document` set to `doc`. */
function withPage(doc: unknown, body: () => void): void {
  Object.defineProperty(globalThis, `location`, {
    value: { assign: (to: string) => assigned.push(to) },
    configurable: true,
    writable: true,
  })
  Object.defineProperty(globalThis, `document`, {
    value: doc,
    configurable: true,
    writable: true,
  })
  body()
}

afterEach(() => {
  for (const [name, value] of Object.entries(own)) {
    if (value === undefined) delete (globalThis as Record<string, unknown>)[name]
    else Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  }
  assigned.length = 0
})

describe(`SearchTheSite`, () => {
  it(`goes to the search page when there is no document to open the palette in`, () => {
    const navigate = navigateOf()

    withPage(undefined, () => navigate(props.href))

    expect(assigned).toEqual([props.href])
  })

  it(`stays on the page and sends the query to the palette when the palette takes the event`, () => {
    const navigate = navigateOf()
    const details: unknown[] = []
    const doc = {
      dispatchEvent: (event: CustomEvent) => {
        details.push(event.detail)
        return false
      },
    }

    withPage(doc, () => navigate(props.href))

    expect(assigned).toEqual([])
    expect(details).toEqual([props.query])
  })
})
