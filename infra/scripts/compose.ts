/// <reference lib="deno.ns" />
import {
  FRONT_SERVICES,
  networksToRecreate,
  parseContainers,
  parseProject,
  portRefusal,
  portsToProbe,
  PRODUCT_SERVICES,
  servicesNotUp,
  servicesOutsidePlan,
  servicesStarting,
  startsWholeProject,
  storesStay,
} from "./compose-checks.ts"
import { type ComposePlan, planCompose } from "./compose-plan.ts"
import { settingsHashes } from "./compose-settings.ts"
import { readEnvFile } from "./env-file.ts"
import {
  type PostgresDataFacts,
  postgresUpgradeRefusal,
  readPostgresDataFacts,
} from "./postgres-data.ts"
import { ensureProxyNetwork, runContainerCli } from "./proxy-network.ts"
import { stagingRefusal, startCandidate } from "./staged-release.ts"
import {
  coverContainer,
  finishSwitch,
  maintenance,
  routesContainer,
  switchReads,
} from "./staged-switch.ts"

const envFilePath = `./infra/envs/.env`
/**
 * How long a read-only Compose call may take. They answer in seconds, but the network check's dry
 * run waits forever on Compose 2.40 when a service another one waits on (`migrate`) has no
 * container, and an engine that hangs would stall every deploy.
 */
export const ASK_TIMEOUT_MS = 60_000
/**
 * How long a start waits for the product's health checks. The API's check allows a `start_period`
 * of 5 minutes, then 3 failed tries 10 seconds apart with a 10-second timeout: under 6 minutes.
 */
export const HEALTH_WAIT_MS = 420_000
/** The pause between two health polls. */
export const HEALTH_POLL_MS = 5_000
/**
 * How long a failed product start is retried, from its first failure. An API that stops once is
 * restarted by its restart policy, but the services that waited for it stay `Created`.
 */
export const START_RETRY_MS = 120_000
/** The pause before each of those retries. */
export const START_RETRY_PAUSE_MS = 10_000
/** The web push keys the API and the backup bind-mount; a start without them cannot succeed. */
const vapidPath = `./infra/configs/vapid.json`

/** What `deno task compose` touches outside itself, replaceable so the order is tested. */
export interface ComposeHost {
  readEnv(path: string): Promise<Record<string, string>>
  readPublicEnvAllow(): Promise<string>
  facts(): Promise<PostgresDataFacts>
  /** Whether a file exists at that path. */
  exists(path: string): Promise<boolean>
  /** Creates the shared `proxy` network when it is missing; resolves true when it did. */
  ensureProxyNetwork(plan: ComposePlan): Promise<boolean>
  /** Runs the engine with its output on the terminal and resolves with its exit code. */
  run(engine: string, args: string[]): Promise<number>
  /**
   * Runs the engine with optional stdin and returns what it printed. The engine is
   * stopped once `timeoutMs` has passed, and the call throws.
   */
  ask(
    engine: string,
    args: string[],
    timeoutMs: number,
    input?: string,
  ): Promise<{ code: number; stdout: string; stderr: string }>
  /**
   * Whether something listens on that TCP port of this machine. `undefined` when it cannot be
   * told (no permission to bind the address, a port below 1024).
   */
  portInUse(hostIp: string, port: number): Promise<boolean | undefined>
  /** Resolves after `ms` milliseconds. */
  sleep(ms: number): Promise<void>
  /** The time in milliseconds. */
  now(): number
  log(message: string): void
  error(message: string): void
}

/**
 * Runs `deno task compose <args>` and resolves with the exit code. Nothing reaches the container
 * engine, not even the proxy network or the base image build, when the Postgres check refuses.
 *
 * A start of the whole project (`up -d`, as a deploy runs it) is checked and staged so that it
 * does not leave the product down (compose-checks.ts):
 *
 * 1. It refuses, before anything changes, when something outside the project listens on a host
 *    port the project publishes.
 * 2. When Compose would recreate the project's network, it builds first, then removes the
 *    project's containers and that network, so every container is created again with its name.
 * 3. It starts the product, then everything else. A failed product start is run again every
 *    START_RETRY_PAUSE_MS for START_RETRY_MS, but not after a failed migration or build. When it
 *    gives up after a failed migration or at that deadline, it starts the website, SPA and admin
 *    app without what they wait for, and exits with the first failure's code; the optional services
 *    are not started. A failure in the second step leaves the product running; the run still exits
 *    non-zero and names the services that are not up.
 * 4. It waits until the product's health checks stop reporting `starting` (HEALTH_WAIT_MS), and
 *    exits 1 naming the product services that are unhealthy or still starting. It also exits 1 when
 *    their health cannot be read: a start must not report a success it could not check.
 *
 * A check before the start that cannot be made (Compose prints something else, the engine does not
 * answer) is skipped and the start goes on; when the project cannot be read at all, it runs as one
 * command.
 */
export async function runCompose(args: string[], host: ComposeHost): Promise<number> {
  // What to run, and on which engine, is decided in compose-plan.ts, where it is tested.
  const env = await host.readEnv(envFilePath)
  const allowMissing = args[0] === "--allow-missing-migrations"
  if (allowMissing) args = args.slice(1)
  const deployStart = args.length === 3 && args[0] === `up` && args[1] === `-d` &&
    args[2] === `--deploy`
  if (deployStart) args = args.slice(0, 2)
  const plan = planCompose(env, args, envFilePath, allowMissing)
  const compose = (...rest: string[]) => planCompose(env, rest, envFilePath, allowMissing).command

  // Deploy runs this in staging, where the images are new but .volumes is not the live one.
  // Only a first install has neither a data directory nor a database container.
  if (args[0] === "check-migrations") {
    if (!args.includes("--existing-data")) {
      // Ask the engine directly. The Compose providers differ on filtering ps by service.
      const db = await host.ask(plan.engine, ["ps", "-a", "--format", "{{.Names}}"], ASK_TIMEOUT_MS)
      if (db.code !== 0) {
        host.error("Could not check for the existing database. Deployment stopped.")
        return db.code
      }
      if (!db.stdout.split("\n").includes(`${env.PROJECT}-db`)) return 0
    }
    let check
    try {
      check = await host.ask(plan.engine, plan.command, ASK_TIMEOUT_MS)
    } catch (error) {
      host.error(`Could not check migrations. Deployment stopped. ${error}`)
      return 1
    }
    const { markers = [], logs = [] } = Object.groupBy(
      check.stdout.split(/\r?\n/),
      (line) => line.includes("MIGRATION_PENDING_COUNT") ? "markers" : "logs",
    )
    const diagnostics = logs.join("\n").trimEnd()
    if (diagnostics) host.log(diagnostics)
    if (check.stderr) host.error(check.stderr.trimEnd())
    // The runner can still fail while releasing the migration lock after printing its count.
    if (check.code !== 0) return check.code
    const count = Number(/^MIGRATION_PENDING_COUNT=(0|[1-9]\d*)$/.exec(markers[0])?.[1])
    if (markers.length !== 1 || !Number.isSafeInteger(count)) {
      host.error(
        "Expected one valid MIGRATION_PENDING_COUNT from the migration check. Deployment stopped.",
      )
      return 1
    }
    const profiles = (env.COMPOSE_PROFILES ?? "").split(",").map((profile) => profile.trim())
    if (count > 0 && (profiles.includes("backup") || profiles.includes("*"))) {
      if (!env.DB_NAME) {
        host.error("Set DB_NAME before backing up the database. Deployment stopped.")
        return 1
      }
      // Exec keeps the live network, file store and VAPID mount. The staged database name can
      // differ from the running container's default. A backup can outlast the read-only deadline.
      const code = await host.run(plan.engine, [
        "exec",
        "-e",
        `PGDATABASE=${env.DB_NAME}`,
        `${env.PROJECT}-backup`,
        "backup",
        "once",
      ])
      if (code !== 0) return code
    } else if (count > 0) {
      const approved = args.includes("--allow-no-backup")
      host.error(
        "Backups are off. There will be no new backup before applying pending migrations. " +
          (approved
            ? "Continuing with --allow-no-backup."
            : "Deployment stopped. Enable backups, or check that a copy made another way is recent " +
              "and add --allow-no-backup to the command you ran: `deno task deploy` or " +
              "`deno task compose check-migrations`."),
      )
      if (!approved) return 1
    }
    host.log(`MIGRATION_PENDING_COUNT=${count}`)
    const live = args.find((arg) => arg.startsWith(`--deploy=`))?.slice(`--deploy=`.length)
    if (
      !live || stagingRefusal(env) ||
      (env.SPA === `false` && !profiles.includes(`mpa`) && !profiles.includes(`*`))
    ) return 0
    if (count > 0 || await coverContainer(env, host)) {
      const result = await maintenance({ env }, host, `cover`)
      if (!result.success) {
        host.error(
          `${result.error} Fix the cause and retry the deploy before interrupting the release.`,
        )
        return 1
      }
      host.log(
        `Public reads return 503. If deployment fails, fix the cause and retry deno task deploy.`,
      )
      // Compose can leave unchanged writers running while it applies a new migration.
      return count > 0 ? await host.run(plan.engine, compose(`stop`, `api`, `worker`)) : 0
    }
    if (env.CATALOG === `true`) return 0
    // A previous start failed. Its candidate keeps serving until a successful live start.
    if (await routesContainer(env, host)) return 0
    // Stage the new definitions and settings hashes, but resolve bind mounts against the
    // live tree. Otherwise even unchanged Postgres and Garage volumes look different.
    const preview = await ask([`--project-directory`, live, `--dry-run`, `up`, `-d`])
    const garage = profiles.includes(`files`) || profiles.includes(`*`)
    if (
      !preview ||
      !storesStay(`${preview.stdout}\n${preview.stderr}`, env.PROJECT, garage)
    ) {
      host.log(`Compose could not confirm the stores and network will stay up. Starting directly.`)
      return 0
    }
    const candidate = await startCandidate(
      { env, publicEnvAllow: await host.readPublicEnvAllow() },
      host,
    )
    const result = candidate.success ? await switchReads({ env }, host) : candidate
    if (!result.success) {
      host.error(result.error)
      return 1
    }
    host.log(result.output)
    return 0
  }
  /**
   * What a read-only command printed, or `undefined` when it failed, timed out or could not run;
   * that is logged once, and the start goes on without it.
   */
  async function ask(rest: string[]) {
    let reason: string
    try {
      const result = await host.ask(plan.engine, compose(...rest), ASK_TIMEOUT_MS)
      if (result.code === 0) return result
      reason = `exited ${result.code}`
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error)
    }
    host.log(`compose ${rest.join(" ")} ${reason}; going on without it.`)
    return undefined
  }

  // Each Postgres major version has a data directory of its own; never start the current one
  // empty beside an older version's unmoved data.
  const refusal = postgresUpgradeRefusal(args, await host.facts())
  if (refusal) {
    host.error(refusal)
    return 1
  }

  // Without the file, a start of the whole project waited about 20 minutes on a fresh worktree
  // before it failed (spy4x/seed#184).
  if (startsWholeProject(args) && !await host.exists(vapidPath)) {
    host.error(`${vapidPath} is missing. Create it with: deno task vapid-key:create`)
    return 1
  }

  const described = startsWholeProject(args)
    ? parseProject(
      (await ask(["config", "--format", "json"]))?.stdout,
      (await ask(["config", "--no-interpolate", "--format", "json"]))?.stdout,
    )
    : undefined
  // A service kept off (`SPA=false`) is neither started first nor reported as not up.
  const project = described && {
    ...described,
    services: described.services.filter((service) => !plan.off.includes(service)),
  }

  // A taken port fails the start after Compose has recreated the product's containers.
  const containers = project &&
    parseContainers((await ask(["--profile", "*", "ps", "-a", "--format", "json"]))?.stdout)
  if (project && containers) {
    const taken = []
    for (const port of portsToProbe(project.ports, containers)) {
      if (await host.portInUse(port.hostIp, port.port)) taken.push(port)
    }
    if (taken.length > 0) {
      host.error(portRefusal(taken, envFilePath))
      return 1
    }
  }

  // Every compose file joins the external "proxy" network; create it on a fresh machine.
  if (plan.ensureProxyNetwork && await host.ensureProxyNetwork(plan)) {
    host.log("Created the proxy network")
  }

  // Build base image first if we're doing "up" or "build"
  if (plan.buildBase) {
    host.log("Building base Deno image first...")
    const buildCode = await host.run(plan.engine, plan.buildBase)
    if (buildCode !== 0) {
      host.error("Error building base image")
      return buildCode
    }
    host.log("Base image built successfully")
  }

  const run = async (command: string[]) => {
    host.log(`Compose command: ${command.join(" ")}`)
    return await host.run(plan.engine, command)
  }

  // Development only: before an `up`, Garage's folder goes to DEV_USER, so Garage can read what an
  // older checkout wrote as root (only that folder: the stack may be running); after a `down`, all
  // of `.volumes`, so `git worktree remove` can delete it. A failure is reported and changes
  // nothing else.
  const ownVolumes = async () => {
    if (plan.ownVolumes && await run(plan.ownVolumes) !== 0) {
      host.error("Could not hand .volumes to DEV_USER; `git worktree remove` may fail on it.")
    }
  }
  if (args.includes("up")) await ownVolumes()

  /** Only a deploy hands traffic back, including after a previous deploy failed. */
  async function finish(): Promise<number> {
    if (deployStart && plan.engine === `docker`) {
      const covered = await coverContainer(env, host)
      if (!covered && !await routesContainer(env, host)) return 0
      const result = covered
        ? await maintenance({ env }, host, `uncover`)
        : await finishSwitch({ env }, host)
      if (!result.success) {
        host.error(result.error)
        return 1
      }
      host.log(result.output)
    }
    return 0
  }

  if (!project) {
    const code = await run(plan.command)
    if (code === 0) {
      host.log("Compose command executed successfully")
      if (args.includes("down")) await ownVolumes()
      return await finish()
    } else {
      host.error("Error executing compose command")
    }
    return code
  }

  // Compose removes a network whose definition changed and starts the containers it does not
  // recreate without their service names. Nothing is left to restart once they are all removed.
  // A project with no container yet has no network to recreate. The dry run can hang (Compose
  // 2.40 waits on services that a dry run never starts); `ask` gives up after its deadline and a
  // dry run that misses it skips the check like one that fails.
  const dryRun = containers?.length === 0 ? undefined : await ask(["--dry-run", "up", "-d"])
  const networks = networksToRecreate(`${dryRun?.stdout ?? ""}\n${dryRun?.stderr ?? ""}`)
  if (networks.length > 0) {
    host.log(
      `The network ${networks.join(", ")} was made from an older definition, and Compose would ` +
        `recreate it. Removing this project's containers so that each is created again on the ` +
        `new network: every service is down until it starts below.`,
    )
    if (args.includes("--build")) {
      // Before anything stops, so the outage is not as long as the build.
      const buildCode = await run(compose("build"))
      if (buildCode !== 0) {
        host.error("Error building the images. No container was stopped: what ran still runs.")
        return buildCode
      }
    }
    const downCode = await run(compose("--profile", "*", "down", "--remove-orphans"))
    if (downCode !== 0) {
      host.error(
        "Could not remove the project's containers and network, so some may be stopped. " +
          "Fix the cause above and run: deno task compose up -d --force-recreate",
      )
      return downCode
    }
  }

  const product = PRODUCT_SERVICES.filter((service) => project.services.includes(service))
  const optional = project.services.filter((service) => !product.includes(service))
  const staged = product.length > 0 && optional.length > 0
  const readContainers = async () =>
    parseContainers((await ask(["ps", "-a", "--format", "json"]))?.stdout)

  /**
   * Runs the command that starts the product, and again while that can help. Resolves with 0, or
   * with the first failure's exit code once it is reported: by `report` when nothing else was
   * started.
   */
  const startProduct = async (command: string[], report: () => void | Promise<void>) => {
    const code = await run(command)
    if (code === 0) return 0
    const failedAt = host.now()
    let read = await readContainers()
    for (let attempt = 1;; attempt++) {
      const down = read && servicesNotUp(product, read)
      if (!read || !down?.length) break
      if (read.some((c) => c.service === "migrate" && c.state === "exited" && c.exitCode !== 0)) {
        return await giveUp(read, code)
      }
      // A failed build beside an unhealthy old API looks like an API that stopped. Building again
      // tells them apart, and is quick from the cache when the build had succeeded.
      const unbuilt = attempt === 1 &&
        (args.includes("--build") ||
          product.some((service) => !read?.some((c) => c.service === service)))
      if (unbuilt && await run(compose("build", ...product)) !== 0) break
      if (host.now() - failedAt + START_RETRY_PAUSE_MS > START_RETRY_MS) {
        return await giveUp(read, code)
      }
      host.log(
        `Not up: ${down.join(", ")}. Starting the product again in ` +
          `${START_RETRY_PAUSE_MS / 1000} s.`,
      )
      await host.sleep(START_RETRY_PAUSE_MS)
      if (await run(command) === 0) return 0
      read = await readContainers()
    }
    await report()
    return code
  }

  /** Starts the website, SPA and admin app that are not up, then reports the failed start. */
  const giveUp = async (read: NonNullable<typeof containers>, code: number) => {
    const front = product.filter((service) =>
      FRONT_SERVICES.includes(service) && servicesNotUp([service], read).length > 0
    )
    if (front.length > 0) {
      // Without their dependencies, so no database or API is started.
      const flags = ["up", "-d", "--no-deps", "--no-build", "--no-recreate"]
      if (await run(compose(...flags, ...front)) !== 0) {
        host.error(`Could not start ${front.join(", ")} without the services they wait for.`)
      }
    }
    const after = await readContainers()
    const down = after ? servicesNotUp(product, after) : []
    host.error(
      [
        "Error starting the product.",
        staged ? "The other services were not started." : "",
        down.length > 0
          ? `Not up: ${down.join(", ")}.`
          : "deno task compose ps -a shows which service is not up.",
      ].filter(Boolean).join(" "),
    )
    return code
  }

  const reportFailure = async () => {
    const after = await readContainers()
    const down = after ? servicesNotUp(project.services, after) : []
    host.error(
      [
        "Error executing compose command.",
        down.length > 0
          ? `Not up: ${down.join(", ")}.`
          : "deno task compose ps -a shows which service is not up.",
        staged
          ? `The product (${product.join(", ")}) was started before this step and is not ` +
            `stopped by its failure. Fix the cause above and start again.`
          : "",
      ].filter(Boolean).join(" "),
    )
  }

  if (staged) {
    host.log(`Starting the product first: ${product.join(", ")}`)
    // A service kept off is not named: podman-compose crashes on a named service at no container.
    // Docker Compose removes one that still runs at the start of everything below.
    const productCode = await startProduct(
      [...plan.command, ...product],
      () => host.error("Error starting the product. The other services were not started."),
    )
    if (productCode !== 0) return productCode
    host.log("The product runs. Starting the other services...")
  }
  // With no optional service, this one command starts the product.
  const single = !staged && product.length > 0
  const code = single ? await startProduct(plan.command, reportFailure) : await run(plan.command)
  if (code === 0) {
    // A container that runs is not an API that answers: wait until no health check is `starting`.
    host.log(`Waiting for ${product.join(", ")} to be healthy (up to ${HEALTH_WAIT_MS / 1000} s)`)
    const polls = Math.ceil(HEALTH_WAIT_MS / HEALTH_POLL_MS)
    let latest: ReturnType<typeof parseContainers>
    for (let poll = 1; poll <= polls; poll++) {
      const read = parseContainers((await ask(["ps", "-a", "--format", "json"]))?.stdout)
      if (read) {
        latest = read
        if (servicesStarting(product, read).length === 0) break
      }
      if (poll < polls) await host.sleep(HEALTH_POLL_MS)
    }
    if (!latest) {
      host.error(
        `The health of ${product.join(", ")} could not be read: compose ps -a failed or ` +
          `printed something else.`,
      )
      return 1
    }
    const notUp = servicesNotUp(product, latest)
    if (notUp.length > 0) {
      host.error(
        `Not up: ${notUp.join(", ")}. The containers stay running; ` +
          `deno task compose logs <service> shows why.`,
      )
      return 1
    }
    host.log("Compose command executed successfully")
    const finishCode = await finish()
    if (finishCode !== 0) return finishCode
    const after = parseContainers(
      (await ask(["--profile", "*", "ps", "-a", "--format", "json"]))?.stdout,
    )
    const stale = after ? servicesOutsidePlan(project.services, after) : []
    if (stale.length > 0) {
      const rmCode = await run(compose("--profile", "*", "rm", "--stop", "--force", ...stale))
      if (rmCode !== 0) {
        host.error(
          `Could not stop services no longer in the plan (${stale.join(", ")}). ` +
            `Stop them by hand: deno task compose --profile '*' rm --stop --force ${
              stale.join(" ")
            }`,
        )
        return rmCode
      }
      host.log(`Stopped and removed services no longer in the plan: ${stale.join(", ")}.`)
    }
    return 0
  }
  if (!single) await reportFailure()
  return code
}

/**
 * The real host's `ask`. A command that misses its deadline is stopped, and `output()` then
 * resolves with a signal exit code instead of rejecting, so the abort is checked after it.
 */
export async function askEngine(
  engine: string,
  args: string[],
  timeoutMs: number,
  env?: Record<string, string>,
  input?: string,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const signal = AbortSignal.timeout(timeoutMs)
  const child = new Deno.Command(engine, {
    args,
    env,
    signal,
    stdin: input === undefined ? `null` : `piped`,
    stdout: `piped`,
    stderr: `piped`,
  }).spawn()
  // An engine that stops before it has read everything says why in its exit code and output.
  const fed = input === undefined
    ? undefined
    : new Blob([input]).stream().pipeTo(child.stdin).catch(() => {})
  const { code, stdout, stderr } = await child.output()
  await fed
  if (signal.aborted) {
    throw new Error(`${engine} did not answer within ${timeoutMs / 1000} seconds`)
  }
  const text = new TextDecoder()
  return { code, stdout: text.decode(stdout), stderr: text.decode(stderr) }
}

/**
 * Compose gives shell variables precedence over --env-file. Keep the migration check and the
 * live start on the project, database and profiles the backup decision used.
 */
export function engineCalls(
  hashes: Record<string, string>,
  file: Record<string, string>,
): Pick<ComposeHost, "run"> & {
  ask(
    engine: string,
    args: string[],
    timeoutMs: number,
    input?: string,
  ): ReturnType<ComposeHost["ask"]>
} {
  const env = {
    ...hashes,
    PROJECT: file.PROJECT ?? ``,
    COMPOSE_PROJECT_NAME: file.PROJECT ?? ``,
    DB_NAME: file.DB_NAME ?? ``,
    COMPOSE_PROFILES: file.COMPOSE_PROFILES ?? ``,
  }
  return {
    // stdin too, so `exec -T worker … < file` and an interactive prompt reach the container.
    run: async (engine, args) =>
      (await new Deno.Command(engine, {
        args,
        env,
        stdin: "inherit",
        stdout: "inherit",
        stderr: "inherit",
      }).output()).code,
    ask: (engine, args, timeoutMs, input) => askEngine(engine, args, timeoutMs, env, input),
  }
}

if (import.meta.main) {
  const env = await readEnvFile(envFilePath)
  const code = await runCompose(Deno.args, {
    readEnv: () => Promise.resolve(env),
    readPublicEnvAllow: () => Deno.readTextFile(`./apps/spa/public-env.allow`),
    facts: () => readPostgresDataFacts(),
    exists: async (path) => {
      try {
        return (await Deno.stat(path)).isFile
      } catch (error) {
        if (error instanceof Deno.errors.NotFound) return false
        throw error
      }
    },
    ensureProxyNetwork: (plan) => ensureProxyNetwork(plan.engine, runContainerCli),
    ...engineCalls(await settingsHashes("./infra/configs"), env),
    portInUse: async (hostname, port) => {
      try {
        // Asked first, so a host address the task was not allowed never opens a prompt.
        const host = hostname.includes(":") ? `[${hostname}]:${port}` : `${hostname}:${port}`
        if ((await Deno.permissions.query({ name: "net", host })).state !== "granted") {
          return undefined
        }
        Deno.listen({ hostname, port }).close()
        return false
      } catch (error) {
        return error instanceof Deno.errors.AddrInUse ? true : undefined
      }
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: Date.now,
    log: (message) => console.log(message),
    error: (message) => console.error(message),
  })
  if (code !== 0) Deno.exit(code)
}
