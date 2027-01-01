import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { isSearchInsightsOn } from "./settings.ts"

const reader = (values: Record<string, string>) => ({ get: (name: string) => values[name] })

it("isSearchInsightsOn is off only for SEARCH_INSIGHTS=false, and on when unset, empty or anything else", () => {
  expect(isSearchInsightsOn(reader({ SEARCH_INSIGHTS: `false` }))).toBe(false)
  expect(isSearchInsightsOn(reader({ SEARCH_INSIGHTS: ` false ` }))).toBe(false)
  for (const value of [undefined, ``, `true`, `False`, `0`]) {
    const values: Record<string, string> = value === undefined ? {} : { SEARCH_INSIGHTS: value }
    expect({ value, on: isSearchInsightsOn(reader(values)) }).toEqual({ value, on: true })
  }
})
