/// <reference lib="deno.ns" />
import { runCommand } from "@spy4x/platform/server"

/** Name of the Docker network that Traefik and every stack's routed services share. */
export const PROXY_NETWORK = `proxy`

/** The container engines the scripts can drive. */
export type ContainerProvider = `docker` | `podman`

/**
 * The engine an env file asks for in `CONTAINER_PROVIDER`: Docker when it is unset or empty. Every
 * script takes it from here, so the Compose step and the network step never pick different ones.
 *
 * @throws {Error} When the value names neither engine.
 */
export function containerProvider(envVars: Record<string, string>): ContainerProvider {
  const value = envVars[`CONTAINER_PROVIDER`] ?? ``
  if (value === `` || value === `docker`) return `docker`
  if (value === `podman`) return `podman`
  throw new Error(`CONTAINER_PROVIDER must be "docker" or "podman", not "${value}"`)
}

/** Runs `<provider> <args>` and returns its exit code. */
export type RunContainerCli = (provider: string, args: string[]) => Promise<number>

/**
 * Creates the external network when it is missing, so a fresh machine starts the stack with no extra
 * step. An existing network is never touched. Returns true when it created one.
 */
export async function ensureProxyNetwork(
  provider: string,
  run: RunContainerCli,
  network: string = PROXY_NETWORK,
): Promise<boolean> {
  if (await run(provider, [`network`, `inspect`, network]) === 0) {
    return false
  }
  const code = await run(provider, [`network`, `create`, network])
  if (code !== 0) {
    throw new Error(`Could not create the ${network} network: ${provider} exited with ${code}`)
  }
  return true
}

/**
 * Runs the container CLI with its output hidden and returns its exit code.
 * @throws {Error} When the CLI could not be started (not installed, or not allowed to run).
 */
export const runContainerCli: RunContainerCli = async (provider, args) => {
  const result = await runCommand([provider, ...args])
  if (result.error !== undefined) throw new Error(`Could not run ${provider}: ${result.error}`)
  return result.code
}

/** The Compose command `proxy:start` (`up -d`) and `proxy:stop` (`down`) run on the proxy file. */
export function proxyCompose(provider: ContainerProvider, ...action: string[]): string[] {
  return [
    provider,
    `compose`,
    `-f`,
    `./infra/compose/compose.proxy.yml`,
    `--env-file`,
    `./infra/envs/.env`,
    ...action,
  ]
}

/** What `startProxy` did: found Traefik running, or started it. */
export type ProxyStart = `running` | `started`

/**
 * Starts Traefik for `deno task dev` unless a container named `traefik` already runs, which may
 * be another project's or a shared one: it is left alone. A stopped one is started as it is, since
 * `up -d` fails on its name when another project made it. A missing one is created like
 * `proxy:start` does, with the same engine.
 *
 * @param ask runs a command and returns its output, for the state check.
 * @param start runs a command with its output on the terminal (an image pull shows), and returns
 *   its exit code.
 * @throws {Error} When the start fails; the engine's own output is already on the terminal.
 */
export async function startProxy(
  provider: ContainerProvider,
  ask: (command: string[]) => Promise<{ code: number; stdout: string }>,
  start: (command: string[]) => Promise<number>,
): Promise<ProxyStart> {
  const state = await ask([provider, `container`, `inspect`, `-f`, `{{.State.Running}}`, `traefik`])
  const exists = state.code === 0
  if (exists && state.stdout.trim() === `true`) return `running`
  const command = exists ? [provider, `start`, `traefik`] : proxyCompose(provider, `up`, `-d`)
  const code = await start(command)
  if (code !== 0) {
    throw new Error(`Could not start Traefik: ${command.join(` `)} exited with ${code}`)
  }
  return `started`
}

/** Only explicit Compose actions can replace or remove another checkout's shared proxy. */
export async function runProxyTask(
  provider: ContainerProvider,
  args: string[],
  composeDir: string,
  ask: (command: string[]) => Promise<{ code: number; stdout: string }>,
  run: RunContainerCli,
  inherit: (command: string[]) => Promise<number>,
): Promise<number> {
  if (args.includes(`--up`) || args.includes(`--down`)) {
    // A failed inspect alone cannot distinguish a missing container from an engine error.
    const containers = await ask([
      provider,
      `container`,
      `ls`,
      `-a`,
      `--filter`,
      `name=traefik`,
      `--format`,
      `{{.Names}}`,
    ])
    if (containers.code !== 0) {
      throw new Error(`Check that ${provider} can list Traefik containers.`)
    }
    if (containers.stdout.split(/\r?\n/).includes(`traefik`)) {
      const result = await ask([
        provider,
        `container`,
        `inspect`,
        `-f`,
        `{{index .Config.Labels "com.docker.compose.project.working_dir"}}`,
        `traefik`,
      ])
      const owner = result.stdout.replace(/\r?\n$/, ``)
      if (result.code !== 0 || !owner.startsWith(`/`)) {
        throw new Error(
          `Cannot verify who owns Traefik. Check its Compose working directory label.`,
        )
      }
      if (owner !== composeDir) {
        throw new Error(`Run this task from the project that owns Traefik (${owner}).`)
      }
    }
  }
  if (args.includes(`--down`)) return await inherit(proxyCompose(provider, `down`))
  if (await ensureProxyNetwork(provider, run)) {
    console.log(`Created the ${PROXY_NETWORK} network`)
  }
  if (args.includes(`--up`)) return await inherit(proxyCompose(provider, `up`, `-d`))
  if (args.includes(`--start`)) {
    const result = await startProxy(provider, ask, inherit)
    if (result === `started`) console.log(`Started Traefik`)
  }
  return 0
}

if (import.meta.main) {
  const { readEnvFile } = await import(`./env-file.ts`)
  const envVars = await readEnvFile(`./infra/envs/.env`).catch((error) => {
    if (!(error instanceof Deno.errors.NotFound)) throw error
    console.error(`infra/envs/.env is missing. Run: deno task init`)
    Deno.exit(1)
  })
  // One plain line on failure, not a stack trace; the start shows Docker's own output above it.
  try {
    const provider = containerProvider(envVars)
    const inherit = async ([program, ...args]: string[]) =>
      (await new Deno.Command(program, { args, stdout: `inherit`, stderr: `inherit` }).output())
        .code
    const composeDir = await Deno.realPath(`infra/compose`)
    Deno.exit(
      await runProxyTask(provider, Deno.args, composeDir, runCommand, runContainerCli, inherit),
    )
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    Deno.exit(1)
  }
}
