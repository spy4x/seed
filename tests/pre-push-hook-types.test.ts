/// <reference lib="deno.ns" />
/**
 * Tests that the scoped check of `.githooks/pre-push` can type-check a changed file that uses Deno
 * or Vite globals. The hook's other tests are in `tests/pre-push-hook.test.ts`, which is at the file
 * size limit.
 */
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { pushFiles, SCOPED_CHECK, typeCheck, withRepo } from "./pre-push-hook-fixture.ts"

Deno.test(`a push of the SPA's entry alone type-checks it with the declaration file`, () =>
  withRepo(async (repo) => {
    const push = await pushFiles(repo, [`apps/spa/src/main.tsx`])
    expect(push.code).toBe(0)
    expect(await repo.calls()).toEqual([...SCOPED_CHECK, typeCheck(`apps/spa/src/main.tsx`)])
  }))

Deno.test(`the declaration file types Deno and Vite globals and hides no type error`, async () => {
  const dir = await Deno.makeTempDir({ prefix: `scoped-types-` })
  try {
    const sample = `${dir}/sample.ts`
    const globals =
      `console.log(Deno.args, import.meta.main, import.meta.env.DEV)\nexport const ok = 1\n`
    const check = async (source: string) => {
      await Deno.writeTextFile(sample, source)
      const { success, stderr } = await new Deno.Command(Deno.execPath(), {
        cwd: fromFileUrl(new URL(`..`, import.meta.url)),
        args: [`check`, `--config`, `deno.jsonc`, `infra/scripts/scoped-types.d.ts`, sample],
        env: { NO_COLOR: `1` },
      }).output()
      return { success, errors: new TextDecoder().decode(stderr) }
    }
    const clean = await check(globals)
    expect(clean.success, clean.errors).toBe(true)
    const broken = await check(`${globals}export const bad: number = "oops"\n`)
    expect(broken.success).toBe(false)
    expect(broken.errors).toContain(`TS2322`)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})
