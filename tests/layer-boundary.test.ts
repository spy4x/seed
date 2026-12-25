/// <reference lib="deno.ns" />
/// <reference lib="deno.unstable" />
/**
 * Holds the layers to the order the code is meant to have, so they stop merging one import at a
 * time. `libs/ui` has its own test (`tests/ui-boundary.test.ts`); this one covers the rest:
 *
 * - `libs/domain` imports no server or realtime package, no `@server/` or `@ui/` module and no app.
 * - `libs/platform` imports no local module outside `libs/platform`.
 * - `libs/server` imports no `@ui/` module.
 * - No file in `libs/` imports an app.
 * - An app imports no other app. The files at the root of `apps/` (`healthcheck.ts`) belong to no
 *   app: every app may import them, and they may import no app.
 * - In `apps/api`, only `services/client-ip.ts` decides who the visitor is.
 *
 * It parses the imports of every `.ts` and `.tsx` file under `libs/` and `apps/`, tests
 * included, so a new file is checked without being listed. It does not use
 * `@spy4x/preact-system/boundary`: that rule says "a screen must not import from an app" and cannot
 * tell an app's own folder from another app's, and the layer rules need the relative path resolved
 * anyway.
 *
 * A breach that stays goes on {@link EXCEPTIONS} with its reason. An exception that matches no
 * import fails the test, so the list shrinks as the breaches go.
 */

import { dirname, fromFileUrl, join, relative } from "@std/path"
import { walk } from "@std/fs/walk"
import { parse } from "@std/jsonc"
import { expect } from "@std/expect"
import { SKIPPED_PATHS } from "../infra/scripts/skipped-paths.ts"

interface Exception {
  /** The importing file, relative to the repository root. */
  file: string
  /** The import's specifier, as written in the file. */
  specifier: string
  reason: string
}

const DOMAIN_USES_SHARED_LIBRARY =
  `the domain reuses the shared library's error codes and wire types; moving them needs a ts-libs change`
const SHARED_DATABASE_WIRING =
  `the worker shares the API's database wiring; apps/api/services moves out in seed#2143`
const BLOG_FIGURES = `the admin preview draws the website's figures; they move in seed#2129`
const CHECKS_APPS_AGREE = `the test's job is to check that two apps agree`

const EXCEPTIONS: Exception[] = [
  {
    file: `libs/domain/errors/+lib.ts`,
    specifier: `@spy4x/realtime`,
    reason: DOMAIN_USES_SHARED_LIBRARY,
  },
  {
    file: `libs/domain/groups/commands.ts`,
    specifier: `@spy4x/realtime/changes`,
    reason: DOMAIN_USES_SHARED_LIBRARY,
  },
  {
    file: `libs/domain/identity/user.ts`,
    specifier: `@spy4x/server/sign-in`,
    reason: DOMAIN_USES_SHARED_LIBRARY,
  },
  {
    file: `apps/admin/src/modules/blog/figure-preview.tsx`,
    specifier: `../../../../mpa/post-figures.tsx`,
    reason: BLOG_FIGURES,
  },
  {
    file: `apps/admin/src/modules/blog/figure-preview.test.tsx`,
    specifier: `../../../../mpa/post-figures.tsx`,
    reason: BLOG_FIGURES,
  },
  {
    file: `apps/admin/src/modules/registry.test.ts`,
    specifier: `../../../api/routes/admin/registry.ts`,
    reason: CHECKS_APPS_AGREE,
  },
  {
    file: `apps/mpa/admin-modules.test.ts`,
    specifier: `../admin/src/modules/registry.ts`,
    reason: CHECKS_APPS_AGREE,
  },
  {
    file: `apps/mpa/lighthouse/blog-api.ts`,
    specifier: `../../api/routes/blog.ts`,
    reason: `the Lighthouse helper serves the real blog route, so the budget measures what ships`,
  },
  { file: `apps/worker/+main.ts`, specifier: `../api/services/config-env.ts` },
  { file: `apps/worker/+main.ts`, specifier: `../api/services/db-base.ts` },
  { file: `apps/worker/demo/history.ts`, specifier: `../../api/services/admin.ts` },
  { file: `apps/worker/demo/run.ts`, specifier: `../../api/services/db-base.ts` },
  { file: `apps/worker/demo/seed.ts`, specifier: `../../api/services/db-base.ts` },
  { file: `apps/worker/operator-create.ts`, specifier: `../api/services/db-base.ts` },
  { file: `apps/worker/sign-up.ts`, specifier: `../api/services/db-base.ts` },
  { file: `apps/worker/sign-up.ts`, specifier: `../api/services/sign-in.ts` },
].map((e) => ({ reason: SHARED_DATABASE_WIRING, ...e }))

/** The local import aliases of `deno.jsonc`, each with the repository path it points into. */
const ALIASES = Object.entries(
  (parse(await Deno.readTextFile(new URL(`../deno.jsonc`, import.meta.url))) as {
    imports: Record<string, string>
  }).imports,
).flatMap(([alias, path]) => path.startsWith(`./`) ? [[alias, path.slice(2)] as const] : [])

/** Walked folders, each with a file it cannot lose: an empty walk would pass silently. */
const FOLDERS: [folder: string, requiredFile: string][] = [
  [`libs`, `libs/domain/errors/+lib.ts`],
  [`apps`, `apps/api/+main.ts`],
]

interface Breach {
  file: string
  specifier: string
  /** The layer rule, in plain words. */
  rule: string
}

/** Collect literal module paths from syntax nodes so comments and strings cannot add imports. */
function specifiersOf(file: string, source: string): string[] {
  const found: string[] = []
  const plugin: Deno.lint.Plugin = {
    name: `layers`,
    rules: {
      imports: {
        create: () => ({
          ImportDeclaration({ source }) {
            found.push(source.value)
          },
          ExportAllDeclaration({ source }) {
            found.push(source.value)
          },
          ExportNamedDeclaration({ source }) {
            if (source) found.push(source.value)
          },
          ImportExpression({ source }) {
            if (source.type === `Literal` && typeof source.value === `string`) {
              found.push(source.value)
            }
            if (source.type === `TemplateLiteral` && !source.expressions.length) {
              found.push(source.quasis[0].cooked)
            }
          },
          TSImportType({ argument }) {
            if (
              argument.type === `TSLiteralType` && argument.literal.type === `Literal` &&
              typeof argument.literal.value === `string`
            ) found.push(argument.literal.value)
          },
        }),
      },
    },
  }
  Deno.lint.runPlugin(plugin, file, source)
  return found
}

const repoPath = (path: string) => path.replaceAll(`\\`, `/`)

/** The repository path a local specifier points into, or `undefined` for a package. */
function targetOf(file: string, specifier: string): string | undefined {
  if (specifier.startsWith(`.`)) return repoPath(join(dirname(file), specifier))
  const alias = ALIASES.find(([name]) =>
    specifier === name || (name.endsWith(`/`) && specifier.startsWith(name))
  )
  return alias && alias[1] + specifier.slice(alias[0].length)
}

const under = (path: string | undefined, folder: string) =>
  path === folder || path?.startsWith(`${folder}/`) === true

/** The folder under `apps/` a path is in, or `undefined` for the files at the root of `apps/`. */
const appOf = (path: string) => /^apps\/([^/]+)\//.exec(path)?.[1]

function ruleFor(file: string, specifier: string): string | undefined {
  const target = targetOf(file, specifier)
  if (file.startsWith(`libs/`) && under(target, `apps`)) {
    return `a library must not import an app`
  }
  if (under(file, `libs/domain`)) {
    if (/^(jsr:)?@spy4x\/(server|realtime)(-\d+\.\d+\.\d+)?(@|\/|$)/.test(specifier)) {
      return `the domain must not import the server or realtime packages`
    }
    if (under(target, `libs/server`) || under(target, `libs/ui`)) {
      return `the domain must not import the server or the screens`
    }
  }
  if (under(file, `libs/platform`) && target !== undefined && !under(target, `libs/platform`)) {
    return `libs/platform must not import a local module outside itself`
  }
  if (under(file, `libs/server`) && under(target, `libs/ui`)) {
    return `the server must not import the screens`
  }
  if (file.startsWith(`apps/`) && target !== undefined) {
    const targetApp = appOf(target)
    if (targetApp !== undefined && targetApp !== appOf(file)) {
      return `an app must not import another app`
    }
  }
}

/** Every import of `source`, the module at `file`, that breaks a layer rule. */
export function breachesIn(file: string, source: string): Breach[] {
  return specifiersOf(file, source).flatMap((specifier) => {
    const rule = ruleFor(file, specifier)
    return rule ? [{ file, specifier, rule }] : []
  })
}

/** The breaches no exception covers, and the exceptions that cover no breach. */
export function applyExceptions(found: Breach[], exceptions: Exception[]) {
  const matches = (b: Breach, e: Exception) => b.file === e.file && b.specifier === e.specifier
  return {
    unexcepted: found.filter((b) => !exceptions.some((e) => matches(b, e))),
    stale: exceptions.filter((e) => !found.some((b) => matches(b, e))),
  }
}

/** The repository-relative paths of the `.ts` and `.tsx` files under `folder`. */
export async function sourceFiles(root: URL, folder: string, requiredFile: string) {
  const rootPath = fromFileUrl(root)
  const files: string[] = []
  const entries = walk(`${rootPath}${folder}`, {
    exts: [`.ts`, `.tsx`],
    includeDirs: false,
    skip: SKIPPED_PATHS,
  })
  for await (const entry of entries) files.push(repoPath(relative(rootPath, entry.path)))
  if (!files.includes(requiredFile)) {
    throw new Error(`The walk of ${folder} missed ${requiredFile}.`)
  }
  return files
}

const ROOT = new URL(`../`, import.meta.url)

const imports = (...specifiers: string[]) =>
  specifiers.map((specifier) => `import "${specifier}"`).join(`\n`)

/** The specifiers of `file` that break a rule. */
const breached = (file: string, ...specifiers: string[]) =>
  breachesIn(file, imports(...specifiers)).map((b) => b.specifier)

Deno.test(`Windows and POSIX paths identify the same domain file and forbidden imports`, () => {
  for (const path of [`libs\\domain\\x.ts`, `libs/domain/x.ts`]) {
    const file = repoPath(path)
    expect(file).toBe(`libs/domain/x.ts`)
    expect(breached(file, `../server/a.ts`, `./y.ts`)).toEqual([`../server/a.ts`])
  }
})

Deno.test(`a domain file importing the server or realtime packages is a breach`, () => {
  const specifiers = [`@spy4x/server/sign-in`, `@spy4x/realtime`, `@spy4x/realtime/changes`]
  expect(breached(`libs/domain/x.ts`, ...specifiers)).toEqual(specifiers)
})

Deno.test(`the domain ban covers versioned aliases and direct JSR imports`, () => {
  const specifiers = [
    `@spy4x/realtime-1.91.0/protocol`,
    `jsr:@spy4x/server@1.150.0/sign-in`,
    `jsr:@spy4x/realtime@^1`,
    `jsr:@spy4x/server`,
    `jsr:@spy4x/realtime/changes`,
  ]
  expect(breached(`libs/domain/x.ts`, ...specifiers)).toEqual(specifiers)
  expect(breached(`libs/server/x.ts`, ...specifiers)).toEqual([])
})

Deno.test(`a domain file importing a server, screen or app alias is a breach`, () => {
  const specifiers = [`@server/jobs/a.ts`, `@ui/brand.ts`, `@api/services/a.ts`]
  expect(breached(`libs/domain/x.ts`, ...specifiers)).toEqual(specifiers)
})

Deno.test(`a domain file importing server, screen or app code by a relative path is a breach`, () => {
  const specifiers = [`../server/a.ts`, `../ui/a.ts`, `../../apps/api/a.ts`]
  expect(breached(`libs/domain/x.ts`, ...specifiers)).toEqual(specifiers)
})

Deno.test(`a domain file may import its own folders and the shared packages`, () => {
  const specifiers = [
    `@domain/identity`,
    `./y.ts`,
    `../notes/a.ts`,
    `@spy4x/platform/x`,
    `@spy4x/realtime-tools`,
    `jsr:@spy4x/serverless@1`,
    `@std/path`,
    `arktype`,
  ]
  expect(breached(`libs/domain/x.ts`, ...specifiers)).toEqual([])
})

Deno.test(`a platform file may import its own files and packages`, () => {
  expect(breached(`libs/platform/x.ts`, `./i18n.ts`, `@std/path`, `@preact/signals`)).toEqual([])
})

Deno.test(`a platform file importing another local module is a breach`, () => {
  const specifiers = [`@domain/errors`, `../domain/a.ts`, `@ui/brand.ts`, `@i18n/site/en.ts`]
  expect(breached(`libs/platform/x.ts`, ...specifiers)).toEqual(specifiers)
})

Deno.test(`a server file importing the screens is a breach`, () => {
  const specifiers = [`@ui/brand.ts`, `../ui/a.ts`]
  expect(breached(`libs/server/x.ts`, ...specifiers)).toEqual(specifiers)
})

Deno.test(`a server file may import the domain`, () => {
  expect(breached(`libs/server/x.ts`, `@domain/identity`, `../domain/brand.ts`)).toEqual([])
})

Deno.test(`a library file importing an app is a breach`, () => {
  const specifiers = [`../../apps/spa/a.ts`, `@api/services/a.ts`, `../../apps/api/a.ts`]
  for (const file of [`libs/ui/x.ts`, `libs/server/x.ts`, `libs/platform/x.ts`]) {
    expect(breached(file, ...specifiers), file).toEqual(specifiers)
  }
})

Deno.test(`a worker file importing the API's files is a breach`, () => {
  const specifiers = [`../api/services/db-direct.ts`, `@api/services/db-direct.ts`]
  expect(breached(`apps/worker/x.ts`, ...specifiers)).toEqual(specifiers)
})

Deno.test(`an app file may import its own files and the libraries`, () => {
  expect(breached(`apps/worker/x.ts`, `./y.ts`, `../../libs/server/a.ts`)).toEqual([])
  expect(breached(`apps/api/routes/x.ts`, `../services/a.ts`, `@api/services/a.ts`)).toEqual([])
})

Deno.test(`the files at the root of apps may be imported by every app but import no app`, () => {
  expect(breached(`apps/api/x.ts`, `../healthcheck.ts`)).toEqual([])
  expect(breached(`apps/healthcheck.ts`, `./api/a.ts`)).toEqual([`./api/a.ts`])
})

Deno.test(`a breach is found in a re-export, dynamic imports and a multi-line import`, () => {
  const source =
    `export { a } from "@ui/a.ts"\nconst b = await import("@ui/b.ts")\nimport {\n  c,\n} from "@ui/c.ts"\nconst d = await import(\`@ui/d.ts\`)`
  const found = breachesIn(`libs/server/x.ts`, source).map((b) => b.specifier).sort()
  expect(found).toEqual([`@ui/a.ts`, `@ui/b.ts`, `@ui/c.ts`, `@ui/d.ts`])
})

Deno.test(`a local export and computed import paths name no fixed dependency`, () => {
  const source = `export const name = "brand"
await import(name)
await import(\`@ui/\${name}.ts\`)`
  expect(breachesIn(`libs/server/x.ts`, source)).toEqual([])
})

Deno.test(`a parse error fails the scan instead of passing the file`, () => {
  expect(() => breachesIn(`libs/server/x.ts`, `import {`)).toThrow()
})

Deno.test(`type imports and wildcard re-exports both count as dependencies`, () => {
  const source = `type A = import("@ui/a.ts").A\nexport * from "@ui/b.ts"`
  expect(breachesIn(`libs/server/x.ts`, source).map((b) => b.specifier)).toEqual([
    `@ui/a.ts`,
    `@ui/b.ts`,
  ])
})

Deno.test(`dynamic imports with a trailing comma or options each count as a breach`, () => {
  const source = `
    await import("@ui/a.ts",)
    await import("@ui/a.ts", { with: { type: "json" } })
  `
  expect(breachesIn(`libs/server/x.ts`, source).map((b) => b.specifier)).toEqual([
    `@ui/a.ts`,
    `@ui/a.ts`,
  ])
})

Deno.test(`empty files and block comments contain no dependencies`, () => {
  expect(breachesIn(`libs/server/x.ts`, ``)).toEqual([])
  const source = `/*
import "@ui/a.ts"
await import("@ui/b.ts")
*/`
  expect(breachesIn(`libs/server/x.ts`, source)).toEqual([])
})

Deno.test(`a quoted glob or URL leaves real imports visible alongside comments`, () => {
  const source = `const glob = "src/*.ts"
const url = 'https://example.com/*'
import "@ui/real.ts"
/* await import("@ui/comment.ts") */`
  expect(breachesIn(`libs/server/x.ts`, source).map((b) => b.specifier)).toEqual([`@ui/real.ts`])
})

Deno.test(`a breach on the exception list passes`, () => {
  const found = breachesIn(`apps/worker/x.ts`, imports(`../api/services/a.ts`))
  const exception = { file: `apps/worker/x.ts`, specifier: `../api/services/a.ts`, reason: `r` }
  expect(applyExceptions(found, [exception])).toEqual({ unexcepted: [], stale: [] })
})

Deno.test(`a breach the exception list lacks is reported`, () => {
  const found = breachesIn(`apps/worker/x.ts`, imports(`../api/services/a.ts`))
  const other = { file: `apps/worker/x.ts`, specifier: `../api/services/b.ts`, reason: `r` }
  const { unexcepted, stale } = applyExceptions(found, [other])
  expect(unexcepted.map((b) => b.specifier)).toEqual([`../api/services/a.ts`])
  expect(stale).toEqual([other])
})

Deno.test(`an exception that matches no import is stale`, () => {
  const stale = { file: `libs/server/x.ts`, specifier: `@ui/a.ts`, reason: `r` }
  expect(applyExceptions([], [stale]).stale).toEqual([stale])
})

Deno.test(`a walk that misses its required file fails`, async () => {
  await expect(sourceFiles(ROOT, `libs/platform`, `libs/platform/no-such-file.ts`)).rejects
    .toThrow(`missed libs/platform/no-such-file.ts`)
})

Deno.test(`no file in libs or apps breaks a layer rule outside the exception list`, async () => {
  const found: Breach[] = []
  for (const [folder, requiredFile] of FOLDERS) {
    for (const file of await sourceFiles(ROOT, folder, requiredFile)) {
      found.push(...breachesIn(file, await Deno.readTextFile(new URL(file, ROOT))))
    }
  }
  const { unexcepted, stale } = applyExceptions(found, EXCEPTIONS)
  const problems = [
    ...unexcepted.map((b) => `${b.file}: imports "${b.specifier}"; ${b.rule}.`),
    ...stale.map((e) =>
      `${e.file}: imports "${e.specifier}" is on the exception list but breaks no rule; remove this stale exception.`
    ),
  ]
  expect(problems).toEqual([])
})

Deno.test(`only client-ip.ts reads the visitor's address in the API`, async () => {
  const reader = `apps/api/services/client-ip.ts`
  const problems: string[] = []
  for (const file of await sourceFiles(ROOT, `apps/api`, reader)) {
    if (file === reader || file.endsWith(`.test.ts`)) continue
    const lines = (await Deno.readTextFile(new URL(file, ROOT))).split(`\n`)
    lines.forEach((line, i) => {
      if (!/\b(requestInfoFromContext|userThenIp|trustedProxy)\b/.test(line)) return
      problems.push(
        `${file}:${
          i + 1
        }: reads the visitor's address itself; call visitorRequestInfo, userThenVisitor or requestClientIp from ${reader} instead.`,
      )
    })
  }
  expect(problems).toEqual([])
})
