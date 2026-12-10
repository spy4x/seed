/**
 * The screen walk (`deno task screens`): one route of the SPA or the admin app saved as screenshots
 * in English and Arabic, light and dark, at every width of {@link WIDTHS}, so looking at a screen
 * needs no spec of its own. `infra/scripts/screen-walk.ts` parses the arguments with
 * {@link parseWalkArgs} and hands the result to `e2e/screen-walk.e2e.ts` in {@link WALK_ENV}.
 */
import { WALK_STATES } from "./walk-states.ts"

/** Who looks at the route: nobody signed in, a new account, or a new operator. */
export type WalkRole = `guest` | `user` | `operator`

/** Which app serves the route. */
export type WalkApp = `spa` | `admin`

/** One screen walk. */
export interface Walk {
  /** The path to open, such as `/notes` or `/users?page=2`. */
  route: string
  app: WalkApp
  role: WalkRole
  /** The absolute folder the screenshots go to. */
  out: string
  /** The name of the state, in `WALK_STATES`, to prepare before the shots. */
  state?: string
}

/** The variable that carries a {@link Walk} as JSON from the task to the spec. */
export const WALK_ENV = `SCREEN_WALK`

export const LANGUAGES = [`en`, `ar`] as const
export const THEMES = [`light`, `dark`] as const
/** Two phone widths and a desktop width. */
export const WIDTHS = [390, 360, 1440] as const

const STATES = Object.keys(WALK_STATES)

export const WALK_USAGE =
  `Usage: deno task screens <route> [--admin] [--as guest|user|operator] [--state <name>]
  <route>   the path to open, such as /notes or /groups/:group/billing
  --admin   open it in the admin app; the default role is then operator
  --as      who is signed in: guest (nobody), user (the SPA's default) or operator
  --state   prepare the account first; its :name values fill the route's placeholders
${STATES.map((name) => `    ${name}: ${WALK_STATES[name].description}`).join(`\n`)}`

const ROLES: WalkRole[] = [`guest`, `user`, `operator`]

/**
 * Reads the task's arguments into a walk whose screenshots go to a new folder under `root`, named
 * after the app, the route and `now`. Throws with {@link WALK_USAGE} on anything it does not know,
 * and when the admin app is asked for without an operator, since only an operator gets past its
 * sign-in.
 */
export function parseWalkArgs(args: string[], root: string, now: Date): Walk {
  let route = ``
  let app: WalkApp = `spa`
  let role: WalkRole | undefined
  let state: string | undefined
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === `--admin`) app = `admin`
    else if (arg === `--state`) {
      state = args[++i]
      if (!STATES.includes(state ?? ``)) fail(`--state takes one of: ${STATES.join(`, `)}`)
    } else if (arg === `--as`) {
      const value = args[++i]
      if (!ROLES.includes(value as WalkRole)) fail(`--as takes guest, user or operator`)
      role = value as WalkRole
    } else if (arg.startsWith(`/`) && !route) route = arg
    else fail(`unknown argument "${arg}"`)
  }
  if (!route) fail(`a route that starts with / is required`)
  role ??= app === `admin` ? `operator` : `user`
  if (app === `admin` && role === `user`) fail(`the admin app lets only an operator in`)
  if (state && role === `guest`) fail(`a state needs a signed-in account, not a guest`)
  const walk: Walk = { route, app, role, out: walkFolder(root, app, route, now) }
  return state ? { ...walk, state } : walk
}

/**
 * The route with each `:name` replaced by `params[name]`, URL-encoded: `/groups/:group/billing`.
 * Throws naming a placeholder that has no value.
 */
export function fillRoute(route: string, params: Record<string, string>): string {
  return route.replace(/:([a-zA-Z_]\w*)/g, (_, name: string) => {
    if (!(name in params)) throw new Error(`the route's :${name} has no value from the state`)
    return encodeURIComponent(params[name])
  })
}

/** `<root>/<app>-<route as a slug>-<UTC time>`: `spa-notes-20261201T101500Z`. */
export function walkFolder(root: string, app: WalkApp, route: string, now: Date): string {
  const slug = route.replace(/[^a-zA-Z0-9]+/g, `-`).replace(/^-|-$/g, ``) || `root`
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, ``)
  return `${root.replace(/\/$/, ``)}/${app}-${slug}-${stamp}`
}

/** One screenshot's file: `<out>/ar-dark-390.png`. */
export function shotPath(
  out: string,
  language: (typeof LANGUAGES)[number],
  theme: (typeof THEMES)[number],
  width: number,
): string {
  return `${out}/${language}-${theme}-${width}.png`
}

function fail(reason: string): never {
  throw new Error(`${reason}\n${WALK_USAGE}`)
}
