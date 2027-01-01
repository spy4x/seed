/// <reference lib="deno.ns" />
/**
 * The deploy's staging: files go to `<PATH_ON_SERVER>.next`, the images are built there, and only a
 * successful build and migration check switch the live directory over.
 */
import { expect } from "@std/expect"
import { stub } from "@std/testing/mock"
import { shellQuote } from "@spy4x/platform/universal/shell"
import {
  type DeployStep,
  parseDeployArgs,
  planDeploy,
  planFromEnvFile,
  runSteps,
} from "./deploy.ts"

const ENV_FILE = "infra/envs/.env.home"
const COMMIT = "0123456789abcdef0123456789abcdef01234567"
const DENO = `PATH="$HOME/.deno/bin:$PATH" deno`
const REFRESH = /SEED_PACKAGE_REFRESH=[a-f0-9-]+ /

Deno.test("deploy warns once only for bundled monitoring with no alert destination", async () => {
  for (
    const [profiles, url, warnings] of [
      ["monitoring", undefined, 1],
      ["files, monitoring ,monitoring", "", 1],
      [" monitoring ", "   ", 1],
      ["monitoring", "https://notify.example.com", 0],
      ["telemetry", "", 0],
      ["host-monitoring", "", 0],
      [undefined, undefined, 0],
    ] as const
  ) {
    using logged = stub(console, "log")
    const values: Record<string, string> = {
      ENV: "prod",
      SSH_TO_SERVER: "h",
      PATH_ON_SERVER: "/srv/app",
      PROXY_HTTP_HOST_PORT: "80",
      PROXY_HTTPS_HOST_PORT: "443",
    }
    if (profiles !== undefined) values.COMPOSE_PROFILES = profiles
    if (url !== undefined) values.ALERT_NTFY_URL = url
    const steps = await planFromEnvFile(
      ENV_FILE,
      (path) => Promise.resolve(path === ENV_FILE ? values : {}),
    )
    expect(steps).toHaveLength(8)
    expect(logged.calls.filter(({ args }) => args.join(" ").includes("ALERT_NTFY_URL")))
      .toHaveLength(warnings)
  }
})

Deno.test("deploy refuses admin profile without ADMIN_DOMAIN and warns on ADMIN_DOMAIN without admin", async () => {
  const base: Record<string, string> = {
    ENV: "prod",
    SSH_TO_SERVER: "h",
    PATH_ON_SERVER: "/srv/app",
    PROXY_HTTP_HOST_PORT: "80",
    PROXY_HTTPS_HOST_PORT: "443",
  }
  for (const domain of [undefined, "", "   "]) {
    const values: Record<string, string> = { ...base, COMPOSE_PROFILES: "files,admin" }
    if (domain !== undefined) values.ADMIN_DOMAIN = domain
    await expect(
      planFromEnvFile(ENV_FILE, (path) => Promise.resolve(path === ENV_FILE ? values : {})),
    ).rejects.toThrow(
      `${ENV_FILE} has admin in COMPOSE_PROFILES but no ADMIN_DOMAIN`,
    )
  }
  for (
    const [profiles, domain, warnings] of [
      ["admin", "admin.example.com", 0],
      ["files, admin", "admin.example.com", 0],
      ["files", "admin.example.com", 1],
      ["admin-extra", "admin.example.com", 1],
      [undefined, "admin.example.com", 1],
      ["files", "", 0],
      [undefined, undefined, 0],
    ] as const
  ) {
    using logged = stub(console, "log")
    const values: Record<string, string> = { ...base }
    if (profiles !== undefined) values.COMPOSE_PROFILES = profiles
    if (domain !== undefined) values.ADMIN_DOMAIN = domain
    const steps = await planFromEnvFile(
      ENV_FILE,
      (path) => Promise.resolve(path === ENV_FILE ? values : {}),
    )
    expect(steps).toHaveLength(8)
    const adminWarnings = logged.calls.filter(({ args }) => {
      const text = args.join(" ")
      return text.includes("ADMIN_DOMAIN") && text.includes("admin")
    })
    expect(adminWarnings).toHaveLength(warnings)
  }
})

/** The planned step with `label`. */
function step(steps: DeployStep[], label: string): DeployStep {
  const found = steps.find((candidate) => candidate.label === label)
  if (!found) throw new Error(`No step named ${label}`)
  return found
}

Deno.test("planDeploy stages beside the path, with its trailing slashes and leading ~/ dropped", () => {
  const cases = [
    ["/srv/app", "/srv/app"],
    ["/srv/app/", "/srv/app"],
    ["/srv/app//", "/srv/app"],
    ["~/app", "app"],
    ["~/app/", "app"],
  ]
  for (const [given, live] of cases) {
    const [files, envFile, , , , , start] = planDeploy(
      { SSH_TO_SERVER: "h", PATH_ON_SERVER: given },
      ENV_FILE,
    )
    const command = start.args[1].replace(REFRESH, ``)
    expect({ given, files: files.args.at(-1), env: envFile.args.at(-1), start: command })
      .toEqual({
        given,
        files: `h:${live}.next`,
        env: `h:${live}.next/infra/envs/.env`,
        start: `cd '${live}' && ${DENO} task compose up -d --deploy`,
      })
  }
})

Deno.test(`each deploy refreshes Alpine packages once across build and start (#3003)`, () => {
  const values = { SSH_TO_SERVER: `h`, PATH_ON_SERVER: `/srv/app` }
  const seen = new Set<string>()
  for (const commit of [COMMIT, COMMIT, undefined, undefined]) {
    const steps = planDeploy(values, ENV_FILE, commit)
    const build = step(steps, `Building the app`).args[1]
    const refresh = build.match(REFRESH)?.[0]
    if (!refresh) throw new Error(`Missing package refresh in ${build}`)
    expect(step(steps, `Starting the app`).args[1]).toContain(refresh)
    expect(seen.has(refresh)).toBe(false)
    seen.add(refresh)
  }
})

Deno.test("planDeploy builds in the quoted staging path with the configured Deno and the commit", () => {
  const values = { SSH_TO_SERVER: "h", PATH_ON_SERVER: "/srv/my app", DENO_ON_SERVER: "/opt/deno" }
  const build = step(planDeploy(values, ENV_FILE, COMMIT), "Building the app")
  expect({ ...build, args: build.args.map((arg) => arg.replace(REFRESH, ``)) }).toEqual({
    label: "Building the app",
    command: "ssh",
    args: [
      "h",
      `cd '/srv/my app.next' && APP_COMMIT=${COMMIT} PATH="$HOME/.deno/bin:$PATH" /opt/deno task compose build`,
    ],
  })
  const unversioned = step(planDeploy(values, ENV_FILE), "Building the app")
  expect(unversioned.args[1].replace(REFRESH, ``)).toBe(
    `cd '/srv/my app.next' && PATH="$HOME/.deno/bin:$PATH" /opt/deno task compose build`,
  )
})

Deno.test("planDeploy's switch syncs the staged tree into the live path and copies the env file", () => {
  const steps = planDeploy({ SSH_TO_SERVER: "h", PATH_ON_SERVER: "/srv/app" }, ENV_FILE)
  const { command, args: [server, line] } = step(steps, "Switching to the new files")
  expect({ command, server }).toEqual({ command: "ssh", server: "h" })
  expect(line).toBe(
    `rsync -a --checksum --delete '--exclude-from=/srv/app.next/infra/deploy/exclude.txt' ` +
      `'--exclude=.env*' '--exclude=*.env' '--exclude=/${ENV_FILE}' ` +
      `'--exclude=/infra/envs/**' '--exclude=/infra/configs/vapid.json' ` +
      `'--include-from=/srv/app.next/infra/deploy/include.txt' '--exclude=*' ` +
      `'/srv/app.next/' '/srv/app/' && ` +
      `cp -p '/srv/app.next/infra/envs/.env' '/srv/app/infra/envs/.env'`,
  )
  // Without it, rsync would delete the excluded env files, the web push keys and `.volumes`.
  expect(line).not.toContain("--delete-excluded")
})

Deno.test("planDeploy's switch filters the staged tree as the copy filters this checkout", () => {
  const steps = planDeploy({ SSH_TO_SERVER: "h", PATH_ON_SERVER: "/srv/app" }, ENV_FILE)
  const copied = steps[0].args
  const filters = copied.slice(copied.indexOf("--exclude-from=infra/deploy/exclude.txt"), -2)
  const staged = filters.map((arg) => arg.replace(/-from=/, "-from=/srv/app.next/"))
  expect(step(steps, "Switching to the new files").args[1]).toContain(
    `rsync -a --checksum --delete ${staged.map(shellQuote).join(" ")} '/srv/app.next/' '/srv/app/'`,
  )
})

Deno.test("planDeploy keeps a single quote in PATH_ON_SERVER inside one word to build and switch", () => {
  const steps = planDeploy({ SSH_TO_SERVER: "h", PATH_ON_SERVER: "/srv/it's" }, ENV_FILE)
  expect(step(steps, "Building the app").args[1]).toMatch(/^cd '\/srv\/it'\\''s\.next' && /)
  expect(step(steps, "Switching to the new files").args[1]).toContain(
    ` '/srv/it'\\''s.next/' '/srv/it'\\''s/' && cp -p '/srv/it'\\''s.next/infra/envs/.env' ` +
      `'/srv/it'\\''s/infra/envs/.env'`,
  )
})

Deno.test("a refused rollback stops after the staged migration check, before switching or starting", async () => {
  using errors = stub(console, "error")
  const steps = planDeploy({ SSH_TO_SERVER: "h", PATH_ON_SERVER: "~/it's here" }, ENV_FILE)
  const ran: string[] = []
  const code = await runSteps(steps, ({ label }) => {
    ran.push(label)
    return Promise.resolve(label === "Checking migrations" ? 3 : 0)
  })
  expect(code).toBe(3)
  expect(ran.slice(2)).toEqual(["Building the app", "Checking migrations"])
  expect(errors.calls.flatMap((call) => call.args).join(" ")).not.toContain("new files")
  const check = step(steps, "Checking migrations").args[1]
  expect(check).toContain(shellQuote("it's here/.volumes/postgres19"))
  expect(check).toContain(shellQuote("it's here/.volumes/postgres18"))
  expect(check).toContain("--existing-data")
  expect(check).toContain(shellQuote("--deploy=../it's here/infra/compose"))
  expect(check).toContain(
    `cd ${shellQuote("it's here.next")} && ${DENO} task compose check-migrations`,
  )
})

Deno.test("only an explicit reviewed rollback approves both the check and the start", () => {
  const flag = "--allow-missing-migrations"
  expect(() => parseDeployArgs([flag + "=true"])).toThrow("Unknown option")
  expect(parseDeployArgs([flag, ENV_FILE])).toMatchObject({ allowMissing: true })
  const values = { SSH_TO_SERVER: "h", PATH_ON_SERVER: "/srv/app", MIGRATION_ROLLBACK: "reviewed" }
  const approved = planDeploy(values, ENV_FILE, COMMIT, true)
  const normal = planDeploy(values, ENV_FILE)
  for (const label of ["Checking migrations", "Starting the app"]) {
    expect(step(approved, label).args[1]).toContain(flag)
    expect(step(normal, label).args[1]).not.toContain(flag)
  }
})

Deno.test("only --allow-no-backup approves a missing backup, and only for the staged check", () => {
  const flag = "--allow-no-backup"
  const rollback = "--allow-missing-migrations"
  expect(() => parseDeployArgs([flag + "=true"])).toThrow("Unknown option")
  expect(parseDeployArgs([flag, ENV_FILE])).toEqual({
    envFilePath: ENV_FILE,
    allowDirty: false,
    allowMissing: false,
    allowNoBackup: true,
  })
  expect(parseDeployArgs([rollback])).toMatchObject({ allowMissing: true, allowNoBackup: false })
  const values = { SSH_TO_SERVER: "h", PATH_ON_SERVER: "/srv/app" }
  const naming = (word: string, allowMissing: boolean, allowNoBackup: boolean) =>
    planDeploy(values, ENV_FILE, COMMIT, allowMissing, allowNoBackup)
      .filter(({ args }) => args.some((arg) => arg.includes(word))).map(({ label }) => label)
  expect(naming(flag, false, true)).toEqual(["Checking migrations"])
  expect(naming(rollback, false, true)).toEqual([])
  expect(naming(flag, true, false)).toEqual([])
})

Deno.test("a failed start explains recovery after the file switch (#2235)", async () => {
  const steps = planDeploy({ SSH_TO_SERVER: "h", PATH_ON_SERVER: "/srv/app" }, ENV_FILE)
  for (const exit of [3, 255]) {
    using errors = stub(console, "error")
    const code = await runSteps(
      steps,
      ({ label }) => Promise.resolve(label === "Starting the app" ? exit : 0),
    )
    expect(code).toBe(exit)
    const message = errors.calls.flatMap((call) => call.args).join(" ")
    expect(message).toContain(`Starting the app failed (ssh exited with ${exit})`)
    expect(message).toContain("new files")
    expect(message).toContain("If a migration failed")
    expect(message).toContain("API and worker")
    expect(message).toContain("maintenance")
    expect(message).toContain("deno task compose ps --all")
    expect(message).toContain("deno task compose logs migrate")
    expect(message).toContain("deno task deploy with the same env file for retry or rollback")
    expect(message).toContain("docs/deploy-updates.md#roll-back")
    expect(message).toContain("does not undo migrations")
  }
})

for (const exit of [0, 1]) {
  Deno.test(`image prune exit ${exit} completes without recovery advice`, async () => {
    using errors = stub(console, "error")
    const steps = planDeploy({ SSH_TO_SERVER: "h", PATH_ON_SERVER: "/srv/app" }, ENV_FILE)
    const code = await runSteps(
      steps,
      ({ label }) => Promise.resolve(label === "Removing unused images" ? exit : 0),
    )
    expect(code).toBe(0)
    expect(errors.calls).toHaveLength(0)
  })
}

Deno.test("a failed build stops the deploy before the switch", async () => {
  const ran: string[] = []
  const steps = planDeploy({ SSH_TO_SERVER: "h", PATH_ON_SERVER: "/srv/app" }, ENV_FILE)
  const code = await runSteps(steps, ({ label }) => {
    ran.push(label)
    return Promise.resolve(label === "Building the app" ? 2 : 0)
  })
  expect(code).toBe(2)
  expect(ran).toEqual([
    "Copying files",
    `Copying ${ENV_FILE} to infra/envs/.env`,
    "Building the app",
  ])
})

Deno.test("planDeploy refuses a PATH_ON_SERVER that names the home or root directory itself", () => {
  for (const path of ["~/", "/", "//"]) {
    expect(() => planDeploy({ SSH_TO_SERVER: "h", PATH_ON_SERVER: path }, ENV_FILE))
      .toThrow(`PATH_ON_SERVER must name the app's own directory, not "${path}"`)
  }
})
