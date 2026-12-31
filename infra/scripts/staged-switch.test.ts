/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { stub } from "@std/testing/mock"
import { type Model, readAction, type StagedHost, startCandidate } from "./staged-release.ts"
import { type SwitchRequest, waitFor, type Want } from "./staged-switch-probe.ts"
import { maintenanceResponse } from "./staged-maintenance.ts"
import { finishSwitch, maintenance, stopSwitch, switchModel, switchReads } from "./staged-switch.ts"

const ENV = { PROJECT: `app`, ENV: `prod`, DOMAIN: `app.test`, MPA_DOMAIN: `www.test` }
const NAMES = { mpa: `app-candidate-candidate-mpa-1`, spa: `app-candidate-candidate-spa-1` }

const router = (name: string, rest: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(rest).map(([key, value]) => [`traefik.http.routers.${name}.${key}`, value]),
  )
const port = (name: string, value: number) => ({
  [`traefik.http.services.${name}.loadbalancer.server.port`]: String(value),
})

const MPA_RULE = `Host(\`www.test\`)`
const SPA_RULE = `Host(\`app.test\`) && !PathPrefix(\`/api\`) && !PathPrefix(\`/ws\`)`
const REDIRECT_RULE = `!PathPrefix(\`/\`)`

/** The labels of `compose.shared.yml` with `compose.prod.yml`, as `compose config` prints them. */
function live(): Model {
  const base = { image: `app-api`, user: `1000:1000`, environment: { DB_PASS: `p$$w` } }
  return {
    name: `app`,
    networks: { default: { name: `app_default` }, proxy: { name: `proxy`, external: true } },
    services: {
      api: {
        ...base,
        labels: {
          ...router(`api-app`, {
            rule: `Host(\`app.test\`) && PathPrefix(\`/api\`)`,
            service: `api-app`,
          }),
          ...router(`oauth-app`, {
            rule: `Host(\`app.test\`) && Path(\`/token\`)`,
            priority: `1000`,
            service: `api-app`,
          }),
          ...router(`http-app`, {
            rule: `Host(\`app.test\`)`,
            entrypoints: `web`,
            middlewares: `https-redirect-app`,
            service: `noop@internal`,
          }),
          [`traefik.http.middlewares.https-redirect-app.redirectscheme.scheme`]: `https`,
          ...port(`api-app`, 8000),
        },
      },
      mpa: {
        ...base,
        labels: {
          ...router(`mpa-app`, {
            rule: MPA_RULE,
            entrypoints: `websecure`,
            tls: `true`,
            service: `mpa-app`,
            middlewares: `compress-app,extra@file`,
          }),
          ...router(`redirect-mpa-app`, {
            rule: REDIRECT_RULE,
            middlewares: `to-mpa-app`,
            service: `noop@internal`,
          }),
          [`traefik.http.middlewares.compress-app.compress`]: `true`,
          [`traefik.http.middlewares.to-mpa-app.redirectregex.replacement`]:
            `https://www.test$$\{1}`,
          ...port(`mpa-app`, 8080),
        },
      },
      spa: {
        ...base,
        labels: {
          ...router(`spa-app`, { rule: SPA_RULE, priority: `7`, service: `spa-app` }),
          ...port(`spa-app`, 8080),
        },
      },
      admin: { ...base, labels: router(`admin-app`, { rule: `Host(\`admin.test\`)` }) },
      garage: { ...base, labels: router(`files-app`, { rule: `Host(\`app.test\`)` }) },
    },
  }
}

const labels = (fronts: Parameters<typeof switchModel>[1] = NAMES) =>
  switchModel(live(), fronts).services.routes.labels!
const routers = (all: Record<string, string>) =>
  [...new Set(Object.keys(all).map((l) => l.match(/\.routers\.([^.]+)\./)?.[1]).filter(Boolean))]
    .sort()

Deno.test(`the routes copy the fronts' routers and every redirect, no API, file or admin one`, () => {
  expect(routers(labels())).toEqual([
    `http-app-switch`,
    `mpa-app-switch`,
    `redirect-mpa-app-switch`,
    `spa-app-switch`,
  ])
})

Deno.test(`a front router takes GET and HEAD only, leaving the live check and token pages`, () => {
  const all = labels()
  const reads = `(Method(\`GET\`) || Method(\`HEAD\`)) && !Header(\`X-Release-Live\`, \`1\`)`
  expect(all[`traefik.http.routers.spa-app-switch.rule`]).toBe(`(${SPA_RULE}) && ${reads}`)
  const mpa = all[`traefik.http.routers.mpa-app-switch.rule`]
  expect(mpa.startsWith(`(${MPA_RULE}) && ${reads} && !PathRegexp(\``)).toBe(true)
  const pages = new RegExp(mpa.match(/PathRegexp\(`(.*)`\)/)![1].replaceAll(`$$`, `$`))
  for (const path of [`/subscribe`, `/subscribe/confirm`, `/es/unsubscribe`, `/pt-BR/subscribe`]) {
    expect(pages.test(path)).toBe(true)
  }
  for (const path of [`/`, `/blog/subscribe`, `/subscribers`]) expect(pages.test(path)).toBe(false)
  expect(mpa).toContain(`/?$$\``)
  expect(all[`traefik.http.routers.http-app-switch.rule`]).toBe(`Host(\`app.test\`)`)
})

Deno.test(`each router sits one above the live one, by its label or else its rule's length`, () => {
  const all = labels()
  const priority = (name: string) => all[`traefik.http.routers.${name}-switch.priority`]
  expect(priority(`spa-app`)).toBe(`8`)
  expect(priority(`mpa-app`)).toBe(`${MPA_RULE.length + 1}`)
  expect(priority(`redirect-mpa-app`)).toBe(`${REDIRECT_RULE.length + 1}`)
})

Deno.test(`middlewares are copied under new names, the marker first on front routers only`, () => {
  const all = labels()
  const list = (name: string) => all[`traefik.http.routers.${name}-switch.middlewares`]
  expect(list(`mpa-app`)).toBe(`release-switch-app,compress-app-switch,extra@file`)
  expect(list(`spa-app`)).toBe(`release-switch-app`)
  expect(list(`redirect-mpa-app`)).toBe(`to-mpa-app-switch`)
  expect(list(`http-app`)).toBe(`https-redirect-app-switch`)
  expect(all[`traefik.http.middlewares.compress-app-switch.compress`]).toBe(`true`)
  expect(all[`traefik.http.middlewares.to-mpa-app-switch.redirectregex.replacement`])
    .toBe(`https://www.test$$\{1}`)
  expect(
    all[
      `traefik.http.middlewares.release-switch-app.headers.customresponseheaders.X-Release-Switch`
    ],
  ).toBe(`candidate`)
})

Deno.test(`the routes lead to the candidate's containers, with no secret in the project`, () => {
  const model = switchModel(live(), NAMES)
  const all = model.services.routes.labels!
  expect(all[`traefik.http.services.mpa-app-switch.loadbalancer.server.url`])
    .toBe(`http://${NAMES.mpa}:8080`)
  expect(all[`traefik.http.services.spa-app-switch.loadbalancer.server.url`])
    .toBe(`http://${NAMES.spa}:8080`)
  expect(all[`traefik.http.routers.spa-app-switch.service`]).toBe(`spa-app-switch`)
  expect(all[`traefik.docker.network`]).toBe(`proxy`)
  expect(model.name).toBe(`app-switch`)
  expect(model.networks).toEqual({ proxy: { name: `proxy`, external: true } })
  expect(model.services.probe.labels).toBeUndefined()
  for (const service of Object.values(model.services)) {
    expect(service).not.toHaveProperty(`environment`)
    expect(service).toMatchObject({
      restart: `no`,
      init: true,
      user: `1000:1000`,
      cap_drop: [`ALL`],
      security_opt: [`no-new-privileges:true`],
      read_only: true,
      pull_policy: `never`,
      stop_grace_period: `0s`,
    })
  }
  expect(JSON.stringify(model)).not.toContain(`p$$w`)
})

for (
  const [front, expected] of [
    [`spa`, [`http-app-switch`, `spa-app-switch`]],
    [`mpa`, [`http-app-switch`, `mpa-app-switch`, `redirect-mpa-app-switch`]],
  ] as const
) {
  Deno.test(`with the ${front} only, the other front has no router`, () => {
    // The redirects on the website's container go with the website.
    expect(routers(labels({ [front]: NAMES[front] }))).toEqual(expected)
  })
}

interface Fake {
  candidate?: `none` | `unhealthy` | `exited`
  routes?: boolean
  attached?: boolean
  /** The checks that never pass; `direct` asks the candidate's containers. */
  never?: (Want | `direct`)[]
  /** `network connect` fails. */
  detached?: boolean
}

/** The engine; `steps` names each change and probe in the order it happened. */
function host(fake: Fake = {}) {
  const steps: string[] = []
  const calls: string[][] = []
  let routes = fake.routes ?? false
  const containers = [`candidate-api`, `candidate-mpa`, `candidate-spa`].map((service) => ({
    Name: `/app-candidate-${service}-1`,
    State: {
      Running: fake.candidate !== `exited`,
      Health: { Status: fake.candidate === `unhealthy` ? `unhealthy` : `healthy` },
    },
    Config: { Labels: { "com.docker.compose.service": service } },
    NetworkSettings: { Networks: fake.attached ? { proxy: {} } : {} },
  }))
  const staged: StagedHost = {
    log: () => {},
    ask: (_engine, args) => {
      calls.push(args)
      const line = args.join(` `)
      let stdout = ``
      if (line.includes(`config --format json`)) stdout = JSON.stringify(live())
      else if (args[0] === `image`) stdout = `sha256:x`
      else if (args[0] === `ps`) stdout = routes ? `r1\n` : ``
      else if (line.endsWith(`ps -a -q`)) stdout = fake.candidate === `none` ? `` : `a\nb\nc`
      else if (args[0] === `inspect`) stdout = JSON.stringify(containers)
      else if (args.includes(`exec`)) {
        const { want, direct } = JSON.parse(args.at(-1)!) as SwitchRequest
        const check = direct ? `direct` : want
        steps.push(check)
        stdout = JSON.stringify({ ok: !fake.never?.includes(check), answers: [] })
      } else if (args.includes(`up`)) {
        if (args.at(-1) === `routes`) routes = true
        steps.push(`up ${args.at(-1)}`)
      } else if (args[0] === `rm`) {
        routes = false
        steps.push(`rm routes`)
      } else if (args.includes(`down`)) steps.push(`down ${args[2]}`)
      else if (args[1] === `connect`) {
        steps.push(`connect ${args.at(-1)}`)
        if (fake.detached) return Promise.resolve({ code: 1, stdout, stderr: `no such network` })
      }
      return Promise.resolve({ code: 0, stdout, stderr: `` })
    },
  }
  return { ...staged, steps, calls }
}

const CONNECTS = [`connect ${NAMES.mpa}`, `connect ${NAMES.spa}`]
const DOWNS = [`down app-switch`, `down app-candidate`]

Deno.test(`maintenance answers 503 with a retry interval and no caching`, () => {
  const response = maintenanceResponse()
  expect(response.status).toBe(503)
  expect(response.headers.get(`retry-after`)).toBe(`60`)
  expect(response.headers.get(`cache-control`)).toBe(`no-store`)
})

Deno.test(`a third healthy answer arriving at the deadline cannot uncover the release`, async () => {
  let now = 0
  using _clock = stub(Date, `now`, () => now)
  const report = await waitFor(
    { urls: [`https://www.test/`], want: `live`, timeoutMs: 3 },
    (url) => {
      now++
      return Promise.resolve({ url, status: 200, candidate: false })
    },
    0,
  )
  expect(report.ok).toBe(false)
})

Deno.test(`cover and uncover take no arguments`, () => {
  for (const action of [`cover`, `uncover`]) {
    expect(readAction([action])).toEqual({ action })
    expect(readAction([action, `--article`, `tea`])).toBeUndefined()
  }
})

for (const missing of [undefined, `mpa`, `spa`] as const) {
  Deno.test(`cover routes only enabled public reads and redirects (disabled: ${missing})`, async () => {
    const model = live()
    Object.assign(
      model.services.mpa.labels!,
      router(`http-mpa-app`, {
        rule: MPA_RULE,
        entrypoints: `web`,
        middlewares: `https-redirect-app`,
        service: `noop@internal`,
      }),
    )
    if (missing === `mpa`) delete model.services.mpa
    if (missing === `spa`) model.services.spa.scale = 0
    const fake = maintenanceHost(model)
    const result = await maintenance({ env: ENV }, fake, `cover`)
    expect(result.success).toBe(true)
    const deployed = fake.deployed[0]
    expect(deployed.name).toBe(`app-maintenance`)
    expect(Object.keys(deployed.services).sort()).toEqual([`cover`, `probe`])
    expect(JSON.stringify(deployed)).not.toContain(`p$$w`)
    expect(Object.keys(deployed.networks)).toEqual([`proxy`])
    const labels = deployed.services.cover.labels!
    const reads = [`mpa`, `spa`].filter((name) => name !== missing)
    const redirects = missing === `mpa` ? [`http`] : [`http`, `http-mpa`, `redirect-mpa`]
    expect(routers(labels)).toEqual(
      [...reads, ...redirects].map((name) => `${name}-app-maintenance`).sort(),
    )
    for (const name of redirects) {
      expect(labels[`traefik.http.routers.${name}-app-maintenance.service`]).toBe(`noop@internal`)
    }
    for (const name of reads) {
      const prefix = `traefik.http.routers.${name}-app-maintenance.`
      const rule = labels[prefix + `rule`]
      expect(rule).toContain(name === `mpa` ? MPA_RULE : SPA_RULE)
      expect(rule).toContain("Method(`GET`) || Method(`HEAD`)")
      expect(rule).toContain("!Header(`X-Release-Live`, `1`)")
      // Two above the live router, so also above the candidate switch's copy.
      expect(labels[prefix + `priority`]).toBe(String(name === `mpa` ? MPA_RULE.length + 2 : 9))
    }
    expect(fake.steps).toEqual([`lock`, `answered`, `up`, `covered`, ...REMOVED, `unlock`])
  })
}

/** How `cover` clears the candidate projects when no public route leads to them. */
const REMOVED = [`down app-switch`, `down app-candidate`]

/** The maintenance project's engine, with an existing cover, switch or failed step. */
function maintenanceHost(model = live(), on = false, failure = ``, active = false) {
  const steps: string[] = []
  const deployed: Model[] = []
  const staged: StagedHost = {
    log: () => {},
    ask: (_engine, args, _timeout, input) => {
      let stdout = ``
      if (args.includes(`config`)) stdout = JSON.stringify(model)
      else if (args.includes(`run`) && args.includes(`--name`)) {
        steps.push(`lock`)
        stdout = `probe-id`
      } else if (args[0] === `ps`) {
        stdout = args.includes(`label=com.docker.compose.project=app-switch`)
          ? active ? `switch-id` : ``
          : on
          ? `cover-id`
          : ``
      } else if (args.includes(`up`)) {
        deployed.push(JSON.parse(input!))
        steps.push(`up`)
      } else if (args.includes(`exec`)) {
        const { want, urls } = JSON.parse(args.at(-1)!) as SwitchRequest
        if (want === `live`) expect(urls).toContain(`https://app.test/api/health`)
        steps.push(want)
        stdout = JSON.stringify({ ok: want !== failure, answers: [] })
      } else if (args[0] === `rm`) {
        steps.push(args.at(-1) === `probe-id` ? `unlock` : `remove ${args.at(-1)}`)
      } else if (args.includes(`down`)) steps.push(`down ${args[2]}`)
      else throw new Error(args.join(` `))
      // A check that fails answers `ok: false` above; only these commands exit with a failure.
      const commands = [`lock`, `up`, `remove cover-id`, `remove switch-id`, `unlock`]
      const failed = [...commands, `down app-candidate`].includes(failure) &&
        failure === steps.at(-1)
      return Promise.resolve({ code: failed ? 1 : 0, stdout, stderr: `` })
    },
  }
  return { ...staged, steps, deployed }
}

Deno.test(`cover refuses a front without a public router before starting anything`, async () => {
  const model = live()
  delete model.services.mpa.labels![`traefik.http.routers.mpa-app.rule`]
  const fake = maintenanceHost(model)
  const result = await maintenance({ env: ENV }, fake, `cover`)
  expect(result.success).toBe(false)
  expect(result.error).toContain(`No public router for mpa`)
  expect(fake.steps).toEqual([])
})

Deno.test(`cover refuses without enabled fronts`, async () => {
  const model = live()
  delete model.services.mpa
  model.services.spa.deploy = { replicas: 0 }
  const fake = maintenanceHost(model)
  expect((await maintenance({ env: ENV }, fake, `cover`)).success).toBe(false)
  expect(fake.steps).toEqual([])
})

for (
  const [action, on, failure, success, steps] of [
    [`cover`, false, `lock`, false, [`lock`]],
    [`cover`, false, `answered`, false, [`lock`, `answered`, `unlock`]],
    [`cover`, false, `up`, false, [`lock`, `answered`, `up`, `unlock`]],
    [`cover`, false, `covered`, false, [`lock`, `answered`, `up`, `covered`, `unlock`]],
    [`cover`, false, `unlock`, false, [`lock`, `answered`, `up`, `covered`, ...REMOVED, `unlock`]],
    [`cover`, true, ``, true, [`lock`, `covered`, ...REMOVED, `unlock`]],
    [`cover`, true, `down app-candidate`, false, [`lock`, `covered`, ...REMOVED, `unlock`]],
    [`cover`, true, `covered`, false, [`lock`, `covered`, `unlock`]],
    [`uncover`, true, `live`, false, [`lock`, `live`, `unlock`]],
    [`uncover`, true, `remove cover-id`, false, [`lock`, `live`, `remove cover-id`, `unlock`]],
    [`uncover`, true, `back`, false, [`lock`, `live`, `remove cover-id`, `back`, `unlock`]],
    [`uncover`, true, ``, true, [`lock`, `live`, `remove cover-id`, `back`, `unlock`]],
    [`uncover`, false, ``, true, [`lock`, `back`, `unlock`]],
  ] as const
) {
  Deno.test(`${action} with cover=${on} and failure=${failure || "none"}`, async () => {
    const fake = maintenanceHost(live(), on, failure)
    const result = await maintenance({ env: ENV }, fake, action)
    expect(fake.steps).toEqual(steps)
    expect(result.success).toBe(success)
  })
}

for (
  const [action, failure, success, steps] of [
    [`cover`, ``, true, [`covered`, `remove switch-id`, `back`, ...REMOVED]],
    [`cover`, `covered`, false, [`covered`]],
    [`cover`, `remove switch-id`, false, [`covered`, `remove switch-id`]],
    [`uncover`, ``, false, []],
  ] as const
) {
  Deno.test(`${action} under an active switch with failure=${failure || "none"}`, async () => {
    const fake = maintenanceHost(live(), true, failure, true)
    const result = await maintenance({ env: ENV }, fake, action)
    expect(fake.steps).toEqual([`lock`, ...steps, `unlock`])
    expect(result.success).toBe(success)
    // A failed removal keeps the cover: nothing removes it.
    expect(fake.steps).not.toContain(`remove cover-id`)
  })
}

for (
  const [status, retry, cache, ok] of [
    [503, `60`, `no-store`, true],
    [404, `60`, `no-store`, false],
    [503, undefined, `no-store`, false],
    [503, `60`, undefined, false],
  ] as const
) {
  Deno.test(`cover needs 503 and both headers: ${status} ${retry} ${cache}`, async () => {
    const report = await waitFor(
      { urls: [`https://www.test/`], want: `covered`, timeoutMs: ok ? 1000 : 0 },
      (url) => Promise.resolve({ url, status, candidate: false, retry, cache }),
      0,
    )
    expect(report.ok).toBe(ok)
  })
}

for (const candidate of [`none`, `unhealthy`, `exited`] as const) {
  Deno.test(`switch refuses a candidate that is ${candidate} and changes nothing`, async () => {
    const fake = host({ candidate })
    const result = await switchReads({ env: ENV }, fake)
    expect(result.error).toContain(`run: deno task staged start`)
    expect(fake.steps).toEqual([])
  })
}

Deno.test(`switch proves the proxy, attaches the fronts, asks them, then turns the routes on`, async () => {
  const fake = host()
  expect((await switchReads({ env: ENV }, fake)).success).toBe(true)
  expect(fake.steps).toEqual([
    `up probe`,
    `reachable`,
    ...CONNECTS,
    `direct`,
    `up routes`,
    `candidate`,
  ])
  const request = fake.calls.find((args) => args.includes(`exec`))!.at(-1)!
  expect(JSON.parse(request).urls).toEqual([`https://www.test/`, `https://app.test/config.json`])
  const requests = fake.calls.filter((args) => args.includes(`exec`))
    .map((args) => JSON.parse(args.at(-1)!) as SwitchRequest)
  expect(requests.map((r) => r.direct)).toEqual([
    undefined,
    { "www.test": `http://${NAMES.mpa}:8080`, "app.test": `http://${NAMES.spa}:8080` },
    undefined,
  ])
})

Deno.test(`a candidate that does not answer itself never gets the routes`, async () => {
  const fake = host({ never: [`direct`] })
  const result = await switchReads({ env: ENV }, fake)
  expect(result.error).toContain(`left as it was`)
  expect(fake.steps).toEqual([`up probe`, `reachable`, ...CONNECTS, `direct`, `down app-switch`])
})

Deno.test(`a front that cannot join the proxy network never gets the routes`, async () => {
  const fake = host({ detached: true })
  const result = await switchReads({ env: ENV }, fake)
  expect(result.error).toContain(`Could not attach ${NAMES.mpa}`)
  expect(fake.steps).toEqual([`up probe`, `reachable`, CONNECTS[0], `down app-switch`])
})

Deno.test(`switch attaches no front that is on the proxy network already`, async () => {
  const fake = host({ attached: true })
  await switchReads({ env: ENV }, fake)
  expect(fake.steps).toEqual([`up probe`, `reachable`, `direct`, `up routes`, `candidate`])
})

Deno.test(`an unreachable proxy removes the switch and never turns the routes on`, async () => {
  const fake = host({ never: [`reachable`] })
  const result = await switchReads({ env: ENV }, fake)
  expect(result.error).toContain(`left as it was`)
  expect(fake.steps).toEqual([`up probe`, `reachable`, `down app-switch`])
})

Deno.test(`a candidate the proxy never shows takes the new routes away again`, async () => {
  const fake = host({ never: [`candidate`] })
  const result = await switchReads({ env: ENV }, fake)
  expect(result.success).toBe(false)
  expect(fake.steps.slice(-3)).toEqual([`up routes`, `candidate`, `down app-switch`])
})

Deno.test(`switch over routes that are on only checks them, and drops nothing`, async () => {
  const again = host({ routes: true, attached: true })
  expect((await switchReads({ env: ENV }, again)).success).toBe(true)
  expect(again.steps).toEqual([`up probe`, `candidate`])

  const failing = host({ routes: true, attached: true, never: [`candidate`] })
  const result = await switchReads({ env: ENV }, failing)
  expect(result.error).toContain(`still go to the candidate`)
  expect(failing.steps).toEqual([`up probe`, `candidate`])
})

for (
  const [name, env] of [
    [`CATALOG=true`, { ...ENV, CATALOG: `true` }],
    [`Podman`, { ...ENV, CONTAINER_PROVIDER: `podman` }],
    [`the Node runtime`, { ...ENV, APP_RUNTIME: `node` }],
    [`development`, { ...ENV, ENV: `dev` }],
  ] as const
) {
  Deno.test(`switch refuses ${name} before any engine call`, async () => {
    const fake = host()
    expect((await switchReads({ env }, fake)).success).toBe(false)
    expect(fake.calls).toEqual([])
  })
}

Deno.test(`finish with no routes and no candidate succeeds and asks nothing of the proxy`, async () => {
  const fake = host({ candidate: `none` })
  expect((await finishSwitch({ env: ENV }, fake)).success).toBe(true)
  expect(fake.steps).toEqual(DOWNS)
})

Deno.test(`finish with a candidate that has no routes only removes it`, async () => {
  const fake = host()
  const result = await finishSwitch({ env: ENV }, fake)
  expect(result.output).toBe(`No public reads were switched.`)
  expect(fake.steps).toEqual(DOWNS)
})

for (const candidate of [undefined, `exited`] as const) {
  Deno.test(`finish moves reads back before removing a ${candidate ?? `running`} one`, async () => {
    const fake = host({ routes: true, candidate })
    expect((await finishSwitch({ env: ENV }, fake)).success).toBe(true)
    expect(fake.steps).toEqual([`up probe`, `live`, `rm routes`, `back`, ...DOWNS])
    // The API too: the fronts alone can answer while it is down.
    const asked = fake.calls.find((args) => args.includes(`exec`))!.at(-1)!
    expect(JSON.parse(asked).urls).toContain(`https://app.test/api/health`)
  })
}

Deno.test(`finish removes nothing while the live release does not answer`, async () => {
  const fake = host({ routes: true, never: [`live`] })
  const result = await finishSwitch({ env: ENV }, fake)
  expect(result.error).toContain(`Public reads still go to the candidate`)
  expect(fake.steps).toEqual([`up probe`, `live`])
})

Deno.test(`finish reports a live release that fails after the move, and still cleans up`, async () => {
  const fake = host({ routes: true, never: [`back`] })
  const result = await finishSwitch({ env: ENV }, fake)
  expect(result.success).toBe(false)
  expect(fake.steps).toEqual([`up probe`, `live`, `rm routes`, `back`, ...DOWNS])
})

Deno.test(`stop takes the routes away before the switch and the candidate`, async () => {
  const fake = host({ routes: true })
  expect((await stopSwitch({ env: ENV }, fake)).success).toBe(true)
  expect(fake.steps).toEqual([`rm routes`, `back`, ...DOWNS])
})

Deno.test(`start refuses while public reads go to the candidate`, async () => {
  const fake = host({ routes: true })
  const result = await startCandidate({ env: ENV, publicEnvAllow: `` }, fake)
  expect(result.error).toContain(`deno task staged finish`)
  expect(result.error).toContain(`deno task staged stop`)
  expect(fake.steps).toEqual([])
})

Deno.test(`the command line takes switch and finish with no argument`, () => {
  expect(readAction([`switch`])).toEqual({ action: `switch` })
  expect(readAction([`finish`])).toEqual({ action: `finish` })
  expect(readAction([`switch`, `--article`, `tea`])).toBeUndefined()
})

for (
  const [want, status, marker, live, ok] of [
    [`reachable`, 200, true, false, true],
    [`answered`, 502, false, false, true],
    [`answered`, 404, false, false, true],
    [`answered`, 0, false, false, false],
    [`reachable`, 502, false, false, false],
    [`candidate`, 200, true, false, true],
    [`candidate`, 200, false, false, false],
    [`live`, 200, false, true, true],
    [`live`, 200, true, true, false],
    [`back`, 200, false, false, true],
    [`back`, 404, false, false, false],
  ] as const
) {
  Deno.test(`the probe judges ${status} marker=${marker} as ${want}=${ok}`, async () => {
    const report = await waitFor(
      { urls: [`https://www.test/`], want, timeoutMs: ok ? 1000 : 0 },
      (url, headers) => {
        expect(headers[`X-Release-Live`]).toBe(live ? `1` : undefined)
        return Promise.resolve({ url, status, candidate: marker })
      },
      0,
    )
    expect(report.ok).toBe(ok)
  })
}

Deno.test(`the probe needs the wanted answer 3 times in a row`, async () => {
  const statuses = [200, 200, 404, 200, 200, 200, 404]
  let asked = 0
  const report = await waitFor(
    { urls: [`https://www.test/`], want: `back` },
    (url) => Promise.resolve({ url, status: statuses[asked++], candidate: false }),
    0,
  )
  expect(report.ok).toBe(true)
  expect(asked).toBe(6)
})
