/// <reference lib="deno.ns" />
/**
 * `deno task screens <route> [--admin | --site] [--as guest|user|operator] [--state <name>]`: saves
 * one route of the SPA, the admin app or the public website as screenshots in English and Arabic,
 * light and dark, at 390, 360 and 1440 px, into a new folder under `e2e/results/screens/` that it
 * prints. It runs `e2e/screen-walk.e2e.ts` on the stack of its own that `deno task e2e:local`
 * starts, with `E2E_SITE=1` for the website so that stack builds and serves it too, so a screen
 * needs no spec to be looked at. `--state` prepares the account first (`WALK_USAGE` lists them).
 */
import { fromFileUrl } from "@std/path"
import { parseWalkArgs, WALK_ENV, WALK_USAGE } from "../../e2e/fixtures/screen-walk.ts"

const ROOT = fromFileUrl(new URL(`../../`, import.meta.url))

let walk
try {
  walk = parseWalkArgs(Deno.args, `${ROOT}e2e/results/screens`, new Date())
} catch (error) {
  console.error(error instanceof Error ? error.message : `${error}\n${WALK_USAGE}`)
  Deno.exit(2)
}
const state = walk.state ? ` in the ${walk.state} state` : ``
console.log(`screens: ${walk.app} ${walk.route} as ${walk.role}${state}, into ${walk.out}`)
const { code } = await new Deno.Command(`bash`, {
  args: [`infra/scripts/e2e-local.sh`, `e2e/screen-walk.e2e.ts`],
  cwd: ROOT,
  env: { [WALK_ENV]: JSON.stringify(walk), ...(walk.app === `site` ? { E2E_SITE: `1` } : {}) },
  stdout: `inherit`,
  stderr: `inherit`,
}).spawn().status
let shots = 0
try {
  shots = [...Deno.readDirSync(walk.out)].filter((entry) => entry.name.endsWith(`.png`)).length
} catch {
  // A run that failed before its first screenshot made no folder.
}
console.log(`screens: ${shots} screenshots in ${walk.out}`)
Deno.exit(code)
