/// <reference lib="deno.ns" />
/**
 * Tests for the narrow check of `.githooks/pre-push`: a push of blog posts or CI files runs only
 * the test files that read them (`READERS` in `infra/scripts/test-readers.ts`).
 */
import { expect } from "@std/expect"
import { READERS } from "../infra/scripts/test-readers.ts"
import {
  call,
  commitFiles,
  FORMAT_CHECK,
  FULL_CHECK,
  onMain,
  pushFiles,
  type Repo,
  SCOPED_CHECK,
  testRun,
  typeCheck,
  withRepo,
} from "./pre-push-hook-fixture.ts"

const POST = `libs/server/blog/seed-posts/x.md`
const CI = `.woodpecker/ci.yml`
const MIGRATION = `libs/server/db/migrations/x.sql`
/** A reader of CI files under tests/, which the scoped check's `rules` part would run too. */
const RULE_READER = `tests/ci-images.test.ts`

/** The test files that read `path`, in the hook's order. */
const readersOf = (...paths: string[]) =>
  [
    ...new Set(
      paths.flatMap((path) => READERS.find(({ pattern }) => pattern.test(path))?.tests ?? []),
    ),
  ].sort()

/** The narrow check's two calls for the changed `paths`. */
const narrow = (...paths: string[]) => [
  FORMAT_CHECK,
  call(`test --no-check ${readersOf(...paths).join(` `)}`),
]

/** The hook's line naming the path that made it run the full check. */
const because = (path: string) => `pre-push: ${path} changed, so the full check runs.`

/** A repository whose main holds every reader file, and `files` besides. */
const withReaders = (test: (repo: Repo) => Promise<void>, files: string[] = []) =>
  withRepo(async (repo) => {
    await onMain(repo, [...readersOf(POST, CI), ...files])
    await test(repo)
  })

/** A repository whose main holds the post readers only, and `files` besides. */
const withPostReaders = (test: (repo: Repo) => Promise<void>, files: string[] = []) =>
  withRepo(async (repo) => {
    await onMain(repo, [...readersOf(POST), ...files])
    await test(repo)
  })

/** Pushes branch `feature`, on which `args` ran as a git command and were committed. */
async function pushAfter(repo: Repo, ...args: string[]) {
  await repo.git([`switch`, `-qc`, `feature`])
  await repo.git(args)
  await repo.git([`commit`, `-qm`, `change`])
  return repo.git([`push`, `origin`, `feature`], 0)
}

Deno.test(`an edited blog post runs format and the tests that read posts, nothing else`, () =>
  withReaders(async (repo) => {
    const push = await pushFiles(repo, [POST])
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual(narrow(POST))
    expect(push.output).toContain(`Narrow check passed`)
    expect(await repo.installs()).toHaveLength(1)
    expect(await repo.slots()).toBe(0)
  }, [POST]))

Deno.test(`an edited CI file runs format and the tests that read CI files, nothing else`, () =>
  withReaders(async (repo) => {
    const push = await pushFiles(repo, [CI])
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual(narrow(CI))
  }, [CI]))

Deno.test(`a blog post with internal Markdown stays narrow`, () =>
  withReaders(async (repo) => {
    await pushFiles(repo, [POST, `NOTES.md`, `docs/x.md`])
    expect(await repo.calls()).toEqual(narrow(POST))
  }))

Deno.test(`a blog post and a CI file run both reader lists, each file once`, () =>
  withReaders(async (repo) => {
    await repo.git([`switch`, `-qc`, `posts`])
    await commitFiles(repo, [POST, CI])
    await repo.git([`switch`, `-qc`, `more`])
    await commitFiles(repo, [`libs/server/blog/seed-posts/y.md`])
    await repo.git([`push`, `origin`, `posts`, `more`], 0)
    expect(await repo.calls()).toEqual(narrow(POST, CI))
  }))

Deno.test(`a blog post with code runs the scoped check plus the tests that read posts`, () =>
  withPostReaders(async (repo) => {
    await pushFiles(repo, [POST, `src/x.ts`])
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(`src/x.ts`),
      testRun(...readersOf(POST)),
      call(`test --no-check ${RULE_READER}`),
    ])
  }, [RULE_READER]))

Deno.test(`a reader under tests/ runs once, not again as a rule`, () =>
  withReaders(async (repo) => {
    await pushFiles(repo, [CI, `src/x.ts`])
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(`src/x.ts`),
      testRun(...readersOf(CI)),
      call(`test --no-check tests/a.test.ts`),
    ])
  }, [`tests/a.test.ts`]))

Deno.test(`two pushed branches, a post and code, run the scoped check plus the readers`, () =>
  withPostReaders(async (repo) => {
    await repo.git([`switch`, `-qc`, `post`])
    await commitFiles(repo, [POST])
    await repo.git([`switch`, `-qc`, `code`, `main`])
    await commitFiles(repo, [`src/x.ts`])
    await repo.git([`switch`, `-q`, `post`])
    await repo.git([`push`, `origin`, `post`, `code`], 0)
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      testRun(...readersOf(POST)),
    ])
  }))

Deno.test(`a blog post with a migration runs the full check and names the migration`, () =>
  withReaders(async (repo) => {
    const push = await pushFiles(repo, [POST, MIGRATION])
    expect(push.output).toContain(because(MIGRATION))
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

for (
  const path of [
    `libs/server/blog/seed-posts/covers/x.svg`,
    `libs/server/blog/seed-posts/covers/x.md`,
    `libs/server/blog/seed-posts/og/x.jpg`,
  ]
) {
  Deno.test(`a change to ${path} still runs the full check`, () =>
    withReaders(async (repo) => {
      const push = await pushFiles(repo, [path])
      expect(push.output).toContain(because(path))
      expect(await repo.calls()).toEqual(FULL_CHECK)
    }))
}

for (const path of [POST, CI]) {
  Deno.test(`a deleted ${path} runs the full check`, () =>
    withReaders(async (repo) => {
      const push = await pushAfter(repo, `rm`, `-q`, path)
      expect(push.output).toContain(because(path))
      expect(await repo.calls()).toEqual(FULL_CHECK)
    }, [path]))
}

Deno.test(`a renamed blog post runs the full check`, () =>
  withReaders(async (repo) => {
    const push = await pushAfter(repo, `mv`, POST, `libs/server/blog/seed-posts/renamed.md`)
    expect(push.output).toContain(because(POST))
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }, [POST]))

for (const path of [POST, CI]) {
  Deno.test(`merging a main that gained a migration keeps a ${path} branch narrow`, () =>
    withReaders(async (repo) => {
      await repo.git([`switch`, `-qc`, `feature`])
      await commitFiles(repo, [path])
      await repo.git([`switch`, `-q`, `main`])
      await onMain(repo, [MIGRATION])
      await repo.git([`switch`, `-q`, `feature`])
      expect((await repo.git([`merge`, `-q`, `--no-edit`, `main`])).code).toBe(0)
      const push = await repo.git([`push`, `origin`, `feature`], 0)
      expect(push.code).toBe(0)
      expect(await repo.calls()).toEqual(narrow(path))
    }, [path]))
}

Deno.test(`a red test that reads posts refuses the push and names the failed test`, () =>
  withReaders(async (repo) => {
    const at = `./apps/mpa/blog.test.ts:10:6`
    repo.red(`test`, `broken link => ${at}`)
    const push = await pushFiles(repo, [POST])
    expect(push.code).not.toBe(0)
    expect(push.output).toContain(`Push refused: check is red in: test.`)
    expect(push.output).toContain(`broken link => ${at}`)
    expect(await repo.remoteSha(`feature`)).toBe(``)
  }))

Deno.test(`a checkout with no reader file runs the full check for a blog post`, () =>
  withRepo(async (repo) => {
    const push = await pushFiles(repo, [POST])
    expect(push.output).toContain(because(POST))
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))

Deno.test(`a reader file a checkout lacks is skipped`, () =>
  withRepo(async (repo) => {
    const [only] = readersOf(POST)
    await onMain(repo, [only])
    await pushFiles(repo, [POST])
    expect(await repo.calls()).toEqual([FORMAT_CHECK, call(`test --no-check ${only}`)])
  }))

Deno.test(`FULL_CHECK=1 runs the full check for a blog post`, () =>
  withReaders(async (repo) => {
    repo.fullCheck()
    await pushFiles(repo, [POST])
    expect(await repo.calls()).toEqual(FULL_CHECK)
  }))
