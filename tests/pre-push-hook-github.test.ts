/// <reference lib="deno.ns" />
/**
 * Tests for `.githooks/pre-push` on a push to spy4x/seed, where GitHub's `check` job repeats the
 * tests on the pull request: the scoped check leaves the `rules` tests to it, and a change that
 * needs the full check elsewhere runs the scoped one with the whole repository's type check.
 */
import { expect } from "@std/expect"
import {
  call,
  commitFiles,
  FROZEN_INSTALL,
  FULL_CHECK,
  onMain,
  type Repo,
  SCOPED_CHECK,
  testRun,
  typeCheck,
  withRepo,
} from "./pre-push-hook-fixture.ts"

const SEED = `git@github.com:spy4x/seed.git`

/** Pushes `feature` to `url`, an ssh one: the fake ssh hands the pack to the local bare remote. */
async function push(repo: Repo, url: string) {
  await repo.git([`config`, `core.sshCommand`, `f() { git receive-pack ../remote.git; }; f`])
  await repo.git([`config`, `ssh.variant`, `ssh`])
  return repo.git([`push`, url, `feature`], 0)
}

/** Runs the installed hook as git does for a push of HEAD to `url`, whatever its protocol. */
const hook = (repo: Repo, url: string) =>
  repo.git([
    `-c`,
    `alias.run-hook=!f() { echo "x $(git rev-parse HEAD) x 0" | ` +
    `"$(git config core.hooksPath)/pre-push" origin "$1"; }; f`,
    `run-hook`,
    url,
  ])

/** A branch `feature` that changes `deno.lock`, which needs the full check outside GitHub. */
async function lockChange(repo: Repo, also: string[] = []) {
  await repo.git([`switch`, `-qc`, `feature`])
  await commitFiles(repo, [`deno.lock`, ...also])
}

const marked = async (repo: Repo) => {
  try {
    return (await Array.fromAsync(Deno.readDir(`${repo.work}/.git/pre-push-passed`))).length
  } catch (error) {
    if (!(error instanceof Deno.errors.NotFound)) throw error
    return 0
  }
}

Deno.test(`a lockfile change pushed to spy4x/seed type-checks everything and leaves the tests to GitHub`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`tests/rule.test.ts`])
    await lockChange(repo, [`libs/x.ts`, `libs/x.test.ts`])
    const pushed = await push(repo, SEED)
    expect(pushed.code).toBe(0)
    expect(pushed.output).toContain(`deno.lock changed`)
    expect(pushed.output).toContain("GitHub's `check`")
    expect(pushed.output).toContain(`Scoped check passed; CI runs the rest.`)
    expect(await repo.installs()).toEqual([FROZEN_INSTALL])
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      call(`ts:check`),
      testRun(`libs/x.test.ts`),
    ])
    expect(await repo.slots()).toBe(0)
    expect(await marked(repo)).toBe(0)
  }))

Deno.test(`an ordinary push to spy4x/seed runs the changed tests and no rules`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`tests/rule.test.ts`])
    await repo.git([`switch`, `-qc`, `feature`])
    await commitFiles(repo, [`tests/x.test.ts`])
    expect((await push(repo, SEED)).code).toBe(0)
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(`tests/x.test.ts`),
      testRun(`tests/x.test.ts`),
    ])
  }))

Deno.test(`an ordinary push to another repository still runs the rules`, () =>
  withRepo(async (repo) => {
    await onMain(repo, [`tests/rule.test.ts`])
    await repo.git([`switch`, `-qc`, `feature`])
    await commitFiles(repo, [`src/x.ts`])
    expect((await hook(repo, `git@github.com:example/product.git`)).code).toBe(0)
    expect(await repo.calls()).toEqual([
      ...SCOPED_CHECK,
      typeCheck(`src/x.ts`),
      call(`test --no-check tests/rule.test.ts`),
    ])
  }))

Deno.test(`a red whole type check refuses the push to spy4x/seed`, () =>
  withRepo(async (repo) => {
    await lockChange(repo)
    repo.red(`ts:check`, `TS2322 [ERROR]: Type mismatch`)
    const pushed = await push(repo, SEED)
    expect(pushed.code).not.toBe(0)
    expect(pushed.output).toContain(`Push refused: check is red in: ts:check.`)
  }))

Deno.test(`a deleted post pushed to spy4x/seed gets the whole type check, not the full check`, () =>
  withRepo(async (repo) => {
    const post = `libs/server/blog/seed-posts/a.md`
    await onMain(repo, [post])
    await repo.git([`switch`, `-qc`, `feature`])
    await repo.git([`rm`, `-q`, post])
    await repo.git([`commit`, `-qm`, `delete`])
    expect((await push(repo, SEED)).code).toBe(0)
    expect(await repo.calls()).toEqual([...SCOPED_CHECK, call(`ts:check`)])
  }))

for (
  const url of [
    `git@github.com:spy4x/seed`,
    SEED,
    `ssh://git@github.com/spy4x/seed`,
    `ssh://git@github.com/spy4x/seed.git`,
    `https://github.com/spy4x/seed`,
    `https://github.com/spy4x/seed.git`,
  ]
) {
  Deno.test(`${url} is Seed's own repository`, () =>
    withRepo(async (repo) => {
      await lockChange(repo)
      expect((await hook(repo, url)).code).toBe(0)
      expect(await repo.calls()).toEqual([...SCOPED_CHECK, call(`ts:check`)])
    }))
}

for (
  const url of [
    `git@github.com:example/product.git`,
    `git@github.com:spy4x/seed-foo.git`,
    `https://github.com/spy4x/seed/fork`,
    `https://github.com/example/spy4x/seed.git`,
    `https://example.com/spy4x/seed.git`,
    `git@github.com:spy4x/pursekin.git`,
    ``,
  ]
) {
  Deno.test(`a push to "${url}" keeps the full check`, () =>
    withRepo(async (repo) => {
      await lockChange(repo)
      expect((await hook(repo, url)).code).toBe(0)
      expect(await repo.calls()).toEqual(FULL_CHECK)
      expect(await marked(repo)).toBe(1)
    }))
}

for (
  const [name, arrange] of [
    [`FULL_CHECK=1`, (repo: Repo) => Promise.resolve(repo.fullCheck())],
    [`a runner that cannot answer`, (repo: Repo) => Promise.resolve(repo.failRunner())],
    [`a path git quotes`, (repo: Repo) => commitFiles(repo, [`a"b.ts`])],
    [`no origin/main`, async (repo: Repo) => {
      await repo.git([`update-ref`, `-d`, `refs/remotes/origin/main`])
    }],
  ] as const
) {
  Deno.test(`${name} still runs the full check on a push to spy4x/seed`, () =>
    withRepo(async (repo) => {
      await lockChange(repo)
      await arrange(repo)
      expect((await push(repo, SEED)).code).toBe(0)
      expect(await repo.calls()).toEqual(FULL_CHECK)
      expect(await repo.slots()).toBe(1)
    }))
}
