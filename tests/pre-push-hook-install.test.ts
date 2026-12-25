/// <reference lib="deno.ns" />
/**
 * Tests for the deadline `.githooks/pre-push` puts on each install attempt, on a host with
 * `timeout` and on one without. The other install tests are in `tests/pre-push-hook.test.ts`.
 */
import { expect } from "@std/expect"
import { change, commitFiles, FROZEN_INSTALL, withRepo } from "./pre-push-hook-fixture.ts"

Deno.test({
  name: `a stalled install is killed at its five-minute deadline and tried again`,
  // It kills the install with the real `timeout`, which a host such as macOS lacks.
  ignore: Deno.build.os !== `linux`,
  fn: () =>
    withRepo(async (repo) => {
      await change(repo)
      repo.stallInstall(1)
      const push = await repo.git([`push`, `origin`, `feature`], 0)
      expect(await repo.installs()).toEqual([FROZEN_INSTALL, FROZEN_INSTALL])
      // `--foreground` keeps the install in the push's process group, so Ctrl-C reaches it.
      expect(await repo.limits()).toEqual([`--foreground 300`, `--foreground 300`])
      expect(await repo.sleeps()).toEqual([`10`])
      expect(push.code).toBe(0)
    }),
})

Deno.test(`on a host without timeout the push installs with no deadline and goes through`, () =>
  withRepo(async (repo) => {
    await repo.git([`switch`, `-qc`, `feature`])
    await commitFiles(repo, [`compose.yml`])
    await repo.withoutTimeout()
    const push = await repo.git([`push`, `origin`, `feature`], 0)
    expect(push.output).not.toContain(`not found`)
    expect(push.code).toBe(0)
    expect(await repo.installs()).toEqual([FROZEN_INSTALL])
    expect(await repo.limits()).toEqual([])
    expect(await repo.remoteSha(`feature`)).not.toBe(``)
  }))
