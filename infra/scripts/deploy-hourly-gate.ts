/// <reference lib="deno.ns" />
/**
 * Hourly scheduler gate helpers for `infra/scripts/deploy.ts`.
 *
 * Keeps `HOURLY_GATE` validation, allowlisted config loading, ambient environment scrubbing, and
 * clean verified-commit checkouts in one small module.
 *
 * @module
 */

import { join } from "@std/path"
import { readEnvFile } from "./env-file.ts"

/** Environment variables that {@link readHourlyGateEnv} forwards to `seed-hourly.sh`. */
export const HOURLY_ENV_KEYS = [
  "HOURLY_GITHUB_REPO",
  "HOURLY_WOODPECKER_REPO_ID",
  "HOURLY_WOODPECKER_URL",
  "HOURLY_STATE_DIR",
  "HOURLY_MERGE_LOCK_DIR",
  "HOURLY_WORKFLOW_SHARDS",
] as const

const HOURLY_GATE_INSTANCE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/

/**
 * Validates the optional `HOURLY_GATE` instance name from an env file.
 *
 * @throws {Error} Naming `envFilePath` and `HOURLY_GATE` when the value is not a safe instance name.
 */
export function parseHourlyGate(
  value: string | undefined,
  envFilePath: string,
): string | undefined {
  if (!value) return undefined
  if (HOURLY_GATE_INSTANCE.test(value)) return value
  throw new Error(
    `${envFilePath} sets an invalid HOURLY_GATE value. ` +
      `Use letters, digits, dashes, or underscores, starting with a letter or digit.`,
  )
}

/**
 * Reads `~/.config/seed-hourly/<instance>.env` and returns only keys in {@link HOURLY_ENV_KEYS}.
 *
 * @throws {Error} Naming the config path when the file is missing.
 */
export async function readHourlyGateEnv(
  home: string,
  instance: string,
  read: (path: string) => Promise<Record<string, string>> = readEnvFile,
): Promise<Record<string, string>> {
  const path = join(home, ".config/seed-hourly", `${instance}.env`)
  let values: Record<string, string>
  try {
    values = await read(path)
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) {
      throw new Error(
        `Hourly gate config ${path} is missing. Create it before deploying with HOURLY_GATE=${instance}.`,
      )
    }
    throw err
  }
  const filtered: Record<string, string> = {}
  for (const key of HOURLY_ENV_KEYS) {
    if (values[key] !== undefined) filtered[key] = values[key]
  }
  return filtered
}

/**
 * Builds the environment for `seed-hourly.sh`: copies `baseEnv`, removes every key in
 * {@link HOURLY_ENV_KEYS} so ambient shell values cannot spoof the gate, and applies `hourlyEnv`.
 */
export function hourlyCommandEnv(
  hourlyEnv?: Record<string, string>,
  baseEnv: Record<string, string> = Deno.env.toObject(),
): Record<string, string> {
  const env: Record<string, string> = { ...baseEnv }
  for (const key of HOURLY_ENV_KEYS) delete env[key]
  if (hourlyEnv) {
    for (const key of HOURLY_ENV_KEYS) {
      if (hourlyEnv[key] !== undefined) env[key] = hourlyEnv[key]
    }
  }
  return env
}

/** Never copy a mutable checkout or read its rsync filters after verifying a gated commit. */
export async function verifiedSource(dir: string, commit: string): Promise<string> {
  const source = join(dir, "source")
  await Deno.mkdir(source)
  const checkout = await new Deno.Command("git", {
    args: [`--work-tree=${source}`, "read-tree", "--reset", "-u", "--no-sparse-checkout", commit],
    env: { GIT_INDEX_FILE: join(dir, "index"), GIT_NO_REPLACE_OBJECTS: "1" },
    stderr: "inherit",
  }).output()
  if (!checkout.success) throw new Error(`Could not check out verified commit ${commit}.`)
  const changelog = "apps/mpa/changelog.json"
  try {
    await Deno.copyFile(changelog, join(source, changelog))
  } catch (err) {
    if (!(err instanceof Deno.errors.NotFound)) throw err
  }
  return source
}

/** Products remove this file (docs/products.md). A local deletion must not bypass the gate. */
export async function seedDemoCommit(
  readHead: () => Promise<string | undefined>,
): Promise<string | undefined> {
  const commit = await readHead()
  if (!commit) throw new Error("The demo needs a full HEAD commit. Check out tested main.")
  const marker = await new Deno.Command("git", {
    args: ["--no-replace-objects", "ls-tree", commit, "--", "AGENTS.seed.md"],
  }).output()
  if (!marker.success) throw new Error("Cannot identify the demo. Check the Git checkout.")
  return marker.stdout.length ? commit : undefined
}
