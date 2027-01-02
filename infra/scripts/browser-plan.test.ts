/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { changedFiles, needsFull, PATH_OUTPUTS, pathOutputs, specsOutput } from "./browser-plan.ts"

/** Files of changes that skip the slow jobs: a feature, its tests, a guide, a translation. */
const ORDINARY = [
  `apps/api/features/notes/handlers.ts`,
  `apps/api/features/tags/transports.test.ts`,
  `apps/mpa/islands/search.tsx`,
  `apps/spa/src/views/NotesView.tsx`,
  `apps/spa/src/state/groups.ts`,
  `libs/server/notes/postgres-note-repository.ts`,
  `libs/ui/shell/search-palette.tsx`,
  `libs/ui/notes/design.tsx`,
  `libs/server/signals/summary.ts`,
  `e2e/tags.e2e.ts`,
  `i18n/app/notes/en.ts`,
  `infra/scripts/video-cut.ts`,
  `README.md`,
  `docs/billing.md`,
]

/** Files of changes that run every slow job before the merge, by what makes them high-risk. */
const HIGH_RISK: Record<string, string[]> = {
  migrations: [
    `libs/server/db/migrations/2027_01_25_0001_subscription_paid_dates.sql`,
    `libs/server/db/schema.sql`,
    `infra/scripts/db-migrate.ts`,
    `tests/integration/migrations.ts`,
    `infra/postgres/Dockerfile`,
  ],
  payments: [
    `libs/server/billing/admin-billing.ts`,
    `libs/domain/billing/plans.ts`,
    `apps/api/routes/billing-webhook.ts`,
    `apps/spa/src/views/BillingViews.tsx`,
    `apps/spa/src/state/referral.ts`,
    `apps/mpa/routes/[[lang]]/pricing.tsx`,
    `e2e/plan-limits.e2e.ts`,
  ],
  "sign-in": [
    `libs/server/auth/sessions.ts`,
    `libs/domain/identity/oauth.ts`,
    `libs/platform/owed-sign-out.ts`,
    `libs/ui/auth/two-factor.ts`,
    `libs/ui/profile/profile-security.tsx`,
    `libs/server/jobs/email-code-mail.ts`,
    `libs/server/api-tokens/api-tokens.ts`,
    `apps/api/routes/auth.ts`,
    `apps/api/routes/users.ts`,
    `apps/api/routes/view-as.ts`,
    `apps/spa/src/views/SignInCodeView.tsx`,
    `apps/spa/src/views/ConfirmSignUpView.tsx`,
    `apps/spa/src/views/UnsentSignOut.tsx`,
    `e2e/passkeys.e2e.ts`,
    `libs/ui/auth/TOTPView.tsx`,
  ],
  "code that acts on sign-in or billing under another name": [
    `apps/admin/src/modules/groups/state.ts`,
    `apps/api/features/groups/free-group-cap.ts`,
    `apps/api/routes/admin/+routes.ts`,
    `apps/api/routes/admin/blog-videos.ts`,
    `apps/api/routes/admin/demo-guard.ts`,
    `apps/api/routes/admin/groups.ts`,
    `apps/api/routes/dev.ts`,
    `apps/api/routes/group-files.ts`,
    `apps/api/routes/ws.ts`,
    `apps/api/telegram/bot.ts`,
    `apps/spa/src/realtime/index.ts`,
    `apps/spa/src/state/realtime-call.ts`,
    `apps/spa/src/views/AppShell.tsx`,
    `apps/spa/src/views/GroupEditorView.tsx`,
    `apps/spa/src/views/ProfileView.tsx`,
    `apps/spa/src/views/profile-deletion.ts`,
    `libs/domain/groups/group.ts`,
    `libs/server/groups/admin-group-actions.ts`,
    `libs/server/groups/group-lifecycle.ts`,
    `libs/server/groups/group-membership.ts`,
    `libs/server/groups/purge-deleted-groups.ts`,
    `libs/server/jobs/cleanup.ts`,
    `libs/server/mail/mail.ts`,
    `libs/ui/admin/frame.tsx`,
    `libs/ui/admin/groups-detail.tsx`,
    `libs/ui/groups/group-transfer.tsx`,
    `libs/ui/profile/profile-screen.tsx`,
    `libs/ui/profile/profile-telegram.tsx`,
  ],
  "the code they run on": [
    `apps/api/app.ts`,
    `apps/api/cqrs/actor.ts`,
    `apps/api/middlewares/mutation-guards.ts`,
    `apps/api/services/config.ts`,
    `apps/api/features/operation-buses.ts`,
    `apps/api/routes/mount-workspace.ts`,
    `apps/api/routes/admin/mount.ts`,
    `apps/worker/+main.ts`,
    `apps/spa/src/app.tsx`,
    `apps/spa/src/state/api.ts`,
    `apps/admin/src/state.ts`,
    `libs/server/http/client-ip.ts`,
    `libs/server/jobs/wiring.ts`,
  ],
  "the file store": [
    `libs/server/files/files.ts`,
    `tests/files/garage.test.ts`,
  ],
  "dependencies and setup": [
    `deno.jsonc`,
    `deno.lock`,
    `linked.txt`,
    `package.json`,
    `libs/ui/deno.json`,
    `.dockerignore`,
    `Dockerfile.base`,
    `apps/mpa/dockerfile.prod`,
    `infra/compose/compose.prod.yml`,
    `infra/configs/garage.toml`,
    `infra/envs/.env.example`,
    `infra/backup/backup.sh`,
    `apps/spa/nginx.conf`,
  ],
  "CI itself": [
    `.github/workflows/browser.yml`,
    `.woodpecker/ci.yml`,
    `infra/scripts/browser-plan.ts`,
    `infra/scripts/e2e-local-plan.ts`,
    `playwright.config.ts`,
    `e2e/mpa/run.sh`,
    `tests/files/run.sh`,
    `tests/runtimes/smoke.sh`,
  ],
}

Deno.test(`an ordinary change runs no slow job`, () => {
  for (const file of ORDINARY) {
    expect({ file, full: needsFull([file]) }).toEqual({ file, full: false })
  }
  expect(needsFull(ORDINARY)).toBe(false)
})

for (const [risk, files] of Object.entries(HIGH_RISK)) {
  Deno.test(`a change to ${risk} runs every slow job, also among ordinary files`, () => {
    for (const file of files) {
      expect({
        file,
        alone: needsFull([file]),
        mixed: needsFull([...ORDINARY, file, ...ORDINARY]),
      }).toEqual({ file, alone: true, mixed: true })
    }
  })
}

Deno.test(`an empty list of changed files runs every slow job`, () => {
  expect(needsFull([])).toBe(true)
})

Deno.test(`the smoke job is told only the changed specs, as one line of JSON`, () => {
  expect(specsOutput([
    `e2e/tags.e2e.ts`,
    `e2e/mpa/site.mpa.ts`,
    `e2e/fixtures/app.ts`,
    `apps/a.ts`,
    `e2e/a\nb.e2e.ts`,
  ])).toBe(`specs=["e2e/tags.e2e.ts","e2e/a\\nb.e2e.ts"]`)
  expect(specsOutput([])).toBe(`specs=[]`)
})

Deno.test(`a changed spec reaches the smoke run through both scripts`, async () => {
  const root = fromFileUrl(new URL(`../../`, import.meta.url))
  const dir = await Deno.makeTempDir()
  const run = async (command: string, args: string[], cwd: string, env = {}) => {
    const { success, stdout, stderr } = await new Deno.Command(command, { args, cwd, env }).output()
    if (!success) throw new Error(new TextDecoder().decode(stderr))
    return new TextDecoder().decode(stdout)
  }
  try {
    const commit = `git add . && git -c user.name=t -c user.email=t@example.com commit -qm t`
    await run(`bash`, [
      `-ec`,
      `git init -q; echo > a; ${commit}; mkdir e2e; echo > e2e/tags.e2e.ts; ${commit}`,
    ], dir)
    const output = `${dir}/output`
    await run(
      `deno`,
      [
        `run`,
        `--node-modules-dir=none`,
        `-A`,
        `${root}infra/scripts/browser-plan.ts`,
      ],
      dir,
      { GITHUB_OUTPUT: output },
    )
    const written = await Deno.readTextFile(output)
    const slow = [`lighthouse`, `pages`, `smoke`, `integration`, `runtimes`, `files`]
    const byPath = Object.keys(PATH_OUTPUTS)
    expect(written.split(`\n`).slice(0, -2))
      .toEqual([...slow, ...byPath].map((name) => `${name}=false`))
    const specs = written.match(/^specs=(.*)$/m)?.[1]
    expect(specs).toBe(`["e2e/tags.e2e.ts"]`)
    const passes = await run(
      `deno`,
      [
        `run`,
        `-A`,
        `infra/scripts/e2e-local-plan.ts`,
        ``,
        `--smoke`,
        `--changed`,
      ],
      root,
      { CI_PIPELINE_FILES: specs },
    )
    expect(passes.split(`\n`)).toContain(`arg tags.e2e.ts`)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`a file moved away from a high-risk path still counts there, and a non-ASCII name stays as it is`, async () => {
  const dir = await Deno.makeTempDir()
  const git = async (...args: string[]) => {
    const { success, stderr } = await new Deno.Command(`git`, {
      args: [`-c`, `user.name=t`, `-c`, `user.email=t@example.com`, ...args],
      cwd: dir,
    }).output()
    if (!success) throw new Error(new TextDecoder().decode(stderr))
  }
  try {
    await git(`init`, `-q`)
    await git(`config`, `diff.renames`, `true`)
    await Deno.mkdir(`${dir}/billing`)
    await Deno.writeTextFile(`${dir}/billing/a.ts`, `export const a = 1\n`)
    await git(`add`, `.`)
    await git(`commit`, `-qm`, `one`)
    await Deno.mkdir(`${dir}/notes`)
    await git(`mv`, `billing/a.ts`, `notes/a.ts`)
    await Deno.writeTextFile(`${dir}/café.md`, `a\n`)
    await git(`add`, `.`)
    await git(`commit`, `-qm`, `two`)
    const changed = await changedFiles(dir)
    expect(changed.sort()).toEqual([`billing/a.ts`, `café.md`, `notes/a.ts`])
    expect(needsFull(changed)).toBe(true)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`a diff git cannot make fails the plan instead of skipping the jobs`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    await expect(changedFiles(dir)).rejects.toThrow(`git diff failed`)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

const ciYml = await Deno.readTextFile(
  fromFileUrl(new URL(`../../.woodpecker/ci.yml`, import.meta.url)),
)
const needed = (changed: string[]) =>
  Object.entries(pathOutputs(ciYml, changed)).filter(([, run]) => run).map(([name]) => name)
const EVERY = [`restore`, `alerts`, `images`, `data`, `android`, `video`]

Deno.test(`a job with paths of its own runs only when its Woodpecker step's paths change`, () => {
  const cases: [string, string[]][] = [
    [`apps/api/features/notes/handlers.ts`, []],
    [`infra/postgres/Dockerfile`, [`restore`, `data`]],
    [`infra/configs/alerts.yml`, [`alerts`]],
    [`infra/configs/README.md`, []],
    [`apps/api/dockerfile`, [`images`]],
    [`apps/android/capacitor.config.ts`, [`android`]],
    [`infra/scripts/video-cut.ts`, [`video`]],
    [`deno.jsonc`, [`images`, `android`, `video`]],
    // A change to either CI's workflow proves every job.
    [`.woodpecker/ci.yml`, EVERY],
    [`.github/workflows/browser.yml`, EVERY],
  ]
  for (const [file, jobs] of cases) {
    expect({ file, jobs: needed([file]) }).toEqual({ file, jobs })
  }
  // An empty list says nothing about the change.
  expect(needed([])).toEqual(EVERY)
})

Deno.test(`a step the plan cannot find in ci.yml fails the plan instead of skipping its job`, () => {
  expect(() => pathOutputs(`steps: {}`, [`a.ts`])).toThrow(`backup-restore`)
})
