/// <reference lib="deno.ns" />
/**
 * Stages a replacement of the running release beside it and proves it ready, without sending it any
 * traffic; `staged-switch.ts` moves public reads to it (docs/stack.md, "Private release probes"). The candidate is generated from the model
 * Compose resolves for the live project, so it has the product's real settings; the model goes to
 * Compose on stdin, so no secret reaches the disk or a command line.
 *
 * @module
 */
import { appRuntime, planCompose } from "./compose-plan.ts"
import { ASK_TIMEOUT_MS, engineCalls, HEALTH_WAIT_MS } from "./compose.ts"
import { readEnvFile } from "./env-file.ts"
import { containerProvider } from "./proxy-network.ts"
import type { Probe, ProbeRequest } from "./staged-probe.ts"
import {
  finishSwitch,
  maintenance,
  routesContainer,
  stopSwitch,
  switchReads,
} from "./staged-switch.ts"

const ENV_FILE = `./infra/envs/.env`
const ALLOW_FILE = `./apps/spa/public-env.allow`
/** Compose gets this long past its own `--wait-timeout` before its process is stopped. */
const UP_GRACE_MS = 60_000
export const DOWN_TIMEOUT_MS = 120_000
export const PROBE_TIMEOUT_MS = 120_000

/** The candidate API's variables, beside `DB_*` and `S3_*`: it gets no other secret. */
const API_VARIABLES = [
  `HOME`,
  `ENV`,
  `DENO_LOG`,
  `API_PORT`,
  `HEALTHCHECK_PORT`,
  `API_HOST`,
  `FILES`,
]

/** What a candidate service keeps of the live one, beside its image. */
const KEPT = [
  `user`,
  `healthcheck`,
  `deploy`,
  `logging`,
  `cap_drop`,
  `security_opt`,
  `pids_limit`,
  `read_only`,
  `tmpfs`,
]

/** A service as `docker compose config --format json` prints it: `$` is escaped as `$$`. */
export interface Service {
  image?: string
  command?: string[] | null
  environment?: Record<string, string | null>
  labels?: Record<string, string>
  networks?: Record<string, unknown>
  scale?: number
  deploy?: { replicas?: number; [key: string]: unknown }
  [key: string]: unknown
}

export interface Model {
  name: string
  services: Record<string, Service>
  networks: Record<string, { name?: string; external?: boolean; internal?: boolean }>
}

export interface Result {
  success: boolean
  output: string
  error: string
}

/** What staging touches outside itself, replaceable so the order is tested. */
export interface StagedHost {
  /** Runs the engine with `input` on stdin; stopped after `timeoutMs`, and the call then throws. */
  ask(
    engine: string,
    args: string[],
    timeoutMs: number,
    input?: string,
  ): Promise<{ code: number; stdout: string; stderr: string }>
  log(message: string): void
}

export interface StageOptions {
  /** The values of the env file. */
  env: Record<string, string>
  envFile?: string
  /** The text of `apps/spa/public-env.allow`. */
  publicEnvAllow: string
  /** A published article the candidate must show. */
  article?: string
}

/** The Compose project of the candidate of the release `env` names. */
export function candidateProject(env: Record<string, string>): string {
  if (!env.PROJECT) throw new Error(`Set PROJECT in the env file`)
  return `${env.PROJECT}-candidate`
}

/**
 * The candidate's Compose model, made from the live one. It keeps each service's image, user,
 * health check, limits, hardening and logging, and nothing that would give it a route, a name, a port or a
 * volume of the live release. Only the API joins the live project's network, to reach the database
 * and the file store; the website and the SPA have no way out of the candidate's own.
 */
export function candidateModel(live: Model): Model {
  const project = `${live.name}-candidate`
  const liveNetwork = live.networks.default?.name
  const { api, mpa, spa } = live.services
  if (!api || !liveNetwork) {
    throw new Error(`The live model has no api service or no default network`)
  }
  const service = (name: string, from: Service, extra: Service): Service => ({
    image: from.image ?? `${live.name}-${name}`,
    pull_policy: `never`,
    restart: `no`,
    ...Object.fromEntries(KEPT.filter((key) => key in from).map((key) => [key, from[key]])),
    ...extra,
  })

  const source = api.environment ?? {}
  const environment: Record<string, string | null> = Object.fromEntries(
    Object.entries(source).filter(([name]) =>
      API_VARIABLES.includes(name) || /^(DB|S3)_/.test(name)
    ),
  )
  environment.API_HOST = `0.0.0.0`
  // Postgres itself: the candidate takes none of PgBouncer's connections.
  environment.DB_HOST = source.DB_DIRECT_HOST ?? null
  environment.DB_PORT = source.DB_DIRECT_PORT ?? null

  const services: Record<string, Service> = {
    "candidate-api": service(`api`, api, {
      command: [`deno`, `run`, `--allow-net`, `--allow-env`, `--allow-read`, `apps/api/staged.ts`],
      environment,
      networks: { candidate: null, live: null },
    }),
  }
  if (mpa) {
    services[`candidate-mpa`] = service(`mpa`, mpa, {
      environment: {
        ...mpa.environment,
        API_URL: `http://candidate-api:${source.API_PORT ?? 8000}`,
      },
      networks: { candidate: null },
    })
  }
  // `SPA=false` scales it to 0 (compose.spa-off.yml).
  if (spa && spa.scale !== 0 && spa.deploy?.replicas !== 0) {
    services[`candidate-spa`] = service(`spa`, spa, {
      environment: spa.environment,
      networks: { candidate: null },
    })
  }
  return {
    name: project,
    services,
    networks: {
      candidate: { name: `${project}_candidate`, internal: true },
      live: { name: liveNetwork, external: true },
    },
  }
}

/** What `/config.json` of the SPA must hold, as `apps/spa/runtime-config.sh` writes it. */
export function expectedConfig(
  environment: Record<string, string | null>,
  allow: string,
): Record<string, string> {
  const config: Record<string, string> = {}
  for (const line of allow.split(`\n`)) {
    const [name, key] = line.trim().split(/\s+/)
    if (!name || name.startsWith(`#`)) continue
    const value = environment[name]?.replaceAll(`$$`, `$`)
    if (value) config[key] = value
  }
  return config
}

const ENTITIES: Record<string, string> = {
  "&amp;": `&`,
  "&lt;": `<`,
  "&gt;": `>`,
  "&quot;": `"`,
  "&#39;": `'`,
}

/** Every reason the probe's answers do not show a ready candidate; none when it is ready. */
export function probeProblems(
  probe: Probe,
  expected: { mpa: boolean; config?: Record<string, string>; article?: string },
): string[] {
  const problems: string[] = []
  const status = (what: string, answer: { status: number } | undefined) => {
    if (answer?.status === 200) return true
    problems.push(`${what} answered ${answer?.status || `nothing`}, not 200`)
    return false
  }
  status(`API health`, probe.health)
  status(`the article list`, probe.posts)
  if (expected.article && probe.article?.status !== 200) {
    problems.push(`article ${expected.article} is not published`)
  } else if (probe.article) {
    status(`article ${probe.article.slug}`, probe.article)
  }
  if (expected.mpa) {
    status(`the website's /`, probe.home)
    const { article, page } = probe
    if (article?.status === 200 && status(`the website's /blog/${article.slug}`, page)) {
      const text = page!.body.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity])
      if (!article.title || !text.includes(article.title)) {
        problems.push(`the website's /blog/${article.slug} does not show the article's title`)
      }
    }
  }
  if (expected.config) {
    status(`the SPA's /`, probe.spa)
    if (status(`the SPA's /config.json`, probe.config)) {
      let served: Record<string, unknown> = {}
      try {
        served = JSON.parse(probe.config!.body)
      } catch {
        // An unreadable file differs from the expected one below.
      }
      const keys = new Set([...Object.keys(expected.config), ...Object.keys(served)])
      const differ = [...keys].filter((key) => served[key] !== expected.config![key])
      // Names only: the values are public, but a wrong one may be anything.
      if (differ.length > 0) {
        problems.push(`the SPA's /config.json differs in: ${differ.join(`, `)}`)
      }
    }
  }
  return problems
}

const tail = (text: string) => text.trim().split(`\n`).slice(-5).join(`\n`)

/** Runs the engine and returns what it printed; throws when it exits non-zero. */
export async function must(
  host: StagedHost,
  args: string[],
  timeoutMs: number,
  what: string,
  input?: string,
): Promise<string> {
  const { code, stdout, stderr } = await host.ask(`docker`, args, timeoutMs, input)
  if (code !== 0) throw new Error(`${what} (exit ${code}): ${tail(stderr)}`)
  return stdout
}

/** Removes the candidate project, and nothing else: no volume flag, no file of the live project. */
export async function stopCandidate(
  env: Record<string, string>,
  host: StagedHost,
): Promise<Result> {
  const args = [`compose`, `-p`, candidateProject(env), `down`, `--remove-orphans`]
  try {
    await must(host, args, DOWN_TIMEOUT_MS, `Could not remove the candidate`)
    return { success: true, output: `The candidate is removed.`, error: `` }
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error)
    return { success: false, output: ``, error: `${cause}\nRun: docker ${args.join(` `)}` }
  }
}

/** Checks the running candidate's containers, then asks it the questions from inside its network. */
async function verify(
  live: Model,
  model: Model,
  images: Record<string, string>,
  options: StageOptions,
  host: StagedHost,
): Promise<string> {
  const project = [`compose`, `-p`, model.name]
  const ids = (await must(
    host,
    [...project, `ps`, `-a`, `-q`],
    ASK_TIMEOUT_MS,
    `Could not list the candidate's containers`,
  )).split(/\s+/).filter(Boolean)
  const containers = JSON.parse(
    await must(
      host,
      [`inspect`, ...ids],
      ASK_TIMEOUT_MS,
      `Could not inspect the candidate's containers`,
    ),
  ) as {
    Image: string
    Config: { Labels: Record<string, string> }
    NetworkSettings: { Networks: Record<string, unknown> }
  }[]
  for (const [name, service] of Object.entries(model.services)) {
    const found = containers.filter((c) => c.Config.Labels[`com.docker.compose.service`] === name)
    if (found.length !== 1) throw new Error(`${name} has ${found.length} containers, not 1`)
    if (found[0].Image !== images[name]) {
      throw new Error(`${name} does not run the intended image ${service.image}`)
    }
    const planned = Object.keys(service.networks!).map((key) => model.networks[key].name).sort()
    const actual = Object.keys(found[0].NetworkSettings.Networks).sort()
    if (actual.join() !== planned.join()) {
      throw new Error(`${name} is on the networks ${actual.join(`, `)}, not ${planned.join(`, `)}`)
    }
  }

  const port = (name: `mpa` | `spa`) =>
    Object.entries(live.services[name]?.labels ?? {})
      .find(([label]) => label.endsWith(`.loadbalancer.server.port`))?.[1]
  const mpa = `candidate-mpa` in model.services
  const spa = `candidate-spa` in model.services
  const request: ProbeRequest = {
    api: `http://127.0.0.1:${live.services.api.environment?.API_PORT ?? 8000}`,
    ...(mpa ? { mpa: `http://candidate-mpa:${port(`mpa`)}` } : {}),
    ...(spa ? { spa: `http://candidate-spa:${port(`spa`)}` } : {}),
    ...(options.article ? { article: options.article } : {}),
  }
  const printed = await must(
    host,
    [
      ...project,
      `exec`,
      `-T`,
      `candidate-api`,
      `deno`,
      `run`,
      `--allow-net`,
      `infra/scripts/staged-probe.ts`,
      JSON.stringify(request),
    ],
    PROBE_TIMEOUT_MS,
    `The probe failed`,
  )
  let probe: Probe
  try {
    probe = JSON.parse(printed)
  } catch {
    throw new Error(`The probe printed no JSON`)
  }
  const problems = probeProblems(probe, {
    mpa,
    article: options.article,
    ...(spa
      ? { config: expectedConfig(live.services.spa.environment ?? {}, options.publicEnvAllow) }
      : {}),
  })
  if (problems.length > 0) throw new Error(`Not ready: ${problems.join(`; `)}`)
  return probe.article
    ? `The candidate is ready and shows the article ${probe.article.slug}.`
    : `The candidate is ready. No article is published, so none was checked.`
}

/** Why this release cannot be staged, or undefined. */
export function stagingRefusal(env: Record<string, string>): string | undefined {
  if (containerProvider(env) !== `docker`) return `Staging needs Docker.`
  if (appRuntime(env) !== `deno`) return `Staging needs APP_RUNTIME=deno.`
  if (env.ENV !== `prod`) return `Staging needs ENV=prod.`
}

/** The live release's model as Compose resolves it. */
export async function liveModel(
  env: Record<string, string>,
  envFile = ENV_FILE,
  host: StagedHost,
): Promise<Model> {
  const printed = await must(
    host,
    planCompose(env, [`config`, `--format`, `json`], envFile).command,
    ASK_TIMEOUT_MS,
    `Could not read the live model`,
  )
  try {
    return JSON.parse(printed)
  } catch {
    // The parser's message quotes its input, which holds secrets.
    throw new Error(`Could not read the live model: Compose printed no JSON.`)
  }
}

/**
 * Starts the candidate of the release the env file describes and resolves with success once all of
 * it is proven ready; it then stays running. On any failure or timeout the candidate is removed and
 * the live release is left as it was.
 */
export async function startCandidate(options: StageOptions, host: StagedHost): Promise<Result> {
  const { env, envFile } = options
  const refuse = (error: string): Result => ({ success: false, output: ``, error })
  try {
    const refusal = stagingRefusal(env)
    if (refusal) return refuse(refusal)
    const live = await liveModel(env, envFile, host)
    const model = candidateModel(live)
    const network = model.networks.live.name!
    await must(
      host,
      [`network`, `inspect`, network],
      ASK_TIMEOUT_MS,
      `The live network ${network} is not there; start the live release first`,
    )
    const images: Record<string, string> = {}
    for (const [name, service] of Object.entries(model.services)) {
      images[name] = (await must(
        host,
        [`image`, `inspect`, `--format`, `{{.Id}}`, service.image!],
        ASK_TIMEOUT_MS,
        `The image ${service.image} is missing; build it first`,
      )).trim()
    }

    if (await routesContainer(env, host)) {
      return refuse(
        `Public reads go to the running candidate. Run deno task staged finish, or ` +
          `deno task staged stop, first.`,
      )
    }
    const leftover = await stopCandidate(env, host)
    if (!leftover.success) return leftover

    try {
      host.log(`Starting the candidate ${model.name}: ${Object.keys(model.services).join(`, `)}`)
      await must(
        host,
        [
          ...[`compose`, `-p`, model.name, `-f`, `-`, `up`, `-d`, `--no-build`],
          ...[`--wait`, `--wait-timeout`, `${HEALTH_WAIT_MS / 1000}`],
        ],
        HEALTH_WAIT_MS + UP_GRACE_MS,
        `The candidate did not start`,
        JSON.stringify(model),
      )
      return { success: true, output: await verify(live, model, images, options, host), error: `` }
    } catch (error) {
      const cause = error instanceof Error ? error.message : String(error)
      const removed = await stopCandidate(env, host)
      return refuse([cause, removed.success ? removed.output : removed.error].join(`\n`))
    }
  } catch (error) {
    return refuse(error instanceof Error ? error.message : String(error))
  }
}

/** The real engine, with the precedence `deno task compose` gives shell variables. */
export function stagedHost(env: Record<string, string>): StagedHost {
  const calls = engineCalls({}, env)
  return { ask: calls.ask, log: (message) => console.log(message) }
}

/** What the command line asks for; undefined when it is not one of the usages. */
export function readAction(
  args: string[],
):
  | { action: `start` | `stop` | `switch` | `finish` | `cover` | `uncover`; article?: string }
  | undefined {
  const [action, flag, article] = args
  if (
    (action === `start` || action === `stop` || action === `switch` || action === `finish` ||
      action === `cover` || action === `uncover`) &&
    args.length === 1
  ) return { action }
  if (action === `start` && flag === `--article` && article && args.length === 3) {
    return { action, article }
  }
}

if (import.meta.main) {
  const asked = readAction(Deno.args)
  if (!asked) {
    console.error(
      `Usage: deno task staged start [--article <slug>] | switch | finish | stop | cover | uncover`,
    )
    Deno.exit(2)
  }
  const env = await readEnvFile(ENV_FILE)
  const host = stagedHost(env)
  const actions = { stop: stopSwitch, switch: switchReads, finish: finishSwitch }
  const result = asked.action === `cover` || asked.action === `uncover`
    ? await maintenance({ env }, host, asked.action)
    : asked.action !== `start`
    ? await actions[asked.action]({ env }, host)
    : await startCandidate(
      { env, article: asked.article, publicEnvAllow: await Deno.readTextFile(ALLOW_FILE) },
      host,
    )
  if (!result.success) {
    console.error(result.error)
    Deno.exit(1)
  }
  console.log(result.output)
}
