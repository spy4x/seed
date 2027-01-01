/// <reference lib="deno.ns" />
/**
 * Copies the app to a server over SSH and starts it there with Compose.
 *
 * Usage: `deno task deploy [--allow-dirty] [--allow-missing-migrations] [--allow-no-backup]
 * [env file]`. Defaults to `infra/envs/.env.prod` and must live under `infra/`. It reads:
 *
 * - `SSH_TO_SERVER` (required): the SSH destination, `user@host` or a `Host` alias from
 *   `~/.ssh/config`.
 * - `PATH_ON_SERVER` (required): the app's directory on the server, absolute or relative to the
 *   SSH user's home directory (a leading `~/` is read as the home directory too).
 * - `DENO_ON_SERVER` (optional, default `deno`): the command that runs Deno on the server. The
 *   remote command puts `~/.deno/bin`, the Deno installer's directory, on `PATH` first.
 *
 * `SSH_TO_SERVER` and `DENO_ON_SERVER` are trusted operator input: the first is passed to ssh and
 * rsync as a destination, the second runs unquoted in the remote shell (so `~/bin/deno` works).
 * `PATH_ON_SERVER` is quoted.
 *
 * Deploys to one server directory wait on local and server locks (deploy-lock.ts). The checks
 * below run again after waiting, before the first copy.
 *
 * Before anything is sent, the deploy stops when the working tree has uncommitted changes,
 * untracked files included, because the copy sends the files as they are on disk and what runs on
 * the server would then match no commit. `--allow-dirty` sends them anyway except on Seed's demo,
 * which requires a clean commit verified by the hourly scheduler. It stops when the env
 * file's `.age` file is newer and a key is present but comparison fails or finds differences, even
 * with that flag. Without a key it warns and uses the local file (env-age.ts).
 * It stops, with every flag, when a library is linked to a commit instead of a release (linked.ts).
 * It stops when the env file does not set `ENV=prod`. It also stops when a
 * password or secret in the env file equals one that `infra/envs/.env.example` prints, or when one
 * that the example file sets is empty or left out, or when it is a service's built-in password
 * (`GRAFANA_PASS=admin`). The message names each such variable and never prints a value. It stops
 * when `MPA_DOMAIN` is set without the `mpa` profile in `COMPOSE_PROFILES`, or the other way round,
 * and when `admin` is in `COMPOSE_PROFILES` without `ADMIN_DOMAIN` (it warns when `ADMIN_DOMAIN` is
 * set without `admin`).
 *
 * Each step stops the deploy on failure except the final cleanup. First rsync the
 * files that `infra/deploy/include.txt` names into a staging directory beside the app's,
 * `<PATH_ON_SERVER>.next`, which no container mounts and which stays between deploys. The copy
 * leaves out every env file (any `.env*` or `*.env`, anywhere, and the chosen env file itself) and
 * the web push keys, replaces every staged file that differs from this checkout's, a newer one
 * too, and deletes staged files under those paths that are gone here. Copy the chosen env file to
 * `infra/envs/.env` in the staging directory, readable by its owner only. Build the images there
 * with `deno task compose build`, then check migration history with the staged image and back the
 * database up when files are pending. With backups off that stops the deploy, unless
 * `--allow-no-backup` accepts, for this deploy only, that no new copy exists. A failed build, check
 * or backup leaves the app's directory and its containers untouched. When safe, the check also
 * starts a candidate and moves public reads to it until the live start succeeds. With pending
 * migrations on supported stacks, it verifies maintenance and stops the API and worker. Then rsync the
 * staging directory into the app's directory on the server with the
 * same filters and `--delete` (excluded files, `.volumes` and the web push keys among them, are
 * never deleted, so a file placed by hand under `apps/`, `libs/` or `infra/` survives only if it
 * is an env file or the web push keys), and copy the env file beside it. A deploy from an older
 * commit replaces the code, but it never reverses migrations or Valkey data. Create
 * `infra/configs/vapid.json` on the server when it is missing (never sent from this machine, never
 * overwritten, mode 600); then run `deno task compose up -d` in the app's directory, with
 * `APP_COMMIT` set to this checkout's commit as in the build (the SPA's release, whose source maps
 * the `sourcemaps` service uploads). Compose's one-shot `migrate` service applies
 * pending migrations before the API and the worker start, and a failed migration fails this step.
 * That task refuses a host port something else holds before it changes anything, and starts the
 * product before the optional services, then waits for the product's health checks, and fails when
 * one is unhealthy (compose-checks.ts). Last, once the app is up, it removes dangling images
 * (`image prune --force`, with the engine `CONTAINER_PROVIDER` names) so old builds do not fill the
 * server's disk; a failed prune only warns. On Docker it removes only images Compose built, because
 * Docker also counts an image pulled by digest as dangling and CI on the same host pulls those.
 *
 * @module
 */

import { error, log, success } from "./+lib.ts"
import { join } from "@std/path"
import { createEnvReader, readEnvVar } from "@spy4x/server/config"
import { shellQuote } from "@spy4x/platform/universal/shell"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { deployLockPath, type DeployTarget, withDeployLock, withServerLock } from "./deploy-lock.ts"
import { refuseOutdatedEnv } from "./env-age.ts"
import { describeEnvFileError, parseEnvValues, readEnvFile } from "./env-file.ts"
import { linked } from "./linked.ts"
import { DATA_DIR, dataDir, OLDER_MAJORS } from "./postgres-data.ts"
import { containerProvider } from "./proxy-network.ts"

/** The env file used when no argument names one. */
export const DEFAULT_ENV_FILE = "infra/envs/.env.prod"

/** Where the API's web push keys live, relative to the app's directory. */
export const VAPID_PATH = "infra/configs/vapid.json"

/** The file whose secret values are public, so none of them may reach a server. */
export const EXAMPLE_ENV_FILE = "infra/envs/.env.example"

/** What the name of a variable that holds a password, secret or key contains. */
const SECRET_NAME = /PASS|SECRET|PEPPER|TOTP|KEY|TOKEN/

/**
 * Secrets only a development machine uses, so a production env file may leave them out or keep the
 * example's value. `SEED_PASSWORD` is the development administrator's password. Both `db:seed`
 * and `db:reset` refuse to run unless `ENV` is `dev`. The example's value stays public for every
 * other variable.
 */
const DEVELOPMENT_ONLY: readonly string[] = ["SEED_PASSWORD"]

/**
 * Parts of a name that hold one of the words above without naming a secret: `PASSKEY` (the sign-in
 * method, as in `PASSKEY_RP_ID`), and a name that ends by describing a key instead of holding one
 * (`S3_KEY_PREFIX`, `S3_BUCKET_BACKUPS_ACCESS_KEY_ID`).
 */
const NOT_A_SECRET = /PASSKEY|KEY_(ID|PREFIX)$/g

/**
 * Whether a variable holds a password, secret or key, going by its name. The exemptions are cut
 * out of the name first, so the rest of it still counts: `PASSKEY_SECRET` and `SECRET_KEY_ID` stay
 * secrets.
 */
export function isSecretName(name: string): boolean {
  return SECRET_NAME.test(name.replace(NOT_A_SECRET, ""))
}

/**
 * Passwords a service ships with, by the variable that sets them: anyone can look them up, so none
 * may reach a server. Compose passes `GRAFANA_PASS` to Grafana as `GF_SECURITY_ADMIN_PASSWORD`.
 */
const BUILT_IN_PASSWORDS: Readonly<Record<string, readonly string[]>> = {
  GRAFANA_PASS: [`admin`],
}

/** One secret a deploy must not go ahead with, and why. */
export interface UnsafeSecret {
  name: string
  /**
   * `example`: its value is one the example file prints. `built-in`: its value is the password its
   * service ships with. `empty`: it has no value.
   */
  reason: "example" | "built-in" | "empty"
}

/**
 * The secrets of `values` that are not safe to deploy, in the example file's order first.
 *
 * A variable is a secret when its name says so ({@link isSecretName}). Every secret the example gives a value is public,
 * so a secret of `values` that equals any of those values is unsafe, whichever variable holds it
 * (`DB_PASS=change-me` too). A secret the example gives a value must also have one here: left empty
 * or out, its service starts with no password or its built-in one. A secret the example leaves
 * empty is optional and may stay empty. The list follows `.env.example` and needs no copy here.
 */
export function unsafeSecretsIn(
  values: Record<string, string>,
  example: Record<string, string>,
): UnsafeSecret[] {
  const required = Object.keys(example).filter((name) => isSecretName(name) && example[name] !== "")
  const published = new Set(required.map((name) => example[name]))
  const names = new Set([...required, ...Object.keys(values).filter(isSecretName)])
  const unsafe: UnsafeSecret[] = []
  for (const name of names) {
    if (DEVELOPMENT_ONLY.includes(name)) continue
    const value = values[name] ?? ""
    if (published.has(value)) unsafe.push({ name, reason: "example" })
    else if (BUILT_IN_PASSWORDS[name]?.includes(value)) unsafe.push({ name, reason: "built-in" })
    else if (value === "" && required.includes(name)) unsafe.push({ name, reason: "empty" })
  }
  return unsafe
}

/**
 * Stops a deploy whose env file holds an example secret or leaves a required one empty.
 *
 * @throws {Error} Naming the env file and each such variable, never a value.
 */
export function refuseExampleSecrets(
  values: Record<string, string>,
  example: Record<string, string>,
  envFilePath: string,
): void {
  const unsafe = unsafeSecretsIn(values, example)
  if (unsafe.length === 0) return
  const named = (reason: UnsafeSecret["reason"]) =>
    unsafe.filter((secret) => secret.reason === reason).map((secret) => secret.name).join(", ")
  const problems = [
    named("example") &&
    `holds a value from ${EXAMPLE_ENV_FILE}, which is public, in ${named("example")}`,
    named("built-in") &&
    `holds its service's built-in password, which anyone can look up, in ${named("built-in")}`,
    named("empty") && `has no value for ${named("empty")}`,
  ].filter(Boolean)
  throw new Error(
    `${envFilePath} ${problems.join(" and ")}. Set a real value for each before deploying.`,
  )
}

/**
 * Stops a deploy whose env file does not set `ENV=prod`. The example file sets `ENV=dev`, and a
 * copy of it that keeps that line would run the development stack on the server: the containers as
 * root, mail written to a log instead of sent, and billing webhooks signed with a public secret.
 *
 * @throws {Error} Naming the env file and the value it sets.
 */
export function refuseNonProductionEnv(values: Record<string, string>, envFilePath: string): void {
  if (values.ENV === `prod`) return
  throw new Error(
    `${envFilePath} sets ENV=${values.ENV ?? ``}, and a server runs ENV=prod only. ` +
      `Set ENV=prod before deploying.`,
  )
}

/**
 * Stops a deploy whose proxy ports listen on this machine only. The example file sets both to
 * `127.0.0.1`, and `compose.proxy.yml` falls back to the same when one is left out, so a copy that
 * keeps them deploys a server no visitor reaches and where Let's Encrypt cannot check the domain.
 * A port is `[ip:]hostPort`; any `127.x.x.x`, `localhost` or `::1` host is loopback.
 *
 * @throws {Error} Naming the env file and each such variable.
 */
export function refuseLoopbackProxy(values: Record<string, string>, envFilePath: string): void {
  const loopback = [`PROXY_HTTPS_HOST_PORT`, `PROXY_HTTP_HOST_PORT`].filter((name) => {
    const port = values[name] ?? ``
    if (port === ``) return true
    const host = port.slice(0, Math.max(port.lastIndexOf(`:`), 0)).replace(/^\[(.*)\]$/, `$1`)
    return /^127(\.\d+){3}$/.test(host) || host === `localhost` || host === `::1`
  })
  if (loopback.length === 0) return
  throw new Error(
    `${envFilePath} keeps the proxy on this machine in ${loopback.join(`, `)}, so no visitor ` +
      `reaches the site and certificates fail. ` +
      `Set PROXY_HTTPS_HOST_PORT=443 and PROXY_HTTP_HOST_PORT=80 before deploying.`,
  )
}

function hasProfile(values: Record<string, string>, name: string): boolean {
  return values.COMPOSE_PROFILES?.split(`,`).some((profile) => profile.trim() === name) ?? false
}

/**
 * Stops a deploy whose `MPA_DOMAIN` and `mpa` profile disagree. With the domain set and the profile
 * off, the API and the worker mail links to a website that is not running; with the profile on and
 * no domain, the website refuses to start. `COMPOSE_PROFILES` is read as Compose reads it: names
 * split on commas, spaces around them ignored.
 *
 * @throws {Error} Naming the env file and both variables.
 */
export function refuseMpaMismatch(values: Record<string, string>, envFilePath: string): void {
  const mpaOn = hasProfile(values, `mpa`)
  const domainSet = (values.MPA_DOMAIN ?? ``) !== ``
  if (domainSet && !mpaOn) {
    throw new Error(
      `${envFilePath} sets MPA_DOMAIN, but COMPOSE_PROFILES has no mpa, so the links the app ` +
        `mails to the website would lead nowhere. ` +
        `Add mpa to COMPOSE_PROFILES, or empty MPA_DOMAIN.`,
    )
  }
  if (mpaOn && !domainSet) {
    throw new Error(
      `${envFilePath} has mpa in COMPOSE_PROFILES but no MPA_DOMAIN, and the website refuses to ` +
        `start without it. Set MPA_DOMAIN, or take mpa out of COMPOSE_PROFILES.`,
    )
  }
}

/**
 * Stops a deploy whose `admin` profile is enabled without `ADMIN_DOMAIN`, since the admin app has
 * no host to answer on.
 *
 * @throws {Error} Naming the env file and both variables.
 */
export function refuseAdminWithoutDomain(
  values: Record<string, string>,
  envFilePath: string,
): void {
  if (hasProfile(values, `admin`) && (values.ADMIN_DOMAIN ?? ``).trim() === ``) {
    throw new Error(
      `${envFilePath} has admin in COMPOSE_PROFILES but no ADMIN_DOMAIN, so the admin app has ` +
        `no host to answer on. Set ADMIN_DOMAIN, or take admin out of COMPOSE_PROFILES.`,
    )
  }
}

/**
 * Reads the env file at `envFilePath`, refuses it when it is not for production, a secret is
 * unsafe, a proxy port is loopback, `MPA_DOMAIN` and the `mpa` profile disagree, or `admin` is
 * enabled without `ADMIN_DOMAIN`, and plans the deploy. Every deploy goes through here, so no step
 * is planned for a refused file.
 *
 * @param read Reads one env file; replaced in tests.
 * @param commit The deployed commit, for {@link planDeploy}.
 * @throws {Error} When the example file is missing, a secret is unsafe, a proxy port is loopback,
 *   `MPA_DOMAIN` and the `mpa` profile disagree, `admin` is enabled without `ADMIN_DOMAIN`, or a
 *   variable is missing.
 */
export async function planFromEnvFile(
  envFilePath: string,
  read: (path: string) => Promise<Record<string, string>> = readEnvFile,
  commit?: string,
  allowMissing = false,
  allowNoBackup = false,
): Promise<DeployStep[]> {
  const values = await read(envFilePath)
  let example: Record<string, string>
  try {
    example = await read(EXAMPLE_ENV_FILE)
  } catch (err) {
    if (!(err instanceof Deno.errors.NotFound)) throw err
    throw new Error(
      `${EXAMPLE_ENV_FILE} is missing. The deploy reads it to refuse the passwords it prints; ` +
        `restore it before deploying.`,
    )
  }
  refuseNonProductionEnv(values, envFilePath)
  refuseLoopbackProxy(values, envFilePath)
  refuseExampleSecrets(values, example, envFilePath)
  refuseMpaMismatch(values, envFilePath)
  refuseAdminWithoutDomain(values, envFilePath)
  if (hasProfile(values, `monitoring`) && !values.ALERT_NTFY_URL?.trim()) {
    log(`Warning: monitoring sends no alerts. Set ALERT_NTFY_URL in ${envFilePath}.`)
  }
  if (!hasProfile(values, `admin`) && (values.ADMIN_DOMAIN ?? ``).trim() !== ``) {
    log(
      `Warning: ${envFilePath} sets ADMIN_DOMAIN, but COMPOSE_PROFILES has no admin, so the ` +
        `admin app will not run. Add admin to COMPOSE_PROFILES, or empty ADMIN_DOMAIN.`,
    )
  }
  return planDeploy(values, envFilePath, commit, allowMissing, allowNoBackup)
}

/** The flag that lets a deploy send a working tree with uncommitted changes. */
export const ALLOW_DIRTY_FLAG = "--allow-dirty"
const ALLOW_MISSING = "--allow-missing-migrations"
const ALLOW_NO_BACKUP = "--allow-no-backup"

/** What the command line of `deno task deploy` asks for. */
export interface DeployArgs {
  envFilePath: string
  allowDirty: boolean
  allowMissing: boolean
  allowNoBackup: boolean
}

/**
 * Reads the optional dirty tree, reviewed rollback and no backup flags and an env file, in any
 * order.
 *
 * @throws {Error} On an unknown flag or a second env file, so a typo never deploys by accident.
 */
export function parseDeployArgs(args: readonly string[]): DeployArgs {
  const allowDirty = args.includes(ALLOW_DIRTY_FLAG)
  const allowMissing = args.includes(ALLOW_MISSING)
  const allowNoBackup = args.includes(ALLOW_NO_BACKUP)
  const flags = [ALLOW_DIRTY_FLAG, ALLOW_MISSING, ALLOW_NO_BACKUP]
  const rest = args.filter((arg) => !flags.includes(arg))
  const unknown = rest.find((arg) => arg.startsWith("-"))
  if (unknown) throw new Error(`Unknown option ${unknown}.`)
  if (rest.length > 1) throw new Error(`Name at most one env file, not ${rest.join(" and ")}.`)
  return { envFilePath: rest[0] ?? DEFAULT_ENV_FILE, allowDirty, allowMissing, allowNoBackup }
}

/**
 * Stops a deploy from a working tree with uncommitted changes, unless `allowDirty` is set.
 *
 * @param status The output of `git status --porcelain`: one line per changed or untracked file.
 * @throws {Error} Naming the first changed files and {@link ALLOW_DIRTY_FLAG}.
 */
export function refuseDirtyTree(status: string, allowDirty: boolean): void {
  if (allowDirty) return
  const changed = status.split("\n").filter((line) => line.trim() !== "")
  if (changed.length === 0) return
  const shown = changed.slice(0, 5).map((line) => `  ${line.trim()}`)
  if (changed.length > shown.length) shown.push(`  and ${changed.length - shown.length} more`)
  throw new Error(
    [
      `The working tree has uncommitted changes, and the deploy would send them as they are:`,
      ...shown,
      `Commit or stash them first, or run \`deno task deploy ${ALLOW_DIRTY_FLAG}\` ` +
      `to send them anyway.`,
    ].join("\n"),
  )
}

/**
 * Stops a deploy from a working tree with uncommitted changes, untracked files included, unless
 * `allowDirty` is set; the tree is not read then.
 *
 * @param cwd The checkout to read; the current directory by default. A test passes its own.
 * @throws {Error} From {@link refuseDirtyTree} and {@link readWorkingTreeStatus}.
 */
export async function refuseUncommittedChanges(allowDirty: boolean, cwd?: string): Promise<void> {
  refuseDirtyTree(allowDirty ? "" : await readWorkingTreeStatus(cwd), allowDirty)
}

/**
 * Lists this checkout's uncommitted changes, untracked files included, with `git status`.
 *
 * @param cwd The checkout to read; the current directory by default.
 * @throws {Error} When git cannot answer, naming {@link ALLOW_DIRTY_FLAG}: a tree that cannot be
 *   checked is not taken for a clean one.
 */
export async function readWorkingTreeStatus(cwd?: string): Promise<string> {
  let output: Deno.CommandOutput
  try {
    output = await new Deno.Command("git", {
      args: ["status", "--porcelain", "--untracked-files=normal"],
      cwd,
      stdout: "piped",
      stderr: "piped",
    }).output()
  } catch (err) {
    if (!(err instanceof Deno.errors.NotFound)) throw err
    throw new Error(
      `git is not installed, so the deploy cannot check for uncommitted changes. ` +
        `Install it, or pass ${ALLOW_DIRTY_FLAG} to deploy without the check.`,
    )
  }
  const decoder = new TextDecoder()
  if (!output.success) {
    throw new Error(
      `git status failed, so the deploy cannot check for uncommitted changes: ` +
        `${decoder.decode(output.stderr).trim()}. ` +
        `Pass ${ALLOW_DIRTY_FLAG} to deploy without the check.`,
    )
  }
  return decoder.decode(output.stdout)
}

/** One program to run, with its arguments, and what to call it in the log. */
export interface DeployStep {
  label: string
  command: "rsync" | "ssh"
  args: string[]
  /** A failure only warns and the deploy goes on: the step tidies up and the app already runs. */
  optional?: boolean
}

/** A full commit id as `git rev-parse HEAD` prints it: the only form the deploy passes on. */
const COMMIT = /^[0-9a-f]{40}$/

/**
 * The commit this checkout is at, or `undefined` when git cannot say (not installed, no commit
 * yet). The deploy passes it to the server as `APP_COMMIT`, the SPA's release; without it the SPA
 * reports no release and no source map is uploaded, and the deploy goes on.
 *
 * @param cwd The checkout to read; the current directory by default. A test passes its own.
 */
export async function readHeadCommit(cwd?: string): Promise<string | undefined> {
  try {
    const output = await new Deno.Command("git", {
      args: ["rev-parse", "HEAD"],
      cwd,
      stdout: "piped",
      stderr: "null",
    }).output()
    const commit = new TextDecoder().decode(output.stdout).trim()
    return output.success && COMMIT.test(commit) ? commit : undefined
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) return undefined
    throw err
  }
}

/**
 * The server and app directory the env file's values deploy to, the directory with a leading `~/`
 * and any trailing `/` removed.
 *
 * @throws {import("@spy4x/server/config").MissingEnvError} When either variable is missing.
 * @throws {Error} When `PATH_ON_SERVER` names no directory of the app's own.
 */
export function readDeployTarget(values: Record<string, string>): DeployTarget {
  const env = createEnvReader(values)
  const server = readEnvVar(env, "SSH_TO_SERVER")
  const pathOnServer = readEnvVar(env, "PATH_ON_SERVER")
  const path = pathOnServer.replace(/^~\//, "").replace(/\/+$/, "")
  // Empty, the staging copy would land in `~/.next` and the switch would sync it into `/`.
  if (!path) {
    throw new Error(`PATH_ON_SERVER must name the app's own directory, not "${pathOnServer}"`)
  }
  return { server, path }
}

/**
 * Builds the deploy steps from the env file's values. Runs nothing.
 *
 * @param commit The deployed commit ({@link readHeadCommit}). Compose builds it into the SPA as its
 *   release (`APP_COMMIT`); anything but a full commit id is left out.
 * @throws {import("@spy4x/server/config").MissingEnvError} When a required variable is missing.
 * @throws {Error} When `CONTAINER_PROVIDER` names neither Docker nor Podman.
 */
export function planDeploy(
  values: Record<string, string>,
  envFilePath: string,
  commit?: string,
  allowMissing = false,
  allowNoBackup = false,
): DeployStep[] {
  const { server, path } = readDeployTarget(values)
  // A sibling of the live directory, which no container mounts. It stays between deploys, so the
  // copy into it sends only what changed.
  const staging = `${path}.next`
  const deno = values.DENO_ON_SERVER || "deno"
  const denoPath = `PATH="$HOME/.deno/bin:$PATH" ${deno}`
  const release = commit && COMMIT.test(commit) ? `APP_COMMIT=${commit} ` : ""
  // Both build and up build deno-base. Refresh apk once per deploy, even for the same commit.
  const refresh = `SEED_PACKAGE_REFRESH=${uuidV7()}`
  // Compose names the images after `PROJECT` from the env file, so the running containers keep
  // their old images until the start below recreates them.
  const build = `${release}${denoPath} task compose build`
  const buildCommand = `cd ${shellQuote(staging)} && ${refresh} ${build}`
  const compose = `${release}${denoPath} task compose${allowMissing ? ` ${ALLOW_MISSING}` : ""}`
  // Test the live path before cd, since it can be relative to the SSH user's home.
  const data = [DATA_DIR, ...OLDER_MAJORS.map(dataDir)]
    .map((dir) => `[ -e ${shellQuote(`${path}/${dir.slice(2)}`)} ]`).join(" || ")
  const checkCommand = [
    `if ${data}; then set -- --existing-data; else set --; fi`,
    `cd ${shellQuote(staging)}`,
    `${compose} check-migrations "$@"${allowNoBackup ? ` ${ALLOW_NO_BACKUP}` : ""} ` +
    shellQuote(`--deploy=../${path.split("/").at(-1)}/infra/compose`),
  ].join(" && ")
  const remoteCommand = `cd ${shellQuote(path)} && ${refresh} ${compose} up -d --deploy`
  /** The filters of both copies, with the lists read from the tree at `root`. */
  const filters = (root: string) => [
    `--exclude-from=${root}infra/deploy/exclude.txt`,
    // Before include.txt, whose apps/***, libs/*** and infra/*** would otherwise send every
    // local env file. A pattern without a slash matches a file name in any directory.
    "--exclude=.env*",
    "--exclude=*.env",
    `--exclude=/${envFilePath.replace(/^\.\//, "")}`,
    // Keep the directory for the separate env copy, but skip backups whatever their names.
    `--exclude=/infra/envs/**`,
    // The private key is made on the server and stays there, whatever this machine holds.
    `--exclude=/${VAPID_PATH}`,
    `--include-from=${root}infra/deploy/include.txt`,
    "--exclude=*",
  ]
  // Excluded paths (env files, the private key, `.volumes` and all else outside include.txt) are
  // never deleted from the live directory: no --delete-excluded.
  const switchCommand = [
    `rsync -a --checksum --delete ${
      [...filters(`${staging}/`), `${staging}/`, `${path}/`].map(shellQuote).join(" ")
    }`,
    `cp -p ${shellQuote(`${staging}/infra/envs/.env`)} ${shellQuote(`${path}/infra/envs/.env`)}`,
  ].join(" && ")
  // An earlier start without the file leaves an empty directory there (Docker creates one for a
  // missing bind-mount source); `rmdir` removes only an empty one. A file that exists is kept.
  const vapidCommand = [
    `cd ${shellQuote(path)}`,
    `if [ -d ${VAPID_PATH} ]; then rmdir ${VAPID_PATH}; fi`,
    `if [ ! -e ${VAPID_PATH} ]; then (umask 077 && ${denoPath} task vapid-key:create); fi`,
    `chmod 600 ${VAPID_PATH}`,
  ].join(" && ")
  return [
    {
      label: "Copying files",
      command: "rsync",
      args: [
        // No `-u`: it keeps every file that is newer on the server, so a rollback, or a deploy
        // after a file was edited there, left a mix of two versions and still reported success.
        "-avhz",
        // Compares contents. By default rsync skips a file whose size and modification time match
        // the server's copy, so a deploy could leave the old version and still report success.
        "--checksum",
        // Removes files deleted here, so a stale module cannot break the build on the server.
        // Excluded paths (the env file, the private key) are never deleted: no --delete-excluded.
        "--delete",
        // A checkout updated under umask 077 has mode 600 on every tracked file, and Garage,
        // which runs as another user, cannot read its config. Set the modes the tree needs;
        // `X` keeps a script executable (`-a` keeps modes, so `--executability` would do nothing).
        "--chmod=Du=rwx,Dgo=rx,Fu=rwX,Fgo=rX",
        "-e",
        "ssh",
        ...filters(""),
        ".",
        `${server}:${staging}`,
      ],
    },
    {
      label: `Copying ${envFilePath} to infra/envs/.env`,
      command: "rsync",
      args: [
        "-e",
        "ssh",
        "-p",
        "--checksum",
        "--chmod=F600",
        envFilePath,
        `${server}:${staging}/infra/envs/.env`,
      ],
    },
    // A failed build stops the deploy here, with the live directory and its containers untouched.
    { label: "Building the app", command: "ssh", args: [server, buildCommand] },
    { label: "Checking migrations", command: "ssh", args: [server, checkCommand] },
    { label: "Switching to the new files", command: "ssh", args: [server, switchCommand] },
    { label: "Creating web push keys if missing", command: "ssh", args: [server, vapidCommand] },
    { label: "Starting the app", command: "ssh", args: [server, remoteCommand] },
    // Each build leaves the previous images untagged; without this the server's disk fills over
    // months. Dangling ones only, never `--all`: an off profile's images stay for its next start.
    // Docker also calls an image pulled by digest dangling, so without the filter each deploy
    // deletes the images CI on the same host uses, gigabytes it then pulls again. Compose labels the
    // images it builds: with its project, or, by its classic builder (no buildx), with that builder.
    // Two commands, because an image must match every label filter of one prune. Podman keeps images
    // pulled by digest, and not every compose tool it runs sets these labels.
    {
      label: "Removing unused images",
      command: "ssh",
      args: [
        server,
        containerProvider(values) === "docker"
          ? "docker image prune --force --filter label=com.docker.compose.project && " +
            "docker image prune --force --filter label=com.docker.compose.image.builder=classic"
          : "podman image prune --force",
      ],
      optional: true,
    },
  ]
}

/** Runs one step with the terminal attached. Returns its exit code. */
async function run(step: DeployStep, cwd?: string): Promise<number> {
  try {
    const command = new Deno.Command(step.command, {
      cwd,
      args: step.args,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    })
    return (await command.output()).code
  } catch (err) {
    if (!(err instanceof Deno.errors.NotFound)) throw err
    error(`${step.command} is not installed on this machine`)
    return 1
  }
}

/**
 * Everything `deno task deploy` does before its first step runs: refuses linked libraries, reads the
 * command line, refuses uncommitted changes and an outdated env file, reads the commit and plans the
 * steps from the env file.
 *
 * @param argv The command line's arguments.
 * @param read Reads one env file; replaced in tests.
 * @param cwd The checkout to read; the current directory by default. A test passes its own.
 * @throws {Error} With a message for the operator, from each refusal on the way.
 */
export async function prepareDeploy(
  argv: readonly string[],
  read: (path: string) => Promise<Record<string, string>> = readEnvFile,
  cwd?: string,
): Promise<DeployStep[]> {
  await linked(cwd ?? ".", ["release"])
  const { envFilePath, allowDirty, allowMissing, allowNoBackup } = parseDeployArgs(argv)
  await refuseUncommittedChanges(allowDirty, cwd)
  await refuseOutdatedEnv(envFilePath, cwd)
  const commit = await readHeadCommit(cwd)
  if (!commit) log(`No commit found, so the SPA reports no release and no source map is uploaded.`)
  try {
    return await planFromEnvFile(envFilePath, read, commit, allowMissing, allowNoBackup)
  } catch (err) {
    throw new Error(describeEnvFileError(err, envFilePath), { cause: err })
  }
}

/** Warns on optional failures and returns the first required step's failure code, or 0. */
export async function runSteps(
  steps: readonly DeployStep[],
  runStep: (step: DeployStep) => Promise<number> = run,
): Promise<number> {
  for (const step of steps) {
    log(`${step.label}...`)
    const code = await runStep(step)
    if (code === 0) continue
    const failure = `${step.label} failed (${step.command} exited with ${code})`
    if (step.optional) {
      log(`Warning: ${failure}. The app runs; the deploy goes on.`)
      continue
    }
    error(failure)
    if (step.label === "Starting the app") {
      error(`The server has the new files. Old containers may still be running.
If a migration failed, the API and worker may be down even if the website starts.
If maintenance was active during the migration failure, it still serves 503.
In the app directory on the server, run deno task compose ps --all and deno task compose logs migrate.
Fix the cause. Run deno task deploy with the same env file for retry or rollback.
Rollback does not undo migrations. Check schema compatibility. See docs/deploy-updates.md#roll-back.`)
    }
    return code
  }
  return 0
}

/** The local lock file and server directory the named env file deploys to. */
async function lockPathFor(argv: readonly string[]) {
  const { envFilePath } = parseDeployArgs(argv)
  let target: DeployTarget
  let demo: boolean
  try {
    const values = await readEnvFile(envFilePath)
    target = readDeployTarget(values)
    demo = values.DEMO_MODE === "true"
  } catch (err) {
    throw new Error(describeEnvFileError(err, envFilePath), { cause: err })
  }
  const home = Deno.env.get("HOME")
  if (!home) {
    throw new Error(`HOME is not set, so the deploy has no place for its lock file. Set HOME.`)
  }
  return { local: deployLockPath(home, target), target, envFilePath, home, demo }
}

/** Products remove this file (docs/products.md). A local deletion must not bypass the gate. */
async function seedDemoCommit() {
  const commit = await readHeadCommit()
  if (!commit) throw new Error("The demo needs a full HEAD commit. Check out tested main.")
  const marker = await new Deno.Command("git", {
    args: ["--no-replace-objects", "ls-tree", commit, "--", "AGENTS.seed.md"],
  }).output()
  if (!marker.success) throw new Error("Cannot identify the demo. Check the Git checkout.")
  return marker.stdout.length ? commit : undefined
}

/** Never copy a mutable checkout or read its rsync filters after checking the demo. */
async function demoSource(dir: string, commit: string) {
  const source = join(dir, "source")
  await Deno.mkdir(source)
  const checkout = await new Deno.Command("git", {
    args: [`--work-tree=${source}`, "read-tree", "--reset", "-u", "--no-sparse-checkout", commit],
    env: { GIT_INDEX_FILE: join(dir, "index"), GIT_NO_REPLACE_OBJECTS: "1" },
    stderr: "inherit",
  }).output()
  if (!checkout.success) throw new Error(`Could not check out verified demo commit ${commit}.`)
  const changelog = "apps/mpa/changelog.json"
  await Deno.copyFile(changelog, join(source, changelog))
  return source
}

async function main(): Promise<void> {
  let code: number
  try {
    const { local, target, envFilePath, home, demo } = await lockPathFor(Deno.args)
    let envBytes: Uint8Array
    const read = async (file: string) => {
      if (file !== envFilePath) return await readEnvFile(file)
      envBytes = await Deno.readFile(file)
      const values = parseEnvValues(new TextDecoder().decode(envBytes), file)
      const current = readDeployTarget(values)
      if (
        current.path !== target.path || current.server !== target.server ||
        (values.DEMO_MODE === "true") !== demo
      ) {
        throw new Error("The deploy target changed while waiting. Run the deploy again.")
      }
      return values
    }
    const commit = demo ? await seedDemoCommit() : undefined
    const prepare = async () => {
      if (!commit) {
        if (demo && await seedDemoCommit()) throw new Error("Demo changed. Retry the deploy.")
        return await prepareDeploy(Deno.args, read)
      }
      if ((await readWorkingTreeStatus()).trim()) {
        throw new Error(
          "Commit or stash all demo changes first. The demo cannot use --allow-dirty.",
        )
      }
      const selector = join(home, ".local/lib/seed-hourly.sh")
      const result = await new Deno.Command(selector, { args: ["--verify", commit] }).output()
      if (!result.success || new TextDecoder().decode(result.stdout) !== commit + "\n") {
        throw new Error(`No verified hourly pass for ${commit}. Check the scheduler and retry.`)
      }
      const steps = await prepareDeploy(Deno.args.filter((arg) => arg !== ALLOW_DIRTY_FLAG), read)
      if (await readHeadCommit() !== commit) throw new Error("HEAD changed. Retry the demo deploy.")
      return steps
    }
    code = await withDeployLock(local, async () => {
      // Refuse invalid input before SSH, and recheck after waiting on the server.
      await prepare()
      return await withServerLock(target, async (guard) => {
        const steps = await prepare()
        const dir = await Deno.makeTempDir({ dir: join(home, ".local/state/seed-deploy") })
        try {
          // Only replace the second rsync's source. The first still excludes the original path.
          const snapshot = join(dir, ".env")
          await Deno.writeFile(snapshot, envBytes, { mode: 0o600 })
          steps[1].args.splice(-2, 1, snapshot)
          const source = commit ? await demoSource(dir, commit) : undefined
          return await runSteps(steps, (step) => {
            const args = step.command === "ssh"
              ? [target.server, `${guard()} && sh -c ${shellQuote(step.args[1])}`]
              : [`--rsync-path=${guard()} && rsync`, ...step.args]
            return run({ ...step, args }, step === steps[0] ? source : undefined)
          })
        } finally {
          await Deno.remove(dir, { recursive: true })
        }
      })
    })
  } catch (err) {
    error(err instanceof Error ? err.message : String(err))
    Deno.exit(1)
  }
  if (code !== 0) Deno.exit(code)
  success("Deploy completed.")
}

if (import.meta.main) await main()
