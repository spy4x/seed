/// <reference lib="deno.ns" />
/// <reference lib="deno.unstable" />
/**
 * No code of `apps/api`, `apps/worker` or `libs/server` uses `console`: a server line comes from a
 * logger, so it is JSON and carries the request id that finds it
 * (docs/find-a-failing-request.md). Lint's `no-console` cannot name the logger to use instead.
 *
 * Sources are parsed (`Deno.lint.runPlugin`), so comments and strings are not read. Any reference
 * counts, such as `console.log` passed as a value; a local variable named `console` counts too.
 * Tests are exempt. A file on {@link EXCEPTIONS} that no longer uses `console` fails the test.
 */

import { expect } from "@std/expect"
import { walk } from "@std/fs/walk"
import { fromFileUrl, join, relative } from "@std/path"
import { SKIPPED_PATHS } from "../infra/scripts/skipped-paths.ts"

const ROOT = fromFileUrl(new URL("../", import.meta.url))

/** Each checked folder, with one file of it that the walk must find. */
const FOLDERS = [
  { folder: `apps/api`, known: `apps/api/index.ts` },
  { folder: `apps/worker`, known: `apps/worker/+main.ts` },
  { folder: `libs/server`, known: `libs/server/jobs/wiring.ts` },
]

/** Command-line entry points: they print to the person who ran the command, not to the log. */
const EXCEPTIONS = [
  `apps/worker/operator-create.ts`,
  `apps/worker/subscribers-send.ts`,
  `apps/worker/user-role.ts`,
  `libs/server/signals/notify-cli.ts`,
  `libs/server/signals/signals-cli.ts`,
]

/** Nodes whose `key` or `id` only names a member, so `console` there refers to nothing. */
const NAMING = new Set([
  `Property`,
  `PropertyDefinition`,
  `MethodDefinition`,
  `TSPropertySignature`,
  `TSMethodSignature`,
  `TSEnumMember`,
])

/** The lines of `source` that refer to the global `console`, one entry per reference. */
function consoleLines(path: string, source: string): number[] {
  // By offset: `{ console }` is visited as both the key and the value.
  const found = new Set<number>()
  const add = (node: Deno.lint.Node) => found.add(node.range[0])
  const isConsole = (node: Deno.lint.Node) =>
    node.type === `Identifier` && node.name === `console` ||
    node.type === `Literal` && node.value === `console` ||
    node.type === `TemplateLiteral` && node.quasis.length === 1 &&
      node.quasis[0].cooked === `console`
  const isGlobal = (node: Deno.lint.Node | null) =>
    node?.type === `Identifier` && (node.name === `globalThis` || node.name === `self`)

  Deno.lint.runPlugin(
    {
      name: `console-calls`,
      rules: {
        all: {
          create: () => ({
            Identifier(node) {
              if (node.name !== `console`) return
              // deno-lint-ignore no-explicit-any -- the parents differ in which fields they have
              const parent = node.parent as any
              const names = (child?: Deno.lint.Node) => child?.range[0] === node.range[0]
              if (
                parent.type === `MemberExpression` && !parent.computed && names(parent.property)
              ) return
              if (
                NAMING.has(parent.type) && !parent.computed && !parent.shorthand &&
                names(parent.key ?? parent.id) && !names(parent.value)
              ) return
              add(node)
            },
            MemberExpression(node) {
              if (isGlobal(node.object) && isConsole(node.property)) add(node.property)
            },
            VariableDeclarator(node) {
              if (!isGlobal(node.init) || node.id.type !== `ObjectPattern`) return
              for (const property of node.id.properties) {
                if (property.type === `Property` && isConsole(property.key)) add(property.key)
              }
            },
          }),
        },
      },
    },
    path,
    source,
  )
  return [...found].sort((a, b) => a - b).map((offset) =>
    source.slice(0, offset).split(`\n`).length
  )
}

/** One message per use of `console` outside `exceptions`, and one per stale exception. */
function problems(sources: Map<string, string>, exceptions: string[]): string[] {
  const used = new Set<string>()
  const found: string[] = []
  for (const [path, source] of sources) {
    if (/\.test\.tsx?$/.test(path)) continue
    for (const line of consoleLines(path, source)) {
      used.add(path)
      if (exceptions.includes(path)) continue
      found.push(
        `${path}:${line}: uses console, whose line no request id finds. Log with a logger: ` +
          `\`logger\` or \`log\` of apps/api/services/log.ts in the API, \`deps.log\` in a job, ` +
          `\`log\` of apps/worker/+main.ts, else one from createLogger ` +
          `(@spy4x/platform/universal/logger) that the caller passes in. A command that prints ` +
          `to the person who ran it goes on EXCEPTIONS in tests/console-calls.test.ts.`,
      )
    }
  }
  const stale = exceptions.filter((path) => !used.has(path)).map((path) =>
    `${path}: is on EXCEPTIONS in tests/console-calls.test.ts but uses no console; remove it.`
  )
  return [...found, ...stale]
}

Deno.test(`server code logs through a logger, not console`, async () => {
  const sources = new Map<string, string>()
  for (const { folder } of FOLDERS) {
    const files = walk(join(ROOT, folder), {
      includeDirs: false,
      exts: [`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.mts`],
      skip: SKIPPED_PATHS,
    })
    for await (const file of files) {
      const path = relative(ROOT, file.path).replaceAll(`\\`, `/`)
      sources.set(path, await Deno.readTextFile(file.path))
    }
  }
  // A wrong root or a too-greedy skip must not pass by reading nothing.
  for (const { known } of FOLDERS) expect([...sources.keys()]).toContain(known)
  expect(problems(sources, EXCEPTIONS)).toEqual([])
})

Deno.test(`every form of reference to console counts, and a name or a text does not`, () => {
  const lines = (source: string) => consoleLines(`a.ts`, source)
  expect(lines(`console.log("x")`), `call`).toEqual([1])
  expect(lines(`run({ log: console.log })`), `value reference`).toEqual([1])
  expect(lines(`run(console)`), `bare argument`).toEqual([1])
  expect(lines(`const { log } = console`), `destructuring`).toEqual([1])
  expect(lines(`const out = { console }`), `shorthand property`).toEqual([1])
  expect(lines(`console["log"]("x")`), `computed member`).toEqual([1])
  expect(lines(`globalThis.console.log("x")`), `globalThis`).toEqual([1])
  expect(lines(`self["console"].log("x")`), `self, computed`).toEqual([1])
  expect(lines("globalThis[`console`].log(1)"), `globalThis, template key`).toEqual([1])
  expect(lines("globalThis[`console${a}`].log(1)"), `another template key`).toEqual([])
  expect(lines(`const { console: out } = globalThis`), `renamed from globalThis`).toEqual([1])
  expect(lines(`// console.log(1)\n/* console */\nconst a = "console.log"`), `comment, string`)
    .toEqual([])
  expect(
    lines(
      `x.console.log(1)\nconst a = { console: 1 }\ninterface B { console: string }\nclass C { console = 1 }`,
    ),
    `a member named console`,
  ).toEqual([])
  expect(lines(`const a = "❌"\n\nif (a) {\n  console.error(a)\n}`), `line number`).toEqual([4])
})

Deno.test(`a use of console is reported with its file, line, logger and fix`, () => {
  const [message, ...rest] = problems(
    new Map([[`apps/api/a.ts`, `\nconsole.log(1)`], [`apps/api/a.test.ts`, `console.log(1)`]]),
    [],
  )
  expect(message).toContain(`apps/api/a.ts:2: uses console`)
  expect(message).toContain(`apps/api/services/log.ts`)
  expect(message).toContain(`EXCEPTIONS`)
  expect(rest, `a test file is exempt`).toEqual([])
})

Deno.test(`an excepted file may use console, and a stale exception fails`, () => {
  const sources = new Map([[`cli.ts`, `console.log(1)`], [`quiet.ts`, `const a = 1`]])
  expect(problems(sources, [`cli.ts`])).toEqual([])
  expect(problems(sources, [`cli.ts`, `quiet.ts`])).toEqual([
    `quiet.ts: is on EXCEPTIONS in tests/console-calls.test.ts but uses no console; remove it.`,
  ])
})
