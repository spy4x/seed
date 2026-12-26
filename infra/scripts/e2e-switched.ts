/// <reference lib="deno.ns" />
/**
 * `deno task e2e:switched`: runs each spec of `SWITCHED_SPECS` with its variables, one `e2e:local`
 * after another, since a switch changes the whole stack. Every spec runs, whether or not one before
 * it failed, and the exit code is 1 when any failed. With `--changed` it runs only the specs a CI
 * run's change touches (`changedSpecs`), which may be none.
 */
import { CHANGED_FLAG, changedSpecs, SWITCHED_SPECS } from "./e2e-local-plan.ts"

const changed = Deno.args.includes(CHANGED_FLAG)
  ? changedSpecs(Deno.env.get(`CI_PIPELINE_FILES`))
  : undefined
const failed: string[] = []
for (const [name, env] of Object.entries(SWITCHED_SPECS)) {
  const spec = `e2e/${name}`
  if (changed && !changed.includes(spec)) continue
  console.log(`e2e:switched: ${spec} with ${JSON.stringify(env)}`)
  const { success } = await new Deno.Command(`deno`, {
    args: [`task`, `e2e:local`, spec],
    env,
    stdout: `inherit`,
    stderr: `inherit`,
  }).spawn().status
  if (!success) failed.push(spec)
}
if (failed.length > 0) {
  console.error(`e2e:switched: failed: ${failed.join(`, `)}`)
  Deno.exit(1)
}
