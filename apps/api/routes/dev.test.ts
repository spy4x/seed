/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { createDevRoute, type DevRouteDeps } from "./dev.ts"

const expectedOrigin = "https://app.example.com"

/** The development route with the billing and free plan answers and `isDev` given. */
function devRoute(billingOn: boolean, freePlanAllowsNothing: boolean, isDev = true) {
  return createDevRoute({
    isDev,
    expectedOrigin,
    db: {} as DevRouteDeps["db"],
    sql: {} as DevRouteDeps["sql"],
    closeSockets: () => 0,
    forgetCodeBudget: () => Promise.resolve(),
    billingOn,
    freePlanAllowsNothing,
  })
}

const sameOrigin = { "Sec-Fetch-Site": "same-origin" }
const foreign = { Origin: "https://other.example.com" }
const local = { Origin: expectedOrigin }
const crossSite = { "Sec-Fetch-Site": "cross-site" }

const postPaths = [
  "/cleanup-user",
  "/add-member",
  "/set-role",
  "/starter-data",
  "/close-sockets",
  "/last-mail",
  "/search-counts",
]
const originCases = [
  ["foreign origin with same-origin metadata", { ...foreign, ...sameOrigin }, 403],
  ["foreign origin with cross-site metadata", { ...foreign, ...crossSite }, 403],
  ["expected origin with cross-site metadata", { ...local, ...crossSite }, 403],
  ["origin alone", local, 403],
  ["fetch metadata alone", sameOrigin, 403],
  ["headerless script", {}, 400],
  ["same-origin browser", { ...local, ...sameOrigin }, 400],
  ["null origin with same-origin metadata", { Origin: "null", ...sameOrigin }, 400],
] as const

for (const path of postPaths) {
  for (const [scenario, headers, status] of originCases) {
    Deno.test(`POST ${path} (${scenario}) returns ${status} for invalid input`, async () => {
      const request = new Request(`http://local${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: "{}",
      })
      const response = await devRoute(false, false).request(request)
      expect(response.status).toBe(status)
      expect(request.bodyUsed).toBe(status === 400)
    })
  }

  Deno.test(`POST ${path} refuses outside development`, async () => {
    const response = await devRoute(false, false, false).request(path, { method: "POST" })
    expect(response.status).toBe(403)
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

Deno.test("POST /search-counts returns today's row or null", async () => {
  const expectedRow = {
    sessions: 3,
    empty: 1,
    picked: 2,
    picked1: 1,
    picked2: 1,
    picked3: 0,
    picked4Plus: 0,
  }
  const sql =
    ((_strings: TemplateStringsArray, query: string) =>
      Promise.resolve(query === "tomato" ? [expectedRow] : [])) as unknown as DevRouteDeps["sql"]
  const route = createDevRoute({
    isDev: true,
    expectedOrigin,
    db: {} as DevRouteDeps["db"],
    sql,
    closeSockets: () => 0,
    forgetCodeBudget: () => Promise.resolve(),
    billingOn: false,
    freePlanAllowsNothing: false,
  })

  const found = await route.request("/search-counts", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...local, ...sameOrigin },
    body: JSON.stringify({ query: "tomato" }),
  })
  expect(found.status).toBe(200)
  expect(await found.json()).toEqual({ row: expectedRow })

  const missing = await route.request("/search-counts", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...local, ...sameOrigin },
    body: JSON.stringify({ query: "missing" }),
  })
  expect(missing.status).toBe(200)
  expect(await missing.json()).toEqual({ row: null })
})
