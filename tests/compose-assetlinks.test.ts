/// <reference lib="deno.ns" />
/**
 * Holds the router that sends `https://<DOMAIN>/.well-known/assetlinks.json` to the API
 * (docs/android.md, "Passkeys"). The SPA's router takes every other path on `DOMAIN` but `/api` and
 * `/ws`, and Traefik ranks routers by rule length unless told, so without an explicit priority the
 * SPA's longer rule wins and phones get the SPA's page. The API answers under `/api`, so the router
 * adds that prefix.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"

interface ComposeService {
  labels?: string[]
  environment?: string[]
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

const ROUTER = "traefik.http.routers.assetlinks-${PROJECT}"
const PREFIX = "traefik.http.middlewares.api-prefix-${PROJECT}"
const SPA = "traefik.http.routers.spa-${PROJECT}"

Deno.test("the app's assetlinks.json on the SPA's host reaches the API under /api", async () => {
  const { api } = await services("compose.shared.yml")

  expect(label(api, `${ROUTER}.rule`)).toBe(
    "Host(`${DOMAIN}`) && Path(`/.well-known/assetlinks.json`)",
  )
  expect(label(api, `${ROUTER}.service`)).toBe("api-${PROJECT}")
  expect(label(api, `${PREFIX}.addprefix.prefix`)).toBe("/api")
  expect(label(api, `${ROUTER}.middlewares`)).toBe(
    "strip-cf-ip-${PROJECT},api-prefix-${PROJECT}",
  )
})

// The api service passes its environment by name, so a variable missing here never reaches it.
Deno.test("the api container receives the Android app's id and fingerprints", async () => {
  const { api } = await services("compose.shared.yml")

  expect(api?.environment).toContain("ANDROID_APP_ID=${ANDROID_APP_ID:-}")
  expect(api?.environment).toContain("ANDROID_CERT_FINGERPRINTS=${ANDROID_CERT_FINGERPRINTS:-}")
})

Deno.test("the assetlinks router outranks the SPA's router in every compose file", async () => {
  const shared = await services("compose.shared.yml")
  const dev = await services("compose.dev.yml")
  const priority = Number(label(shared.api, `${ROUTER}.priority`))

  for (const [file, spa] of [["shared", shared.spa], ["dev", dev.spa]] as const) {
    const rule = label(spa, `${SPA}.rule`)
    if (rule === undefined) throw new Error(`compose.${file}.yml has no SPA router rule`)
    // Without a priority of its own, a router's is its rule's length; a longer DOMAIN adds to both.
    const spaPriority = Number(label(spa, `${SPA}.priority`) ?? rule.length)
    expect(priority, file).toBeGreaterThan(spaPriority + 255)
  }
})

Deno.test("in production the assetlinks router is HTTPS only, keeping its middlewares", async () => {
  const { api } = await services("compose.prod.yml")

  expect(label(api, `${ROUTER}.entrypoints`)).toBe("websecure")
  expect(label(api, `${ROUTER}.tls`)).toBe("true")
  expect(label(api, `${ROUTER}.tls.certresolver`)).toContain("TRAEFIK_CERT_RESOLVER")
  expect(label(api, `${ROUTER}.middlewares`) ?? "strip-cf-ip-${PROJECT},api-prefix-${PROJECT}")
    .toBe("strip-cf-ip-${PROJECT},api-prefix-${PROJECT}")
})
