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

const read = async (file: string) =>
  parse(await Deno.readTextFile(`${DIRECTORY}compose.${file}.yml`)) as ComposeFile

Deno.test("published installs can require invitations and disable guest accounts", async () => {
  const services = (await read(`images`)).services!
  for (const name of [`api`, `mpa`, `spa`]) {
    const expected = name === `spa`
      ? { SPA_SIGN_UP: `\${SIGN_UP:-}`, SPA_GUEST: `\${GUEST_MODE:-}` }
      : { SIGN_UP: `\${SIGN_UP:-}`, GUEST_MODE: `\${GUEST_MODE:-}` }
    expect(
      services[name].environment,
      `Pass SIGN_UP and GUEST_MODE to ${name} in compose.images.yml as in compose.shared.yml.`,
    ).toMatchObject(expected)
  }
})

Deno.test("published services account for every production environment setting", async () => {
  const shared = (await read(`shared`)).services!
  const prod = (await read(`prod`)).services!
  const images = (await read(`images`)).services!
  // The published stack leaves out integrations and uses fixed runtime and feature defaults.
  const server = `
    HOME NOTES DEMO_MODE CATALOG CATALOG_ITEM_PATH CATALOG_LANGUAGES LINKEDIN_TOKEN_EXPIRES_AT
    OTEL_DENO OTEL_DENO_CONSOLE OTEL_EXPORTER_OTLP_METRICS_ENDPOINT OTEL_SERVICE_NAME OTEL_TRACES_SAMPLER
    S3_ACCESS_KEY_ID S3_BUCKET S3_ENDPOINT S3_REGION S3_SECRET_ACCESS_KEY
    BILLING_GRACE_DAYS BILLING_MANAGED_PAYMENTS BILLING_PROMOTION_CODES BILLING_PROVIDER
    BILLING_REFERRALS BILLING_TAX BILLING_TRIAL_REQUIRES_CARD STRIPE_PRICE_CREDITS STRIPE_PRICE_PRO
    STRIPE_PRICE_PRO_FOUNDING STRIPE_PRICE_PRO_FOUNDING_YEARLY STRIPE_PRICE_PRO_YEARLY STRIPE_SECRET_KEY
    SUBSCRIBERS_PREVIOUS_SECRETS SUBSCRIBERS_SECRET
    TELEGRAM_API_URL TELEGRAM_BOT_TOKEN TELEGRAM_BOT_USERNAME TELEGRAM_POLLING`
  const omitted: Record<string, string> = {
    db: `LANG LC_ALL PGUSER`,
    kv: `KV_PASSWORD`,
    migrate: `DENO_LOG HOME`,
    api: `${server}
      ANDROID_APP_ID ANDROID_CERT_FINGERPRINTS DEMO_SIGN_UP_URL ERROR_REPORT_DSN SPA SEARCH_INSIGHTS
      ATTACHMENT_UPLOAD_BYTES_PER_HOUR ATTACHMENT_UPLOAD_FILES_PER_HOUR S3_PUBLIC_ENDPOINT
      CATALOG_AI_API_KEY CATALOG_AI_BASE_URL CATALOG_AI_MODEL CATALOG_AI_MONTHLY_TOKENS CATALOG_CURRENCY
      GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET
      GUEST_OPERATION_COMMANDS_PER_MINUTE GUEST_OPERATION_QUERIES_PER_MINUTE
      OPERATION_COMMANDS_PER_MINUTE OPERATION_QUERIES_PER_MINUTE
      STRIPE_WEBHOOK_SECRET TELEGRAM_WEBHOOK_SECRET TURNSTILE_SECRET_KEY TURNSTILE_SITE_KEY
      MPA_UMAMI_WEBSITE_ID SPA_UMAMI_WEBSITE_ID UMAMI_API_TOKEN UMAMI_API_URL UMAMI_PUBLIC_URL`,
    worker: `${server}
      ALERT_NTFY_TOKEN ALERT_NTFY_TOPIC ALERT_NTFY_URL SIGNALS_NOTIFY
      BLOG_POST_FILES BLUESKY_APP_PASSWORD BLUESKY_IDENTIFIER BLUESKY_SERVICE DEMO_ADMIN_PASSWORD
      DEVTO_API_KEY HASHNODE_PUBLICATION_ID HASHNODE_TOKEN INDEXNOW_KEY LINKEDIN_ACCESS_TOKEN
      LINKEDIN_MEMBER_ID MASTODON_ACCESS_TOKEN MASTODON_INSTANCE_URL
      YOUTUBE_CLIENT_ID YOUTUBE_CLIENT_SECRET YOUTUBE_REFRESH_TOKEN`,
    spa: `DENO_LOG SPA_BILLING_PROVIDER SPA_DEMO SPA_DEMO_SIGN_UP_URL SPA_ERROR_REPORT_DSN SPA_NOTES
      SPA_OFFLINE SPA_OFFLINE_WINDOW SPA_REALTIME SPA_REFERRALS SPA_SEARCH_INSIGHTS
      SPA_TURNSTILE_SITE_KEY SPA_UMAMI_ORIGIN SPA_UMAMI_WEBSITE_ID VITE_ENV`,
    mpa: `BILLING_PROVIDER BILLING_REFERRALS DEMO_MODE DEMO_ORIGIN DENO_LOG INDEXNOW_KEY
      MPA_UMAMI_ORIGIN MPA_UMAMI_WEBSITE_ID NOTES TURNSTILE_SITE_KEY`,
  }
  const keys = ({ environment = {} }: Service = {}) =>
    Array.isArray(environment)
      ? environment.map((entry) => entry.split(`=`, 1)[0])
      : Object.keys(environment)
  for (const [name, service] of Object.entries(images)) {
    const accounted = new Set([...keys(service), ...(omitted[name]?.split(/\s+/) ?? [])])
    for (const key of [...keys(shared[name]), ...keys(prod[name])]) {
      expect(
        accounted.has(key),
        `Pass ${key} to ${name} in compose.images.yml or list its omission in tests/compose-images.test.ts.`,
      ).toBe(true)
    }
  }
})

Deno.test("the published stack runs production's default services and offers mpa and admin", async () => {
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
