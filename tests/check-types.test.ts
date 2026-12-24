/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { parse } from "@std/jsonc"

Deno.test("check:all checks each root once and keeps standalone test grants", async () => {
  const config = parse(await Deno.readTextFile("deno.jsonc")) as {
    tasks: Record<string, { command: string }>
    exclude: string[]
    test: object
    imports: Record<string, string>
    minimumDependencyAge: object
  }
  // The copy resolves as the repository does, or a release under a day old fails to install here.
  const { tasks, exclude, test, imports, minimumDependencyAge } = config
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
    for (const name of ["type-check.ts", "skipped-paths.ts", "test.ts", "test-stopped.ts"]) {
      await Deno.copyFile(`infra/scripts/${name}`, `${cwd}/infra/scripts/${name}`)
    }
    // Exercise the real check dependencies on a single test, without starting the full suite.
    tasks.test.command += ` ${file}`
    tasks["lint:check"].command = tasks["fmt:check"].command = "true"
    await Deno.writeTextFile(
      `${cwd}/deno.json`,
      JSON.stringify({ tasks, exclude, test, imports, minimumDependencyAge }),
    )
    const run = async (task: string) => {
      const { success, stdout, stderr } = await new Deno.Command("deno", {
        cwd,
        args: ["task", task],
        env: { NO_COLOR: "1" },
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
