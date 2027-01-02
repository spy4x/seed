/**
 * Says whether `.github/workflows/browser.yml` runs its slow jobs (`lighthouse`, `browser-pages`,
 * `e2e-smoke`, `integration`, `runtimes` and `file-store`) for a pull request, from the files it
 * changes, and names the changed specs `e2e-smoke` runs beside the smoke set. A high-risk change
 * runs them all before the merge. Any other change runs none: the hourly run on `main` covers it.
 * It also says which of the jobs with paths of their own run, reading those from `ci.yml`.
 * Runs on the pull request's merge commit, whose first parent is the base.
 *
 * @module
 */
import { globToRegExp } from "@std/path"
import { parse } from "@std/yaml"
import { specPaths } from "./e2e-local-plan.ts"
import { list, type PathCondition, pathHolds } from "./woodpecker-path.ts"

/** The workflow's outputs that say whether a slow job runs. They all get the same answer. */
export const SLOW_OUTPUTS = [`lighthouse`, `pages`, `smoke`, `integration`, `runtimes`, `files`]

/**
 * Names of sign-in, payment and migration code, wherever it lives. They match whole words of a
 * path, with `SignInView` read as `sign-in-view`, so a new file is covered by its name.
 */
const HIGH_RISK_NAMES = new RegExp(
  `(?<![a-z])(?:${
    [
      // Sign-in, accounts and what an account may do.
      `auth|oauth|mcp|sign(?:ed)?-(?:in|up|out)|session|password|passkey|authenticator|totp|otp`,
      `login|logout|mfa|2fa|webauthn`,
      `two-factor|recovery|verification|code|email|bot-check|security|provider|hand-?off|identity`,
      `user|account|guest|operator|view-as|support-view|approval|grant|invitation|invite`,
      `role|permission|token|credential|device`,
      // Payments.
      `billing|stripe|payment|paid|pric(?:e|ing)|plan|entitlement|purchase|subscription|referral`,
      `gift|founding|checkout|seat|refund|invoice`,
      // Migrations and the database itself.
      `db|database|migrat(?:e|ion)|schema`,
    ].join(`|`)
  })s?(?![a-z])`,
)

/**
 * Files with other names that sign-in, payments and migrations run on, that only a slow job tests
 * in full, or that decide what runs.
 */
const HIGH_RISK_PATHS = [
  // The API, worker and app code every request or job passes through.
  `apps/api/*`,
  `apps/api/{cqrs,middlewares,services}/**`,
  `apps/api/features/*`,
  `apps/api/routes/**/mount*`,
  `apps/worker/+main.ts`,
  `apps/{admin,spa}/src/{app,main}.tsx`,
  `apps/admin/src/state.ts`,
  `apps/spa/src/state/api.ts`,
  `libs/server/http/**`,
  `libs/server/jobs/{jobs,registry,wiring}.ts`,
  // Code that signs people in or out, checks what they may do, or changes what they pay, under a
  // name that does not say so. Group code hands billing over and holds the role checks.
  `{libs/domain,libs/server,apps/api/features}/groups/**`,
  `apps/admin/src/modules/groups/**`,
  `apps/api/routes/admin/{+routes,blog-videos,demo-guard,groups}.ts`,
  `apps/api/routes/{dev,group-files,ws}.ts`,
  `apps/api/telegram/**`,
  `apps/spa/src/realtime/**`,
  `apps/spa/src/state/realtime-call.ts`,
  `apps/spa/src/views/{AppShell,GroupEditorView,ProfileView}.tsx`,
  `apps/spa/src/views/profile-deletion.ts`,
  `libs/server/jobs/cleanup.ts`,
  `libs/server/mail/mail.ts`,
  `libs/ui/admin/{frame,groups-detail}.tsx`,
  `libs/ui/groups/group-transfer.tsx`,
  `libs/ui/profile/{profile-screen,profile-telegram}.tsx`,
  // The file store: only `file-store` checks the signed upload addresses against a real one.
  `libs/server/files/**`,
  `tests/files/**`,
  // Dependencies, images and the server's setup.
  `apps/*/nginx.conf`,
  `**/deno.json`,
  `deno.jsonc`,
  `deno.lock`,
  `linked.txt`,
  `package.json`,
  `vendor/**`,
  `.dockerignore`,
  `**/[Dd]ockerfile*`,
  `infra/{backup,ci,compose,configs,deploy,envs,postgres}/**`,
  // What CI runs and how.
  `.github/workflows/**`,
  `.woodpecker/**`,
  `infra/scripts/{browser-plan,close-fds,container-provider,e2e-local,e2e-switched,test-integration}*`,
  `**/playwright.config.ts`,
  `{e2e,tests}/**/*.sh`,
].map((glob) => globToRegExp(glob, { globstar: true }))

/**
 * Whether a pull request that changes the `changed` files runs every slow job. One high-risk file
 * is enough, and so is an empty list, which says nothing about the change. Markdown is never
 * high-risk.
 */
export function needsFull(changed: string[]): boolean {
  return changed.length === 0 || changed.some((file) => {
    if (file.endsWith(`.md`)) return false
    const words = file.replace(/([a-z0-9])([A-Z])|([A-Z])(?=[A-Z][a-z])/g, `$1$3-$2`).toLowerCase()
    return HIGH_RISK_NAMES.test(words) || HIGH_RISK_PATHS.some((path) => path.test(file))
  })
}

/**
 * The outputs for the jobs that run only when their own paths change, and the `.woodpecker/ci.yml`
 * step that holds those paths, which Woodpecker uses for every product that runs the step there.
 * Steps of one output share one list (tests/github-browser-workflow.test.ts).
 */
export const PATH_OUTPUTS = {
  restore: `backup-restore`,
  alerts: `alert-rules`,
  images: `image-base`,
  data: `image-backup`,
  android: `android`,
  video: `video`,
}

interface CiConfig {
  steps?: Record<string, { when?: { event?: string; path?: PathCondition }[] }>
}

/** Which of `PATH_OUTPUTS`' jobs the `changed` files need, by the paths in `ciYml`. */
export function pathOutputs(ciYml: string, changed: string[]): Record<string, boolean> {
  const { steps } = parse(ciYml) as CiConfig
  // `ci.yml` lists itself. A change to the GitHub workflow has to prove its jobs too.
  const workflow = changed.includes(`.github/workflows/browser.yml`)
  return Object.fromEntries(
    Object.entries(PATH_OUTPUTS).map(([output, step]) => {
      const path = list(steps?.[step]?.when).find(({ event }) => event === `pull_request`)?.path
      if (!path) throw new Error(`No pull_request path for ${step} in .woodpecker/ci.yml`)
      return [output, workflow || pathHolds(path, changed)]
    }),
  )
}

/** The output line that tells the `e2e-smoke` job which specs the `changed` files hold. */
export function specsOutput(changed: string[]): string {
  return `specs=${JSON.stringify(specPaths(changed))}`
}

/** The files the merge commit checked out in `cwd` changes. A moved file counts in both places. */
export async function changedFiles(cwd = `.`): Promise<string[]> {
  const { success, stdout, stderr } = await new Deno.Command(`git`, {
    args: [`diff`, `--name-only`, `--no-renames`, `-z`, `HEAD^1`, `HEAD`],
    cwd,
  }).output()
  if (!success) throw new Error(`git diff failed: ${new TextDecoder().decode(stderr)}`)
  return new TextDecoder().decode(stdout).split(`\0`).filter(Boolean)
}

if (import.meta.main) {
  const output = Deno.env.get(`GITHUB_OUTPUT`)
  if (!output) throw new Error(`GITHUB_OUTPUT is not set`)
  const changed = await changedFiles()
  const full = needsFull(changed)
  const ciYml = await Deno.readTextFile(new URL(`../../.woodpecker/ci.yml`, import.meta.url))
  const lines = [
    ...SLOW_OUTPUTS.map((name) => `${name}=${full}`),
    ...Object.entries(pathOutputs(ciYml, changed)).map(([name, run]) => `${name}=${run}`),
    specsOutput(changed),
  ].join(`\n`)
  console.log(`Changed: ${JSON.stringify(changed)}\n${lines}`)
  await Deno.writeTextFile(output, `${lines}\n`, { append: true })
}
