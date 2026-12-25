/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { createDevRoute, type DevRouteDeps } from "./dev.ts"

/** The development route with the billing and free plan answers and `isDev` given. */
function devRoute(billingOn: boolean, freePlanAllowsNothing: boolean, isDev = true) {
  return createDevRoute({
    isDev,
    db: {} as DevRouteDeps["db"],
    sql: {} as DevRouteDeps["sql"],
    closeSockets: () => 0,
    forgetCodeBudget: () => Promise.resolve(),
    billingOn,
    freePlanAllowsNothing,
  })
}

const FREE_PLAN_ROWS = [
  { billingOn: false, catalog: false, allowsNothing: false },
  { billingOn: false, catalog: true, allowsNothing: false },
  { billingOn: true, catalog: false, allowsNothing: false },
  { billingOn: true, catalog: true, allowsNothing: true },
]

for (const row of FREE_PLAN_ROWS) {
  Deno.test(
    `the free plan route answers allowsNothing ${row.allowsNothing} when billing is ${
      row.billingOn ? "on" : "off"
    } and the catalog's free plan allows ${row.catalog ? "nothing" : "something"}`,
    async () => {
      const response = await devRoute(row.billingOn, row.catalog).request("/free-plan")
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ allowsNothing: row.allowsNothing })
    },
  )
}

Deno.test("the free plan route refuses outside development", async () => {
  const response = await devRoute(true, true, false).request("/free-plan")
  expect(response.status).toBe(403)
})
