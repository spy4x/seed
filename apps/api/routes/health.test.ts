import { expect, test } from "vitest"
import { createHealthRoute } from "./health.ts"

async function health(isDbConnected: boolean, isCacheConnected: boolean, isFilesUp = true) {
  const route = createHealthRoute({
    isDbConnected: () => Promise.resolve(isDbConnected),
    isCacheConnected: () => Promise.resolve(isCacheConnected),
    isFileStoreReachable: () => Promise.resolve(isFilesUp),
  })
  const response = await route.request("/")
  return { status: response.status, body: await response.json() }
}

test("health reports ok when the database, the cache and the file store answer", async () => {
  const { status, body } = await health(true, true)

  expect(status).toBe(200)
  expect(body).toMatchObject({
    status: "ok",
    checks: { database: true, cache: true, files: true },
  })
})

test("health reports degraded, still 200, when only the file store is down", async () => {
  const { status, body } = await health(true, true, false)

  expect(status).toBe(200)
  expect(body).toMatchObject({ status: "degraded", checks: { database: true, files: false } })
})

test("health with files off never asks the file store and reports ok without a files check", async () => {
  const route = createHealthRoute({
    isDbConnected: () => Promise.resolve(true),
    isCacheConnected: () => Promise.resolve(true),
    isFileStoreReachable: null,
  })
  const response = await route.request("/")
  const body = await response.json()

  expect(response.status).toBe(200)
  expect(body.status).toBe("ok")
  expect(body.checks).toEqual({ database: true, cache: true })
})

test("health reports degraded, still 200, when only the cache is down", async () => {
  const { status, body } = await health(true, false)

  expect(status).toBe(200)
  expect(body).toMatchObject({ status: "degraded", checks: { database: true, cache: false } })
})

test("health reports down with 503 when the database is down", async () => {
  const { status, body } = await health(false, true)

  expect(status).toBe(503)
  expect(body).toMatchObject({ status: "down", checks: { database: false, cache: true } })
})
