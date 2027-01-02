/// <reference lib="deno.ns" />
/**
 * `deno task test:integration`: the integration tests, against your Postgres and Valkey, with
 * `ENV=test` and the read grants they need.
 *
 * - No paths: runs every file in `tests/integration`. On a pull request or with `--changed`, only those
 *   whose imports reach a change or that `READERS` lists for it (`relatedFlags` in `test.ts`), and
 *   says how many it skipped. A change to the migrations or `schema.sql` runs every file.
 * - File or folder paths (`deno task test:integration tests/integration/notes.integration.test.ts`):
 *   runs only those.
 * - Arguments that start with `-` (`--parallel`, `--filter=…`) go to `deno test`.
 *
 * Exits with the exit code of `deno test`.
 */
import { filesLine, filesRun, relatedFlags, testFiles } from "./test.ts"
import { LOCALE_ENV } from "./test-capture.ts"

/** Paths whose change runs every integration test: nearly all build their database from them. */
export const RUNS_ALL = [`libs/server/db/migrations`, `libs/server/db/schema.sql`]

/** What the tests read from disk: a path in `RUNS_ALL`, or one with `integration` tests in `READERS`. */
export const READS = [
  ...RUNS_ALL,
  `libs/server/blog/seed-posts`,
]

const FOLDER = `tests/integration`

/**
 * `deno test` flags whose value may come as the next argument (`--filter name`). Flags whose
 * value Deno takes only joined (`--ignore=…`, `--coverage=…`) are left out: Deno reads the next
 * argument after them as a path.
 */
const TAKES_VALUE = new Set([
  `--filter`,
  `--reporter`,
  `--junit-path`,
  `--seed`,
  `--config`,
  `-c`,
  `--import-map`,
  `--lock`,
  `--location`,
  `--cert`,
  `--ext`,
  `--shard`,
  `--retry`,
  `--repeats`,
  `--related`,
  `--coverage-threshold`,
  `--preload`,
  `--require`,
  `--conditions`,
])

/**
 * The task's arguments split into flags, each with its value when the value comes as the next
 * argument (`--filter "a name"`), and test paths.
 */
export function splitArgs(args: string[]): { flags: string[]; paths: string[]; changed: boolean } {
  const flags: string[] = []
  const paths: string[] = []
  let changed = false
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === `--changed`) changed = true
    else if (!arg.startsWith(`-`)) paths.push(arg)
    else if (TAKES_VALUE.has(arg) && i + 1 < args.length) flags.push(arg, args[++i])
    else flags.push(arg)
  }
  return { flags, paths, changed }
}

/**
 * The `deno test` arguments for the task's arguments: flags pass through, no path → the folder,
 * limited by the `related` flags.
 */
export function integrationArgs(args: string[], related: string[] = []): string[] {
  const { flags, paths } = splitArgs(args)
  return [
    `test`,
    `--no-prompt`,
    `-E`,
    `-N`,
    // db-migrate.integration.test.ts runs the migrate script in a `deno` of its own, in a temp dir.
    `--allow-run=deno`,
    `--allow-write=/tmp`,
    `-R=${READS.map((path) => `./${path}`).join(`,`)}`,
    ...flags,
    ...paths.length ? paths : [...related, FOLDER],
  ]
}

/** Limits integration tests to changed imports, running all of them when any `RUNS_ALL` path changes. */
export function integrationRelatedFlags(
  changed: boolean,
  env?: (name: string) => string | undefined,
  run?: (args: string[]) => Promise<string>,
): Promise<{ flags: string[]; note?: string }> {
  return relatedFlags(changed, env, run, RUNS_ALL)
}

if (import.meta.main) {
  const { paths, changed } = splitArgs(Deno.args)
  const { flags: related, note } = paths.length
    ? { flags: [], note: `` }
    : await integrationRelatedFlags(changed)
  if (note) console.log(`test:integration: ${note}`)
  const child = new Deno.Command(`deno`, {
    args: integrationArgs(Deno.args, related),
    env: { ...LOCALE_ENV, ENV: `test` },
    stdin: `inherit`,
    stdout: related.length ? `piped` : `inherit`,
    stderr: `inherit`,
  }).spawn()
  if (related.length) {
    // Shown as it comes, and kept to count the files that ran.
    const [shown, kept] = child.stdout.tee()
    const [output] = await Promise.all([
      new Response(kept).text(),
      shown.pipeTo(Deno.stdout.writable, { preventClose: true }),
    ])
    const total = (await testFiles()).filter((file) => file.startsWith(`${FOLDER}/`)).length
    console.log(filesLine(`test:integration`, filesRun(output), total))
  }
  Deno.exit((await child.status).code)
}
