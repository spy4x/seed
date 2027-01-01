import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { ADMIN_API_MODULES } from "../../../api/routes/admin/registry.ts"
import { ADMIN_USER_TABS } from "@ui/admin/user-screen.tsx"
import { ADMIN_MODULES, adminPersonTabs, shownModules } from "./registry.ts"
import { loadAdminModule } from "./lazy.tsx"
import { adminText } from "../i18n.ts"

it("registers every module once, with the API's ids in the API's order", () => {
  const ids = ADMIN_MODULES.map((module) => module.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(ids).toEqual(ADMIN_API_MODULES.map((module) => module.id))
})

it("puts the dashboard first, stats second and the users third in the sidebar", () => {
  expect(
    ADMIN_MODULES.slice(0, 3).map((module) => [adminText().t(module.nav.name), module.nav.href]),
  ).toEqual([
    ["Dashboard", "/"],
    ["Stats", "/stats"],
    ["Users", "/users"],
  ])
})

it("opens one of a module's own pages from its sidebar entry, and no page twice", () => {
  for (const module of ADMIN_MODULES) {
    expect(module.routes.map((route) => route.path)).toContain(module.nav.href)
  }
  const paths = ADMIN_MODULES.flatMap((module) => module.routes.map((route) => route.path))
  expect(new Set(paths).size).toBe(paths.length)
})

it(`names each API tokens and apps browser tab after its page`, () => {
  const tokens = ADMIN_MODULES.find((module) => module.id === `api-tokens`)!
  const titles = tokens.routes.map((
    { path, title },
  ) => [path, adminText().t(title ?? tokens.nav.name)])
  expect(Object.fromEntries(titles)).toEqual({
    "/api-tokens": `API tokens and apps`,
    "/api-tokens/apps": `App credentials`,
    "/api-tokens/upload": `Blog upload tokens`,
    "/api-tokens/upload/new": `New upload token`,
    "/api-tokens/operator": `Operator tokens`,
    "/api-tokens/operator/new": `New operator token`,
  })
})

it("collects the modules' person tabs in registry order, each id once and none the page's", () => {
  const tabs = adminPersonTabs(ADMIN_MODULES)
  expect(tabs.map((tab) => adminText().t(tab.label))).toEqual([
    "Data exports",
    `API tokens and apps`,
    "Devices",
    "Notifications",
  ])
  const ids = [...ADMIN_USER_TABS, ...tabs.map((tab) => tab.id)]
  expect(new Set(ids).size).toBe(ids.length)
})

it("shows the catalog only once the API lists it among the modules that are on", () => {
  const ids = (on: string[]) => shownModules(ADMIN_MODULES, new Set(on)).map((module) => module.id)
  expect(ids([])).not.toContain("catalog")
  expect(ids([])).toContain("blog")
  expect(ids(["catalog"])).toContain("catalog")
})

it("ignores an id the API lists that names no module, such as the notes", () => {
  const ids = (on: string[]) => shownModules(ADMIN_MODULES, new Set(on)).map((module) => module.id)
  expect(ids(["notes"])).toEqual(ids([]))
})

it(`matches every lazy module's static metadata to its loaded module`, async () => {
  for (const descriptor of ADMIN_MODULES) {
    const loaded = await loadAdminModule(descriptor)
    expect(descriptor.id).toBe(loaded.id)
    expect(descriptor.optional).toBe(loaded.optional)
    expect(descriptor.nav).toEqual(loaded.nav)
    expect(descriptor.routes.map(({ path, title }) => ({ path, title }))).toEqual(
      loaded.routes.map(({ path, title }) => ({ path, title })),
    )
    expect(descriptor.personTabs?.map(({ id, label }) => ({ id, label }))).toEqual(
      loaded.personTabs?.map(({ id, label }) => ({ id, label })),
    )
  }
})
