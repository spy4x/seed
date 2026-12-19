import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { VNode } from "preact"
import SearchTheSite from "./search-the-site.tsx"

const props = { query: `compare shipfst`, href: `/search?q=compare+shipfst`, label: `Search` }

/** Runs the button's `navigate` with `location.assign` recorded and `document` set to `doc`. */
function click(doc: unknown): { assigned: string[] } {
  const assigned: string[] = []
  const original = Object.getOwnPropertyDescriptors(globalThis)
  const { navigate } = (SearchTheSite(props) as VNode<{ navigate: (to: string) => void }>).props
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
  try {
    navigate(props.href)
  } finally {
    for (const name of [`location`, `document`]) {
      if (original[name]) Object.defineProperty(globalThis, name, original[name])
      else delete (globalThis as Record<string, unknown>)[name]
    }
  }
  return { assigned }
}

describe(`SearchTheSite`, () => {
  it(`goes to the search page when there is no document to open the palette in`, () => {
    expect(click(undefined).assigned).toEqual([props.href])
  })

  it(`stays on the page and sends the query to the palette when the palette takes the event`, () => {
    const events: CustomEvent[] = []
    const doc = { dispatchEvent: (event: CustomEvent) => (events.push(event), false) }

    expect(click(doc).assigned).toEqual([])
    expect(events).toHaveLength(1)
    expect(events[0].detail).toBe(props.query)
  })
})
