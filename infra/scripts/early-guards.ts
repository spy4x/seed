/// <reference lib="deno.ns" />
// The hook runs before install. Keep this module and its imports free of package dependencies.
import { gitAt } from "./git-at.ts"

export const FOLDER = "libs/server/db/migrations"
export const MAIN = "refs/remotes/origin/main"

// `.no_transaction.sql` is the runner's ending for a statement that cannot run in a transaction.
const NAME = /^\d{4}_\d{2}_\d{2}_\d{4}_[a-z0-9]+(_[a-z0-9]+)*(\.no_transaction)?\.sql$/

/** The name the runner records for a file. */
const recordedName = (file: string) => file.replace(/(\.no_transaction)?\.sql$/, "")

/**
 * What is wrong with the migration files `inTree`, given the names `onMain` and the names `atBase`
 * where the branch left main. One sentence per problem; empty when the names follow the rule.
 * A suggested name avoids every entry in `onDisk`, which also lists what is not a file.
 */
export function nameProblems(
  inTree: readonly string[],
  onMain: readonly string[],
  atBase: readonly string[],
  onDisk = inTree,
): string[] {
  const newest = [...onMain].sort().at(-1)
  if (!newest) return [`main has no migration, so there is nothing to compare with.`]
  const problems = atBase.filter((name) => !inTree.includes(name)).map((name) =>
    `${name} is on main but has no file: a migration is never renamed or deleted.`
  )
  // A move can overtake a later file that already sorts after main. Keep the whole batch in order.
  const taken = new Set(onDisk.map(recordedName))
  const moves: string[] = []
  let last = newest
  for (const name of [...inTree].sort()) {
    if (!NAME.test(name)) {
      problems.push(
        `${name} is not named YYYY_MM_DD_NNNN_words_in_snake_case.sql or .no_transaction.sql.`,
      )
    } else if (!onMain.includes(name) && name < last) {
      const reason = name < newest
        ? `sorts before ${newest}, the newest migration on main`
        : `would sort before the suggested ${last}`
      do {
        if (last.slice(11, 15) === "9999") {
          return [
            ...problems,
            `Rename the new migrations in order after ${newest} using the next date and starting at 0001.`,
          ]
        }
        const number = String(Number(last.slice(11, 15)) + 1).padStart(4, "0")
        last = `${last.slice(0, 11)}${number}${name.slice(15)}`
      } while (taken.has(recordedName(last)))
      moves.push(`${name} ${reason}. Run: mv ${FOLDER}/${name} ${FOLDER}/${last}`)
    }
  }
  return [...problems, ...moves]
}

/** `nameProblems` for the repository in `root`, its files on disk against its git history. */
export async function migrationProblems(root: string): Promise<string[]> {
  const git = gitAt(root)
  // The runner skips anything that is not a file, so a directory or a link never counts as a
  // migration. Git gives a file a mode that starts with 100, and the name follows a tab.
  const namesAt = async (commit: string) =>
    (await git(["ls-tree", "-z", `${commit}:${FOLDER}`])).split("\0")
      .filter((entry) => entry.startsWith("100")).map((entry) => entry.split("\t")[1])
  const entries = [...Deno.readDirSync(`${root}/${FOLDER}`)]
  const inTree = entries.filter((entry) => entry.isFile).map((entry) => entry.name)
  const onDisk = entries.map((entry) => entry.name)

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
  const problems = nameProblems(inTree, onMain, atBase, onDisk)
  if (base !== head) return problems

  // HEAD is on main, so the comparison above finds nothing new in its last commit.
  const [, parent] = (await git(["rev-list", "--parents", "-n1", "HEAD"])).trim().split(" ")
  if (parent === undefined) {
    if ((await git(["rev-parse", "--is-shallow-repository"])).trim() === "true") {
      throw new Error("This shallow clone lacks HEAD's parent: run `git fetch --unshallow origin`.")
    }
    return problems
  }
  const before = await namesAt(parent)
  return [...new Set([...problems, ...nameProblems(inTree, before, before, onDisk)])]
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
export async function earlyProblems(root: string): Promise<string[]> {
  const problems = await migrationProblems(root)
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
