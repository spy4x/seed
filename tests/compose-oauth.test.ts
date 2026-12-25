/// <reference lib="deno.ns" />
/**
 * Holds the two routers that send the OAuth addresses (`libs/platform/oauth-paths.ts`) to the API:
 * on the app's host, or the SPA would answer them with its page, and on the admin host, where the
 * API's host gate answers 404 instead of the admin app's page. As with the assetlinks router
 * (`compose-assetlinks.test.ts`), only an explicit priority beats the page routers' longer rules.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { OAUTH_DISCOVERY_PATHS, OAUTH_ENDPOINT_PATHS } from "@platform/oauth-paths.ts"

interface ComposeService {
  labels?: string[]
}

async function services(file: string): Promise<Record<string, ComposeService>> {
  const path = fromFileUrl(new URL(`../infra/compose/${file}`, import.meta.url))
  const compose = parse(await Deno.readTextFile(path)) as {
    services?: Record<string, ComposeService>
  }
  if (!compose.services) throw new Error(`${file} has no services`)
  return compose.services
}

function label(service: ComposeService | undefined, key: string): string | undefined {
  const prefix = `${key}=`
  return service?.labels?.find((entry) => entry.startsWith(prefix))?.slice(prefix.length)
}

const PATHS = [
  ...OAUTH_DISCOVERY_PATHS.map((path) => `PathPrefix(\`${path}\`)`),
  ...OAUTH_ENDPOINT_PATHS.map((path) => `Path(\`${path}\`)`),
].join(" || ")
const MIDDLEWARES = "strip-cf-ip-${PROJECT},api-prefix-${PROJECT}"

/** Each host's OAuth router, the service that carries it, and the page router it must outrank. */
const ROUTERS = [
  {
    router: "traefik.http.routers.oauth-${PROJECT}",
    service: "api",
    host: "Host(`${DOMAIN}`)",
    page: { service: "spa", router: "traefik.http.routers.spa-${PROJECT}" },
  },
  {
    router: "traefik.http.routers.admin-oauth-${PROJECT}",
    service: "admin",
    host: "Host(`${ADMIN_DOMAIN:-}`)",
    page: { service: "admin", router: "traefik.http.routers.admin-${PROJECT}" },
  },
]

for (const { router, service, host, page } of ROUTERS) {
  Deno.test(`the OAuth paths on ${host} reach the API under /api`, async () => {
    const shared = await services("compose.shared.yml")
    const carrier = shared[service]

    expect(label(carrier, `${router}.rule`)).toBe(`${host} && (${PATHS})`)
    expect(label(carrier, `${router}.entrypoints`)).toBe("web")
    expect(label(carrier, `${router}.service`)).toBe("api-${PROJECT}")
    expect(label(carrier, `${router}.middlewares`)).toBe(MIDDLEWARES)
  })

  Deno.test(`the OAuth router on ${host} outranks the page router in every compose file`, async () => {
    const shared = await services("compose.shared.yml")
    const priority = Number(label(shared[service], `${router}.priority`))

    let rules = 0
    for (const file of ["compose.shared.yml", "compose.dev.yml", "compose.prod.yml"]) {
      const pageService = (await services(file))[page.service]
      const rule = label(pageService, `${page.router}.rule`)
      const own = label(pageService, `${page.router}.priority`)
      if (rule === undefined && own === undefined) continue
      rules++
      // Without a priority of its own, a router's is its rule's length; a longer host adds to it.
      expect(priority, file).toBeGreaterThan(Number(own ?? rule?.length) + 255)
    }
    expect(rules, `no compose file has a rule for ${page.router}`).toBeGreaterThan(0)
  })

  Deno.test(`in production the OAuth router on ${host} is HTTPS only, keeping its middlewares`, async () => {
    const carrier = (await services("compose.prod.yml"))[service]

    expect(label(carrier, `${router}.entrypoints`)).toBe("websecure")
    expect(label(carrier, `${router}.tls`)).toBe("true")
    expect(label(carrier, `${router}.tls.certresolver`)).toContain("TRAEFIK_CERT_RESOLVER")
    expect(label(carrier, `${router}.middlewares`) ?? MIDDLEWARES).toBe(MIDDLEWARES)
  })
}
