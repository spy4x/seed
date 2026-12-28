/// <reference lib="deno.ns" />
/**
 * Holds every Compose file to images that name their registry (`docker.io/valkey/valkey:8.1`). A
 * short name such as `valkey/valkey` pulls nothing on a Podman host without search registries, and
 * on a host set up to search another registry first it can pull a stranger's image. The project's
 * own images, `${PROJECT}/…`, are built on the machine and pulled from nowhere.
 */

import { namesRegistry } from "./image-registry.ts"
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"

interface Service {
  container_name?: string
  environment?: Record<string, string>
  image?: string
  labels?: string[]
  profiles?: string[]
  volumes?: (string | { type: string })[]
  depends_on?: Record<string, { condition: string }>
}

interface ComposeFile {
  services?: Record<string, Service>
}

const DIRECTORY = fromFileUrl(new URL(`../infra/compose/`, import.meta.url))

Deno.test("the published stack runs production's default services and offers mpa and admin", async () => {
  const read = async (file: string) =>
    parse(await Deno.readTextFile(`${DIRECTORY}compose.${file}.yml`)) as ComposeFile
  const shared = (await read(`shared`)).services!
  const prod = (await read(`prod`)).services!
  const images = (await read(`images`)).services!
  const defaults = (services: Record<string, Service>) =>
    Object.keys(services).filter((name) => !services[name].profiles?.length).sort()
  // Production only overrides some services. Its source map upload has no published image.
  expect(
    defaults(images),
    `Keep compose.images.yml in sync with production's default services except sourcemaps.`,
  ).toEqual(defaults({ ...prod, ...shared }).filter((name) => name !== `sourcemaps`))
  for (const name of [`mpa`, `admin`]) {
    expect(images[name]?.profiles, `Put ${name} behind its own profile in compose.images.yml.`)
      .toEqual([name])
  }
  for (const name of [`api`, `worker`]) {
    expect(
      images[name].depends_on?.migrate?.condition,
      `Make ${name} wait for a successful migration in compose.images.yml.`,
    ).toBe(`service_completed_successfully`)
  }
})

Deno.test("the published API and MPA reach only their own project on the shared proxy network", async () => {
  const file = parse(await Deno.readTextFile(`${DIRECTORY}compose.images.yml`)) as ComposeFile
  const services = file.services!
  expect(services.api.environment, `Use project container names in compose.images.yml (api).`)
    .toMatchObject({
      DB_HOST: `\${PROJECT}-pgbouncer`,
      DB_DIRECT_HOST: `\${PROJECT}-db`,
      KV_HOSTNAME: `\${PROJECT}-kv`,
      PROXY_HOSTS: `traefik,\${PROJECT}-mpa`,
    })
  expect(services.mpa.environment?.API_URL).toBe(`http://\${PROJECT}-api:8000`)
  for (const name of [`api`, `mpa`, `pgbouncer`, `db`, `kv`]) {
    expect(services[name].container_name, `Set container_name in compose.images.yml (${name}).`)
      .toBe(`\${PROJECT}-${name}`)
  }
})

Deno.test("the published API has every route of production's API, all over HTTPS", async () => {
  const api = async (file: string) =>
    (parse(await Deno.readTextFile(`${DIRECTORY}compose.${file}.yml`)) as ComposeFile).services!.api
  const images = await api(`images`)
  const routes = (...services: Service[]) =>
    services.flatMap(({ labels = [] }) => labels)
      .filter((label) => /^traefik\.http\.routers\.[^.]+\.(rule|priority|service)=/.test(label))
      .sort()
  expect(
    routes(images),
    `Give the api of compose.images.yml the routers of compose.shared.yml and compose.prod.yml.`,
  ).toEqual(routes(await api(`shared`), await api(`prod`)))
  for (const rule of images.labels!.filter((label) => label.includes(`.rule=`))) {
    const router = rule.slice(0, rule.indexOf(`.rule=`))
    // This one answers http:// and only sends the visitor to https://.
    if (router === `traefik.http.routers.http-\${PROJECT}`) continue
    expect(images.labels, `Serve ${router} over HTTPS in compose.images.yml.`).toEqual(
      expect.arrayContaining([
        `${router}.entrypoints=websecure`,
        `${router}.tls=true`,
        `${router}.tls.certresolver=\${TRAEFIK_CERT_RESOLVER:-myresolver}`,
      ]),
    )
  }
  const port = (name: string) =>
    `traefik.http.services.${name}-\${PROJECT}.loadbalancer.server.port=`
  expect(images.labels).toContain(`${port(`api`)}${images.environment!.API_PORT}`)
  expect(images.labels).toContain(`${port(`api-ws`)}${images.environment!.API_WS_PORT}`)
})

Deno.test("the published stack runs from images without builds or host files", async () => {
  const file = parse(await Deno.readTextFile(`${DIRECTORY}compose.images.yml`)) as ComposeFile
  for (const [name, service] of Object.entries(file.services!)) {
    const where = `compose.images.yml (${name})`
    expect(service.image, `Set a published image in ${where}.`).toBeTruthy()
    expect(`build` in service, `Remove the build from ${where}.`).toBe(false)
    for (const mount of service.volumes ?? []) {
      const volume = typeof mount === `string`
        ? /^[a-zA-Z0-9][a-zA-Z0-9_.-]*:\//.test(mount)
        : mount.type === `volume`
      expect(volume, `Use a named volume instead of a host path in ${where}.`).toBe(true)
    }
  }
})

/** The name of every Compose file in `infra/compose`, sorted. */
async function composeFiles(): Promise<string[]> {
  const names: string[] = []
  for await (const entry of Deno.readDir(DIRECTORY)) {
    if (entry.isFile && /^compose.*\.yml$/.test(entry.name)) names.push(entry.name)
  }
  return names.sort()
}

/** Each service's image as `service: image`, for the images that name no registry. */
export function imagesWithoutRegistry(compose: ComposeFile): string[] {
  return Object.entries(compose.services ?? {}).flatMap(([name, { image }]) =>
    image === undefined || namesRegistry(image) || image.startsWith(`\${PROJECT}/`)
      ? []
      : [`${name}: ${image}`]
  )
}

Deno.test("every image of every Compose file names its registry, the project's own aside", async () => {
  const names = await composeFiles()
  // A wrong directory or pattern must not pass by checking nothing.
  expect(names).toEqual(expect.arrayContaining([`compose.shared.yml`, `compose.proxy.yml`]))
  const short: string[] = []
  let images = 0
  for (const name of names) {
    const compose = parse(await Deno.readTextFile(`${DIRECTORY}${name}`)) as ComposeFile
    images += Object.values(compose.services ?? {}).filter(({ image }) => image).length
    short.push(...imagesWithoutRegistry(compose).map((image) => `${name}: ${image}`))
  }
  expect(images).toBeGreaterThan(0)
  expect(
    short,
    `Every Compose image names its registry, so no host pulls a stranger's image (tests/compose-images.test.ts); prefix each image below with its registry, such as docker.io/.`,
  ).toEqual([])
})

Deno.test("an image names its registry when its first part is a host, a port or localhost", () => {
  const rows: [string, boolean][] = [
    [`docker.io/x/y:1`, true],
    [`quay.io/a/b`, true],
    [`localhost/app/x`, true],
    [`host:5000/x`, true],
    [`valkey/valkey:8.1`, false],
    [`traefik:3.7.13`, false],
    [`\${PROJECT}/deno-base:x`, false],
  ]
  expect(rows.map(([image]) => [image, namesRegistry(image)])).toEqual(rows)
})

Deno.test("only a leading ${PROJECT}/ exempts an image without a registry", () => {
  expect(imagesWithoutRegistry({
    services: {
      own: { image: `\${PROJECT}/deno-base:x` },
      named: { image: `docker.io/valkey/valkey:8.1` },
      built: {},
      short: { image: `valkey/valkey:8.1` },
      bare: { image: `traefik:3.7.13` },
      other: { image: `\${PROJECTS}/deno-base:x` },
      inside: { image: `team/\${PROJECT}/deno-base:x` },
    },
  })).toEqual([
    `short: valkey/valkey:8.1`,
    `bare: traefik:3.7.13`,
    `other: \${PROJECTS}/deno-base:x`,
    `inside: team/\${PROJECT}/deno-base:x`,
  ])
})
