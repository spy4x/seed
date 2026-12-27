/// <reference lib="deno.ns" />
/**
 * Holds migration file names to the rule in docs/aggregates.md ("Naming a migration"): a new
 * migration sorts after every migration already on `main`, and one on `main` is never renamed or
 * deleted.
 *
 * The runner applies files in name order and skips the ones a database has recorded. A new file
 * that sorts before an applied one therefore runs late on a developer's database and early on an
 * empty one, where the tables it changes do not exist yet (spy4x/template#351). The date in a name
 * is a counter, not the calendar: the names already run ahead of it.
 *
 * What is on `main` comes from git, so run `git fetch origin main` first. A branch is compared with
 * `origin/main` (new names) and with the commit it left main at (missing names), so being behind
 * main fails nothing. When HEAD is already on main, the last commit is also compared with its first
 * parent, which catches a pull request that landed out of order.
 */

import { expect } from "@std/expect"
import { fromFileUrl, join } from "@std/path"
import { gitAt } from "../apps/mpa/changelog-write.ts"

const ROOT = fromFileUrl(new URL("..", import.meta.url))
const FOLDER = "libs/server/db/migrations"
const MAIN = "refs/remotes/origin/main"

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
  const entries = [...Deno.readDirSync(join(root, FOLDER))]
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

Deno.test("no migration on main is renamed or deleted, and a new one sorts after them all", async () => {
  expect(
    await migrationProblems(ROOT),
    `A new migration sorts after every migration on main (docs/aggregates.md, "Naming a migration"); fix each problem below as it says.`,
  ).toEqual([])
})

const A = "2026_10_27_0001_tags.sql"
const B = "2026_10_28_0001_api_tokens_purged_audit.sql"

/** The sentence for `name`, too early against `newest`, with the name it should take. */
const tooEarly = (name: string, next: string, newest = B) =>
  `${name} sorts before ${newest}, the newest migration on main. Run: mv libs/server/db/migrations/${name} libs/server/db/migrations/${next}`

const gone = (name: string) =>
  `${name} is on main but has no file: a migration is never renamed or deleted.`

const overtaken = (name: string, previous: string, next: string) =>
  `${name} would sort before the suggested ${previous}. Run: mv ${FOLDER}/${name} ${FOLDER}/${next}`

Deno.test("a product sync keeps the imports table before both changes to it", () => {
  const product = "2026_12_16_0004_product.sql"
  const create = "2026_12_16_0003_imports.sql"
  const choices = "2026_12_16_0005_import_options_review_choices.sql"
  const keep = "2026_12_16_0006_import_keep.sql"
  const later = "2026_12_16_0008_later.sql"
  const tree = [keep, product, later, choices, create]
  expect(nameProblems(tree, [product], [product])).toEqual([
    tooEarly(create, "2026_12_16_0005_imports.sql", product),
    overtaken(
      choices,
      "2026_12_16_0005_imports.sql",
      "2026_12_16_0006_import_options_review_choices.sql",
    ),
    overtaken(
      keep,
      "2026_12_16_0006_import_options_review_choices.sql",
      "2026_12_16_0007_import_keep.sql",
    ),
  ])
})

Deno.test("an exhausted counter gives no partial batch of rename commands", () => {
  const product = "2026_12_16_9998_product.sql"
  expect(nameProblems([product, A, B], [product], [product])).toEqual([
    `Rename the new migrations in order after ${product} using the next date and starting at 0001.`,
  ])
})

Deno.test("a new migration that sorts before the newest one on main gets the command that renames it", () => {
  // Today's date, while the names on main already run ahead of the calendar.
  const early = "2026_10_12_0003_probe.sql"
  expect(nameProblems([A, B, early], [B, A], [A, B])).toEqual([
    tooEarly(early, "2026_10_28_0002_probe.sql"),
  ])
  // Two of them keep their order, and each keeps its words and ending.
  const index = "2026_10_27_0002_index.no_transaction.sql"
  expect(nameProblems([A, B, early, index], [A, B], [A, B])).toEqual([
    tooEarly(early, "2026_10_28_0002_probe.sql"),
    tooEarly(index, "2026_10_28_0003_index.no_transaction.sql"),
  ])
  // A name already taken by another new file is skipped: `mv` would overwrite that file.
  expect(nameProblems([A, B, early, "2026_10_28_0002_probe.sql"], [A, B], [A, B])).toEqual([
    tooEarly(early, "2026_10_28_0003_probe.sql"),
    overtaken(
      "2026_10_28_0002_probe.sql",
      "2026_10_28_0003_probe.sql",
      "2026_10_28_0004_probe.sql",
    ),
  ])
  // The runner records both of these names as `2026_10_28_0002_probe`.
  const twin = "2026_10_28_0002_probe.no_transaction.sql"
  expect(nameProblems([A, B, early, twin], [A, B], [A, B])).toEqual([
    tooEarly(early, "2026_10_28_0003_probe.sql"),
    overtaken(twin, "2026_10_28_0003_probe.sql", "2026_10_28_0004_probe.no_transaction.sql"),
  ])
})

Deno.test("a new migration that sorts after the newest one on main passes", () => {
  const next = "2026_10_30_0001_api_token_hardening.sql"
  const sameDay = "2026_10_28_0002_probe.no_transaction.sql"
  expect(nameProblems([A, B, next, sameDay], [A, B], [A, B])).toEqual([])
})

Deno.test("a branch behind main fails only for a new file that sorts before main's newer one", () => {
  const later = "2026_10_30_0001_later.sql"
  const mine = "2026_10_29_0001_mine.sql"
  expect(nameProblems([A, B], [A, B, later], [A, B])).toEqual([])
  expect(nameProblems([A, B, mine], [A, B, later], [A, B])).toEqual([
    tooEarly(mine, "2026_10_30_0002_mine.sql", later),
  ])
})

Deno.test("a migration of the base commit that is renamed or deleted is refused", () => {
  expect(nameProblems([B], [A, B], [A, B])).toEqual([gone(A)])
  const renamed = "2026_10_29_0001_tags.sql"
  expect(nameProblems([B, renamed], [A, B], [A, B])).toEqual([gone(A)])
})

Deno.test("a name outside the pattern is refused, also one already on main", () => {
  for (
    const name of [
      "2026_10_29_1_probe.sql",
      "2026-10-29-0001-probe.sql",
      "2026_10_29_0001_Probe.sql",
    ]
  ) {
    const problem =
      `${name} is not named YYYY_MM_DD_NNNN_words_in_snake_case.sql or .no_transaction.sql.`
    expect(nameProblems([A, name], [A], [A])).toEqual([problem])
    expect(nameProblems([A, name], [A, name], [A])).toEqual([problem])
  }
})

Deno.test("a main without migrations is a failure, not a pass", () => {
  expect(nameProblems([A], [], [])).toEqual([
    "main has no migration, so there is nothing to compare with.",
  ])
})

/** `git` in `cwd` with no inherited environment (a hook's `GIT_DIR`) or config. */
async function run(cwd: string, ...args: string[]): Promise<void> {
  const output = await new Deno.Command("git", {
    args: ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
    cwd,
    clearEnv: true,
    env: { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    stderr: "piped",
  }).output()
  if (!output.success) throw new Error(new TextDecoder().decode(output.stderr))
}

/** Writes the migration `name` in `repo` and commits it. */
async function add(repo: string, name: string): Promise<void> {
  await Deno.writeTextFile(join(repo, FOLDER, name), `-- ${name}\n`)
  await run(repo, "add", "-A")
  await run(repo, "commit", "-q", "-m", name)
}

/** Records `commit` as what was last fetched from origin's main. */
const fetched = (repo: string, commit = "main") => run(repo, "update-ref", MAIN, commit)

/** A throwaway repository with migration `A` on main. Deleted after `body`, also when it fails. */
async function withRepo(body: (repo: string, scratch: string) => Promise<void>): Promise<void> {
  const scratch = await Deno.makeTempDir({ dir: join(ROOT, "tests"), prefix: ".scratch-" })
  try {
    const repo = join(scratch, "repo")
    await Deno.mkdir(join(repo, FOLDER), { recursive: true })
    await run(repo, "init", "-q", "-b", "main")
    await add(repo, A)
    await body(repo, scratch)
  } finally {
    await Deno.remove(scratch, { recursive: true })
  }
}

const FIRST = "2026_10_28_0001_first.sql"
const SECOND = "2026_10_29_0001_second.sql"

/** Branches `first` and `second` off main, each adding the migration of that name. */
async function twoBranches(repo: string): Promise<void> {
  await fetched(repo)
  for (const [branch, name] of [["first", FIRST], ["second", SECOND]]) {
    await run(repo, "switch", "-q", "-c", branch, "main")
    await add(repo, name)
  }
  await run(repo, "switch", "-q", "main")
}

const merge = (repo: string, branch: string) => run(repo, "merge", "-q", "--no-ff", branch)

Deno.test("two branches that each add a migration merge without a conflict and pass in order", () =>
  withRepo(async (repo) => {
    await twoBranches(repo)
    await merge(repo, "first")
    await fetched(repo)
    expect(await migrationProblems(repo)).toEqual([])
    // Behind main: main's newer file is not on this branch, and that is fine.
    await run(repo, "switch", "-q", "second")
    expect(await migrationProblems(repo)).toEqual([])
    await merge(repo, "main")
    expect(await migrationProblems(repo)).toEqual([])
    await run(repo, "switch", "-q", "main")
    await merge(repo, "second")
    await fetched(repo)
    expect(await migrationProblems(repo)).toEqual([])
  }))

Deno.test("a last commit on main that landed out of order is refused", () =>
  withRepo(async (repo) => {
    await twoBranches(repo)
    await merge(repo, "second")
    await merge(repo, "first")
    await fetched(repo)
    expect(await migrationProblems(repo)).toEqual([
      tooEarly(FIRST, "2026_10_29_0002_first.sql", SECOND),
    ])
  }))

Deno.test("an uncommitted new migration is checked", () =>
  withRepo(async (repo) => {
    await add(repo, B)
    await fetched(repo)
    const early = "2026_10_27_0002_probe.sql"
    await Deno.writeTextFile(join(repo, FOLDER, early), "")
    expect(await migrationProblems(repo)).toEqual([
      tooEarly(early, "2026_10_28_0002_probe.sql"),
    ])
  }))

Deno.test("a directory with a migration's name does not stand in for the file", () =>
  withRepo(async (repo) => {
    await fetched(repo)
    await Deno.remove(join(repo, FOLDER, A))
    await Deno.mkdir(join(repo, FOLDER, A))
    expect(await migrationProblems(repo)).toEqual([gone(A)])
  }))

Deno.test("a directory committed among the migrations is ignored before and after it merges", () =>
  withRepo(async (repo) => {
    await fetched(repo)
    await Deno.mkdir(join(repo, FOLDER, "notes"))
    await add(repo, "notes/readme.sql")
    expect(await migrationProblems(repo)).toEqual([])
    await fetched(repo)
    expect(await migrationProblems(repo)).toEqual([])
  }))

Deno.test("a suggested name avoids a directory, which the command would move the file into", () =>
  withRepo(async (repo) => {
    await add(repo, B)
    await fetched(repo)
    const early = "2026_10_27_0002_probe.sql"
    await Deno.writeTextFile(join(repo, FOLDER, early), "")
    await Deno.mkdir(join(repo, FOLDER, "2026_10_28_0002_probe.sql"))
    expect(await migrationProblems(repo)).toEqual([
      tooEarly(early, "2026_10_28_0003_probe.sql"),
    ])
  }))

Deno.test("a repository without origin/main, or with no history shared with it, fails", () =>
  withRepo(async (repo) => {
    const fix = "git fetch origin +refs/heads/main:refs/remotes/origin/main"
    await expect(migrationProblems(repo)).rejects.toThrow(fix)
    await fetched(repo)
    await run(repo, "switch", "-q", "--orphan", "apart")
    await Deno.mkdir(join(repo, FOLDER), { recursive: true })
    await add(repo, B)
    await expect(migrationProblems(repo)).rejects.toThrow(fix)
  }))

Deno.test("a root commit on main has no parent to compare with and passes", () =>
  withRepo(async (repo) => {
    await fetched(repo)
    expect(await migrationProblems(repo)).toEqual([])
  }))

Deno.test("a shallow clone that lacks HEAD's parent fails", () =>
  withRepo(async (repo, scratch) => {
    await add(repo, B)
    const clone = join(scratch, "clone")
    await run(scratch, "clone", "-q", "--depth=1", `file://${repo}`, clone)
    await expect(migrationProblems(clone)).rejects.toThrow("git fetch --unshallow origin")
  }))
