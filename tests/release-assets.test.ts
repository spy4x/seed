/// <reference lib="deno.ns" />
/**
 * Runs the scripts of `.github/workflows/release.yml` against a fake `gh` that records its calls
 * and a fake `sleep` that moves bash's clock, and holds the workflow to its two permissions and to
 * running no code but its own.
 */
import { expect } from "@std/expect"
import { parse } from "@std/yaml"

const PATH = `.github/workflows/release.yml`
const COMPOSE = `infra/compose/compose.images.yml`
const ENV = `infra/envs/images.env.example`
const PIPELINE = `.woodpecker/release.yml`

interface Job {
  permissions: Record<string, string>
  env: Record<string, string>
  "timeout-minutes": number
  steps: { name: string; run: string }[]
}

const source = await Deno.readTextFile(PATH)
const workflow = parse(source) as {
  on: unknown
  permissions: unknown
  concurrency: Record<string, unknown>
  jobs: Record<string, Job>
}
const { release } = workflow.jobs
const [wait, render, publish] = release.steps.map(({ run }) => run)

/** Run one step's script in `cwd`, with `gh` as the body of the fake `gh`. */
async function run(script: string, gh: string, env: Record<string, string> = {}, cwd?: string) {
  const fakes = `
    exec 3>&2
    gh() { echo "gh $*" >&3; ${gh}
    }
    sleep() { echo "sleep $1" >&3; SECONDS=$((SECONDS + $1)); }
  `
  const { success, stdout, stderr } = await new Deno.Command(`bash`, {
    args: [`-ec`, fakes + script],
    cwd,
    clearEnv: true,
    env: { REPO: `example/app`, SHA: `abc123`, TAG: `v1.2.3`, PUSHED_AT, ...env },
  }).output()
  const calls = new TextDecoder().decode(stderr).split(`\n`)
    .filter((line) => /^(gh|sleep) /.test(line))
  return { success, output: new TextDecoder().decode(stdout), calls }
}

const PUSH = Date.parse(`2026-01-02T03:04:05Z`)
const PUSHED_AT = `${PUSH / 1000}`
const at = (seconds: number) => new Date(PUSH + seconds * 1000).toISOString().replace(`.000`, ``)
const status = (name: string, state: string, seconds = 60) => ({
  context: `ci/woodpecker/tag/${name}`,
  state,
  created_at: at(seconds),
})

/** Run the wait. Each poll gets the next answer, and the last one repeats. */
async function poll(answers: (object[] | string)[], env?: Record<string, string>) {
  const bodies = answers.map((answer) => typeof answer === `string` ? answer : printed(answer))
  // Each poll is a subshell, so the turn comes from the clock the fake sleep moves.
  const cases = bodies.map((body, turn) => `${turn === bodies.length - 1 ? `*` : turn}) ${body} ;;`)
  const { calls, ...result } = await run(
    wait,
    `case $((SECONDS / 60)) in ${cases.join(`\n`)} esac`,
    env,
  )
  const polls = calls.filter((call) => call.startsWith(`gh `))
  for (const call of polls) {
    expect(call).toBe(
      `gh api repos/example/app/commits/abc123/statuses?per_page=100 ` +
        `--jq .[] | "\\(.created_at) \\(.state) \\(.context)"`,
    )
  }
  return { ...result, polls: polls.length }
}

/** The command that prints what the wait's `--jq` filter makes of a list of statuses. */
function printed(statuses: object[]) {
  const lines = (statuses as ReturnType<typeof status>[])
    .map(({ created_at, state, context }) => `${created_at} ${state} ${context}\n`)
  return `printf %s '${lines.join(``)}'`
}

const DONE = [status(`release`, `success`, 90), status(`release`, `pending`)]

Deno.test(`the wait ends at the first poll that finds the images published`, async () => {
  expect(await poll([DONE])).toEqual({ success: true, output: ``, polls: 1 })
})

Deno.test(`the wait goes on without a status, while CI passes and while the release is pending`, async () => {
  const answers = [
    [],
    [status(`release`, `pending`), status(`ci`, `success`), status(`ci-browser`, `success`)],
    DONE,
  ]
  expect(await poll(answers)).toEqual({ success: true, output: ``, polls: 3 })
})

for (const name of [`ci`, `ci-browser`, `release`]) {
  for (const state of [`failure`, `error`]) {
    Deno.test(`the wait stops at once when Woodpecker reports ${state} for ${name}`, async () => {
      const { success, output, polls } = await poll([[
        status(name, state),
        status(name, `pending`),
      ]])
      expect({ success, polls }).toEqual({ success: false, polls: 1 })
      expect(output).toContain(`::error::Woodpecker's tag workflow ${name} failed.`)
    })
  }
}

Deno.test(`the wait ignores the failure of a workflow the release does not need`, async () => {
  const other = { ...status(`ci`, `failure`), context: `ci/woodpecker/push/ci` }
  const spaced = { ...status(`ci`, `failure`), context: `ci/woodpecker/tag/ci of another tool` }
  expect((await poll([[other, spaced, status(`ci-image`, `error`), ...DONE]])).success).toBe(true)
})

Deno.test(`a failure of ci wins over a published release, in either list order`, async () => {
  const both = [status(`ci`, `failure`), status(`release`, `success`)]
  for (const answer of [both, both.toReversed()]) {
    const { success, output, polls } = await poll([answer])
    expect({ success, polls }).toEqual({ success: false, polls: 1 })
    expect(output).toContain(`::error::Woodpecker's tag workflow ci failed.`)
  }
})

for (const [form, pushedAt] of [[`a Unix number`, PUSHED_AT], [`an ISO string`, at(0)]]) {
  Deno.test(`a status of an earlier tag on the commit is ignored when the push time is ${form}`, async () => {
    const stale = [status(`release`, `success`, -1), status(`ci`, `failure`, -1)]
    // One created in the second of the push itself belongs to this tag.
    const answers = [stale, [status(`release`, `success`, 0), ...stale]]
    expect(await poll(answers, { PUSHED_AT: pushedAt }))
      .toEqual({ success: true, output: ``, polls: 2 })
  })
}

for (const pushedAt of [``, `yesterday`, `${PUSH}`, `2026-01-02`]) {
  Deno.test(`the wait refuses the push time '${pushedAt}' before it reads a status`, async () => {
    const { success, output, polls } = await poll([DONE], { PUSHED_AT: pushedAt })
    expect({ success, polls }).toEqual({ success: false, polls: 0 })
    expect(output).toContain(`::error::Cannot read the time of the tag's push: '${pushedAt}'.`)
  })
}

Deno.test(`the wait goes on when a failed workflow was restarted`, async () => {
  const restarted = [status(`ci`, `pending`, 120), status(`ci`, `failure`, 90)]
  const passed = [status(`release`, `success`, 300), status(`ci`, `success`, 200), ...restarted]
  expect(await poll([restarted, passed])).toEqual({ success: true, output: ``, polls: 2 })
})

Deno.test(`the wait fails after three hours of polls a minute apart, before the job's own limit`, async () => {
  const { success, output, polls } = await poll([[status(`release`, `pending`)]])
  expect({ success, polls }).toEqual({ success: false, polls: 181 })
  expect(output).toContain(`::error::Woodpecker did not publish the images within three hours.`)
  expect(release[`timeout-minutes`]).toBeGreaterThan(180)
})

Deno.test(`an API read that fails or returns no list is tried again at the next poll`, async () => {
  // gh exits 1 when its filter does not fit the answer, such as an object in place of the list.
  const failed = `${printed(DONE)}; return 1`
  const answers = [failed, `echo '{"message":"Server Error"}'; return 1`, `echo '<html>'`, DONE]
  expect(await poll(answers)).toEqual({ success: true, output: ``, polls: 4 })
})

/** Run `test` in a disposable directory. */
async function inTemp(test: (cwd: string) => Promise<void>) {
  const cwd = await Deno.makeTempDir()
  try {
    await test(cwd)
  } finally {
    await Deno.remove(cwd, { recursive: true })
  }
}

const RAW = `gh api -H Accept: application/vnd.github.raw+json repos/example/app/contents/`

/** Run the rendering in `cwd` on the repository's own files, or on `files` in their place. */
async function fill(cwd: string, tag: string, files: Record<string, string> = {}) {
  const root = Deno.cwd()
  const cases = [PIPELINE, COMPOSE, ENV].map((path) => {
    const body = path in files ? `printf %s '${files[path]}'` : `cat '${root}/${path}'`
    return `*/contents/${path}\\?ref=abc123) ${body} ;;`
  })
  const gh = `case "$4" in ${cases.join(`\n`)} *) return 1 ;; esac`
  return await run(render, gh, { TAG: tag }, cwd)
}

Deno.test(`the downloads come from the tagged commit and name its images and tag`, () =>
  inTemp(async (cwd) => {
    const { success, calls } = await fill(cwd, `v0.0.0-rc.1`, {
      [PIPELINE]:
        `# IMAGE_PREFIX: comment\nvariables:\n  - &env\n    IMAGE_PREFIX: example/product\n`,
    })
    expect(success).toBe(true)
    expect(calls).toEqual(
      [PIPELINE, COMPOSE, ENV].map((path) => `${RAW}${path}?ref=abc123`),
    )
    expect(await Deno.readTextFile(`${cwd}/release-assets/compose.images.yml`)).toBe(
      (await Deno.readTextFile(COMPOSE))
        .replaceAll(`\${IMAGE_PREFIX:?Set IMAGE_PREFIX}`, `example/product`)
        .replaceAll(`\${TAG:?Set TAG}`, `v0.0.0-rc.1`),
    )
    expect(await Deno.readTextFile(`${cwd}/release-assets/images.env.example`)).toBe(
      (await Deno.readTextFile(ENV)).replace(`example/app`, `example/product`)
        .replace(`v1.0.0`, `v0.0.0-rc.1`),
    )
  }))

Deno.test(`the downloads take the image name from this repository's own release pipeline`, () =>
  inTemp(async (cwd) => {
    expect((await fill(cwd, `v1.2.3`)).success).toBe(true)
    const { variables } = parse(await Deno.readTextFile(PIPELINE)) as {
      variables: { IMAGE_PREFIX?: string }[]
    }
    const prefix = variables.find((entry) => entry.IMAGE_PREFIX)?.IMAGE_PREFIX
    expect(await Deno.readTextFile(`${cwd}/release-assets/images.env.example`))
      .toContain(`\nIMAGE_PREFIX=${prefix}\nTAG=v1.2.3\n`)
  }))

const LINE = `    IMAGE_PREFIX: example/product\n`
for (
  const [what, text] of [
    [`no IMAGE_PREFIX line`, `steps:\n`],
    [`two IMAGE_PREFIX lines`, LINE + LINE],
    [`an empty IMAGE_PREFIX`, `    IMAGE_PREFIX:\n`],
    [`an IMAGE_PREFIX sed would misread`, `    IMAGE_PREFIX: a|b\n`],
  ]
) {
  Deno.test(`a release pipeline with ${what} stops before writing downloads`, () =>
    inTemp(async (cwd) => {
      const { success, output } = await fill(cwd, `v1.2.3`, { [PIPELINE]: text })
      expect(success).toBe(false)
      expect(output).toContain(`::error::${PIPELINE} needs exactly one line`)
      expect(Array.from(Deno.readDirSync(cwd))).toEqual([])
    }))
}

for (const tag of [`v1/bad`, `v1|bad`, ``]) {
  Deno.test(`the malformed tag '${tag}' stops before writing downloads`, () =>
    inTemp(async (cwd) => {
      const { success, output } = await fill(cwd, tag)
      expect(success).toBe(false)
      expect(output).toContain(`::error::The tag '${tag}' may hold only`)
      expect(Array.from(Deno.readDirSync(cwd))).toEqual([])
    }))
}

for (const path of [COMPOSE, ENV]) {
  Deno.test(`an empty ${path} stops the release`, () =>
    inTemp(async (cwd) => {
      const { success, output } = await fill(cwd, `v1.2.3`, { [path]: `` })
      expect(success).toBe(false)
      expect(output).toContain(`::error::release-assets/${path.split(`/`).at(-1)} is empty.`)
    }))
}

Deno.test(`a file GitHub does not return stops the release`, () =>
  inTemp(async (cwd) => {
    const gh = `case "$4" in */${COMPOSE}*) echo partial; return 1 ;; esac; echo 'IMAGE_PREFIX: a'`
    const { success, calls } = await run(render, gh, {}, cwd)
    expect({ success, calls: calls.length }).toEqual({ success: false, calls: 2 })
  }))

for (const [tag, flags] of [[`v1.2.3`, ``], [`v0.0.0-rc.1`, ` --prerelease --latest=false`]]) {
  const view = `gh release view ${tag} --repo example/app`
  const create = `gh release create ${tag} --repo example/app --verify-tag --draft --notes ${tag}`
  const upload =
    `gh release upload ${tag} --repo example/app --clobber release-assets/compose.images.yml release-assets/images.env.example`
  const edit = `gh release edit ${tag} --repo example/app --draft=false${flags}`

  Deno.test(`release ${tag} stays a draft until both files are uploaded`, async () => {
    const { success, calls } = await run(publish, `[ "$2" != view ]`, { TAG: tag })
    expect({ success, calls }).toEqual({ success: true, calls: [view, create, upload, edit] })
  })

  Deno.test(`a re-run of ${tag} replaces the files of the release already there`, async () => {
    const { success, calls } = await run(publish, `true`, { TAG: tag })
    expect({ success, calls }).toEqual({ success: true, calls: [view, upload, edit] })
  })

  Deno.test(`a failed upload leaves ${tag} unpublished`, async () => {
    const { success, calls } = await run(publish, `[ "$2" != upload ]`, { TAG: tag })
    expect({ success, calls }).toEqual({ success: false, calls: [view, upload] })
  })
}

Deno.test(`the release job writes only releases and runs no code but its own scripts`, () => {
  expect(workflow.on, `${PATH}: run on version tags only`).toEqual({
    push: { tags: [`v[0-9]*`] },
  })
  expect(workflow.permissions, `${PATH}: grant nothing outside the job`).toEqual({})
  expect(Object.keys(workflow.jobs), `${PATH}: keep one job`).toEqual([`release`])
  expect(release.permissions, `${PATH}: grant the job only these two permissions`).toEqual({
    contents: `write`,
    statuses: `read`,
  })
  expect(workflow.concurrency, `${PATH}: never cancel a tag's running release`).toEqual({
    group: `release-\${{ github.ref }}`,
    "cancel-in-progress": false,
  })
  expect(source, `${PATH}: use the job's own token, never a stored secret`).not.toMatch(/secrets\b/)
  expect(release.env.GH_TOKEN).toBe(`\${{ github.token }}`)
  for (const step of release.steps) {
    expect(Object.keys(step), `${PATH}: only run scripts, never an action`).toEqual([`name`, `run`])
    expect(step.run, `${PATH}: pass expressions through env, never inline`).not.toContain(`\${{`)
  }
})

Deno.test(`the images are published without a GitHub token`, async () => {
  expect(await Deno.readTextFile(PIPELINE), `${PIPELINE}: ${PATH} makes the GitHub release`)
    .not.toMatch(/github_release_token|GH_TOKEN/)
})

Deno.test(`the release pipeline fails when any image is not published`, async () => {
  const { steps } = parse(await Deno.readTextFile(PIPELINE)) as { steps: Record<string, object> }
  const pushes = Object.entries(steps).filter(([name]) => name.startsWith(`publish-`))
  expect(pushes).toHaveLength(10)
  for (const [name, step] of pushes) {
    const fix =
      `${PIPELINE}: never skip ${name} or ignore its failure, the GitHub release trusts it`
    expect(step, fix).not.toHaveProperty(`when`)
    expect(step, fix).not.toHaveProperty(`failure`)
  }
})
