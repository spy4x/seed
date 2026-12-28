/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { apiCallRows, FAKE_API_CALL_DAYS, FAKE_API_CALL_GROUPS, fakeApiCalls } from "./api-calls.ts"

Deno.test("fake API calls are the same for the same seed and differ for another seed", () => {
  expect(fakeApiCalls(7, 10)).toEqual(fakeApiCalls(7, 10))
  expect(fakeApiCalls(7, 10)).not.toEqual(fakeApiCalls(8, 10))
})

Deno.test("fake API calls go to a few distinct groups, on the last 30 days, never zero", () => {
  const calls = fakeApiCalls(7, 10)
  const groups = new Set(calls.map((day) => day.group))

  expect(groups.size).toBe(FAKE_API_CALL_GROUPS)
  for (const group of groups) expect(group >= 0 && group < 10).toBe(true)
  for (const day of calls) {
    expect(day.daysAgo >= 0 && day.daysAgo < FAKE_API_CALL_DAYS).toBe(true)
    expect(day.calls).toBeGreaterThan(0)
  }
})

Deno.test("fake API call rows name their group and UTC day, and skip a group that was not made", () => {
  const now = new Date(`2026-12-16T00:30:00Z`)
  const days = [
    { group: 0, daysAgo: 0, calls: 5 },
    { group: 1, daysAgo: 1, calls: 3 },
    { group: 2, daysAgo: 29, calls: 9 },
  ]

  expect(apiCallRows(days, [`group-a`, null, `group-c`], now)).toEqual([
    { groupId: `group-a`, day: `2026-12-16`, calls: 5 },
    { groupId: `group-c`, day: `2026-11-17`, calls: 9 },
  ])
})
