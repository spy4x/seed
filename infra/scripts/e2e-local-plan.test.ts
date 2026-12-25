/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import {
  changedSpecs,
  planLines,
  planPasses,
  SMOKE_SPECS,
  websiteSpecRefusal,
} from "./e2e-local-plan.ts"

/** The refusal of a run that names the website specs `named`, rerun with `rerun`. */
const refusal = (named: string, rerun: string): string =>
  `e2e:local never runs the website specs (${named}); run: ${rerun}`

const WEBSITE_RUNS: [name: string, args: string[], message: string][] = [
  [
    `a website spec`,
    [`e2e/mpa/site.mpa.ts`],
    refusal(`e2e/mpa/site.mpa.ts`, `deno task e2e:mpa site.mpa.ts`),
  ],
  [
    `a website spec behind ./`,
    [`./e2e/mpa/site.mpa.ts`],
    refusal(`./e2e/mpa/site.mpa.ts`, `deno task e2e:mpa site.mpa.ts`),
  ],
  [
    `a website spec by its absolute path`,
    [`/work/seed/e2e/mpa/site.mpa.ts`],
    refusal(`/work/seed/e2e/mpa/site.mpa.ts`, `deno task e2e:mpa site.mpa.ts`),
  ],
  [
    `one line of a website spec`,
    [`e2e/mpa/site.mpa.ts:40`],
    refusal(`e2e/mpa/site.mpa.ts:40`, `deno task e2e:mpa site.mpa.ts:40`),
  ],
  [
    `a website spec by its bare name`,
    [`site.mpa.ts`],
    refusal(`site.mpa.ts`, `deno task e2e:mpa site.mpa.ts`),
  ],
  [`the website specs' folder`, [`e2e/mpa`], refusal(`e2e/mpa`, `deno task e2e:mpa`)],
  [`the folder with a slash`, [`e2e/mpa/`], refusal(`e2e/mpa/`, `deno task e2e:mpa`)],
  [
    `a website spec beside another spec`,
    [`e2e/notes.e2e.ts`, `e2e/mpa/site.mpa.ts`],
    refusal(`e2e/mpa/site.mpa.ts`, `deno task e2e:mpa site.mpa.ts`),
  ],
]

for (const [name, args, message] of WEBSITE_RUNS) {
  Deno.test(`a run that names ${name} is refused with the e2e:mpa command`, () => {
    expect(websiteSpecRefusal(args)).toBe(message)
  })
}

const OTHER_RUNS: string[][] = [
  [],
  [`e2e/notes.e2e.ts`],
  [`-g`, `signing another`],
  [`--smoke`],
  [`--config=e2e/mpa/playwright.config.ts`],
  [`--grep=site.mpa.ts`],
]

for (const args of OTHER_RUNS) {
  Deno.test(`a run with the arguments [${args.join(`, `)}] is not refused`, () => {
    expect(websiteSpecRefusal(args)).toBeUndefined()
  })
}

const EXISTING = [
  `e2e/notes.e2e.ts`,
  `e2e/sessions.e2e.ts`,
  `e2e/offline.e2e.ts`,
  `e2e/local-data.e2e.ts`,
]
const isSpecFile = (path: string): boolean => EXISTING.includes(path)

Deno.test("a run that names no spec runs the other specs on the dev server, then the offline specs on the built SPA", () => {
  expect(planPasses([], undefined, isSpecFile)).toEqual([
    { server: `dev`, specs: `other`, args: [] },
    { server: `built`, specs: `offline`, args: [] },
  ])
})

Deno.test("an argument that is not a spec path goes to both passes", () => {
  expect(planPasses([`-g`, `signing another`, `--workers=1`], undefined, isSpecFile)).toEqual([
    { server: `dev`, specs: `other`, args: [`-g`, `signing another`, `--workers=1`] },
    { server: `built`, specs: `offline`, args: [`-g`, `signing another`, `--workers=1`] },
  ])
})

Deno.test("a run that names only offline specs makes one pass, on the built SPA", () => {
  expect(planPasses([`e2e/offline.e2e.ts`, `e2e/local-data.e2e.ts:204`], undefined, isSpecFile))
    .toEqual([
      { server: `built`, specs: `offline`, args: [`offline.e2e.ts`, `local-data.e2e.ts:204`] },
    ])
})

Deno.test("a run that names only other specs makes one pass, on the dev server", () => {
  expect(planPasses([`e2e/notes.e2e.ts:42`, `--headed`], undefined, isSpecFile)).toEqual([
    { server: `dev`, specs: `other`, args: [`notes.e2e.ts:42`, `--headed`] },
  ])
})

Deno.test("a run that names both kinds gives each pass its own specs and every other argument", () => {
  expect(
    planPasses(
      [`e2e/offline.e2e.ts`, `--repeat-each=2`, `e2e/notes.e2e.ts`, `e2e/sessions.e2e.ts:70`],
      undefined,
      isSpecFile,
    ),
  ).toEqual([
    {
      server: `dev`,
      specs: `other`,
      args: [`notes.e2e.ts`, `sessions.e2e.ts:70`, `--repeat-each=2`],
    },
    { server: `built`, specs: `offline`, args: [`offline.e2e.ts`, `--repeat-each=2`] },
  ])
})

Deno.test("E2E_SPA puts every spec asked for on that one server, in the order given", () => {
  expect(planPasses([`e2e/offline.e2e.ts`, `-g`, `x`, `e2e/notes.e2e.ts`], `dev`, isSpecFile))
    .toEqual([{ server: `dev`, specs: `all`, args: [`offline.e2e.ts`, `-g`, `x`, `notes.e2e.ts`] }])
  expect(planPasses([], `built`, isSpecFile)).toEqual([{ server: `built`, specs: `all`, args: [] }])
})

Deno.test("--smoke stands for the specs of the smoke set, on the dev server, with the other arguments", () => {
  const anySpec = (path: string): boolean => path.endsWith(`.e2e.ts`)
  expect(planPasses([`--smoke`, `--repeat-each=2`], undefined, anySpec)).toEqual([
    { server: `dev`, specs: `other`, args: [...SMOKE_SPECS, `--repeat-each=2`] },
  ])
  expect(planPasses([`--smoke`, `e2e/offline.e2e.ts`], undefined, anySpec)).toEqual([
    { server: `dev`, specs: `other`, args: [...SMOKE_SPECS] },
    { server: `built`, specs: `offline`, args: [`offline.e2e.ts`] },
  ])
})

/** Every spec path but `e2e/gone.e2e.ts` is a file, as after a change that deletes that one. */
const presentSpec = (path: string): boolean =>
  path.endsWith(`.e2e.ts`) && !path.endsWith(`gone.e2e.ts`)

const smokePass = (...more: string[]) => ({
  server: `dev`,
  specs: `other`,
  args: [...SMOKE_SPECS, ...more],
})

/** The passes of `--smoke --changed` when CI says `files` changed. */
const changedRun = (files: string[]) =>
  planPasses([`--smoke`, `--changed`], undefined, presentSpec, changedSpecs(JSON.stringify(files)))

Deno.test("--changed adds a changed spec that is not in the smoke set", () => {
  expect(changedRun([`e2e/notes.e2e.ts`, `e2e/tags.e2e.ts`])).toEqual([smokePass(`tags.e2e.ts`)])
})

Deno.test("--changed does not repeat a spec that --smoke or the caller already names", () => {
  expect(changedRun([`e2e/notes.e2e.ts`])).toEqual([smokePass()])
  const named = planPasses(
    [`--changed`, `./e2e/tags.e2e.ts:4`],
    undefined,
    presentSpec,
    [`e2e/tags.e2e.ts`],
  )
  expect(named).toEqual([{ server: `dev`, specs: `other`, args: [`tags.e2e.ts:4`] }])
})

Deno.test("--changed gives a changed offline spec the pass on the built SPA", () => {
  expect(changedRun([`e2e/offline.e2e.ts`])).toEqual([
    smokePass(),
    { server: `built`, specs: `offline`, args: [`offline.e2e.ts`] },
  ])
})

Deno.test("--changed leaves out a spec the change deleted", () => {
  expect(changedRun([`e2e/gone.e2e.ts`])).toEqual([smokePass()])
})

Deno.test("--changed ignores every changed file that is not a spec directly in e2e/", () => {
  expect(changedRun([
    `e2e/mpa/site.mpa.ts`,
    `e2e/spa/headers.e2e.ts`,
    `e2e/fixtures/app.ts`,
    `apps/spa/e2e/x.e2e.ts`,
    `e2e/notes.e2e.ts.md`,
    `README.md`,
  ])).toEqual([smokePass()])
})

for (const name of [`two words`, `-g`, `;id`, `a$(id)`, `line\nbreak`]) {
  Deno.test(`--changed refuses a changed spec named ${JSON.stringify(name)}`, () => {
    expect(() => changedRun([`e2e/${name}.e2e.ts`])).toThrow(`rename it`)
  })
}

Deno.test("an unset list of changed files adds no spec and says so; an empty one says nothing", () => {
  const warnings: string[] = []
  for (const list of [undefined, ``, `[]`]) {
    expect(changedSpecs(list, (line) => warnings.push(line))).toEqual([])
  }
  expect(warnings).toEqual([
    `CI_PIPELINE_FILES is not set (no CI run, or too many files changed): --changed adds no spec`,
  ])
})

Deno.test("a malformed list of changed files fails instead of adding no spec", () => {
  for (const list of [`e2e/a.e2e.ts`, `{}`, `[1]`, `[`]) {
    expect(() => changedSpecs(list)).toThrow(`CI_PIPELINE_FILES`)
  }
})

Deno.test("--changed with no spec to run is refused instead of running the whole suite", () => {
  for (const forced of [undefined, `built`] as const) {
    expect(() => planPasses([`--changed`, `--repeat-each=2`], forced, presentSpec, []))
      .toThrow(`--changed found no changed spec`)
  }
})

Deno.test("a path that names no existing spec file is passed on as it is, to both passes", () => {
  expect(planPasses([`e2e/missing.e2e.ts`], undefined, isSpecFile)).toEqual([
    { server: `dev`, specs: `other`, args: [`e2e/missing.e2e.ts`] },
    { server: `built`, specs: `offline`, args: [`e2e/missing.e2e.ts`] },
  ])
})

Deno.test("an existing file that is no spec is passed on as it is and starts no pass of its own", () => {
  const exists = (path: string): boolean => path === `e2e/fixtures/app.ts` || isSpecFile(path)
  expect(planPasses([`e2e/fixtures/app.ts`, `e2e/offline.e2e.ts`], undefined, exists)).toEqual([
    { server: `built`, specs: `offline`, args: [`offline.e2e.ts`, `e2e/fixtures/app.ts`] },
  ])
})

Deno.test("the plan is printed as one pass line followed by one line for each argument", () => {
  expect(planLines(planPasses([`-g`, `two words`], undefined, isSpecFile))).toEqual([
    `pass dev other`,
    `arg -g`,
    `arg two words`,
    `pass built offline`,
    `arg -g`,
    `arg two words`,
  ])
})
