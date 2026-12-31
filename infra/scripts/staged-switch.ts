/// <reference lib="deno.ns" />
/**
 * Sends the public reads of the website and the SPA to a ready candidate while the live containers
 * are recreated, then back (docs/stack.md, "Private release probes"). The routes are the Traefik
 * labels of one container in a Compose project of its own, `<PROJECT>-switch`, so creating or
 * removing that container moves the reads while no serving container stops.
 *
 * @module
 */
import { ASK_TIMEOUT_MS } from "./compose.ts"
import {
  candidateModel,
  DOWN_TIMEOUT_MS,
  liveModel,
  type Model,
  must,
  PROBE_TIMEOUT_MS,
  type Result,
  type Service,
  type StagedHost,
  type StageOptions,
  stagingRefusal,
  stopCandidate,
} from "./staged-release.ts"
import type { SwitchReport, SwitchRequest, Want } from "./staged-switch-probe.ts"

export type Front = `mpa` | `spa`

/** The website's pages that need an API route the candidate lacks, under any language prefix. */
const LIVE_PAGES = `^(/[a-z]{2}(-[A-Za-z]{2})?)?/(subscribe(/confirm)?|unsubscribe)/?$$`
const UP_TIMEOUT_MS = 120_000
/** How long `stop` gives the proxy to notice that the routes are gone. */
const NOTICE_MS = 10_000

/** The Compose project of the switch of the release `env` names. */
export function switchProject(env: Record<string, string>): string {
  if (!env.PROJECT) throw new Error(`Set PROJECT in the env file`)
  return `${env.PROJECT}-switch`
}

/**
 * Copy live routers one priority above the originals, with `$` escaped as Compose printed it.
 * A map sends reads to the named candidate containers. For maintenance a list of enabled fronts
 * copies just the redirects, leaving maintenanceModel to supply the temporary read routes.
 */
export function switchModel(live: Model, fronts: Partial<Record<Front, string>> | Front[]): Model {
  const { api } = live.services
  const proxy = live.networks.proxy?.name
  if (!api || !proxy) throw new Error(`The live model has no api service or no proxy network`)
  const holders = ([`mpa`, `spa`, `api`] as const).map((name) => ({
    name,
    labels: live.services[name]?.labels ?? {},
  }))
  const defined: Record<string, string> = Object.assign({}, ...holders.map((h) => h.labels))
  const redirectsOnly = Array.isArray(fronts)
  const suffix = redirectsOnly ? `maintenance` : `switch`
  const marker = `release-switch-${live.name}`
  const labels: Record<string, string> = {
    "traefik.enable": `true`,
    "traefik.docker.network": proxy,
  }
  if (!redirectsOnly) {
    labels[`traefik.http.middlewares.${marker}.headers.customresponseheaders.X-Release-Switch`] =
      `candidate`
  }

  /** Copies the middlewares the list names, and theirs, and returns the list renamed. */
  const middlewares = (list: string): string =>
    list.split(`,`).map((reference) => {
      const name = reference.trim().replace(/@docker$/, ``)
      const prefix = `traefik.http.middlewares.${name}.`
      const own = Object.entries(defined).filter(([label]) => label.startsWith(prefix))
      if (own.length === 0) return reference.trim()
      for (const [label, value] of own) {
        labels[`traefik.http.middlewares.${name}-${suffix}.${label.slice(prefix.length)}`] =
          label.endsWith(`.chain.middlewares`) ? middlewares(value) : value
      }
      return `${name}-${suffix}`
    }).join()

  for (const { name: holder, labels: source } of holders) {
    const container = holder === `api` || redirectsOnly ? undefined : fronts[holder]
    if (holder !== `api` && !(redirectsOnly ? fronts.includes(holder) : container)) continue
    const port = Object.entries(source).map((
      [label, value],
    ) => [
      label.match(/^traefik\.http\.services\.([^.]+)\.loadbalancer\.server\.port$/)?.[1],
      value,
    ]).find(([service]) => service)
    const routers = new Set(
      Object.keys(source).map((label) => label.match(/^traefik\.http\.routers\.([^.]+)\./)?.[1]),
    )
    for (const router of routers) {
      if (!router) continue
      const prefix = `traefik.http.routers.${router}.`
      const service = source[`${prefix}service`]
      const redirect = service === `noop@internal`
      if (!redirect && (!container || (service && service !== port?.[0]))) continue
      const to = `${prefix.slice(0, -1)}-${suffix}.`
      for (const [label, value] of Object.entries(source)) {
        if (label.startsWith(prefix)) labels[to + label.slice(prefix.length)] = value
      }
      const rule = source[`${prefix}rule`]
      labels[`${to}priority`] = `${
        Number(source[`${prefix}priority`] ?? rule.replaceAll(`$$`, `$`).length) + 1
      }`
      const listed = source[`${prefix}middlewares`]
      const copied = listed ? middlewares(listed) : ``
      if (redirect) {
        if (copied) labels[`${to}middlewares`] = copied
        continue
      }
      if (!port) throw new Error(`The live ${holder} service has no port label`)
      const pages = holder === `mpa` ? ` && !PathRegexp(\`${LIVE_PAGES}\`)` : ``
      labels[`${to}rule`] = `(${rule}) && (Method(\`GET\`) || Method(\`HEAD\`)) && ` +
        `!Header(\`X-Release-Live\`, \`1\`)${pages}`
      labels[`${to}middlewares`] = [marker, copied].filter(Boolean).join()
      labels[`${to}service`] = `${port[0]}-switch`
      labels[`traefik.http.services.${port[0]}-switch.loadbalancer.server.url`] =
        `http://${container}:${port[1]}`
    }
  }

  const container: Service = {
    image: api.image ?? `${live.name}-api`,
    pull_policy: `never`,
    restart: `no`,
    init: true,
    entrypoint: [`sleep`, `infinity`],
    user: api.user,
    cap_drop: [`ALL`],
    security_opt: [`no-new-privileges:true`],
    read_only: true,
    deploy: { resources: { limits: { cpus: `0.25`, memory: `128M` } } },
    stop_grace_period: `0s`,
    // The image's own check, if any, would keep Traefik from reading the labels.
    healthcheck: { disable: true },
    networks: { proxy: null },
  }
  return {
    name: `${live.name}-${suffix}`,
    services: { probe: container, routes: { ...container, labels } },
    networks: { proxy: { name: proxy, external: true } },
  }
}

/** The running `routes` container's id, or nothing: whether public reads go to the candidate. */
export async function routesContainer(
  env: Record<string, string>,
  host: StagedHost,
): Promise<string> {
  return (await must(
    host,
    [
      `ps`,
      ...[`--filter`, `label=com.docker.compose.project=${switchProject(env)}`],
      ...[`--filter`, `label=com.docker.compose.service=routes`],
      ...[`--format`, `{{.ID}}`],
    ],
    ASK_TIMEOUT_MS,
    `Could not look for the public routes`,
  )).trim()
}

interface Container {
  Name: string
  State: { Running: boolean; Health?: { Status: string } }
  Config: { Labels: Record<string, string> }
  NetworkSettings: { Networks: Record<string, unknown> }
}

const up = (host: StagedHost, model: Model, service: `probe` | `routes`) =>
  must(
    host,
    [`compose`, `-p`, model.name, `-f`, `-`, `up`, `-d`, `--no-build`, `${service}`],
    UP_TIMEOUT_MS,
    `Could not start the switch's ${service} container`,
    JSON.stringify(model),
  )

const down = (host: StagedHost, env: Record<string, string>) =>
  must(
    host,
    [`compose`, `-p`, switchProject(env), `down`, `--remove-orphans`],
    DOWN_TIMEOUT_MS,
    `Could not remove the switch; run: docker compose -p ${switchProject(env)} down`,
  )

/**
 * Waits, from the `probe` container, for the proxy, or the containers in `direct`, to answer the
 * fronts' addresses as `want`.
 */
async function proxy(
  env: Record<string, string>,
  fronts: Front[],
  want: Want,
  host: StagedHost,
  { direct, timeoutMs, probe }: Pick<SwitchRequest, `direct` | `timeoutMs`> & { probe?: string } =
    {},
): Promise<SwitchReport & { seen: string }> {
  const urls = fronts.map((front) =>
    front === `mpa` ? `https://${env.MPA_DOMAIN}/` : `https://${env.DOMAIN}/config.json`
  )
  // The fronts can answer while the API is down, and a failed `up` leaves them running.
  if (want === `live`) urls.push(`https://${env.DOMAIN}/api/health`)
  const request: SwitchRequest = { urls, want, direct, timeoutMs }
  const printed = await must(
    host,
    [
      ...(probe ? [`exec`, probe] : [`compose`, `-p`, switchProject(env), `exec`, `-T`, `probe`]),
      `deno`,
      `run`,
      ...[`--allow-net`, `--unsafely-ignore-certificate-errors`],
      `infra/scripts/staged-switch-probe.ts`,
      JSON.stringify(request),
    ],
    PROBE_TIMEOUT_MS,
    `The proxy probe failed`,
  )
  let report: SwitchReport
  try {
    report = JSON.parse(printed)
  } catch {
    throw new Error(`The proxy probe printed no JSON`)
  }
  const seen = report.answers
    .map((a) => `${a.url} ${a.status || `no answer`}${a.candidate ? ` from the candidate` : ``}`)
    .join(`, `)
  return { ...report, seen }
}

const fail = (error: unknown): Result => ({
  success: false,
  output: ``,
  error: error instanceof Error ? error.message : String(error),
})

const done = (output: string): Result => ({ success: true, output, error: `` })

/** Keep the live routers' hosts, exclusions and TLS settings. Only the two front services move. */
function maintenanceModel(live: Model, fronts: Front[]): Model {
  const { name, services: { probe, routes }, networks } = switchModel(live, fronts)
  const labels: Record<string, string> = {
    ...routes.labels,
    [`traefik.http.services.${name}.loadbalancer.server.port`]: `8080`,
  }
  for (const front of fronts) {
    const source = live.services[front].labels!
    const from = `traefik.http.routers.${front}-${live.name}.`
    const to = `traefik.http.routers.${front}-${name}.`
    const rule = source[from + `rule`]
    if (!rule) throw new Error(`No public router for ${front}`)
    for (const key of [`entrypoints`, `tls`, `tls.certresolver`]) {
      if (source[from + key]) labels[to + key] = source[from + key]
    }
    // Above the live router and above the candidate switch's copy of it.
    labels[to + `priority`] = String(Number(source[from + `priority`] ?? rule.length) + 2)
    labels[to + `rule`] = `(${rule}) && (Method(\`GET\`) || Method(\`HEAD\`)) && ` +
      "!Header(`X-Release-Live`, `1`)"
    labels[to + `service`] = name
  }
  const cover = {
    ...probe,
    restart: `unless-stopped`,
    entrypoint: [`deno`, `run`, `--allow-net=0.0.0.0:8080`, `infra/scripts/staged-maintenance.ts`],
    labels,
  }
  return {
    name,
    networks,
    services: { probe: { ...probe, entrypoint: [`sleep`, `900`] }, cover },
  }
}

/** A cover survives a failed deploy, even when the next check finds no pending files. */
export async function coverContainer(env: Record<string, string>, host: StagedHost) {
  return (await must(
    host,
    [
      `ps`,
      `-q`,
      `--filter`,
      `label=com.docker.compose.project=${env.PROJECT}-maintenance`,
      `--filter`,
      `label=com.docker.compose.service=cover`,
    ],
    ASK_TIMEOUT_MS,
    `Could not check maintenance routes`,
  )).trim()
}

/**
 * `cover` answers public reads with 503 and then removes any candidate and its switch. `uncover`
 * hands the reads back once the live release is ready, and refuses while a switch is on. The named,
 * short-lived probe serializes operations without tying the cover to its lifetime.
 */
export async function maintenance(
  { env, envFile }: Pick<StageOptions, `env` | `envFile`>,
  host: StagedHost,
  action: `cover` | `uncover`,
): Promise<Result> {
  try {
    const refusal = stagingRefusal(env)
    if (refusal) return fail(refusal)
    const live = await liveModel(env, envFile, host)
    const candidate = candidateModel(live)
    const fronts = ([`mpa`, `spa`] as const).filter((f) => `candidate-${f}` in candidate.services)
    if (!fronts.length) return fail(`No website or SPA to cover.`)
    const model = maintenanceModel(live, fronts)
    const compose = [`compose`, `-p`, model.name, `-f`, `-`]
    const input = JSON.stringify(model)
    const probe = (await must(
      host,
      [
        ...compose,
        `run`,
        `--rm`,
        `--no-deps`,
        `-d`,
        `--name`,
        `${model.name}-probe`,
        `probe`,
      ],
      UP_TIMEOUT_MS,
      `Could not start the maintenance probe. Check for another operation`,
      input,
    )).trim()
    try {
      if (action === `uncover` && await routesContainer(env, host)) {
        return fail(`Finish the candidate switch first.`)
      }
      const id = await coverContainer(env, host)
      const check = (want: Want) => proxy(env, fronts, want, host, { probe })
      if (action === `cover`) {
        if (!id) {
          const before = await check(`reachable`)
          if (!before.ok) return fail(`The proxy does not answer: ${before.seen}`)
          await must(
            host,
            [...compose, `up`, `-d`, `--no-build`, `cover`],
            UP_TIMEOUT_MS,
            `Could not start maintenance`,
            input,
          )
        }
        const covered = await check(`covered`)
        if (!covered.ok) {
          return fail(`Do not interrupt the release. Check maintenance: ${covered.seen}`)
        }
        // The cover outranks the switch, so the candidate can go without opening a gap. Run it
        // even with no routes left, to finish a removal that failed halfway.
        const stopped = await stopSwitch({ env, envFile }, host)
        if (!stopped.success) {
          return fail(`Maintenance is on, but the candidate is not removed: ${stopped.error}`)
        }
        return done(`Public reads return 503. Run deno task staged uncover after recovery.`)
      }
      if (id) {
        const ready = await check(`live`)
        if (!ready.ok) {
          return fail(`The live release is not ready. Maintenance stays on: ${ready.seen}`)
        }
        await must(host, [`rm`, `-f`, id], DOWN_TIMEOUT_MS, `Could not remove maintenance`)
      }
      const back = await check(`back`)
      return back.ok
        ? done(`Public reads are live.`)
        : fail(`Check the public routes: ${back.seen}`)
    } finally {
      await must(
        host,
        [`rm`, `-f`, probe],
        DOWN_TIMEOUT_MS,
        `Could not remove the maintenance probe`,
      )
    }
  } catch (error) {
    return fail(error)
  }
}

/**
 * Sends public reads to the running candidate, once its containers answer over the proxy's network.
 * A failure removes the routes this run turned on; routes that were on before stay. Running it again
 * changes nothing.
 */
export async function switchReads(
  options: Pick<StageOptions, `env` | `envFile`>,
  host: StagedHost,
): Promise<Result> {
  const { env, envFile } = options
  try {
    const refusal = stagingRefusal(env) ??
      (env.CATALOG === `true`
        ? `Staging cannot serve the catalog: its pages would answer 404.`
        : ``)
    if (refusal) return fail(refusal)
    const live = await liveModel(env, envFile, host)
    const candidate = candidateModel(live)
    const fronts = ([`mpa`, `spa`] as const).filter((f) => `candidate-${f}` in candidate.services)
    if (fronts.length === 0) return fail(`The candidate has no website or SPA to switch to.`)

    const notReady = `The candidate is not ready; run: deno task staged start`
    const ids = (await must(
      host,
      [`compose`, `-p`, candidate.name, `ps`, `-a`, `-q`],
      ASK_TIMEOUT_MS,
      `Could not list the candidate's containers`,
    )).split(/\s+/).filter(Boolean)
    if (ids.length === 0) return fail(notReady)
    const containers = JSON.parse(
      await must(
        host,
        [`inspect`, ...ids],
        ASK_TIMEOUT_MS,
        `Could not inspect the candidate's containers`,
      ),
    ) as Container[]
    const names: Partial<Record<Front, string>> = {}
    const found: Partial<Record<Front, Container>> = {}
    for (const service of Object.keys(candidate.services)) {
      const container = containers.find((c) =>
        c.Config.Labels[`com.docker.compose.service`] === service
      )
      if (
        !container?.State.Running || (container.State.Health?.Status ?? `healthy`) !== `healthy`
      ) {
        return fail(notReady)
      }
      const front = fronts.find((f) => service === `candidate-${f}`)
      if (!front) continue
      found[front] = container
      names[front] = container.Name.replace(/^\//, ``)
    }

    const model = switchModel(live, names)
    const on = await routesContainer(env, host) !== ``
    /** Removes what this run made and says why; routes that were on before stay. */
    const giveUp = async (why: string): Promise<Result> => {
      if (on) return fail(`${why}\nPublic reads still go to the candidate.`)
      await down(host, env)
      return fail(`${why}\nThe live release was left as it was.`)
    }
    try {
      await up(host, model, `probe`)
      if (!on) {
        const reachable = await proxy(env, fronts, `reachable`, host)
        if (!reachable.ok) {
          return await giveUp(`The proxy does not answer as traefik: ${reachable.seen}`)
        }
      }
      const network = model.networks.proxy.name!
      for (const front of fronts) {
        if (network in found[front]!.NetworkSettings.Networks) continue
        await must(
          host,
          [`network`, `connect`, network, names[front]!],
          ASK_TIMEOUT_MS,
          `Could not attach ${names[front]} to ${network}`,
        )
      }
      if (!on) {
        // Before the routes: once they are on, a candidate that does not answer is a public 502.
        const urls = Object.values(model.services.routes.labels!)
        const direct = Object.fromEntries(fronts.map((front) => [
          front === `mpa` ? env.MPA_DOMAIN : env.DOMAIN,
          urls.find((url) => url.startsWith(`http://${names[front]}:`))!,
        ]))
        const serving = await proxy(env, fronts, `reachable`, host, { direct })
        if (!serving.ok) return await giveUp(`The candidate does not answer: ${serving.seen}`)
        await up(host, model, `routes`)
      }
      const moved = await proxy(env, fronts, `candidate`, host)
      if (!moved.ok) return await giveUp(`The candidate does not answer: ${moved.seen}`)
    } catch (error) {
      return await giveUp(fail(error).error)
    }
    return done(`Public reads go to the candidate. Recreate the live containers, then finish.`)
  } catch (error) {
    return fail(error)
  }
}

/**
 * Moves public reads back to the live release once it answers through the proxy, then removes the
 * switch and the candidate. While it does not answer, everything stays.
 */
export async function finishSwitch(
  options: Pick<StageOptions, `env` | `envFile`>,
  host: StagedHost,
): Promise<Result> {
  const { env, envFile } = options
  try {
    const routes = await routesContainer(env, host)
    let back: (SwitchReport & { seen: string }) | undefined
    if (routes) {
      const live = await liveModel(env, envFile, host)
      const candidate = candidateModel(live)
      const fronts = ([`mpa`, `spa`] as const).filter((f) => `candidate-${f}` in candidate.services)
      await up(host, switchModel(live, {}), `probe`)
      const answering = await proxy(env, fronts, `live`, host)
      if (!answering.ok) {
        return fail(
          `The live release does not answer through the proxy: ${answering.seen}\n` +
            `Public reads still go to the candidate. Fix the release, run deno task compose up ` +
            `-d, then deno task staged finish. deno task staged stop ends the candidate and its ` +
            `public routes.`,
        )
      }
      await must(host, [`rm`, `-f`, routes], DOWN_TIMEOUT_MS, `Could not remove the public routes`)
      back = await proxy(env, fronts, `back`, host)
    }
    await down(host, env)
    const removed = await stopCandidate(env, host)
    if (!removed.success) return removed
    if (back && !back.ok) {
      return fail(
        `The routes and the candidate are removed, but the live release then answered: ` +
          back.seen,
      )
    }
    return done(
      back ? `Public reads are back on the live release.` : `No public reads were switched.`,
    )
  } catch (error) {
    return fail(error)
  }
}

/** Takes the public routes away first, then removes the switch and the candidate. */
export async function stopSwitch(
  options: Pick<StageOptions, `env` | `envFile`>,
  host: StagedHost,
): Promise<Result> {
  const { env, envFile } = options
  try {
    const routes = await routesContainer(env, host)
    if (routes) {
      await must(host, [`rm`, `-f`, routes], DOWN_TIMEOUT_MS, `Could not remove the public routes`)
      try {
        const candidate = candidateModel(await liveModel(env, envFile, host))
        const fronts = ([`mpa`, `spa`] as const).filter((f) =>
          `candidate-${f}` in candidate.services
        )
        await proxy(env, fronts, `back`, host, { timeoutMs: NOTICE_MS })
      } catch (error) {
        host.log(`Could not tell whether the proxy noticed: ${fail(error).error}`)
      }
    }
    await down(host, env)
    return await stopCandidate(env, host)
  } catch (error) {
    return fail(error)
  }
}
