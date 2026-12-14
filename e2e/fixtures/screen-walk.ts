/**
 * The screen walk (`deno task screens`): one route of the SPA, the admin app or the public website
 * saved as screenshots in English and Arabic, light and dark, at every width of {@link WIDTHS}, so
 * looking at a screen needs no spec of its own. `infra/scripts/screen-walk.ts` parses the arguments
 * with {@link parseWalkArgs} and hands the result to `e2e/screen-walk.e2e.ts` in {@link WALK_ENV}.
 */

/** Who looks at the route: nobody signed in, a new account, or a new operator. */
export type WalkRole = `guest` | `user` | `operator`

/** Which app serves the route: `site` is the public website (`apps/mpa`). */
export type WalkApp = `spa` | `admin` | `site`

/** One screen walk. */
export interface Walk {
  /** The path to open, such as `/notes` or `/users?page=2`. */
  route: string
  app: WalkApp
  role: WalkRole
  /** The absolute folder the screenshots go to. */
  out: string
}

/** The variable that carries a {@link Walk} as JSON from the task to the spec. */
export const WALK_ENV = `SCREEN_WALK`

export const LANGUAGES = [`en`, `ar`] as const
export const THEMES = [`light`, `dark`] as const
/** Two phone widths and a desktop width. */
export const WIDTHS = [390, 360, 1440] as const

export const WALK_USAGE =
  `Usage: deno task screens <route> [--admin | --site] [--as guest|user|operator]
  <route>   the path to open, such as /notes
  --admin   open it in the admin app; the default role is then operator
  --site    open it on the public website, as a guest; Arabic is the route under /ar,
            so a page whose Arabic address differs (a translated blog post) shows
            what that /ar path answers
  --as      who is signed in: guest (nobody), user (the SPA's default) or operator`

const ROLES: WalkRole[] = [`guest`, `user`, `operator`]

/**
 * Reads the task's arguments into a walk whose screenshots go to a new folder under `root`, named
 * after the app, the route and `now`. Throws with {@link WALK_USAGE} on anything it does not know,
 * when the admin app is asked for without an operator, since only an operator gets past its
 * sign-in, and when the website is asked for with someone signed in, since it has no sign-in.
 */
export function parseWalkArgs(args: string[], root: string, now: Date): Walk {
  let route = ``
  let app: WalkApp = `spa`
  let role: WalkRole | undefined
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === `--admin` || arg === `--site`) {
      if (app !== `spa`) fail(`--admin or --site, not both`)
      app = arg === `--admin` ? `admin` : `site`
    } else if (arg === `--as`) {
      const value = args[++i]
      if (!ROLES.includes(value as WalkRole)) fail(`--as takes guest, user or operator`)
      role = value as WalkRole
    } else if (arg.startsWith(`/`) && !route) route = arg
    else fail(`unknown argument "${arg}"`)
  }
  if (!route) fail(`a route that starts with / is required`)
  role ??= app === `admin` ? `operator` : app === `site` ? `guest` : `user`
  if (app === `admin` && role === `user`) fail(`the admin app lets only an operator in`)
  if (app === `site` && role !== `guest`) fail(`the website has no sign-in; leave --as out`)
  return { route, app, role, out: walkFolder(root, app, route, now) }
}

/**
 * The website's address of `route` in `language`: Arabic is the same path under `/ar`
 * (`apps/mpa/routes/[[lang]]`), so `/` becomes `/ar` and `/features?x=1` `/ar/features?x=1`.
 */
export function siteRoute(route: string, language: (typeof LANGUAGES)[number]): string {
  return language === `en` ? route : `/${language}${route.replace(/^\/(?=[?#]|$)/, ``)}`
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
