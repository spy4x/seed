import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { reportSearch, type UmamiTracker } from "./site-search.tsx"

/** A tracker that records what it was told, as Umami's `window.umami` would send it. */
function recorder(): UmamiTracker & { sent: [string, Record<string, string | number>][] } {
  const sent: [string, Record<string, string | number>][] = []
  return { sent, track: (name, data) => sent.push([name, data]) }
}

describe(`reportSearch`, () => {
  it(`sends search with the query and the result count when the search found something`, () => {
    const umami = recorder()

    reportSearch({ query: `billing`, results: 3 }, umami)

    expect(umami.sent).toEqual([[`search`, { query: `billing`, count: 3 }]])
  })

  it(`sends search-no-results with the query and a count of 0 when the search found nothing`, () => {
    const umami = recorder()

    reportSearch({ query: `kubernetes`, results: 0 }, umami)

    expect(umami.sent).toEqual([[`search-no-results`, { query: `kubernetes`, count: 0 }]])
  })

  it(`trims the query before it sends it`, () => {
    const umami = recorder()

    reportSearch({ query: `  billing  `, results: 1 }, umami)

    expect(umami.sent).toEqual([[`search`, { query: `billing`, count: 1 }]])
  })

  it(`sends nothing for a palette closed with nothing typed`, () => {
    const umami = recorder()

    reportSearch({ query: `   `, results: 5 }, umami)

    expect(umami.sent).toEqual([])
  })

  it(`sends nothing without the tracker: analytics off, or the tracker blocked`, () => {
    expect(() => reportSearch({ query: `billing`, results: 3 }, undefined)).not.toThrow()
  })

  it(`never breaks the search when the tracker throws`, () => {
    const umami: UmamiTracker = {
      track: () => {
        throw new Error(`blocked`)
      },
    }

    expect(() => reportSearch({ query: `billing`, results: 3 }, umami)).not.toThrow()
  })
})
