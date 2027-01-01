import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { AdminSearchInsightsResponse } from "@domain/search-insights"
import type { AdminFetch } from "../../state.ts"
import { createSearchInsightsState, searchInsightsPath } from "./state.ts"

const REPORT_7: AdminSearchInsightsResponse = {
  state: `ready`,
  days: 7,
  totalSessions: 5,
  totalEmpty: 1,
  totalPicked: 3,
  foundNothing: [],
  foundNothingTotal: 0,
  topSearches: [],
  topSearchesTotal: 0,
  pickedPositions: { first: 2, second: 1, third: 0, fourthPlus: 0 },
}

const REPORT_30: AdminSearchInsightsResponse = {
  ...REPORT_7,
  days: 30,
  totalSessions: 30,
}

describe("createSearchInsightsState", () => {
  it("builds API path with period", () => {
    expect(searchInsightsPath(7)).toBe(`/api/admin/search-insights?days=7`)
    expect(searchInsightsPath(30)).toBe(`/api/admin/search-insights?days=30`)
    expect(searchInsightsPath(90)).toBe(`/api/admin/search-insights?days=90`)
  })

  it("keeps prior data while loading the next period", async () => {
    let finish!: (value: unknown) => void
    const request: AdminFetch = () =>
      new Promise((resolve) => {
        finish = resolve as (value: unknown) => void
      })
    const state = createSearchInsightsState(request)

    const first = state.load(7)
    expect(state.insights.value).toEqual({ response: null, pending: true, error: null })
    finish({ ok: true, data: REPORT_7 })
    await first
    expect(state.insights.value).toEqual({ response: REPORT_7, pending: false, error: null })

    const second = state.load(30)
    expect(state.insights.value).toEqual({ response: REPORT_7, pending: true, error: null })
    finish({ ok: true, data: REPORT_30 })
    await second
    expect(state.insights.value).toEqual({ response: REPORT_30, pending: false, error: null })
  })

  it("drops a stale out-of-order response via createReadGuard", async () => {
    const resolvers: ((value: unknown) => void)[] = []
    const request: AdminFetch = () =>
      new Promise((resolve) => {
        resolvers.push(resolve as (value: unknown) => void)
      })
    const state = createSearchInsightsState(request)

    const slow = state.load(7)
    const fast = state.load(30)

    resolvers[1]({ ok: true, data: REPORT_30 })
    await fast
    expect(state.insights.value).toEqual({ response: REPORT_30, pending: false, error: null })

    resolvers[0]({ ok: true, data: REPORT_7 })
    await slow
    expect(state.insights.value).toEqual({ response: REPORT_30, pending: false, error: null })
  })

  it("surfaces error while keeping previous response on failure", async () => {
    let fail = false
    const request: AdminFetch = () =>
      Promise.resolve(
        fail
          ? { ok: false, status: 500, error: { code: `server_error`, message: `Network down` } }
          : { ok: true, data: REPORT_7 },
      ) as never
    const state = createSearchInsightsState(request)

    await state.load(7)
    expect(state.insights.value.response).toEqual(REPORT_7)

    fail = true
    await state.load(30)
    expect(state.insights.value).toEqual({
      response: REPORT_7,
      pending: false,
      error: `Network down`,
    })
  })
})
