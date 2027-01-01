/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { parse } from "@std/jsonc"

/**
 * What the copied scripts import. The whole import map would make each run ask the npm registry
 * about every package in it, and one dropped answer failed main. The runs get a registry
 * that refuses, so a needed npm package fails the test every time.
 */
const USED_IMPORTS = ["@std/path", "@spy4x/platform"]

Deno.test("check:all checks each root once and keeps standalone test grants", async () => {
  const { tasks, exclude, test, imports } = parse(await Deno.readTextFile("deno.jsonc")) as {
    tasks: Record<string, { command: string }>
    exclude: string[]
    test: object
    imports: Record<string, string>
  }
  const file = "i18n/sample.test.ts"
  const cwd = await Deno.makeTempDir()
  try {
    const roots = [
      "apps",
      "bench",
      "docs/screenshots",
      "e2e",
      "i18n",
      "infra/scripts",
      "libs",
      "media/demo/recipe",
      "tests",
    ]
    for (const root of roots) await Deno.mkdir(`${cwd}/${root}`, { recursive: true })
    const scripts = ["type-check.ts", "skipped-paths.ts", "test.ts", "test-stopped.ts"]
    for (
      const name of [
        ...scripts,
        "test-capture.ts",
        "test-failures.ts",
        "test-readers.ts",
        "check.ts",
      ]
    ) {
      await Deno.copyFile(`infra/scripts/${name}`, `${cwd}/infra/scripts/${name}`)
    }
    // Exercise the real check:all steps on a single test, without starting the full suite.
    tasks.test.command += ` ${file}`
    tasks["lint:check"].command = tasks["fmt:check"].command = "true"
    // The copy has no lockfile, which is what lets the repository use a version released today.
    const used = Object.fromEntries(USED_IMPORTS.map((name) => [name, imports[name]]))
    const config = { tasks, exclude, test, imports: used, minimumDependencyAge: "0" }
    await Deno.writeTextFile(`${cwd}/deno.json`, JSON.stringify(config))
    const run = async (task: string) => {
      const { success, stdout, stderr } = await new Deno.Command("deno", {
        cwd,
        args: ["task", task],
        env: { NO_COLOR: "1", NPM_CONFIG_REGISTRY: "http://127.0.0.1:1" },
      }).output()
      const decoder = new TextDecoder()
      return { success, output: decoder.decode(stdout) + decoder.decode(stderr) }
    }
    const broken = [file, "infra/scripts/a.ts", "bench/task.ts", "i18n/en.ts", "tests/a.test.ts"]
    for (const path of broken) {
      await Deno.writeTextFile(`${cwd}/${path}`, 'export const bad: number = "oops"\n')
    }
    const combined = await run("check:all")
    expect(combined.success).toBe(false)
    for (const path of broken) expect(combined.output).toContain(`${path}:1:`)
    expect(combined.output.match(/TS2322/g)).toHaveLength(broken.length)
    const standalone = await run("test")
    expect(standalone.success).toBe(false)
    expect(standalone.output).toContain("TS2322")
    const runtime = await run("test:runtime")
    expect(runtime.success).toBe(true)

    await Deno.writeTextFile(
      `${cwd}/${file}`,
      `Deno.test("catalog access", () => {
        Deno.readTextFileSync("i18n/en.ts")
        Deno.env.get("SECRET")
      })`,
    )
    for (const task of ["test", "test:runtime"]) {
      const result = await run(task)
      expect(result.success).toBe(false)
      expect(result.output).toContain("Requires env access")
    }
  } finally {
    await Deno.remove(cwd, { recursive: true })
  }
})
