/// <reference lib="deno.ns" />
/**
 * `deno task test:integration`: the integration tests, against your Postgres and Valkey, with
 * `ENV=test` and the read grants they need.
 *
 * - No paths: runs every file in `tests/integration`. On a Woodpecker pull request, only those
 *   whose imports reach a change (`relatedFlags` in `test.ts`), and says how many it skipped.
 * - File or folder paths (`deno task test:integration tests/integration/notes.integration.test.ts`):
 *   runs only those.
 * - Arguments that start with `-` (`--parallel`, `--filter=…`) go to `deno test`.
 *
 * Exits with the exit code of `deno test`.
 */
import { filesLine, filesRun, LOCALE_ENV, relatedFlags, testFiles } from "./test.ts"

/** What the tests read from disk; each is in `RUN_ALL`, so a change to it runs every test. */
export const READS = [
  `libs/server/db/migrations`,
  `libs/server/db/schema.sql`,
  `libs/server/blog/seed-posts`,
]

const FOLDER = `tests/integration`

/**
 * Where a pull request's target branch is fetched. The `integration` CI step runs beside `check`
 * in one checkout, and `check`'s `deno task test` fetches into `refs/remotes/origin`: two fetches
 * into one ref at once can fail on its lock. `relatedFlags` passes `--refmap=`, so this fetch
 * writes no `refs/remotes/origin` ref through the remote's configured rule either.
 */
export const INTEGRATION_REFS = `refs/integration`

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
export function splitArgs(args: string[]): { flags: string[]; paths: string[] } {
  const flags: string[] = []
  const paths: string[] = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (!arg.startsWith(`-`)) paths.push(arg)
    else if (TAKES_VALUE.has(arg) && i + 1 < args.length) flags.push(arg, args[++i])
    else flags.push(arg)
  }
  return { flags, paths }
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
    `-R=${READS.map((path) => `./${path}`).join(`,`)}`,
    ...flags,
    ...paths.length ? paths : [...related, FOLDER],
  ]
}

if (import.meta.main) {
  const explicit = splitArgs(Deno.args).paths.length > 0
  const { flags: related, note } = explicit
    ? { flags: [], note: `` }
    : await relatedFlags(undefined, undefined, INTEGRATION_REFS)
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
