/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { stagedPoolOptions } from "../../apps/api/staged.ts"
import { type Probe, probe } from "./staged-probe.ts"
import {
  candidateModel,
  expectedConfig,
  type Model,
  readAction,
  type StagedHost,
  type StageOptions,
  startCandidate,
  stopCandidate,
} from "./staged-release.ts"

const ENV = { PROJECT: `app`, ENV: `prod` }
const ALLOW = `# comment\n\nSPA_ENV env\nSPA_SITE site\nSPA_UNSET unset\n`
const PORT_LABEL = (name: string, port: number) => ({
  [`traefik.http.services.${name}-app.loadbalancer.server.port`]: String(port),
})

/** The live model as `docker compose config --format json` prints it, `$` as `$$`. */
function live(): Model {
  const shared = {
    container_name: `taken`,
    ports: [`80:80`],
    volumes: [`./x:/x`],
    build: { context: `.` },
    networks: { default: null, proxy: null },
    user: `1000:1000`,
    healthcheck: { test: [`CMD`, `true`] },
    deploy: { resources: { limits: { cpus: 1 } } },
    logging: { driver: `json-file` },
    cap_drop: [`ALL`],
    security_opt: [`no-new-privileges:true`],
    restart: `unless-stopped`,
  }
  return {
    name: `app`,
    networks: { default: { name: `app_default` }, proxy: { name: `proxy`, external: true } },
    services: {
      api: {
        ...shared,
        labels: { "traefik.enable": `true` },
        environment: {
          ENV: `prod`,
          API_PORT: `8000`,
          DB_HOST: `app-pgbouncer`,
          DB_PORT: `5432`,
          DB_DIRECT_HOST: `app-db`,
          DB_DIRECT_PORT: `5433`,
          DB_PASS: `p$$w`,
          S3_ENDPOINT: `http://app-garage:3900`,
          AUTH_PEPPER: `pepper`,
          STRIPE_SECRET_KEY: `key`,
        },
      },
      mpa: {
        ...shared,
        labels: PORT_LABEL(`mpa`, 8000),
        environment: { API_URL: `http://app-api` },
      },
      spa: {
        ...shared,
        image: `registry.example.com/spa:2`,
        labels: PORT_LABEL(`spa`, 8080),
        environment: { SPA_ENV: `prod`, SPA_SITE: `a$$b` },
      },
      worker: { ...shared },
      migrate: { ...shared },
      db: { ...shared },
    },
  }
}

const TITLE = `Tea & <biscuits> "now"`
const ESCAPED = `<h1>Tea &amp; &lt;biscuits> &quot;now&quot;</h1>`
const ok = (body = ``) => ({ status: 200, body })

function answers(): Probe {
  return {
    health: ok(),
    posts: ok(),
    article: { slug: `tea`, status: 200, title: TITLE },
    home: ok(),
    page: ok(ESCAPED),
    spa: ok(),
    config: ok(`{"env":"prod","site":"a$b"}`),
  }
}

interface Fake {
  model?: Model
  /** The command whose arguments hold this exits 1. */
  fails?: string
  /** The command whose arguments hold this never answers. */
  hangs?: string
  /** What the probe prints. */
  printed?: string
  image?: string
  extraNetwork?: boolean
  /** What `compose config` prints. */
  config?: string
  /** The service Compose lists no container for. */
  absent?: string
}

function host(fake: Fake = {}) {
  const calls: { args: string[]; input?: string; timeoutMs: number }[] = []
  const logs: string[] = []
  const model = fake.model ?? live()
  const staged: StagedHost = {
    log: (message) => logs.push(message),
    ask: (_engine, args, timeoutMs, input) => {
      calls.push({ args, input, timeoutMs })
      const line = args.join(` `)
      const answer = (stdout = ``, code = 0, stderr = ``) =>
        Promise.resolve({ code, stdout, stderr })
      if (fake.hangs && args.includes(fake.hangs)) {
        return Promise.reject(new Error(`docker did not answer within 480 seconds`))
      }
      if (fake.fails && line.includes(fake.fails)) return answer(``, 1, `boom: ${fake.fails}`)
      if (line.includes(`config --format json`)) return answer(fake.config ?? JSON.stringify(model))
      if (args[0] === `image`) return answer(`sha256:${args.at(-1)}\n`)
      const candidate = candidateModel(model)
      if (args.includes(`-q`)) {
        return answer(
          Object.keys(candidate.services).filter((name) => name !== fake.absent).join(`\n`),
        )
      }
      if (args[0] === `inspect`) {
        return answer(JSON.stringify(
          args.slice(1).map((name) => ({
            Image: fake.image ?? `sha256:${candidate.services[name].image}`,
            Config: { Labels: { "com.docker.compose.service": name } },
            NetworkSettings: {
              Networks: Object.fromEntries([
                ...Object.keys(candidate.services[name].networks!).map((key) => [
                  candidate.networks[key].name,
                  {},
                ]),
                ...(fake.extraNetwork ? [[`proxy`, {}]] : []),
              ]),
            },
          })),
        ))
      }
      if (args.includes(`exec`)) return answer(fake.printed ?? JSON.stringify(answers()))
      return answer()
    },
  }
  const ran = (word: string) => calls.filter((call) => call.args.includes(word))
  return { ...staged, calls, logs, ran }
}

const start = (fake: ReturnType<typeof host>, options: Partial<StageOptions> = {}) =>
  startCandidate({ env: ENV, publicEnvAllow: ALLOW, ...options }, fake)

/** A failed run removed the leftover before `up` and the candidate after it. */
function removedAfterUp(fake: ReturnType<typeof host>) {
  const order = fake.calls.filter((c) => c.args.includes(`up`) || c.args.includes(`down`))
    .map((c) => c.args.includes(`up`) ? `up` : `down`)
  expect(order).toEqual([`down`, `up`, `down`])
}

Deno.test(`the candidate has none of the live release's routes, names, ports or volumes`, () => {
  const model = candidateModel(live())
  expect(model.name).toBe(`app-candidate`)
  expect(Object.keys(model.services)).toEqual([`candidate-api`, `candidate-mpa`, `candidate-spa`])
  for (const service of Object.values(model.services)) {
    for (const key of [`labels`, `container_name`, `ports`, `volumes`, `build`]) {
      expect(service).not.toHaveProperty(key)
    }
    expect(service.restart).toBe(`no`)
    expect(service.pull_policy).toBe(`never`)
    expect(service.user).toBe(`1000:1000`)
    expect(service.healthcheck).toEqual({ test: [`CMD`, `true`] })
    expect(service.deploy).toEqual({ resources: { limits: { cpus: 1 } } })
    expect(service.logging).toEqual({ driver: `json-file` })
    expect(service.cap_drop).toEqual([`ALL`])
    expect(service.security_opt).toEqual([`no-new-privileges:true`])
  }
  expect(model.services[`candidate-api`].image).toBe(`app-api`)
  expect(model.services[`candidate-spa`].image).toBe(`registry.example.com/spa:2`)
})

Deno.test(`only the candidate API reaches the live network, and none reaches the proxy`, () => {
  const { services, networks } = candidateModel(live())
  expect(networks).toEqual({
    candidate: { name: `app-candidate_candidate`, internal: true },
    live: { name: `app_default`, external: true },
  })
  expect(services[`candidate-api`].networks).toEqual({ candidate: null, live: null })
  expect(services[`candidate-mpa`].networks).toEqual({ candidate: null })
  expect(services[`candidate-spa`].networks).toEqual({ candidate: null })
})

Deno.test(`the candidate API gets the database and file store only, past PgBouncer`, () => {
  const { services } = candidateModel(live())
  expect(services[`candidate-api`].environment).toEqual({
    ENV: `prod`,
    API_PORT: `8000`,
    API_HOST: `0.0.0.0`,
    DB_HOST: `app-db`,
    DB_PORT: `5433`,
    DB_DIRECT_HOST: `app-db`,
    DB_DIRECT_PORT: `5433`,
    DB_PASS: `p$$w`,
    S3_ENDPOINT: `http://app-garage:3900`,
  })
  expect(services[`candidate-api`].command?.at(-1)).toBe(`apps/api/staged.ts`)
})

Deno.test(`the candidate website calls the candidate API`, () => {
  expect(candidateModel(live()).services[`candidate-mpa`].environment).toEqual({
    API_URL: `http://candidate-api:8000`,
  })
})

Deno.test(`the staged API's pool is small, named and read-only`, () => {
  const options = stagedPoolOptions({ DB_HOST: `db`, DB_USER: `a`, DB_PASS: `b`, DB_NAME: `c` })
  expect(options.max).toBe(2)
  expect(options.connection).toMatchObject({
    application_name: `app-staged`,
    default_transaction_read_only: true,
  })
})

Deno.test(`/config.json is expected from the allow list, unset values left out`, () => {
  expect(expectedConfig({ SPA_ENV: `prod`, SPA_SITE: `a$$b`, SPA_UNSET: ``, OTHER: `x` }, ALLOW))
    .toEqual({ env: `prod`, site: `a$b` })
})

Deno.test(`a ready candidate stays running, and the model reaches Compose on stdin only`, async () => {
  const fake = host()
  const result = await start(fake)
  expect(result).toEqual({
    success: true,
    output: `The candidate is ready and shows the article tea.`,
    error: ``,
  })
  expect(fake.ran(`down`)).toHaveLength(1)
  const [up] = fake.ran(`up`)
  expect(up.args).toEqual(
    `compose -p app-candidate -f - up -d --no-build --wait --wait-timeout 420`.split(` `),
  )
  expect(JSON.parse(up.input!)).toEqual(candidateModel(live()))
  expect(up.timeoutMs).toBe(480_000)
  expect(fake.calls.every((call) => !call.args.join(` `).includes(`p$$w`))).toBe(true)
})

for (
  const [name, env] of [
    [`podman`, { ...ENV, CONTAINER_PROVIDER: `podman` }],
    [`the Node runtime`, { ...ENV, APP_RUNTIME: `node` }],
    [`the Bun runtime`, { ...ENV, APP_RUNTIME: `bun` }],
    [`development`, { ...ENV, ENV: `dev` }],
  ] as const
) {
  Deno.test(`staging refuses ${name} before any engine call`, async () => {
    const fake = host()
    const result = await start(fake, { env })
    expect(result.success).toBe(false)
    expect(result.error).toMatch(/^Staging needs /)
    expect(fake.calls).toHaveLength(0)
  })
}

for (
  const [name, off] of [
    [`no mpa profile`, [`mpa`]],
    [`SPA=false`, [`spa`]],
    [`neither website nor SPA`, [`mpa`, `spa`]],
  ] as const
) {
  Deno.test(`with ${name} the candidate is proven without it`, async () => {
    const model = live()
    if ((off as readonly string[]).includes(`mpa`)) delete model.services.mpa
    if ((off as readonly string[]).includes(`spa`)) model.services.spa.scale = 0
    const expected = [
      `candidate-api`,
      ...[`mpa`, `spa`]
        .filter((s) => !(off as readonly string[]).includes(s)).map((s) => `candidate-${s}`),
    ]
    expect(Object.keys(candidateModel(model).services)).toEqual(expected)
    const printed = answers()
    if ((off as readonly string[]).includes(`mpa`)) delete printed.home, delete printed.page
    if ((off as readonly string[]).includes(`spa`)) delete printed.spa, delete printed.config
    const fake = host({ model, printed: JSON.stringify(printed) })
    expect((await start(fake)).error).toBe(``)
    const request = JSON.parse(fake.ran(`exec`)[0].args.at(-1)!)
    expect(Object.keys(request).filter((key) => key !== `api`)).toEqual(
      [`mpa`, `spa`].filter((s) => !(off as readonly string[]).includes(s)),
    )
  })
}

Deno.test(`a missing image is refused before the candidate is touched`, async () => {
  const fake = host({ fails: `image inspect` })
  const result = await start(fake)
  expect(result.error).toContain(`The image app-api is missing; build it first`)
  expect(fake.ran(`down`)).toHaveLength(0)
})

Deno.test(`an absent live network is refused before the candidate is touched`, async () => {
  const fake = host({ fails: `network inspect` })
  expect((await start(fake)).error).toContain(`start the live release first`)
  expect(fake.ran(`down`)).toHaveLength(0)
  expect(fake.ran(`up`)).toHaveLength(0)
})

Deno.test(`a leftover that cannot be removed stops the start before up`, async () => {
  const fake = host({ fails: `down` })
  const { success, error } = await start(fake)
  expect(success).toBe(false)
  expect(error).toContain(`Could not remove the candidate`)
  expect(fake.ran(`up`)).toHaveLength(0)
})

Deno.test(`an unreadable live model is refused without quoting it`, async () => {
  const fake = host({ config: `DB_PASS: hidden` })
  const { success, error } = await start(fake)
  expect(success).toBe(false)
  expect(error).toBe(`Could not read the live model: Compose printed no JSON.`)
  expect(fake.calls).toHaveLength(1)
})

for (
  const [name, change] of [
    [`api service`, (model: Model) => delete model.services.api],
    [`default network`, (model: Model) => delete model.networks.default],
  ] as const
) {
  Deno.test(`a live model without its ${name} is refused before any change`, async () => {
    const model = live()
    change(model)
    const fake = host({ config: JSON.stringify(model) })
    const { success, error } = await start(fake)
    expect(success).toBe(false)
    expect(error).toBe(`The live model has no api service or no default network`)
    expect(fake.calls).toHaveLength(1)
  })
}

Deno.test(`without PROJECT nothing is removed`, async () => {
  const fake = host()
  await expect(stopCandidate({ ENV: `prod` }, fake)).rejects.toThrow(`Set PROJECT`)
  expect(fake.calls).toHaveLength(0)
})

Deno.test(`the command line takes start, start --article <slug> and stop only`, () => {
  expect(readAction([`start`])).toEqual({ action: `start` })
  expect(readAction([`start`, `--article`, `tea`])).toEqual({ action: `start`, article: `tea` })
  expect(readAction([`stop`])).toEqual({ action: `stop` })
  for (
    const args of [
      [],
      [`restart`],
      [`stop`, `--article`, `tea`],
      [`start`, `tea`],
      [`start`, `--article`],
      [`start`, `--article`, ``],
      [`start`, `--article`, `tea`, `more`],
    ]
  ) expect(readAction(args)).toBeUndefined()
})

Deno.test(`a leftover candidate is removed before the new one starts`, async () => {
  const fake = host()
  await start(fake)
  const order = fake.calls.map((call) => call.args.join(` `))
  const down = order.indexOf(`compose -p app-candidate down --remove-orphans`)
  expect(down).toBeGreaterThan(-1)
  expect(down).toBeLessThan(order.findIndex((line) => line.includes(` up `)))
})

for (
  const [name, fake, cause] of [
    [`another image id`, { image: `sha256:old` }, `does not run the intended image app-api`],
    [`an extra network`, { extraNetwork: true }, `candidate-api is on the networks`],
    [`a missing container`, { absent: `candidate-mpa` }, `candidate-mpa has 0 containers, not 1`],
    [`a failed up`, { fails: ` up ` }, `The candidate did not start (exit 1): boom`],
    [`a hung up`, { hangs: `up` }, `did not answer within`],
    [`a failed probe`, { fails: `staged-probe` }, `The probe failed`],
    [`a probe without JSON`, { printed: `oops` }, `The probe printed no JSON`],
  ] as const
) {
  Deno.test(`${name} fails and removes the candidate`, async () => {
    const run = host(fake)
    const result = await start(run)
    expect(result.success).toBe(false)
    expect(result.error).toContain(cause)
    expect(result.error).toContain(`The candidate is removed.`)
    removedAfterUp(run)
  })
}

for (
  const [name, change, cause] of [
    [
      `a website page without the title`,
      (p: Probe) => p.page = ok(`<h1>Error</h1>`),
      `does not show the article's title`,
    ],
    [
      `a website answering 502`,
      (p: Probe) => p.page = { status: 502, body: ESCAPED },
      `the website's /blog/tea answered 502`,
    ],
    [
      `a config missing a key`,
      (p: Probe) => p.config = ok(`{"env":"prod"}`),
      `differs in: site`,
    ],
    [
      `a config with an extra key`,
      (p: Probe) => p.config = ok(`{"env":"prod","site":"a$b","dsn":"x"}`),
      `differs in: dsn`,
    ],
    [
      `a config with the escaped dollar`,
      (p: Probe) => p.config = ok(`{"env":"prod","site":"a$$b"}`),
      `differs in: site`,
    ],
  ] as const
) {
  Deno.test(`${name} is not ready`, async () => {
    const printed = answers()
    change(printed)
    const run = host({ printed: JSON.stringify(printed) })
    expect((await start(run)).error).toContain(cause)
    removedAfterUp(run)
  })
}

Deno.test(`with no published article the website is checked without one`, async () => {
  const printed = answers()
  delete printed.article, delete printed.page
  const result = await start(host({ printed: JSON.stringify(printed) }))
  expect(result.output).toBe(
    `The candidate is ready. No article is published, so none was checked.`,
  )
})

Deno.test(`a requested article that is not published is not ready`, async () => {
  const printed = answers()
  printed.article = { slug: `gone`, status: 404, title: `` }
  const run = host({ printed: JSON.stringify(printed) })
  const result = await start(run, { article: `gone` })
  expect(result.error).toContain(`article gone is not published`)
  expect(JSON.parse(run.ran(`exec`)[0].args.at(-1)!).article).toBe(`gone`)
})

Deno.test(`a failed cleanup reports the first cause and the command to run`, async () => {
  const run = host({ fails: ` up ` })
  let downs = 0
  const ask = run.ask
  run.ask = (engine, args, timeoutMs, input) =>
    args.includes(`down`) && ++downs > 1
      ? Promise.resolve({ code: 1, stdout: ``, stderr: `busy` })
      : ask(engine, args, timeoutMs, input)
  const { error } = await start(run)
  expect(error).toContain(`The candidate did not start`)
  expect(error).toContain(`Run: docker compose -p app-candidate down --remove-orphans`)
})

Deno.test(`stop removes the candidate project only, with no volume flag`, async () => {
  const run = host()
  expect((await stopCandidate(ENV, run)).success).toBe(true)
  expect(run.calls.map((call) => call.args.join(` `))).toEqual([
    `compose -p app-candidate down --remove-orphans`,
  ])
})

Deno.test(`the probe asks for the newest article and reads a moved one as not found`, async () => {
  const asked: string[] = []
  const fetcher = ((url: string) => {
    asked.push(url)
    if (url.endsWith(`/api/blog/posts`)) return Response.json({ posts: [{ slug: `new` }] })
    if (url.endsWith(`/api/blog/posts/new`)) return Response.json({ moved: {} })
    if (url === `http://mpa/`) return Promise.reject(new Error(`refused`))
    return new Response(`body`)
  }) as typeof fetch
  const result = await probe({ api: `http://api`, mpa: `http://mpa` }, fetcher)
  expect(result.article).toEqual({ slug: `new`, status: 404, title: `` })
  expect(result.home?.status).toBe(0)
  expect(asked).toContain(`http://mpa/blog/new`)
})
