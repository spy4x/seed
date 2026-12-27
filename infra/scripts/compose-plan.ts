import { type ContainerProvider, containerProvider } from "./proxy-network.ts"

/** What one run of `deno task compose` does, decided from the env file and the arguments. */
export interface ComposePlan {
  /** The engine every command of the run goes to. */
  engine: ContainerProvider
  /** Whether to create the shared `proxy` network first, when it is missing. */
  ensureProxyNetwork: boolean
  /** The build of the base image the other images start from, when the run builds anything. */
  buildBase?: string[]
  /** The Compose command itself. */
  command: string[]
  /** The services this run keeps at no container, such as the SPA with `SPA=false`. */
  off: string[]
  /**
   * In development, for `up` and `down`: the run of `volumes-owner` (compose.shared.yml) that
   * hands `.volumes` to `DEV_USER`. Before an `up` it covers only Garage's folder, because the
   * stack may be running and Postgres cannot read files it no longer owns; after a `down` it
   * covers all of `.volumes`.
   */
  ownVolumes?: string[]
}

/** The runtimes the API, the worker, the migration and the website can run on (`APP_RUNTIME`). */
export const APP_RUNTIMES = ["deno", "node", "bun"] as const

/** One of {@link APP_RUNTIMES}. */
export type AppRuntime = typeof APP_RUNTIMES[number]

/**
 * The runtime `APP_RUNTIME` names, Deno when it is unset or empty. Throws on any other value, so a
 * typo never starts the project on a runtime nobody chose.
 */
export function appRuntime(envVars: Record<string, string>): AppRuntime {
  const value = envVars["APP_RUNTIME"] || "deno"
  if ((APP_RUNTIMES as readonly string[]).includes(value)) return value as AppRuntime
  throw new Error(`APP_RUNTIME must be one of ${APP_RUNTIMES.join(", ")}, got "${value}"`)
}

/**
 * Plans `deno task compose <args>`. The engine is the one `CONTAINER_PROVIDER` names and Docker
 * without it, as everywhere else ({@link containerProvider}); `ENV` picks the second Compose file,
 * and `APP_RUNTIME=node` or `bun` adds a third that runs the API, the worker, the migration and the
 * website on that runtime ({@link appRuntime}). A non-empty `MONITORING_NETWORK` adds the file that
 * puts vmagent on that network, of a monitoring stack on the same host (docs/stack.md).
 *
 * `SPA=false` keeps the SPA off, and in production its `sourcemaps` service: it adds the files that
 * set them to no container, so Traefik has no router for its host and no map is uploaded. With
 * Docker Compose an `up` of the whole project also removes one that runs; podman-compose leaves it
 * (docs/deploy-reference.md). Files, not `--scale`, because podman-compose keeps only the last
 * `--scale` of a command. Scaling, not a profile, so a hand-typed `docker compose up` and every
 * product that never sets `SPA` start the SPA as before.
 */
export function planCompose(
  envVars: Record<string, string>,
  args: string[],
  envFilePath: string,
  allowMissing = false,
): ComposePlan {
  const runtime = appRuntime(envVars)
  // Production's `sourcemaps` service uploads the SPA's maps, so it stays off with the SPA.
  const spaServices = envVars["ENV"] === "prod" ? ["spa", "sourcemaps"] : ["spa"]
  const off = envVars["SPA"] === "false" ? spaServices : []
  const check = args[0] === "check-migrations"
  const compose = [
    "compose",
    "-f",
    "./infra/compose/compose.shared.yml",
    "-f",
    `./infra/compose/compose.${envVars["ENV"]}.yml`,
    ...(runtime === "deno" ? [] : ["-f", `./infra/compose/compose.runtime-${runtime}.yml`]),
    ...(envVars["MONITORING_NETWORK"]
      ? ["-f", "./infra/compose/compose.monitoring-network.yml"]
      : []),
    ...(off.includes("spa") ? ["-f", "./infra/compose/compose.spa-off.yml"] : []),
    ...(off.includes("sourcemaps") ? ["-f", "./infra/compose/compose.spa-off-prod.yml"] : []),
    ...(allowMissing ? ["-f", "./infra/compose/compose.rollback.yml"] : []),
    ...(check ? ["-f", "./infra/compose/compose.check-migrations.yml"] : []),
    "--env-file",
    envFilePath,
  ]
  const up = args.includes("up")
  const ownsVolumes = envVars["ENV"] === "dev" && (up || args.includes("down"))
  return {
    engine: containerProvider(envVars),
    ensureProxyNetwork: up,
    ...(up || args.includes("build") ? { buildBase: [...compose, "build", "deno-base"] } : {}),
    command: check
      ? [...compose, "run", "--no-deps", "--rm", "-e", "MIGRATION_CHECK_ONLY=1", "migrate"]
      : [...compose, ...args],
    off,
    ...(ownsVolumes
      ? {
        ownVolumes: [
          ...compose,
          ...["run", "--rm", "--no-deps", "volumes-owner"],
          ...(up ? ["/volumes/garage"] : []),
        ],
      }
      : {}),
  }
}
