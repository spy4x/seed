/// <reference lib="deno.ns" />
/**
 * Holds what the nightly run does beside `ci.yml` and `ci-browser.yml`: `e2e-shards.yml` runs the
 * whole browser suite in four parts after `ci-browser`, `e2e-full.yml` reports the four as one
 * status, `e2e-switched.yml` runs the specs that need a switch, and
 * `nightly-notice.yml` sends one notice when a step failed and none when all passed. The notice's
 * script is taken from the workflow file and run against a server that stands for both Woodpecker
 * and ntfy.
 */
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { list, runsFor, type Step } from "./woodpecker-when.ts"

interface Workflow extends Step {
  steps: Record<string, Omit<Step, `environment`> & { environment?: Record<string, unknown> }>
  services?: Record<string, unknown>
  labels: Record<string, string>
  skip_clone?: boolean
  matrix?: Record<string, string[]>
}

const DIR = fromFileUrl(new URL(`../.woodpecker/`, import.meta.url))
const read = (name: string) => Deno.readTextFile(`${DIR}${name}.yml`)
const workflow = async (name: string) => parse(await read(name)) as Workflow

/** The workflows selected by a named cron on a branch. */
async function scheduled(schedule: string, branch = `main`): Promise<string[]> {
  const names: string[] = []
  for await (const { name: file } of Deno.readDir(DIR)) {
    if (!file.endsWith(`.yml`)) continue
    const name = file.slice(0, -`.yml`.length)
    const conditions = list((await workflow(name)).when)
    const starts = !conditions.length ||
      conditions.some((when) =>
        (!when.cron || when.cron === schedule) && runsFor({ when }, `cron`, branch)
      )
    if (starts) names.push(name)
  }
  return names.sort()
}

/** A `when` that holds after a failed workflow too. */
const STATUS = [`success`, `failure`]

Deno.test(`e2e-shards starts after ci-browser alone, whether that succeeded or failed`, async () => {
  const { when, depends_on, steps } = await workflow(`e2e-shards`)
  expect(list(depends_on)).toEqual([`ci-browser`])
  const conditions = list(when) as { status?: string[] }[]
  expect(conditions.map(({ status }) => status)).toEqual([STATUS, STATUS])
  expect(steps[`e2e-full`].when).toBeUndefined()
})

Deno.test(`each of the four parts of the suite runs once against the built SPA, and its deadline and setup fit in a workflow's 90 minutes`, async () => {
  const { matrix, steps } = await workflow(`e2e-shards`)
  const { commands, environment } = steps[`e2e-full`]
  const shards = matrix?.SHARD ?? []
  expect(shards).toEqual([`1`, `2`, `3`, `4`])
  expect(
    list(commands).at(-1),
    `In .woodpecker/e2e-shards.yml, divide --shard by the number of values in matrix.SHARD, or specs run in no part.`,
  ).toContain(` --shard=\${SHARD}/${shards.length} `)
  // Without it the run needs a second pass, which has a deadline of its own.
  expect(environment?.E2E_BUILT).toBe(`nginx`)
  const setupAndShutdown = 600
  expect(
    Number(environment?.E2E_LOCAL_TIMEOUT) + setupAndShutdown,
    `In .woodpecker/e2e-shards.yml, lower E2E_LOCAL_TIMEOUT so the step ends within 90 minutes.`,
  ).toBeLessThanOrEqual(5400)
})

Deno.test(`e2e-full keeps the one status the products' sync reads, green only after all four parts`, async () => {
  const { when, depends_on, matrix } = await workflow(`e2e-full`)
  expect(list(depends_on)).toEqual([`e2e-shards`])
  // More than one row would add a number to the status's name.
  expect(matrix).toBeUndefined()
  expect(
    list(when).some((condition) => `status` in condition),
    `Without a status, Woodpecker skips e2e-full when a part failed: leave it out of .woodpecker/e2e-full.yml.`,
  ).toBe(false)
})

const suite = [`ci`, `ci-browser`, `e2e-full`, `e2e-shards`, `e2e-switched`]

Deno.test(`hourly runs the full suite on main alone and nightly adds the notice`, async () => {
  expect(await scheduled(`hourly`), `In .woodpecker, run only the suite for hourly on main.`)
    .toEqual(suite)
  expect(await scheduled(`hourly`, `feature`), `Restrict hourly to main in .woodpecker.`).toEqual(
    [],
  )
  expect(await scheduled(`nightly`), `Restore the suite and notice for nightly in .woodpecker.`)
    .toEqual([...suite, `nightly-notice`])
})

Deno.test(`image-scan runs alone and other cron names start no test workflows`, async () => {
  expect(await scheduled(`image-scan`), `Limit image-scan to .woodpecker/image-scan.yml.`).toEqual([
    `image-scan`,
  ])
  for (const schedule of [`nightly-deploy`, `other`, ``]) {
    expect(await scheduled(schedule), `Exclude "${schedule}" from the test crons in .woodpecker.`)
      .toEqual([])
  }
})

Deno.test(`each suite workflow names only nightly and hourly on main`, async () => {
  for (const name of suite) {
    const { when, steps } = await workflow(name)
    const schedules = list(when).filter(({ event }) =>
      name === `e2e-switched` || !list(event).length || list(event).includes(`cron`)
    )
    const after = name === `e2e-shards` ? { status: STATUS } : {}
    expect(
      schedules,
      `In .woodpecker/${name}.yml, restrict only hourly to main and name both crons.`,
    )
      .toEqual([{ event: `cron`, cron: `nightly`, ...after }, {
        event: `cron`,
        cron: `hourly`,
        branch: `main`,
        ...after,
      }])
    for (const [step, config] of Object.entries(steps)) {
      const builds = name === `ci` && /^(image-.*|android)$/.test(step)
      expect(
        list(config.when).some(({ cron }) => cron !== undefined),
        `In .woodpecker/${name}.yml, let both schedules run the same steps at ${step}, but for the images and android.`,
      ).toBe(builds && !/^image-(backup|db)$/.test(step))
    }
  }
})

Deno.test(`the switched specs and notice skip pull requests, edits, pushes and tags`, async () => {
  for (const name of [`e2e-switched`, `nightly-notice`]) {
    const { when } = await workflow(name)
    for (const event of [`pull_request`, `pull_request_metadata`, `push`, `tag`]) {
      expect({ name, event, runs: runsFor({ when }, event, `main`) })
        .toEqual({ name, event, runs: false })
    }
  }
})

Deno.test(`the switched specs run nightly as e2e-shards does, on copies of ci.yml's services`, async () => {
  const { steps, services } = await workflow(`e2e-switched`)
  const full = await workflow(`e2e-shards`)
  const step = full.steps[`e2e-full`]
  const { E2E_LOCAL_TIMEOUT: _deadline, ...environment } = step.environment!
  expect(Object.keys(steps)).toEqual([`e2e-switched`])
  expect(steps[`e2e-switched`]).toEqual({
    image: step.image,
    environment,
    commands: [...step.commands!.slice(0, -1), `deno task e2e:switched`],
  })
  const { registry: _registry, ...copies } = (await workflow(`ci`)).services!
  expect(services, `Copy the services of ci.yml into e2e-switched.yml.`).toEqual(copies)
  expect(full.services, `Copy the services of ci.yml into e2e-shards.yml.`).toEqual(copies)
})

Deno.test(`the notice waits for every other nightly workflow and runs after a red or a green one`, async () => {
  const { when, depends_on } = await workflow(`nightly-notice`)
  const others = (await scheduled(`nightly`)).filter((name) => name !== `nightly-notice`)
  expect(list(depends_on), `Name every nightly workflow in nightly-notice.yml's depends_on.`)
    .toEqual(others)
  // With `failure` alone, Woodpecker skips it as soon as one of these workflows succeeded.
  expect(when).toEqual([{
    event: `cron`,
    cron: `nightly`,
    status: [`success`, `failure`],
    evaluate: `CI_REPO == "spy4x/seed"`,
  }])
})

Deno.test(`of the nightly workflows only the notice holds secrets, with no checkout and no shared agent`, async () => {
  const withSecrets: string[] = []
  for (const name of await scheduled(`nightly`)) {
    if ((await read(name)).includes(`from_secret`)) withSecrets.push(name)
  }
  expect(withSecrets).toEqual([`nightly-notice`])
  const { skip_clone, labels } = await workflow(`nightly-notice`)
  expect(skip_clone).toBe(true)
  expect(Object.keys(labels)).toEqual([`lane`])
})

const TOPIC = `fake-topic`
const TOKEN = `fake-token`

/** What Woodpecker answers for one workflow of a pipeline. */
const ran = (name: string, state: string, children: [name: string, state: string][] | null) => ({
  name,
  state,
  children: children?.map(([child, state]) => ({
    name: child,
    state,
    type: child === `postgres` ? `service` : child === `clone` ? `clone` : `commands`,
  })),
})
const OWN = ran(`nightly-notice`, `running`, [[`nightly-notice`, `running`]])
const GREEN = [
  ran(`ci`, `success`, [[`clone`, `success`], [`check`, `success`]]),
  ran(`ci-browser`, `success`, [[`postgres`, `success`], [`browser`, `success`]]),
  ran(`e2e-full`, `success`, [[`postgres`, `success`], [`e2e-full`, `success`]]),
  ran(`e2e-switched`, `success`, [[`e2e-switched`, `success`]]),
]

/**
 * Runs the notice's step. `api` answers for Woodpecker, `ntfy` is the status of each POST, or 0 for
 * a server it cannot connect to.
 */
async function notice(api: () => Response, ntfy = 200) {
  const posts: { path: string; auth: string | null; title: string | null; body: string }[] = []
  let reads = 0
  const server = Deno.serve(
    { hostname: `127.0.0.1`, port: 0, onListen: () => {} },
    async (request) => {
      const { pathname } = new URL(request.url)
      if (pathname === `/api/repos/15/pipelines/77`) {
        reads++
        return api()
      }
      posts.push({
        path: `${request.method} ${pathname}`,
        auth: request.headers.get(`authorization`),
        title: request.headers.get(`title`),
        body: await request.text(),
      })
      return new Response(null, { status: ntfy, headers: ntfy === 302 ? { location: `/ok` } : {} })
    },
  )
  try {
    const base = `http://127.0.0.1:${server.addr.port}`
    const { commands } = (await workflow(`nightly-notice`)).steps[`nightly-notice`]
    const script = list(commands).join(`\n`)
    // Woodpecker would fill in a `${` with one dollar sign before the shell reads the script.
    expect(script.match(/(?<!\$)\$\{.*/g)).toBeNull()
    const { code, stdout, stderr } = await new Deno.Command(`sh`, {
      args: [`-e`, `-c`, script.replaceAll(`$$`, `$`)],
      env: {
        CI_SYSTEM_URL: base,
        CI_REPO: `spy4x/seed`,
        CI_REPO_ID: `15`,
        CI_PIPELINE_NUMBER: `77`,
        CI_PIPELINE_URL: `https://ci.example.com/repos/15/pipeline/77`,
        CI_WORKFLOW_NAME: `nightly-notice`,
        CI_COMMIT_SHA: `0123456789abcdef`,
        // The server speaks no TLS, so an https request fails with an error that holds its address.
        NTFY_URL: ntfy === 0 ? base.replace(`http:`, `https:`) : base,
        NTFY_TOPIC: TOPIC,
        NTFY_TOKEN: TOKEN,
      },
    }).output()
    const output = new TextDecoder().decode(stdout) + new TextDecoder().decode(stderr)
    expect(output).not.toContain(TOPIC)
    expect(output).not.toContain(TOKEN)
    return { code, posts, reads }
  } finally {
    await server.shutdown()
  }
}

const post = (title: string) => ({
  path: `POST /${TOPIC}`,
  auth: `Bearer ${TOKEN}`,
  title,
  body: `Commit 0123456\nhttps://ci.example.com/repos/15/pipeline/77`,
})

const NIGHTS: [night: string, workflows: unknown[], title?: string][] = [
  [`every workflow is green`, GREEN],
  [
    `a step failed, and the one after it was skipped`,
    [
      GREEN[0],
      ran(`ci-browser`, `failure`, [[`lighthouse`, `failure`], [`later`, `skipped`]]),
      GREEN[2],
      GREEN[3],
    ],
    `Seed nightly failed: lighthouse`,
  ],
  [
    `three workflows are red`,
    [
      ran(`ci`, `failure`, [[`check`, `success`], [`runtimes`, `error`]]),
      ran(`ci-browser`, `failure`, [[`lighthouse`, `failure`]]),
      ran(`e2e-full`, `killed`, [[`postgres`, `success`], [`e2e-full`, `killed`]]),
      GREEN[3],
    ],
    `Seed nightly failed: runtimes, lighthouse, e2e-full`,
  ],
  [
    `two parts of the browser suite failed, so its status was skipped`,
    [
      ...GREEN.slice(0, 2),
      ran(`e2e-shards`, `failure`, [[`e2e-full`, `failure`]]),
      ran(`e2e-shards`, `success`, [[`e2e-full`, `success`]]),
      ran(`e2e-shards`, `killed`, [[`e2e-full`, `killed`]]),
      ran(`e2e-full`, `skipped`, [[`e2e-full`, `skipped`]]),
    ],
    `Seed nightly failed: e2e-full`,
  ],
  [
    `one workflow failed in its clone and one has no step`,
    [
      ran(`ci`, `failure`, [[`clone`, `failure`], [`check`, `skipped`]]),
      GREEN[1],
      ran(`e2e-switched`, `error`, null),
    ],
    `Seed nightly failed: ci, e2e-switched`,
  ],
  [
    `a service was killed beside a failed step`,
    [GREEN[0], ran(`ci-browser`, `failure`, [[`postgres`, `killed`], [`browser`, `failure`]])],
    `Seed nightly failed: browser`,
  ],
  [
    `a service was killed in a green workflow`,
    [ran(`ci`, `success`, [[`postgres`, `killed`], [`check`, `success`]])],
  ],
  [
    `a step's name holds a character no header takes`,
    [ran(`ci`, `failure`, [[`tëst\n→`, `failure`]])],
    `Seed nightly failed: t?st??`,
  ],
]

for (const [night, workflows, title] of NIGHTS) {
  const sent = title ? [post(title)] : []
  Deno.test(`the notice is sent ${sent.length} times when ${night}`, async () => {
    expect(await notice(() => Response.json({ workflows: [OWN, ...workflows] })))
      .toEqual({ code: 0, posts: sent, reads: 1 })
  })
}

for (
  const [answer, api] of [
    [`a 500`, () => new Response(`down`, { status: 500 })],
    [`no JSON`, () => new Response(`<html>`)],
    [`JSON without workflows`, () => Response.json({})],
  ] as [string, () => Response][]
) {
  Deno.test(`one notice says the result could not be read when Woodpecker answers ${answer} three times`, async () => {
    expect(await notice(api))
      .toEqual({ code: 0, posts: [post(`Seed nightly: the result could not be read`)], reads: 3 })
  })
}

const red = [ran(`ci`, `failure`, [[`check`, `failure`]])]

Deno.test(`the notice's step fails and prints no secret when ntfy cannot be reached`, async () => {
  expect(await notice(() => Response.json({ workflows: red }), 0))
    .toEqual({ code: 1, posts: [], reads: 1 })
})

for (const status of [500, 302]) {
  Deno.test(`the notice's step fails after three attempts when ntfy answers ${status}`, async () => {
    const { code, posts } = await notice(() => Response.json({ workflows: red }), status)
    expect({ code, posts })
      .toEqual({ code: 1, posts: Array(3).fill(post(`Seed nightly failed: check`)) })
  })
}

Deno.test(`seed-hourly.sh lists the exact steps each suite workflow runs on hourly`, async () => {
  const path = fromFileUrl(new URL(`../infra/scripts/seed-hourly.sh`, import.meta.url))
  const script = await Deno.readTextFile(path)
  const match = script.match(/def steps:\s*(\{[\s\S]*?\});/)
  expect(match, `In infra/scripts/seed-hourly.sh, keep def steps: as valid JSON.`).not.toBeNull()
  const actual = JSON.parse(match![1]) as Record<string, string[]>
  const expected: Record<string, string[]> = {}
  for (const name of suite) {
    const { skip_clone, services = {}, steps } = await workflow(name)
    expected[name] = [
      ...(skip_clone ? [] : [`clone`]),
      ...Object.entries(services)
        .filter(([, service]) => runsFor(service as Step, `cron:hourly`, `main`))
        .map(([service]) => service),
      ...Object.entries(steps)
        .filter(([, step]) => runsFor(step as Step, `cron:hourly`, `main`))
        .map(([step]) => step),
    ].sort()
  }
  const actualSorted = Object.fromEntries(
    Object.keys(actual).sort().map((name) => [name, [...actual[name]].sort()]),
  )
  const expectedSorted = Object.fromEntries(
    Object.keys(expected).sort().map((name) => [name, expected[name]]),
  )
  expect(
    actualSorted,
    `seed-hourly.sh checks the exact hourly step names for every suite workflow. Update def steps: in infra/scripts/seed-hourly.sh to match .woodpecker/*.yml.`,
  ).toEqual(expectedSorted)
})
