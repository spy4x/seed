/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import {
  containerProvider,
  ensureProxyNetwork,
  type RunContainerCli,
  runContainerCli,
  runProxyTask,
  startProxy,
} from "./proxy-network.ts"

function fakeCli(existing: Set<string>, createCode = 0) {
  const calls: string[] = []
  const run: RunContainerCli = (provider, args) => {
    calls.push(`${provider} ${args.join(` `)}`)
    const [, verb, name] = [args[0], args[1], args[2]]
    if (verb === `inspect`) return Promise.resolve(existing.has(name) ? 0 : 1)
    if (createCode === 0) existing.add(name)
    return Promise.resolve(createCode)
  }
  return { calls, run }
}

Deno.test("ensureProxyNetwork creates the network when it is missing", async () => {
  const cli = fakeCli(new Set())
  expect(await ensureProxyNetwork(`docker`, cli.run)).toBe(true)
  expect(cli.calls).toEqual([`docker network inspect proxy`, `docker network create proxy`])
})

Deno.test("ensureProxyNetwork leaves an existing network alone", async () => {
  const cli = fakeCli(new Set([`proxy`]))
  expect(await ensureProxyNetwork(`docker`, cli.run)).toBe(false)
  expect(cli.calls).toEqual([`docker network inspect proxy`])
})

Deno.test("ensureProxyNetwork fails loudly when the network cannot be created", async () => {
  const cli = fakeCli(new Set(), 1)
  await expect(ensureProxyNetwork(`podman`, cli.run)).rejects.toThrow(`podman exited with 1`)
})

Deno.test("ensureProxyNetwork uses the network name it is given", async () => {
  const cli = fakeCli(new Set())
  await ensureProxyNetwork(`docker`, cli.run, `mine`)
  expect(cli.calls).toEqual([`docker network inspect mine`, `docker network create mine`])
})

// The infra tests run without `--allow-run`, so the spawn is refused: the same "could not start"
// path as a CLI that is not installed.
Deno.test("runContainerCli says the CLI could not be run, not that it exited with a code", async () => {
  await expect(runContainerCli(`docker`, [`version`])).rejects.toThrow(`Could not run docker`)
})

Deno.test("an env file without CONTAINER_PROVIDER, or with it empty, runs Docker", () => {
  expect(containerProvider({})).toBe(`docker`)
  expect(containerProvider({ CONTAINER_PROVIDER: `` })).toBe(`docker`)
})

Deno.test("CONTAINER_PROVIDER picks Docker or Podman by name", () => {
  expect(containerProvider({ CONTAINER_PROVIDER: `docker` })).toBe(`docker`)
  expect(containerProvider({ CONTAINER_PROVIDER: `podman` })).toBe(`podman`)
})

Deno.test("a CONTAINER_PROVIDER that names neither engine is refused, not replaced by a default", () => {
  expect(() => containerProvider({ CONTAINER_PROVIDER: `Podman` })).toThrow(
    `CONTAINER_PROVIDER must be "docker" or "podman", not "Podman"`,
  )
})

/** `running` is what `inspect` prints: `true`, `false`, or `` for no such container. */
function fakeEngine(running: string, startCode = 0) {
  const calls: string[] = []
  const ask = (command: string[]) => {
    calls.push(command.join(` `))
    return Promise.resolve({ code: running === `` ? 1 : 0, stdout: `${running}\n` })
  }
  const start = (command: string[]) => {
    calls.push(command.join(` `))
    return Promise.resolve(startCode)
  }
  return { calls, ask, start }
}

const INSPECT = `container inspect -f {{.State.Running}} traefik`
const COMPOSE = `compose -f ./infra/compose/compose.proxy.yml --env-file ./infra/envs/.env`

const LIST = `container ls -a --filter name=traefik --format {{.Names}}`
const OWNER =
  `container inspect -f {{index .Config.Labels "com.docker.compose.project.working_dir"}} traefik`

for (const provider of [`docker`, `podman`] as const) {
  for (const flag of [`--up`, `--down`]) {
    const list = `${provider} ${LIST}`
    const inspect = `${provider} ${OWNER}`
    const foreign = `/srv/other app/infra/compose`
    const local = `/srv/this app/infra/compose`

    /** Both stopped and running containers appear in the all-containers listing. */
    const task = (owner: string | undefined, failed?: string) => {
      const calls: string[] = []
      const ask = (command: string[]) => {
        const line = command.join(` `)
        calls.push(line)
        const names = owner === undefined ? `traefik-test\n` : `traefik-test\ntraefik\n`
        const stdout = line === list ? names : `${owner}\n`
        return Promise.resolve({ code: line === failed ? 1 : 0, stdout })
      }
      const run = (command: string[]) => {
        calls.push(command.join(` `))
        return Promise.resolve(0)
      }
      const result = runProxyTask(
        provider,
        [flag],
        local,
        ask,
        (cli, args) => run([cli, ...args]),
        run,
      )
      return { calls, result }
    }

    // https://github.com/spy4x/seed/issues/2708
    Deno.test(`${provider} ${flag} names the foreign owner and leaves even stopped Traefik alone`, async () => {
      const { calls, result } = task(foreign)
      await expect(result).rejects.toThrow(foreign)
      expect(calls).toEqual([list, inspect])
    })

    Deno.test(`${provider} ${flag} refuses unknown ownership and engine failures`, async () => {
      for (const failure of [list, inspect, undefined]) {
        const { calls, result } = task(failure ? local : ``, failure)
        await expect(result).rejects.toThrow(`Traefik`)
        expect(calls).toEqual(failure === list ? [list] : [list, inspect])
      }
    })

    Deno.test(`${provider} ${flag} runs Compose for a missing or locally owned Traefik`, async () => {
      for (const owner of [undefined, local]) {
        const { calls, result } = task(owner)
        expect(await result).toBe(0)
        expect(calls).toEqual([
          list,
          ...owner ? [inspect] : [],
          ...flag === `--up`
            ? [`${provider} network inspect proxy`, `${provider} ${COMPOSE} up -d`]
            : [`${provider} ${COMPOSE} down`],
        ])
      }
    })
  }
}

Deno.test("startProxy leaves a running Traefik alone", async () => {
  const engine = fakeEngine(`true`)
  expect(await startProxy(`docker`, engine.ask, engine.start)).toBe(`running`)
  expect(engine.calls).toEqual([`docker ${INSPECT}`])
})

Deno.test("startProxy creates Traefik like proxy:start, with its own engine, when there is none", async () => {
  for (const provider of [`docker`, `podman`] as const) {
    const engine = fakeEngine(``)
    expect(await startProxy(provider, engine.ask, engine.start)).toBe(`started`)
    expect(engine.calls).toEqual([`${provider} ${INSPECT}`, `${provider} ${COMPOSE} up -d`])
  }
})

Deno.test("startProxy starts a stopped Traefik as it is, whichever project made it", async () => {
  for (const provider of [`docker`, `podman`] as const) {
    const engine = fakeEngine(`false`)
    expect(await startProxy(provider, engine.ask, engine.start)).toBe(`started`)
    expect(engine.calls).toEqual([`${provider} ${INSPECT}`, `${provider} start traefik`])
  }
})

Deno.test("startProxy fails, naming the command, when the start fails", async () => {
  for (const provider of [`docker`, `podman`] as const) {
    const engine = fakeEngine(``, 1)
    await expect(startProxy(provider, engine.ask, engine.start)).rejects.toThrow(
      `${provider} ${COMPOSE} up -d exited with 1`,
    )
  }
})

Deno.test("proxy:start and proxy:stop run proxy-network.ts, which picks the engine", async () => {
  const tasks = await Deno.readTextFile(`deno.jsonc`)
  for (const flag of [`up`, `down`]) {
    expect(tasks).toContain(`--allow-run=docker,podman ./infra/scripts/proxy-network.ts --${flag}"`)
  }
})
