/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { parseWalkArgs, shotPath, walkFolder } from "./screen-walk.ts"

const ROOT = `/repo/e2e/results/screens`
const NOW = new Date(`2026-12-01T10:15:00.123Z`)

Deno.test("a bare route walks the SPA as a new user", () => {
  expect(parseWalkArgs([`/notes`], ROOT, NOW)).toEqual({
    route: `/notes`,
    app: `spa`,
    role: `user`,
    out: `${ROOT}/spa-notes-20261201T101500Z`,
  })
})

Deno.test("--admin walks the admin app as an operator", () => {
  const walk = parseWalkArgs([`--admin`, `/users`], ROOT, NOW)
  expect([walk.app, walk.role, walk.out]).toEqual([
    `admin`,
    `operator`,
    `${ROOT}/admin-users-20261201T101500Z`,
  ])
})

Deno.test("--as picks who is signed in", () => {
  expect(parseWalkArgs([`/sign-in`, `--as`, `guest`], ROOT, NOW).role).toBe(`guest`)
  expect(parseWalkArgs([`/notes`, `--as`, `operator`], ROOT, NOW).role).toBe(`operator`)
})

Deno.test("refuses a missing route, an unknown role or argument, and a user in the admin app", () => {
  expect(() => parseWalkArgs([], ROOT, NOW)).toThrow(`a route that starts with / is required`)
  expect(() => parseWalkArgs([`/notes`, `--as`, `root`], ROOT, NOW)).toThrow(`--as takes`)
  expect(() => parseWalkArgs([`/notes`, `--as`], ROOT, NOW)).toThrow(`--as takes`)
  expect(() => parseWalkArgs([`notes`], ROOT, NOW)).toThrow(`unknown argument "notes"`)
  expect(() => parseWalkArgs([`/a`, `/b`], ROOT, NOW)).toThrow(`unknown argument "/b"`)
  expect(() => parseWalkArgs([`--admin`, `/users`, `--as`, `user`], ROOT, NOW))
    .toThrow(`only an operator`)
})

Deno.test("the folder names the app, the route as a slug and the UTC time", () => {
  expect(walkFolder(`${ROOT}/`, `spa`, `/groups/1/members?tab=a`, NOW))
    .toBe(`${ROOT}/spa-groups-1-members-tab-a-20261201T101500Z`)
  expect(walkFolder(ROOT, `spa`, `/`, NOW)).toBe(`${ROOT}/spa-root-20261201T101500Z`)
})

Deno.test("each shot is named by language, theme and width", () => {
  expect(shotPath(`/out`, `ar`, `dark`, 390)).toBe(`/out/ar-dark-390.png`)
})
