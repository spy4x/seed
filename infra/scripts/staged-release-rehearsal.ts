/// <reference lib="deno.ns" />
/**
 * Rehearses staging a candidate against real Docker: a throwaway live release with its own project
 * name, proxy network, Traefik and storage, and no host port, then `startCandidate` and
 * `stopCandidate` beside it (docs/stack.md, "Private release probes"). Everything it creates is
 * removed by name at the end, also when a step fails; pulled images and the build cache stay.
 *
 * @module
 */
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { planCompose } from "./compose-plan.ts"
import { readEnvFile } from "./env-file.ts"
import {
  type Model,
  type StagedHost,
  stagedHost,
  startCandidate,
  stopCandidate,
} from "./staged-release.ts"
import { writeVapidKeys } from "./vapid-keys-create.ts"

const PROJECT = `seed-rehearsal-${uuidV7().slice(-6)}`
const CANDIDATE = `${PROJECT}-candidate`
const PROXY = `${PROJECT}-proxy`
const APP = `app.rehearsal.test`
const SITE = `www.rehearsal.test`
const TITLE = `Rehearsal <article> & "quotes"`
const ARTICLE = `rehearsal-article`
const DRAFT = `rehearsal-draft`
const BUILT = [`db`, `migrate`, `api`, `worker`, `mpa`, `spa`]
const LIVE = [...BUILT, `pgbouncer`, `kv`, `garage`, `rehearsal-traefik`]
const MINUTE = 60_000
const started = Date.now()

const log = (message: string) =>
  console.log(`[${((Date.now() - started) / 1000).toFixed(0).padStart(5)}s] ${message}`)

function check(condition: unknown, what: string): asserts condition {
  if (!condition) throw new Error(`FAILED: ${what}`)
  log(`ok: ${what}`)
}

const secret = () =>
  [...crypto.getRandomValues(new Uint8Array(32))]
    .map((byte) => byte.toString(16).padStart(2, `0`)).join(``)

const folder = await Deno.makeTempDir({ prefix: `${PROJECT}-` })
const envFile = `${folder}/env`
const override = `${folder}/override.yml`

const settings: Record<string, string> = {
  PROJECT,
  ENV: `prod`,
  COMPOSE_PROFILES: `mpa,files`,
  DOMAIN: APP,
  MPA_DOMAIN: SITE,
  DB_PASS: secret(),
  KV_PASSWORD: secret(),
  AUTH_COOKIE_SECRET: secret(),
  AUTH_PEPPER: secret(),
}
let envText = await Deno.readTextFile(`./infra/envs/.env.example`)
for (const [name, value] of Object.entries(settings)) {
  envText = envText.replace(new RegExp(`^${name}=.*$`, `m`), () => `${name}=${value}`)
}
await Deno.writeTextFile(envFile, envText)
await writeVapidKeys(`${folder}/vapid.json`)
await Deno.copyFile(`./infra/configs/garage.toml`, `${folder}/garage.toml`)
// A checkout made under umask 077 has it at 0600, which Garage, without capabilities, cannot read.
await Deno.chmod(`${folder}/garage.toml`, 0o644)

const vapid = `
      - type: bind
        source: ${folder}/vapid.json
        target: /app/vapid.json
        bind:
          create_host_path: false`
const onProxy = `
    labels:
      - 'traefik.docker.network=${PROXY}'`
await Deno.writeTextFile(
  override,
  `services:
  db:
    ports: !reset []
    volumes: !override
      - db:/var/lib/postgresql
  kv:
    ports: !reset []
    volumes: !override
      - kv:/data
  garage:${onProxy}
    security_opt:
      - label=disable
    volumes: !override
      - ${folder}/garage.toml:/etc/garage.toml:ro
      - garage:/var/lib/garage
  api:${onProxy}
    security_opt:
      - label=disable
    volumes: !override${vapid}
  worker:
    security_opt:
      - label=disable
    volumes: !override${vapid}
  mpa:${onProxy}
  spa:${onProxy}
  rehearsal-traefik:
    container_name: ${PROJECT}-traefik
    image: docker.io/library/traefik:3.7.13
    command:
      - '--providers.docker=true'
      - '--providers.docker.exposedbydefault=false'
      - '--providers.docker.network=${PROXY}'
      # The candidate's project too, so that a router of it would show up.
      - '--providers.docker.constraints=LabelRegex(\`com.docker.compose.project\`, \`^${PROJECT}(-candidate)?$$\`)'
      - '--entrypoints.web.address=:80'
      - '--entrypoints.websecure.address=:443'
      # No port is published: only containers of this rehearsal's proxy network reach it.
      - '--api.insecure=true'
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
    security_opt:
      - label=disable
    networks:
      proxy:
        aliases: [traefik, ${APP}, ${SITE}]
volumes:
  db:
  kv:
  garage:
networks:
  proxy:
    name: ${PROXY}
`,
)

const env = await readEnvFile(envFile)
const engine = stagedHost(env)

/** Adds the rehearsal's override to a command `planCompose` made. */
function withOverride(args: string[]): string[] {
  const at = args.indexOf(`--env-file`)
  return at < 0 ? args : [...args.slice(0, at), `-f`, override, ...args.slice(at)]
}

async function docker(args: string[], timeoutMs = 2 * MINUTE, input?: string): Promise<string> {
  const { code, stdout, stderr } = await engine.ask(`docker`, args, timeoutMs, input)
  if (code !== 0) {
    throw new Error(`docker ${args.slice(0, 6).join(` `)}… exit ${code}: ${stderr.slice(-4000)}`)
  }
  return stdout.trim()
}

const compose = (args: string[], timeoutMs: number) =>
  docker(withOverride(planCompose(env, args, envFile).command), timeoutMs)

const sql = (query: string) =>
  docker([
    ...[`exec`, `${PROJECT}-db`, `psql`, `-U`, env.DB_USER, `-d`, env.DB_NAME],
    ...[`-v`, `ON_ERROR_STOP=1`, `-tAc`, query],
  ])

/** Runs a script from stdin with Deno inside a container, in the image's `/app`. */
const run = (container: string, script: string, args: string[] = []) =>
  docker(
    [
      ...[`exec`, `-i`, container, `deno`, `run`, `--quiet`],
      ...[`--allow-net`, `--allow-env`, `--allow-read`, `--unsafely-ignore-certificate-errors`],
      `-`,
      ...args,
    ],
    2 * MINUTE,
    script,
  )

interface Answer {
  status: number
  body: string
}

const FETCH = `const out = []
for (const arg of Deno.args) {
  const [method, url] = arg.split(" ")
  try {
    const r = await fetch(url, { method, redirect: "manual", signal: AbortSignal.timeout(20000) })
    out.push({ status: r.status, body: await r.text() })
  } catch (error) {
    out.push({ status: 0, body: String(error) })
  }
}
console.log(JSON.stringify(out))`

async function request(container: string, ...requests: string[]): Promise<Answer[]> {
  return JSON.parse(await run(container, FETCH, requests))
}

/** The live release's public routes, asked through its Traefik from its own website container. */
const liveRoutes = () =>
  request(
    `${PROJECT}-mpa`,
    `GET https://${SITE}/`,
    `GET https://${SITE}/blog/${ARTICLE}`,
    `GET https://${APP}/`,
    `GET https://${APP}/config.json`,
    `GET https://${SITE}/blog/${DRAFT}`,
  )

let liveConfig = ``
function liveIsGood(answers: Answer[]): boolean {
  const [home, article, spa, config, draft] = answers
  const good = home.status === 200 && article.status === 200 &&
    article.body.includes(`Rehearsal &lt;article`) && spa.status === 200 &&
    config.status === 200 && draft.status === 404 &&
    (!liveConfig || config.body === liveConfig)
  if (!good) log(`live answered ${answers.map((answer) => answer.status).join(` `)}`)
  return good
}

const containersOf = async (project: string) =>
  (await docker([
    ...[`ps`, `-a`, `-q`, `--no-trunc`],
    ...[`--filter`, `label=com.docker.compose.project=${project}`],
  ])).split(/\s+/).filter(Boolean).sort().join()

let liveContainers = ``
async function liveUntouched(after: string) {
  check(
    await containersOf(PROJECT) === liveContainers,
    `${after}: the live containers are the same`,
  )
  check(liveIsGood(await liveRoutes()), `${after}: the live routes answer as before`)
}

async function candidateGone(after: string) {
  check(await containersOf(CANDIDATE) === ``, `${after}: no candidate container is left`)
  const networks = await docker([`network`, `ls`, `--format`, `{{.Name}}`])
  check(!networks.split(`\n`).includes(`${CANDIDATE}_candidate`), `${after}: its network is gone`)
}

/** `startCandidate` against real Docker; `change` edits the model or the arguments of `up`. */
async function start(change?: (model: Model, args: string[]) => void, article?: string) {
  const host: StagedHost = {
    log,
    ask: (name, args, timeoutMs, input) => {
      if (args.includes(`config`)) args = withOverride(args)
      if (change && args.includes(`up`) && input) {
        const model = JSON.parse(input) as Model
        args = [...args]
        change(model, args)
        input = JSON.stringify(model)
      }
      return engine.ask(name, args, timeoutMs, input)
    },
  }
  const from = Date.now()
  const publicEnvAllow = await Deno.readTextFile(`./apps/spa/public-env.allow`)
  const result = await startCandidate({ env, envFile, article, publicEnvAllow }, host)
  const seconds = Math.round((Date.now() - from) / 1000)
  log(`startCandidate: success=${result.success} in ${seconds}s: ${result.output || result.error}`)
  return { ...result, seconds }
}

let cleaning: Promise<void> | undefined
function cleanup(): Promise<void> {
  return cleaning ??= (async () => {
    log(`Cleaning up ${PROJECT}`)
    const attempt = async (what: string, action: () => Promise<unknown>) => {
      try {
        await action()
      } catch (error) {
        log(`cleanup: ${what}: ${error instanceof Error ? error.message : error}`)
        Deno.exitCode = 1
      }
    }
    await attempt(`candidate`, () => stopCandidate(env, engine))
    await attempt(`live`, () => compose([`down`, `-v`, `--remove-orphans`], 10 * MINUTE))
    await attempt(`proxy network`, () => docker([`network`, `rm`, PROXY]))
    const images = [
      `${PROJECT}/deno-base:${env.DENO_VERSION}`,
      ...BUILT.map((service) => `${PROJECT}-${service}:latest`),
    ]
    for (const image of images) await attempt(image, () => docker([`image`, `rm`, image]))
    await attempt(`temp folder`, () => Deno.remove(folder, { recursive: true }))
    const kinds = [
      [`ps`, `-a`, `--format`, `{{.Names}}`],
      [`network`, `ls`, `--format`, `{{.Name}}`],
      [`volume`, `ls`, `--format`, `{{.Name}}`],
      [`image`, `ls`, `--format`, `{{.Repository}}`],
    ]
    for (const kind of kinds) {
      await attempt(kind[0], async () => {
        const left = (await docker(kind)).split(`\n`).filter((name) => name.includes(PROJECT))
        log(`cleanup: left in docker ${kind[0]}: ${left.join(` `) || `nothing`}`)
        if (left.length) Deno.exitCode = 1
      })
    }
  })()
}
for (const signal of [`SIGINT`, `SIGTERM`] as const) {
  Deno.addSignalListener(signal, () => {
    log(signal)
    cleanup().finally(() => Deno.exit(1))
  })
}

try {
  log(`Rehearsal ${PROJECT}`)
  await docker([`network`, `create`, PROXY])
  await compose([`build`, `deno-base`], 45 * MINUTE)
  log(`built the base image`)
  await compose([`build`, ...BUILT], 45 * MINUTE)
  log(`built ${BUILT.join(`, `)}`)

  log(`Step 1: the live release`)
  await compose([`up`, `-d`, `--no-build`, `--wait`, `--wait-timeout`, `900`, ...LIVE], 16 * MINUTE)
  await sql(
    `INSERT INTO blog_posts (id, slug, title, description, status, publish_at, published_at, language)
     VALUES (uuidv7(), '${ARTICLE}', '${TITLE}', 'd', 'published', now(), now(), 'en'),
            (uuidv7(), '${DRAFT}', 'Draft', 'd', 'draft', NULL, NULL, 'en')`,
  )
  let routes = await liveRoutes()
  for (let i = 0; i < 30 && !liveIsGood(routes); i++) {
    await new Promise((resolve) => setTimeout(resolve, 5000))
    routes = await liveRoutes()
  }
  check(liveIsGood(routes), `live home, article, SPA and config.json answer 200, the draft 404`)
  liveConfig = routes[3].body
  liveContainers = await containersOf(PROJECT)

  // Rows that would show a migration or a startup sweep, had the candidate run one. The live
  // worker swept when it started and next sweeps an hour later.
  await sql(
    `WITH account AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id),
       person AS (INSERT INTO users (id) SELECT id FROM account RETURNING id)
     INSERT INTO idempotency_keys
       (user_id, key, command_name, request_hash, status, claim_token, created_at)
     SELECT id, 'rehearsal', 'rehearsal', 'x', 1, '${uuidV7()}', now() - interval '90 days'
     FROM person`,
  )
  await sql(
    `DELETE FROM migrations WHERE ctid = (SELECT ctid FROM migrations ORDER BY 1 DESC LIMIT 1)`,
  )
  const history = () =>
    sql(`SELECT md5(string_agg(m::text, ',' ORDER BY m::text)) FROM migrations m`)
  const historyBefore = await history()
  const staleRows = () => sql(`SELECT count(*) FROM idempotency_keys WHERE key = 'rehearsal'`)

  log(`Step 2: a slow candidate beside the live release`)
  let done = false
  let command = ``
  const slow = start((model) => {
    const api = model.services[`candidate-api`]
    command = `sleep 20 && exec ${api.command!.join(` `)}`
    api.command = [`sh`, `-c`, command]
  }).finally(() => done = true)
  let asked = 0
  let bad = 0
  while (!done) {
    if (!liveIsGood(await liveRoutes())) bad++
    asked++
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  const first = await slow
  check(first.success, `the slow candidate is ready after ${first.seconds}s`)
  check(asked >= 3 && bad === 0, `${asked} rounds of live requests during its start, ${bad} bad`)
  await liveUntouched(`with the candidate running`)
  const apiAddress = await docker([
    `inspect`,
    `--format`,
    `{{(index .NetworkSettings.Networks "${PROXY}").IPAddress}}`,
    `${PROJECT}-api`,
  ])
  for (let i = 0; i < 5; i++) {
    const resolved = await docker([`exec`, `${PROJECT}-mpa`, `getent`, `hosts`, `${PROJECT}-api`])
    check(
      resolved.split(/\s+/)[0] === apiAddress,
      `${PROJECT}-api resolves to the live container from the live website: ${resolved}`,
    )
  }
  const [routers] = await request(`${PROJECT}-mpa`, `GET http://traefik:8080/api/http/routers`)
  check(routers.status === 200 && routers.body.includes(`api-${PROJECT}`), `Traefik lists routers`)
  check(!routers.body.includes(`candidate`), `Traefik has no router of the candidate`)

  log(`Step 3: what the candidate serves and refuses`)
  const candidateApi = `${CANDIDATE}-candidate-api-1`
  const [article, draft, page, draftPage, post] = await request(
    candidateApi,
    `GET http://127.0.0.1:8000/api/blog/posts/${ARTICLE}`,
    `GET http://127.0.0.1:8000/api/blog/posts/${DRAFT}`,
    `GET http://candidate-mpa:8080/blog/${ARTICLE}`,
    `GET http://candidate-mpa:8080/blog/${DRAFT}`,
    `POST http://127.0.0.1:8000/api/blog/posts`,
  )
  check(article.status === 200 && page.status === 200, `the candidate serves the article`)
  check(draft.status === 404 && draftPage.status === 404, `the draft answers 404 on it`)
  check(post.status === 405, `a POST is refused with 405`)
  const refused = await run(
    candidateApi,
    `import postgres from "postgres"
import { postgresEnv } from "./libs/server/db/postgres-env.ts"
import { stagedPoolOptions } from "./apps/api/staged.ts"
const sql = postgres(stagedPoolOptions(postgresEnv()))
try {
  await sql\`DELETE FROM idempotency_keys\`
  console.log("written")
} catch (error) {
  console.log(error.message)
}
await sql.end()`,
  )
  check(refused.includes(`read-only transaction`), `Postgres refuses a write: ${refused}`)
  const addresses = (await docker([
    `inspect`,
    `--format`,
    `{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}`,
    candidateApi,
  ])).split(/\s+/).filter(Boolean)
  const sessions = await sql(
    `SELECT DISTINCT application_name FROM pg_stat_activity
     WHERE host(client_addr) IN (${addresses.map((a) => `'${a}'`).join()})`,
  )
  check(sessions === `app-staged`, `its only Postgres sessions are app-staged: ${sessions}`)
  const clients = await docker([`exec`, `${PROJECT}-kv`, `valkey-cli`, `client`, `list`])
  check(
    !addresses.some((a) => clients.includes(`addr=${a}:`)),
    `it has no Valkey connection, so no sessions, jobs or realtime`,
  )
  const actual = await docker([`inspect`, `--format`, `{{join .Config.Cmd " "}}`, candidateApi])
  check(actual === `sh -c ${command}` && command.endsWith(`apps/api/staged.ts`), `it ran ${actual}`)
  check(await history() === historyBefore, `the migration history is unchanged`)
  check(await staleRows() === `1`, `the row a startup sweep deletes is still there`)

  log(`Step 4: a candidate website pointed at the live API`)
  const wrong = await start((model) => {
    model.services[`candidate-mpa`].environment!.API_URL = `http://${PROJECT}-api:8000`
  })
  check(!wrong.success && wrong.error.includes(`Not ready`), `it is not ready`)
  await candidateGone(`after the wrong address`)
  await liveUntouched(`after the wrong address`)

  log(`Step 5: a candidate that never becomes healthy`)
  const hung = await start((model, args) => {
    model.services[`candidate-api`].command = [`sleep`, `3600`]
    args[args.indexOf(`--wait-timeout`) + 1] = `60`
  })
  check(
    !hung.success && hung.error.includes(`did not start`) && hung.seconds >= 55,
    `it times out after ${hung.seconds}s`,
  )
  await candidateGone(`after the timeout`)
  await liveUntouched(`after the timeout`)

  log(`Retry, then a retry over the candidate it leaves`)
  const retry = await start(undefined, ARTICLE)
  check(retry.success, `the retry after the timeout succeeds in ${retry.seconds}s`)
  const before = await containersOf(CANDIDATE)
  const again = await start(undefined, ARTICLE)
  check(again.success, `a retry over a running leftover succeeds in ${again.seconds}s`)
  check(await containersOf(CANDIDATE) !== before, `the leftover was replaced`)
  check(await history() === historyBefore, `the migration history is still unchanged`)
  await liveUntouched(`after the retries`)

  const stopped = await stopCandidate(env, engine)
  check(stopped.success, `stop removes the candidate`)
  await candidateGone(`after stop`)
  await liveUntouched(`after stop`)

  log(`The stale row does fall to a startup sweep: restart the live worker`)
  await docker([`restart`, `${PROJECT}-worker`], 3 * MINUTE)
  for (let i = 0; i < 60 && await staleRows() !== `0`; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  check(await staleRows() === `0`, `the live worker's startup sweep deletes it`)
  log(`REHEARSAL PASSED`)
} catch (error) {
  log(error instanceof Error ? error.message : String(error))
  try {
    const services = [`api`, `migrate`, `mpa`, `rehearsal-traefik`]
    log(await compose([`logs`, `--tail`, `30`, ...services], MINUTE))
  } catch {
    // The logs only help explain the failure above.
  }
  Deno.exitCode = 1
} finally {
  await cleanup()
  Deno.exit(Deno.exitCode)
}
