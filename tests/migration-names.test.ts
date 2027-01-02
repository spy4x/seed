/// <reference lib="deno.ns" />
/**
 * Holds migration file names to the rule in docs/aggregates.md ("Naming a migration"): a new
 * migration uses a valid UTC timestamp (`YYYY_MM_DD_HHMMSS_words_in_snake_case.sql` or
 * `.no_transaction.sql`), is not more than 1 hour in the future, sorts after the newest migration
 * at the branch's fork point, and shares no recorded stem with another file. Existing migrations on
 * `main` (including legacy counter names) are grandfathered and are never renamed or deleted.
 *
 * What is on `main` comes from git, so run `git fetch origin main` first. When HEAD is already on
 * `main`, the last commit is compared with its first parent for deletions, renames, format, clock
 * bound and duplicate stems, without failing when parallel squash-merged PRs land in reverse UTC
 * timestamp order.
 */

import { expect } from "@std/expect"
import { fromFileUrl, join } from "@std/path"
import { compareMigrationFiles as serverCompare } from "@spy4x/server/db"
import {
  compareMigrationFiles,
  earlyProblems,
  FOLDER,
  MAIN,
  migrationProblems,
  nameProblems,
} from "../infra/scripts/early-guards.ts"

const ROOT = fromFileUrl(new URL("..", import.meta.url))
const NOW = new Date("2027-01-01T18:00:00Z")

Deno.test("no migration on main is renamed or deleted, and new ones follow UTC rules", async () => {
  expect(
    await migrationProblems(ROOT),
    `Fix each migration naming problem below (docs/aggregates.md, "Naming a migration").`,
  ).toEqual([])
})

const LEGACY_A = "2026_10_27_0001_tags.sql"
const LEGACY_B = "2027_02_11_0005_file_upload_attempts.sql"
const T_ERA = "t_2027_01_01_120000_mid.sql"
const UTC_FIRST = "2027_01_01_120000_first.sql"
const UTC_SECOND = "2027_01_01_120100_second.sql"
const UTC_NOW = "2027_01_01_180000_probe.sql"
const UTC_PLUS_1H = "2027_01_01_190000_edge.no_transaction.sql"
const UTC_OVER_1H = "2027_01_01_190001_future.sql"

const gone = (name: string) =>
  `${name} is on main but has no file: a migration is never renamed or deleted.`

const badName = (name: string) =>
  `${name} is not named YYYY_MM_DD_HHMMSS_words_in_snake_case.sql or .no_transaction.sql.`

const badDate = (name: string) => `${name} does not have a valid UTC calendar date and time.`

const tooFarFuture = (name: string) => `${name} is more than 1 hour in the future (UTC).`

const tooEarly = (name: string, newest: string) =>
  `${name} sorts before ${newest}, the newest migration at the fork point.`

Deno.test("local compareMigrationFiles matches @spy4x/server/db across all three eras", () => {
  const names = [
    LEGACY_A,
    LEGACY_B,
    T_ERA,
    "t_2027_01_01_120001_mid.sql",
    UTC_FIRST,
    UTC_SECOND,
    UTC_NOW,
  ]
  for (const a of names) {
    for (const b of names) {
      expect(Math.sign(compareMigrationFiles(a, b))).toBe(Math.sign(serverCompare(a, b)))
    }
  }
  expect([...names].reverse().sort(compareMigrationFiles)).toEqual(names)
})

Deno.test("valid UTC migrations (.sql and .no_transaction.sql) pass after legacy counters", () => {
  expect(
    nameProblems([LEGACY_A, LEGACY_B, UTC_NOW, UTC_PLUS_1H], [LEGACY_A, LEGACY_B], [
      LEGACY_A,
      LEGACY_B,
    ], NOW),
  ).toEqual([])
})

Deno.test("legacy counter names and t_* names are rejected for new migrations", () => {
  for (const name of ["2027_02_11_0006_legacy_new.sql", T_ERA]) {
    expect(nameProblems([LEGACY_A, name], [LEGACY_A], [LEGACY_A], NOW)).toEqual([badName(name)])
  }
})

Deno.test("names outside the UTC pattern are rejected when new, grandfathered on main", () => {
  for (
    const name of [
      "2027_01_01_12000_short.sql",
      "2027-01-01-120000-dashes.sql",
      "2027_01_01_120000_Probe.sql",
      "2027_01_01_120000_bad__word.sql",
    ]
  ) {
    expect(nameProblems([LEGACY_A, name], [LEGACY_A], [LEGACY_A], NOW)).toEqual([badName(name)])
    expect(nameProblems([LEGACY_A, name], [LEGACY_A, name], [LEGACY_A, name], NOW)).toEqual([])
  }
})

Deno.test("invalid UTC calendar dates and times are rejected", () => {
  for (
    const name of [
      "2027_13_01_120000_month.sql",
      "2027_02_30_120000_feb.sql",
      "2027_01_01_240000_hour.sql",
      "2027_01_01_126000_min.sql",
      "2027_01_01_120060_sec.sql",
    ]
  ) {
    expect(nameProblems([LEGACY_A, name], [LEGACY_A], [LEGACY_A], NOW)).toEqual([badDate(name)])
  }
})

Deno.test("a UTC timestamp more than 1 hour ahead of now is rejected; +1h is accepted", () => {
  expect(nameProblems([LEGACY_A, UTC_PLUS_1H], [LEGACY_A], [LEGACY_A], NOW)).toEqual([])
  expect(nameProblems([LEGACY_A, UTC_OVER_1H], [LEGACY_A], [LEGACY_A], NOW)).toEqual([
    tooFarFuture(UTC_OVER_1H),
  ])
})

Deno.test("a new UTC migration older than the fork point is rejected", () => {
  expect(
    nameProblems(
      [LEGACY_A, UTC_SECOND, UTC_FIRST],
      [LEGACY_A, UTC_SECOND],
      [LEGACY_A, UTC_SECOND],
      NOW,
    ),
  ).toEqual([tooEarly(UTC_FIRST, UTC_SECOND)])
})

Deno.test("a branch behind main ignores newer migrations added on main after its fork point", () => {
  expect(nameProblems([LEGACY_A, UTC_FIRST], [LEGACY_A, UTC_SECOND], [LEGACY_A], NOW)).toEqual([])
})

Deno.test("a migration of the base commit that is renamed or deleted is refused", () => {
  expect(nameProblems([LEGACY_B], [LEGACY_A, LEGACY_B], [LEGACY_A, LEGACY_B], NOW)).toEqual([
    gone(LEGACY_A),
  ])
  expect(nameProblems([LEGACY_B, UTC_NOW], [LEGACY_A, LEGACY_B], [LEGACY_A, LEGACY_B], NOW))
    .toEqual(
      [gone(LEGACY_A)],
    )
})

Deno.test("two files sharing a recorded stem are refused", () => {
  const plain = "2027_01_01_180000_twin.sql"
  const noTx = "2027_01_01_180000_twin.no_transaction.sql"
  expect(nameProblems([LEGACY_A, plain, noTx], [LEGACY_A], [LEGACY_A], NOW)).toEqual([
    `${plain} shares the recorded name 2027_01_01_180000_twin with ${noTx}.`,
  ])
})

Deno.test("a main without migrations is a failure, not a pass", () => {
  expect(nameProblems([LEGACY_A], [], [], NOW)).toEqual([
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

/** A throwaway repository with legacy migration `LEGACY_A` on main. */
async function withRepo(body: (repo: string, scratch: string) => Promise<void>): Promise<void> {
  const scratch = await Deno.makeTempDir({ dir: join(ROOT, "tests"), prefix: ".scratch-" })
  try {
    const repo = join(scratch, "repo")
    await Deno.mkdir(join(repo, FOLDER), { recursive: true })
    await run(repo, "init", "-q", "-b", "main")
    await add(repo, LEGACY_A)
    await body(repo, scratch)
  } finally {
    await Deno.remove(scratch, { recursive: true })
  }
}

/** Branches `first` and `second` off main, each adding the UTC migration of that name. */
async function twoBranches(repo: string): Promise<void> {
  await fetched(repo)
  for (const [branch, name] of [["first", UTC_FIRST], ["second", UTC_SECOND]]) {
    await run(repo, "switch", "-q", "-c", branch, "main")
    await add(repo, name)
  }
  await run(repo, "switch", "-q", "main")
}

const merge = (repo: string, branch: string) => run(repo, "merge", "-q", "--no-ff", branch)

Deno.test("parallel branches pass before and after merging main, in either merge order", () =>
  withRepo(async (repo) => {
    await twoBranches(repo)
    // Merge second first so main is ahead with a newer timestamp.
    await merge(repo, "second")
    await fetched(repo)
    expect(await migrationProblems(repo, NOW)).toEqual([])
    // `first` forked before `second` merged, so it passes before and after merging `main`.
    await run(repo, "switch", "-q", "first")
    expect(await migrationProblems(repo, NOW)).toEqual([])
    await merge(repo, "main")
    expect(await migrationProblems(repo, NOW)).toEqual([])
    // Merging `first` onto `main` after `second` also passes on `main`.
    await run(repo, "switch", "-q", "main")
    await merge(repo, "first")
    await fetched(repo)
    expect(await migrationProblems(repo, NOW)).toEqual([])
  }))

Deno.test("a branch forked after a newer UTC migration refuses a backdated file", () =>
  withRepo(async (repo) => {
    await add(repo, UTC_SECOND)
    await fetched(repo)
    await run(repo, "switch", "-q", "-c", "backdated", "main")
    await add(repo, UTC_FIRST)
    expect(await migrationProblems(repo, NOW)).toEqual([tooEarly(UTC_FIRST, UTC_SECOND)])
  }))

Deno.test("an uncommitted new migration is checked against the branch fork point", () =>
  withRepo(async (repo) => {
    await add(repo, UTC_SECOND)
    await fetched(repo)
    await run(repo, "switch", "-q", "-c", "feature", "main")
    await Deno.writeTextFile(join(repo, FOLDER, UTC_FIRST), "")
    expect(await migrationProblems(repo, NOW)).toEqual([tooEarly(UTC_FIRST, UTC_SECOND)])
  }))

Deno.test("a directory with a migration's name does not stand in for the file", () =>
  withRepo(async (repo) => {
    await fetched(repo)
    await Deno.remove(join(repo, FOLDER, LEGACY_A))
    await Deno.mkdir(join(repo, FOLDER, LEGACY_A))
    expect(await migrationProblems(repo, NOW)).toEqual([gone(LEGACY_A)])
  }))

Deno.test("a directory committed among the migrations is ignored before and after it merges", () =>
  withRepo(async (repo) => {
    await fetched(repo)
    await Deno.mkdir(join(repo, FOLDER, "notes"))
    await add(repo, "notes/readme.sql")
    expect(await migrationProblems(repo, NOW)).toEqual([])
    await fetched(repo)
    expect(await migrationProblems(repo, NOW)).toEqual([])
  }))

Deno.test("a repository without origin/main, or with no history shared with it, fails", () =>
  withRepo(async (repo) => {
    const fix = "git fetch origin +refs/heads/main:refs/remotes/origin/main"
    await expect(migrationProblems(repo, NOW)).rejects.toThrow(fix)
    await fetched(repo)
    await run(repo, "switch", "-q", "--orphan", "apart")
    await Deno.mkdir(join(repo, FOLDER), { recursive: true })
    await add(repo, UTC_NOW)
    await expect(migrationProblems(repo, NOW)).rejects.toThrow(fix)
  }))

Deno.test("a root commit on main has no parent to compare with and passes", () =>
  withRepo(async (repo) => {
    await fetched(repo)
    expect(await migrationProblems(repo, NOW)).toEqual([])
  }))

Deno.test("a shallow clone that lacks HEAD's parent fails", () =>
  withRepo(async (repo, scratch) => {
    await add(repo, UTC_NOW)
    const clone = join(scratch, "clone")
    await run(scratch, "clone", "-q", "--depth=1", `file://${repo}`, clone)
    await expect(migrationProblems(clone, NOW)).rejects.toThrow("git fetch --unshallow origin")
  }))

Deno.test("the early check reports changed and new nested guide lines and keeps prose exceptions", () =>
  withRepo(async (repo) => {
    const dir = join(repo, "docs", "nested")
    await Deno.mkdir(dir, { recursive: true })
    const prose = "a ".repeat(50) + "b"
    const write = (name: string, text: string) => Deno.writeTextFile(join(dir, name), text)
    await write("old.md", prose)
    await write("edited.md", "short")
    await add(repo, UTC_NOW)
    await fetched(repo)
    await write("edited.md", prose)
    await run(repo, "commit", "-qam", "edit")
    await write(
      "new guide.md",
      [
        prose.slice(1),
        prose,
        "~~~",
        prose,
        "~~~",
        "```",
        prose,
        "```",
        "  | " + prose,
        "> Also on the website: " + prose,
        "- " + "a".repeat(110),
      ].join("\n"),
    )
    expect(await earlyProblems(repo, NOW)).toEqual([
      "docs/nested/edited.md:1: wrap prose at 100 columns.",
      "docs/nested/new guide.md:2: wrap prose at 100 columns.",
    ])
  }))
