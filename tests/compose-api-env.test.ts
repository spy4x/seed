/// <reference lib="deno.ns" />
/**
 * The api and worker services in `infra/compose/compose.shared.yml` pass their environment by name
 * and have no `env_file`, so a variable a process reads reaches its container only when it is
 * listed there. This holds the billing variables (`docs/billing.md`, "Settings") to both lists:
 * the worker reads the same billing setup to change a per-member subscription's quantity. Only the
 * API verifies webhooks, so only the API container receives the webhook signing secret. Both
 * receive the subscriber secrets: the worker signs the links the API checks.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"

const COMPOSE = fromFileUrl(new URL("../infra/compose/compose.shared.yml", import.meta.url))

/** The billing variables both processes read (`readBillingSetup` in `libs/server/billing`). */
const SHARED = [
  "BILLING_PROVIDER",
  "STRIPE_SECRET_KEY",
  "STRIPE_PRICE_PRO",
  "STRIPE_PRICE_PRO_YEARLY",
  "STRIPE_PRICE_PRO_FOUNDING",
  "STRIPE_PRICE_PRO_FOUNDING_YEARLY",
  "BILLING_GRACE_DAYS",
  "BILLING_TRIAL_REQUIRES_CARD",
  "BILLING_PROMOTION_CODES",
  "BILLING_TAX",
  "BILLING_REFERRALS",
  "STRIPE_PRICE_CREDITS",
  "BILLING_MANAGED_PAYMENTS",
]

async function environmentOf(service: string): Promise<string[]> {
  const compose = parse(await Deno.readTextFile(COMPOSE)) as {
    services?: Record<string, { environment?: string[] }>
  }
  const environment = compose.services?.[service]?.environment
  if (!Array.isArray(environment)) throw new Error(`the ${service} service has no environment`)
  return environment.map((entry) => entry.split("=")[0])
}

Deno.test("the api container receives every billing variable, the webhook secret included", async () => {
  const names = await environmentOf("api")

  for (const name of [...SHARED, "STRIPE_WEBHOOK_SECRET"]) expect(names, name).toContain(name)
})

Deno.test("the worker container receives the billing variables but not the webhook secret", async () => {
  const names = await environmentOf("worker")

  for (const name of SHARED) expect(names, name).toContain(name)
  expect(names).not.toContain("STRIPE_WEBHOOK_SECRET")
})

// Without it `NOTES=false` in `.env` would leave notes in a data export: the worker builds the file.
Deno.test("the worker container receives the notes switch", async () => {
  expect(await environmentOf("worker")).toContain("NOTES")
})

// The worker builds every job's dependencies once, so the switch must reach its outbox processor.
Deno.test("the worker hands the notes switch from its environment to its jobs", async () => {
  const worker = await Deno.readTextFile(new URL("../apps/worker/+main.ts", import.meta.url))
  const processor = worker.slice(worker.indexOf(`createOutboxProcessor(`))
  expect(processor.slice(0, processor.indexOf(`\n  })\n`))).toMatch(
    /^\s+notes: readNotesSetup\(processEnv\),$/m,
  )
})

// Without the secret in its container, a worker that asked for webhooks would refuse to start.
Deno.test("the worker reads the billing setup without webhooks", async () => {
  const worker = await Deno.readTextFile(new URL("../apps/worker/+main.ts", import.meta.url))
  expect(worker).toMatch(/webhooks: false,/)
})

for (const service of ["api", "worker"]) {
  Deno.test(`the ${service} container receives both subscriber secrets`, async () => {
    const names = await environmentOf(service)

    expect(names).toContain("SUBSCRIBERS_SECRET")
    expect(names).toContain("SUBSCRIBERS_PREVIOUS_SECRETS")
  })
}

// Without it both would build the mailed newsletter links on the SPA's host, where the confirm
// and unsubscribe pages need JavaScript.
for (const service of ["api", "worker"]) {
  Deno.test(`the ${service} container receives the website's host`, async () => {
    expect(await environmentOf(service)).toContain("MPA_DOMAIN")
  })
}

// Without it the worker would never ping IndexNow, or the website would serve no key file for the
// engines to check the pings against (docs/blog.md).
for (const service of ["worker", "mpa"]) {
  Deno.test(`the ${service} container receives the IndexNow key`, async () => {
    expect(await environmentOf(service)).toContain("INDEXNOW_KEY")
  })
}

// Without it a product that keeps its posts as files would publish none (docs/blog.md).
Deno.test("the worker container receives the post files switch, and the worker reads it", async () => {
  expect(await environmentOf("worker")).toContain("BLOG_POST_FILES")
  const worker = await Deno.readTextFile(new URL("../apps/worker/+main.ts", import.meta.url))
  expect(worker).toMatch(
    /loadsBlogPostFiles\(readEnvRecord\(\[`DEMO_MODE`, `BLOG_POST_FILES`\]\)\)/,
  )
})

// Without them the worker would tell IndexNow about other addresses than the ones the website and
// the tracking links use (docs/catalog.md#indexnow).
Deno.test("the worker container receives the catalog's switch, item address and languages", async () => {
  const names = await environmentOf("worker")
  // Without CATALOG=true the worker reads the catalog as off, so English only.
  expect(names).toContain("CATALOG")
  expect(names).toContain("CATALOG_ITEM_PATH")
  expect(names).toContain("CATALOG_LANGUAGES")
})

// Without them the admin app's post texts stay off in every compose stack (docs/catalog.md).
Deno.test("the api container receives the language model's address, name, key and token cap", async () => {
  const names = await environmentOf("api")
  expect(names).toContain("CATALOG_AI_BASE_URL")
  expect(names).toContain("CATALOG_AI_MODEL")
  expect(names).toContain("CATALOG_AI_API_KEY")
  expect(names).toContain("CATALOG_AI_MONTHLY_TOKENS")
})

Deno.test("the api container receives the error tracker's DSN", async () => {
  expect(await environmentOf("api")).toContain("ERROR_REPORT_DSN")
})

// Without them a provider set in `.env` would stay off: the API would never see its values.
Deno.test("the api container receives each sign-in provider's client id and secret", async () => {
  const names = await environmentOf("api")

  for (
    const name of [
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "GITHUB_CLIENT_ID",
      "GITHUB_CLIENT_SECRET",
    ]
  ) {
    expect(names).toContain(name)
  }
})

// Without it `GUEST_MODE=false` in `.env` would leave guest accounts on: the API never sees it.
Deno.test("the api and mpa containers receive the guest mode switch", async () => {
  expect(await environmentOf("api")).toContain("GUEST_MODE")
  expect(await environmentOf("mpa")).toContain("GUEST_MODE")
})

// Without it `SIGN_UP=invite` in `.env` would leave sign-up open to anyone: the API never sees it,
// and the website would keep asking everyone to sign up.
Deno.test("the api and mpa containers receive the sign-up mode", async () => {
  expect(await environmentOf("api")).toContain("SIGN_UP")
  expect(await environmentOf("mpa")).toContain("SIGN_UP")
})

// Without it `FILES=false` in `.env` would leave the API demanding S3_* and probing a store nobody
// runs, and the worker warning about it on every start.
Deno.test("the api and worker containers receive the files switch", async () => {
  expect(await environmentOf("api")).toContain("FILES")
  expect(await environmentOf("worker")).toContain("FILES")
})

// Without it `SEARCH_INSIGHTS=false` in `.env` would never reach the API, which would keep counting
// the palette's searches in a product that holds private data.
Deno.test("the api container receives the search insights switch", async () => {
  expect(await environmentOf("api")).toContain("SEARCH_INSIGHTS")
})

// Without it `FILES=false` in `.env` would leave the SPA drawing upload controls that only fail: the
// operator sets one variable, and the SPA's `/config.json` gets it as `files` (public-env.allow).
Deno.test("the spa container takes its files switch from the API's FILES", async () => {
  const compose = parse(await Deno.readTextFile(COMPOSE)) as {
    services?: Record<string, { environment?: string[] }>
  }
  expect(compose.services?.spa?.environment).toContain("SPA_FILES=${FILES:-}")
})

// Without it `SEARCH_INSIGHTS=false` in `.env` would leave the SPA posting search events that 404:
// the operator sets one variable, and `/config.json` gets it as `searchInsights` (public-env.allow).
Deno.test("the spa container takes its search insights switch from the API's SEARCH_INSIGHTS", async () => {
  const compose = parse(await Deno.readTextFile(COMPOSE)) as {
    services?: Record<string, { environment?: string[] }>
  }
  expect(compose.services?.spa?.environment).toContain("SPA_SEARCH_INSIGHTS=${SEARCH_INSIGHTS:-}")
})

// Without it `SIGN_UP=invite` in `.env` would leave the SPA offering a sign-up form that always
// fails: the operator sets one variable, and `/config.json` gets it as `signUp` (public-env.allow).
Deno.test("the spa container takes its sign-up mode from the API's SIGN_UP", async () => {
  const compose = parse(await Deno.readTextFile(COMPOSE)) as {
    services?: Record<string, { environment?: string[] }>
  }
  expect(compose.services?.spa?.environment).toContain("SPA_SIGN_UP=${SIGN_UP:-}")
})

// Without them the website publishes no security.txt and sign-up shows no data protection line,
// though the operator set both.
Deno.test(`the mpa and spa containers receive the security settings`, async () => {
  const compose = parse(await Deno.readTextFile(COMPOSE)) as {
    services?: Record<string, { environment?: string[] }>
  }
  expect(compose.services?.mpa?.environment).toContain(`SECURITY_CONTACT=\${SECURITY_CONTACT:-}`)
  expect(compose.services?.mpa?.environment).toContain(`SECURITY_PAGE=\${SECURITY_PAGE:-}`)
  expect(compose.services?.spa?.environment).toContain(`SPA_SECURITY_PAGE=\${SECURITY_PAGE:-}`)
})

// Without it `NOTES=false` in `.env` would leave the notes API on: the API never sees it.
Deno.test("the api container receives the notes switch", async () => {
  expect(await environmentOf("api")).toContain("NOTES")
})

/** The check of every service that runs on Deno: `apps/healthcheck.ts`, before its optional path. */
const DENO_HEALTHCHECK = [
  "CMD",
  "deno",
  "run",
  "--allow-net=127.0.0.1",
  "--allow-env=HEALTHCHECK_PORT,PORT",
  "apps/healthcheck.ts",
]

interface CheckedService {
  environment?: string[]
  healthcheck?: { test?: string[] }
  labels?: string[]
  stop_signal?: string
  command?: string[]
  volumes?: (string | { source?: string; target?: string; read_only?: boolean })[]
}

// Without them the worker stops at start: it signs a notification's web push with the API's keys
// as `mailto:DEV_EMAIL` (apps/worker/+main.ts), from the working directory, as the API reads them.
Deno.test("the worker container reads the API's web push keys, read-only, and receives DEV_EMAIL", async () => {
  expect(await environmentOf("worker")).toContain("DEV_EMAIL")
  const worker = await checkedService("compose.shared.yml", "worker")
  expect(worker.volumes).toContainEqual(expect.objectContaining({
    source: "../../infra/configs/vapid.json",
    target: "/app/vapid.json",
    read_only: true,
  }))
  for (const file of ["compose.shared.yml", "compose.dev.yml"]) {
    const read = (await checkedService(file, "worker")).command?.find((flag) =>
      flag.startsWith("--allow-read=")
    )
    expect(read?.slice("--allow-read=".length).split(","), file).toContain("vapid.json")
  }
})

async function checkedService(file: string, name: string): Promise<CheckedService> {
  const path = fromFileUrl(new URL(`../infra/compose/${file}`, import.meta.url))
  const compose = parse(await Deno.readTextFile(path)) as {
    services?: Record<string, CheckedService>
  }
  const service = compose.services?.[name]
  if (!service) throw new Error(`${file} has no ${name} service`)
  return service
}

// The script reads its port from HEALTHCHECK_PORT and falls back to 3000, which no service uses:
// a service that runs the script without naming its port would never turn healthy. Given a path,
// it asks that path over HTTP instead of only connecting: the API's /api/health answers 503 when
// the database is down, so the container turns unhealthy. The dev servers have no health route;
// an open port is all they can tell.
Deno.test("each Deno service checks its health with the Deno script, on its own port and path", async () => {
  const services: [file: string, name: string, port: string, path: string[]][] = [
    ["compose.shared.yml", "api", "${API_PORT:-8000}", ["/api/health"]],
    ["compose.shared.yml", "mpa", "8080", ["/health"]],
    ["compose.dev.yml", "spa", "5173", []],
    ["compose.dev.yml", "admin", "5174", []],
  ]

  for (const [file, name, port, path] of services) {
    const service = await checkedService(file, name)

    expect(service.healthcheck?.test, `${name} in ${file}`).toEqual([...DENO_HEALTHCHECK, ...path])
    expect(service.environment, `${name} in ${file}`).toContain(`HEALTHCHECK_PORT=${port}`)
  }
})

// Without the password the demo seeds no administrator; without the pepper the worker refuses to
// start. The API never reads the password, so it does not get it.
Deno.test("the worker container receives the demo administrator's password and the API's pepper", async () => {
  const names = await environmentOf("worker")

  expect(names).toContain("DEMO_ADMIN_PASSWORD")
  expect(names).toContain("AUTH_PEPPER")
  expect(await environmentOf("api")).not.toContain("DEMO_ADMIN_PASSWORD")
})

// The API listens on API_PORT and falls back to 8000 (apps/api/+main.ts). Without the variable in
// its container, a product that sets another port gets an API on 8000 while the healthcheck,
// Traefik and the website all knock on the new one: a failing container and a broken site.
Deno.test("the api container listens on the port its healthcheck, Traefik and the website use", async () => {
  const port = "${API_PORT:-8000}"
  const api = await checkedService("compose.shared.yml", "api")
  const mpa = await checkedService("compose.shared.yml", "mpa")

  expect(api.environment).toContain(`API_PORT=${port}`)
  expect(api.environment).toContain(`HEALTHCHECK_PORT=${port}`)
  expect(api.labels).toContain(
    `traefik.http.services.api-\${PROJECT}.loadbalancer.server.port=${port}`,
  )
  expect(mpa.environment).toContain(`API_URL=http://\${PROJECT}-api:${port}`)
})

// The API serves WebSockets on API_WS_PORT, 8001 by default, and refuses them on API_PORT
// (apps/api/start.ts). The API's own router takes /api/ws too, so the socket's must outrank it.
Deno.test("Traefik sends the socket's path, and only that, to the api container's socket port", async () => {
  const router = "traefik.http.routers.api-ws-${PROJECT}"
  const api = await checkedService("compose.shared.yml", "api")
  const prod = await checkedService("compose.prod.yml", "api")

  expect(api.environment).toContain("API_WS_PORT=${API_WS_PORT:-8001}")
  for (
    const label of [
      `${router}.rule=Host(\`\${DOMAIN}\`) && Path(\`/api/ws\`)`,
      `${router}.priority=1000`,
      `${router}.entrypoints=web`,
      `${router}.service=api-ws-\${PROJECT}`,
      "traefik.http.services.api-ws-${PROJECT}.loadbalancer.server.port=${API_WS_PORT:-8001}",
    ]
  ) expect(api.labels).toContain(label)
  for (const setting of ["entrypoints", "tls", "tls.certresolver"]) {
    const of = (name: string) =>
      prod.labels?.find((label) => label.startsWith(`traefik.http.routers.${name}.${setting}=`))
        ?.split("=")[1]
    expect(of("api-ws-${PROJECT}"), setting).toBeDefined()
    expect(of("api-ws-${PROJECT}"), setting).toBe(of("api-${PROJECT}"))
  }
})

// Outside a container the API listens on 127.0.0.1 only (apps/api/+main.ts). In the container it
// must listen on its network interface so Traefik and the website can reach it.
Deno.test("the api container listens on every interface", async () => {
  const api = await checkedService("compose.shared.yml", "api")

  expect(api.environment).toContain(`API_HOST=0.0.0.0`)
})

// In development the api runs `deno task api:dev` (apps/api/dockerfile) and the worker its own
// command, both `deno run --watch`. The watcher hands SIGTERM to the process it runs, then waits
// for a file change instead of exiting, so `docker stop` kills it after the grace period. On SIGINT
// the watcher exits too. Both stop the same way on either signal (apps/api/+main.ts,
// apps/worker/+main.ts).
Deno.test("in development, docker stop sends SIGINT to the api and the worker, which run --watch", async () => {
  const api = await checkedService("compose.dev.yml", "api")
  const worker = await checkedService("compose.dev.yml", "worker")

  expect(worker.command).toContain("--watch")
  expect(api.stop_signal).toBe("SIGINT")
  expect(worker.stop_signal).toBe("SIGINT")
})

// Without the two switches the website would never name the referral reward (docs/billing.md). It
// takes no Stripe setting: it charges nothing.
Deno.test("the mpa container receives the billing switches and no Stripe setting", async () => {
  const names = await environmentOf("mpa")

  expect(names).toEqual(expect.arrayContaining(["BILLING_PROVIDER", "BILLING_REFERRALS"]))
  expect(names.filter((name) => name.startsWith("STRIPE_"))).toEqual([])
})

// Without it the API would keep sign-up open while Compose keeps the SPA off.
Deno.test("the api container receives the SPA switch", async () => {
  expect(await environmentOf("api")).toContain("SPA")
})

// The bot check (docs/bot-check.md): the API verifies with the secret key; the pages that draw
// the widget get the public site key only.
Deno.test("only the api container receives the bot check's secret key", async () => {
  expect(await environmentOf("api")).toEqual(
    expect.arrayContaining(["TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY"]),
  )
  const pages = [["spa", "SPA_TURNSTILE_SITE_KEY"], ["mpa", "TURNSTILE_SITE_KEY"]]
  for (const [service, siteKey] of pages) {
    const names = await environmentOf(service)
    expect(names, service).toContain(siteKey)
    expect(names, service).not.toContain("TURNSTILE_SECRET_KEY")
  }
})

// The admin Stats page reads the app's events under that website id (docs/analytics.md).
Deno.test("the api container receives the app's Umami website id", async () => {
  expect(await environmentOf("api")).toContain("SPA_UMAMI_WEBSITE_ID")
})

// The app's events (docs/analytics.md) go to the website's Umami under a website id of their own.
Deno.test("the spa container takes the website's Umami origin and its own website id", async () => {
  const compose = parse(await Deno.readTextFile(COMPOSE)) as {
    services?: Record<string, { environment?: string[] }>
  }
  expect(compose.services?.spa?.environment).toContain("SPA_UMAMI_ORIGIN=${MPA_UMAMI_ORIGIN:-}")
  expect(compose.services?.spa?.environment).toContain(
    "SPA_UMAMI_WEBSITE_ID=${SPA_UMAMI_WEBSITE_ID:-}",
  )
})

// The demo's "Create your real account" links (docs/demo.md): the api and the app take one address.
Deno.test("the api and spa containers receive the demo's sign-up address under their names", async () => {
  const compose = parse(await Deno.readTextFile(COMPOSE)) as {
    services?: Record<string, { environment?: string[] }>
  }
  expect(compose.services?.api?.environment).toContain("DEMO_SIGN_UP_URL=${DEMO_SIGN_UP_URL:-}")
  expect(compose.services?.spa?.environment).toContain(
    "SPA_DEMO_SIGN_UP_URL=${DEMO_SIGN_UP_URL:-}",
  )
})

// Chargeback alerts (docs/billing-operator.md): the worker sends them to the operators' ntfy topic.
Deno.test("the worker container receives the operators' alert channel", async () => {
  expect(await environmentOf("worker")).toEqual(
    expect.arrayContaining([
      "SIGNALS_NOTIFY",
      "ALERT_NTFY_URL",
      "ALERT_NTFY_TOPIC",
      "ALERT_NTFY_TOKEN",
    ]),
  )
})
