/// <reference lib="deno.ns" />
/**
 * `deno task check:all`: runs the given tasks at once, lets every one finish, and ends with
 * `Checks passed!` or a line for each that failed, so one run shows every failure. SIGINT, SIGTERM
 * and SIGHUP are passed on to the tasks.
 */

const parts = Deno.args
if (!parts.length) {
  console.error(`Usage: deno run --allow-run=deno infra/scripts/check.ts <task>...`)
  Deno.exit(2)
}

let stopped = false
const children: Deno.ChildProcess[] = []
for (const signal of [`SIGINT`, `SIGTERM`, `SIGHUP`] as const) {
  Deno.addSignalListener(signal, () => {
    stopped = true
    for (const child of children) {
      try {
        child.kill(signal)
      } catch (error) {
        // It had already ended.
        if (!(error instanceof TypeError)) throw error
      }
    }
  })
}
for (const part of parts) {
  children.push(new Deno.Command(`deno`, { args: [`task`, part] }).spawn())
}

const statuses = await Promise.all(children.map((child) => child.status))
const failed = statuses.flatMap(({ success, signal }, index) => {
  if (success) return []
  const part = parts[index]
  return [`  ${part}: deno task ${part}${signal ? ` (killed by ${signal})` : ``}`]
})
if (failed.length || stopped) {
  console.log(`\ncheck: FAILED | ${failed.length} of ${parts.length} steps failed`)
  for (const line of failed) console.log(line)
  Deno.exit(1)
}
console.log(`\nChecks passed!`)
Deno.exit(0)
