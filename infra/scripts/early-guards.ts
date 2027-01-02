/// <reference lib="deno.ns" />
// The hook runs before install. Keep this module and its imports free of package dependencies.
import { gitAt } from "./git-at.ts"

export const FOLDER = "libs/server/db/migrations"
export const MAIN = "refs/remotes/origin/main"

// `.no_transaction.sql` is the runner's ending for a statement that cannot run in a transaction.
const UTC_NAME =
  /^(\d{4})_(\d{2})_(\d{2})_(\d{2})(\d{2})(\d{2})_[a-z0-9]+(_[a-z0-9]+)*(\.no_transaction)?\.sql$/
const MAX_FUTURE_MS = 3_600_000

/** The name the runner records for a file. */
const recordedName = (file: string) => file.replace(/(\.no_transaction)?\.sql$/, "")

/** Orders migrations by era (legacy, then `t_` timestamp, then UTC timestamp), then by name. */
export function compareMigrationFiles(a: string, b: string): number {
  const era = (name: string) =>
    /^t_\d{4}_\d{2}_\d{2}_\d{6}_/.test(name) ? 1 : /^\d{4}_\d{2}_\d{2}_\d{6}_/.test(name) ? 2 : 0
  return era(a) - era(b) || (a < b ? -1 : a > b ? 1 : 0)
}

/** Parses a valid UTC migration filename into epoch milliseconds, or `null` if invalid. */
function parseUtcTimestamp(name: string): number | null {
  const match = UTC_NAME.exec(name)
  if (!match) return null
  const [y, m, d, H, M, S] = match.slice(1, 7).map(Number)
  const ts = Date.UTC(y, m - 1, d, H, M, S)
  const date = new Date(ts)
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d ||
    date.getUTCHours() !== H ||
    date.getUTCMinutes() !== M ||
    date.getUTCSeconds() !== S
  ) return null
  return ts
}

/** Validates a single new migration file name, its UTC calendar date/time, and clock bound. */
function newNameProblem(name: string, now: Date): string | null {
  if (!UTC_NAME.test(name)) {
    return `${name} is not named YYYY_MM_DD_HHMMSS_words_in_snake_case.sql or .no_transaction.sql.`
  }
  const ts = parseUtcTimestamp(name)
  if (ts === null) return `${name} does not have a valid UTC calendar date and time.`
  if (ts > now.getTime() + MAX_FUTURE_MS) {
    return `${name} is more than 1 hour in the future (UTC).`
  }
  return null
}

/**
 * What is wrong with the migration files `inTree`, given the names `onMain` and the names `atBase`
 * where the branch left main. One sentence per problem; empty when the names follow the rule.
 */
export function nameProblems(
  inTree: readonly string[],
  onMain: readonly string[],
  atBase: readonly string[],
  now: Date = new Date(),
  options: { checkOrder?: boolean } = {},
): string[] {
  if (!onMain.length) return [`main has no migration, so there is nothing to compare with.`]
  const checkOrder = options.checkOrder ?? true
  const newestAtBase = [...atBase].sort(compareMigrationFiles).at(-1)
  const problems = atBase.filter((name) => !inTree.includes(name)).map((name) =>
    `${name} is on main but has no file: a migration is never renamed or deleted.`
  )
  const seen = new Map<string, string>()
  for (const name of [...inTree].sort(compareMigrationFiles)) {
    const stem = recordedName(name)
    const prev = seen.get(stem)
    if (prev) problems.push(`${name} shares the recorded name ${stem} with ${prev}.`)
    else seen.set(stem, name)
    if (onMain.includes(name) || atBase.includes(name)) continue
    const invalid = newNameProblem(name, now)
    if (invalid) {
      problems.push(invalid)
    } else if (checkOrder && newestAtBase && compareMigrationFiles(name, newestAtBase) <= 0) {
      problems.push(`${name} sorts before ${newestAtBase}, the newest migration at the fork point.`)
    }
  }
  return problems
}

/** `nameProblems` for the repository in `root`, its files on disk against its git history. */
export async function migrationProblems(root: string, now: Date = new Date()): Promise<string[]> {
  const git = gitAt(root)
  // The runner skips anything that is not a file, so a directory or a link never counts as a
  // migration. Git gives a file a mode that starts with 100, and the name follows a tab.
  const namesAt = async (commit: string) =>
    (await git(["ls-tree", "-z", `${commit}:${FOLDER}`])).split("\0")
      .filter((entry) => entry.startsWith("100")).map((entry) => entry.split("\t")[1])
  const entries = [...Deno.readDirSync(`${root}/${FOLDER}`)]
  const inTree = entries.filter((entry) => entry.isFile).map((entry) => entry.name)

  let onMain: string[], atBase: string[], base: string, head: string
  try {
    onMain = await namesAt(MAIN)
    base = (await git(["merge-base", MAIN, "HEAD"])).trim()
    atBase = await namesAt(base)
    head = (await git(["rev-parse", "HEAD"])).trim()
  } catch (cause) {
    throw new Error(
      `Cannot compare with origin/main, so run \`git fetch origin +refs/heads/main:${MAIN}\` (add --unshallow in a shallow clone): ${
        (cause as Error).message
      }`,
      { cause },
    )
  }
  if (base === head) {
    // HEAD is on main: skip fork-point ordering so parallel squash-merges pass in either order.
    const [, parent] = (await git(["rev-list", "--parents", "-n1", "HEAD"])).trim().split(" ")
    if (parent === undefined) {
      if ((await git(["rev-parse", "--is-shallow-repository"])).trim() === "true") {
        throw new Error(
          "This shallow clone lacks HEAD's parent: run `git fetch --unshallow origin`.",
        )
      }
      return nameProblems(inTree, onMain, onMain, now, { checkOrder: false })
    }
    const before = await namesAt(parent)
    const committed = await namesAt(head)
    const problems = nameProblems(inTree, before, before, now, { checkOrder: false })
    const newestAtHead = [...committed].sort(compareMigrationFiles).at(-1)
    for (const name of [...inTree].sort(compareMigrationFiles)) {
      if (committed.includes(name) || newNameProblem(name, now) !== null) continue
      if (newestAtHead && compareMigrationFiles(name, newestAtHead) <= 0) {
        problems.push(
          `${name} sorts before ${newestAtHead}, the newest migration at the fork point.`,
        )
      }
    }
    return problems
  }

  const problems = nameProblems(inTree, onMain, atBase, now, { checkOrder: false })
  const invalid = new Set(
    inTree.filter((name) =>
      !onMain.includes(name) && !atBase.includes(name) && newNameProblem(name, now) !== null
    ),
  )
  const forkCache = new Map<string, string[]>()
  for (const name of [...inTree].sort(compareMigrationFiles)) {
    if (onMain.includes(name) || atBase.includes(name) || invalid.has(name)) continue
    const addedBy = (await git([
      "log",
      "--diff-filter=A",
      "--format=%H",
      "-n1",
      "--",
      `${FOLDER}/${name}`,
    ])).trim()
    let forkNames = atBase
    if (addedBy) {
      const forkBase = (await git(["merge-base", MAIN, addedBy])).trim()
      if (forkBase !== base) {
        let cached = forkCache.get(forkBase)
        if (!cached) {
          cached = await namesAt(forkBase)
          forkCache.set(forkBase, cached)
        }
        forkNames = cached
      }
    }
    const newestAtFork = [...forkNames].sort(compareMigrationFiles).at(-1)
    if (newestAtFork && compareMigrationFiles(name, newestAtFork) <= 0) {
      problems.push(`${name} sorts before ${newestAtFork}, the newest migration at the fork point.`)
    }
  }
  return problems
}

/** Prose lines a guide author can wrap, with their source locations. */
export function guideProblems(path: string, text: string): string[] {
  const tooLong: string[] = []
  const lines = text.split(`\n`)
  let fenced = false
  for (const [index, line] of lines.entries()) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
    else if (
      !fenced && line.length > 100 && !line.trimStart().startsWith(`|`) &&
      !line.startsWith(`> Also on the website:`) &&
      // A line with no space after its indentation and marker cannot be wrapped.
      /\s/.test(line.replace(/^\s*(?:>\s*)*(?:(?:[-*+]|\d+\.)\s+)?/, ``))
    ) tooLong.push(`${path}:${index + 1}: wrap prose at 100 columns.`)
  }
  return tooLong
}

/** Compare the working tree with the fork point, including guides git does not track yet. */
export async function earlyProblems(root: string, now: Date = new Date()): Promise<string[]> {
  const problems = await migrationProblems(root, now)
  const git = gitAt(root)
  const base = (await git([`merge-base`, MAIN, `HEAD`])).trim()
  const changed = await git([
    `diff`,
    `--name-only`,
    `--no-renames`,
    `--diff-filter=d`,
    `-z`,
    base,
    `--`,
    `docs`,
  ])
  const added = await git([`ls-files`, `--others`, `--exclude-standard`, `-z`, `--`, `docs`])
  for (const path of new Set((changed + added).split(`\0`))) {
    if (!path.endsWith(`.md`)) continue
    const file = `${root}/${path}`
    if ((await Deno.lstat(file)).isFile) {
      problems.push(...guideProblems(path, await Deno.readTextFile(file)))
    }
  }
  return problems
}

if (import.meta.main) {
  const problems = await earlyProblems(`.`)
  if (problems.length) {
    console.error(problems.join(`\n`))
    Deno.exit(1)
  }
}
