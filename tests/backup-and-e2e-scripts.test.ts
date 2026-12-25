/// <reference lib="deno.ns" />
/**
 * Guards the local backup test script (`infra/backup/test-local.sh`) and the local browser test
 * runner (`infra/scripts/e2e-local.sh`):
 * - `test-local.sh` reads only the first `POSTGRES_IMAGE` line from `compose.shared.yml`, even
 *   though both the `db` and `backup` services name it;
 * - `test-local.sh` hands the container copies anyone can read, whatever the umask, leaves the
 *   checkout's modes alone and removes its staging folder, also when the build fails;
 * - `e2e-local.sh` picks all spare ports through `e2e-local-ports.ts` in one call, matching the
 *   number of port variables it reads, and only after the containers have started so their
 *   published ports are already held;
 * - `e2e-local.sh` keeps the Postgres and Valkey data in bounded memory.
 *
 * Guards where the integration tests' databases keep their data, too: in bounded memory for
 * `tests/integration/run-throwaway.sh`, and for CI's Postgres in `/dev/shm` when it is large enough.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"

const ROOT = new URL(`../`, import.meta.url)
const read = (path: string) => Deno.readTextFile(fromFileUrl(new URL(path, ROOT)))

/**
 * A scratch folder under `tests/`, which the task grants: the OS temp folder moves with `TMPDIR`,
 * which a permission flag cannot follow.
 */
function tempDir(): Promise<string> {
  return Deno.makeTempDir({ dir: fromFileUrl(new URL(`.`, import.meta.url)), prefix: `.scratch-` })
}

/** Parses records written as NUL-separated arguments terminated by `\x1e`. */
function parseCalls(log: string): string[][] {
  return log.split(`\x1e`).filter(Boolean).map((record) => record.split(`\0`).slice(0, -1))
}

Deno.test(`infra/backup/test-local.sh passes one single-line POSTGRES_IMAGE to build and run`, async () => {
  const compose = await read(`infra/compose/compose.shared.yml`)
  const matches = [...compose.matchAll(/^ *- POSTGRES_IMAGE=(.+)$/gm)].map((match) => match[1])
  // The regression only bites when compose.shared.yml names POSTGRES_IMAGE more than once.
  expect(matches.length).toBeGreaterThanOrEqual(2)
  const expectedImage = matches[0]

  const dir = await tempDir()
  try {
    const logPath = `${dir}/engine.log`
    const fakeEngine = `${dir}/fake-engine.sh`
    await Deno.writeTextFile(
      fakeEngine,
      `#!/usr/bin/env bash\nprintf '%s\\0' "$@" >> "${logPath}"\nprintf '\\x1e' >> "${logPath}"\n`,
    )
    await Deno.chmod(fakeEngine, 0o755)

    const script = fromFileUrl(new URL(`infra/backup/test-local.sh`, ROOT))
    const result = await new Deno.Command(`bash`, {
      args: [script],
      clearEnv: true,
      env: { PATH: `/usr/bin:/bin`, CONTAINER_PROVIDER: fakeEngine },
    }).output()
    const stderr = new TextDecoder().decode(result.stderr)
    expect({ code: result.code, stderr }).toEqual({ code: 0, stderr: `` })

    const calls = parseCalls(await Deno.readTextFile(logPath))
    const build = calls.find((args) => args[0] === `build`)
    const run = calls.find((args) => args[0] === `run`)
    expect(build).toBeDefined()
    expect(run).toBeDefined()

    const buildArgIndex = build!.indexOf(`--build-arg`)
    expect(buildArgIndex).toBeGreaterThan(-1)
    expect(build![buildArgIndex + 1]).toBe(`POSTGRES_IMAGE=${expectedImage}`)
    expect(build![buildArgIndex + 1]).not.toContain(`\n`)
    expect(run!.at(-1)).toBe(expectedImage)
    expect(run!.at(-1)).not.toContain(`\n`)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

/** The files `test-local.sh` hands to the container; it only copies them, so stand-ins do. */
const HANDED = [`infra/backup/restore.test.sh`, `libs/server/db/schema.sql`]

/**
 * Runs a copy of `test-local.sh` under `umask 077`, from a checkout in `dir` whose files are all
 * mode 600, against a fake engine that runs `engineBody`. The paths hold a space on purpose.
 */
async function runBackupScript(dir: string, engineBody: string) {
  const repo = `${dir}/a checkout`
  const tmp = `${dir}/a tmp`
  await Deno.mkdir(tmp)
  const real = [
    `infra/backup/test-local.sh`,
    `infra/compose/compose.shared.yml`,
    `infra/scripts/close-fds.sh`,
    `infra/scripts/e2e-local-reclaim.sh`,
  ]
  for (const path of [...real, ...HANDED]) {
    const copy = `${repo}/${path}`
    await Deno.mkdir(copy.slice(0, copy.lastIndexOf(`/`)), { recursive: true })
    await Deno.writeTextFile(
      copy,
      HANDED.includes(path) ? `stand-in for ${path}\n` : await read(path),
    )
    await Deno.chmod(copy, 0o600)
  }
  const fakeEngine = `${dir}/fake-engine.sh`
  await Deno.writeTextFile(fakeEngine, `#!/usr/bin/env bash\n${engineBody}\n`)
  await Deno.chmod(fakeEngine, 0o755)

  const result = await new Deno.Command(`bash`, {
    args: [`-c`, `umask 077; exec bash "$0"`, `${repo}/infra/backup/test-local.sh`],
    clearEnv: true,
    env: { PATH: `/usr/bin:/bin`, CONTAINER_PROVIDER: fakeEngine, TMPDIR: tmp },
  }).output()
  const leftInTmp = (await Array.fromAsync(Deno.readDir(tmp))).map((entry) => entry.name)
  return { repo, code: result.code, stderr: new TextDecoder().decode(result.stderr), leftInTmp }
}

Deno.test(`infra/backup/test-local.sh hands the container files anyone can read under umask 077 and leaves the checkout's modes alone (#1527)`, async () => {
  const dir = await tempDir()
  try {
    const logPath = `${dir}/engine.log`
    // `cp -p` keeps the handed-over file's mode, as the engine's own `cp` does.
    const { repo, code, stderr, leftInTmp } = await runBackupScript(
      dir,
      `printf '%s\\0' "$@" >> "${logPath}"; printf '\\x1e' >> "${logPath}"\n` +
        `[ "$1" != cp ] || cp -p "$2" "${dir}/handed-\${3##*/}"`,
    )
    expect({ code, stderr }).toEqual({ code: 0, stderr: `` })

    const copies = parseCalls(await Deno.readTextFile(logPath)).filter((args) => args[0] === `cp`)
    expect(copies.map((args) => args[2].replace(/^.*-run:/, `run:`))).toEqual([
      `run:/tmp/restore.test.sh`,
      `run:/tmp/schema.sql`,
    ])
    for (const source of HANDED) {
      const name = source.slice(source.lastIndexOf(`/`) + 1)
      const handed = `${dir}/handed-${name}`
      expect({ name, othersRead: (await Deno.stat(handed)).mode! & 0o004 })
        .toEqual({ name, othersRead: 0o004 })
      expect(await Deno.readTextFile(handed)).toBe(`stand-in for ${source}\n`)
      expect((await Deno.stat(`${repo}/${source}`)).mode! & 0o777).toBe(0o600)
    }
    expect(leftInTmp).toEqual([])
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`infra/backup/test-local.sh leaves no staging folder behind when the build fails (#1527)`, async () => {
  const dir = await tempDir()
  try {
    const { code, leftInTmp } = await runBackupScript(dir, `[ "$1" != build ] || exit 3`)
    expect({ code, leftInTmp }).toEqual({ code: 3, leftInTmp: [] })
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`infra/scripts/e2e-local.sh keeps both databases in bounded memory and removes them when readiness fails`, async () => {
  const dir = await tempDir()
  try {
    const logPath = `${dir}/engine.log`
    const fakeEngine = `${dir}/fake-engine.sh`
    // Logs every call. Only `exec`, the readiness check, fails.
    const fakes = {
      [fakeEngine]:
        `printf '%s\\0' "$@" >> "${logPath}"\nprintf '\\x1e' >> "${logPath}"\n[ "$1" != exec ]`,
      // Answers the plan of the run with one pass, and does nothing for every other command.
      [`${dir}/deno`]: `case "$*" in *e2e-local-plan.ts*) echo "pass dev " ;; esac`,
      [`${dir}/openssl`]: `echo fake`,
      [`${dir}/curl`]: `exit 0`,
    }
    for (const [path, body] of Object.entries(fakes)) {
      await Deno.writeTextFile(path, `#!/usr/bin/env bash\n${body}\n`)
      await Deno.chmod(path, 0o755)
    }

    const result = await new Deno.Command(`bash`, {
      args: [fromFileUrl(new URL(`infra/scripts/e2e-local.sh`, ROOT))],
      clearEnv: true,
      env: { PATH: `${dir}:/usr/bin:/bin`, TMPDIR: dir, CONTAINER_PROVIDER: fakeEngine },
    }).output()

    const calls = parseCalls(await Deno.readTextFile(logPath))
    const runOf = (prefix: string) =>
      calls.find((args) => args[0] === `run` && args.some((arg) => arg.startsWith(prefix))) ?? []
    const postgres = runOf(`template-e2e-pg-`)
    const valkey = runOf(`template-e2e-kv-`)
    const tmpfs = (args: string[]) => args.filter((_, i) => args[i - 1] === `--tmpfs`)

    expect(tmpfs(postgres)).toEqual([`/var/lib/postgresql:size=1g`])
    expect(postgres).toContain(`--memory=2g`)
    expect(postgres.slice(-3)).toEqual([`postgres`, `-c`, `max_wal_size=256MB`])
    expect(tmpfs(valkey)).toEqual([`/data:size=256m`])
    expect(valkey).toContain(`--memory=1g`)
    expect(result.code).not.toBe(0)
    const removed = calls.filter((args) => args.slice(0, 3).join(` `) === `rm --force --volumes`)
      .map((args) => args[3])
    expect(removed).toEqual(
      [postgres, valkey].map((args) => args[args.indexOf(`--name`) + 1]),
    )
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`run-throwaway.sh keeps both databases in bounded memory`, async () => {
  const dir = await tempDir()
  try {
    const logPath = `${dir}/engine.log`
    const fakeEngine = `${dir}/fake-engine.sh`
    // Logs every call. Only `exec`, the readiness check, fails, so the command never runs.
    await Deno.writeTextFile(
      fakeEngine,
      `#!/usr/bin/env bash\nprintf '%s\\0' "$@" >> "${logPath}"\nprintf '\\x1e' >> "${logPath}"\n[ "$1" != exec ]\n`,
    )
    await Deno.chmod(fakeEngine, 0o755)

    const result = await new Deno.Command(`bash`, {
      args: [fromFileUrl(new URL(`tests/integration/run-throwaway.sh`, ROOT)), `true`],
      clearEnv: true,
      env: { PATH: `/usr/bin:/bin`, CONTAINER_PROVIDER: fakeEngine },
    }).output()

    expect(result.code).not.toBe(0)
    const runs = parseCalls(await Deno.readTextFile(logPath)).filter((args) => args[0] === `run`)
    expect(runs).toHaveLength(2)
    const [postgres, valkey] = runs
    const tmpfs = (args: string[]) => args.filter((_, i) => args[i - 1] === `--tmpfs`)
    expect(tmpfs(postgres)).toEqual([`/var/lib/postgresql:size=2g`])
    // The files in the tmpfs count against the container's memory: the limit leaves room for both.
    expect(postgres).toContain(`--memory=3g`)
    expect(postgres).toContain(`max_wal_size=256MB`)
    expect(tmpfs(valkey)).toEqual([`/data:size=256m`])
    expect(valkey.slice(-2)).toEqual([`--save`, ``])
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`CI's Postgres keeps its data in /dev/shm only when 1 GiB is free there`, async () => {
  const dir = await tempDir()
  try {
    const fakes = {
      stat: `[ "$*" = "-f -c %a /dev/shm" ] && [ -n "$FREE_PAGES" ] && echo "$FREE_PAGES"`,
      "docker-entrypoint.sh": `printf '%s\n' "$$" "\${PGDATA:-image default}" "$@"`,
    }
    for (const [name, body] of Object.entries(fakes)) {
      await Deno.writeTextFile(`${dir}/${name}`, `#!/usr/bin/env bash\n${body}\n`)
      await Deno.chmod(`${dir}/${name}`, 0o755)
    }
    for (const file of [`.woodpecker/ci.yml`, `.woodpecker/ci-browser.yml`]) {
      const { services } = parse(await read(file)) as {
        services: Record<string, { entrypoint: string[] }>
      }
      // Bash replaces itself with a script's last command even without `exec`, and the image's shell
      // may not. A command after it leaves only a real `exec` to do that.
      const entrypoint = services.postgres.entrypoint.with(
        -1,
        `${services.postgres.entrypoint.at(-1)}\n:`,
      )
      // An empty answer stands for a `stat` that fails; 16384 pages are Docker's default 64 MB.
      for (
        const [pages, data] of [
          [``, `image default`],
          [`16384`, `image default`],
          [`262143`, `image default`],
          [`262144`, `/dev/shm/postgres`],
        ]
      ) {
        const child = new Deno.Command(`bash`, {
          args: [`-c`, `exec "$@"`, `bash`, ...entrypoint],
          clearEnv: true,
          env: { PATH: `${dir}:/usr/bin:/bin`, FREE_PAGES: pages },
          // Bash reads ~/.bashrc, which can change PATH, when its input is a socket.
          stdin: `null`,
          stdout: `piped`,
          stderr: `null`,
        }).spawn()
        const { stdout } = await child.output()
        const [pid, pgdata, ...args] = new TextDecoder().decode(stdout).trimEnd().split(`\n`)
        expect({ file, pages, pgdata }).toEqual({ file, pages, pgdata: data })
        // The same process, so the server gets the stop signal and no shell is left to ignore it.
        expect(Number(pid), `${file}: start the server with exec`).toBe(child.pid)
        expect(args[0]).toBe(`postgres`)
        // Postgres' own 1 GB default could fill the memory.
        expect(args).toContain(`max_wal_size=256MB`)
      }
    }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`infra/scripts/e2e-local.sh picks all distinct ports via e2e-local-ports.ts after containers start`, async () => {
  const script = await read(`infra/scripts/e2e-local.sh`)
  const lines = script.split(`\n`)

  const fnMatch = /^spare_ports\(\)\s*\{\n([\s\S]*?)^\}$/m.exec(script)
  expect(
    fnMatch?.[1].trim(),
    `infra/scripts/e2e-local.sh must delegate spare_ports() to infra/scripts/e2e-local-ports.ts`,
  ).toBe(`deno run --allow-net=127.0.0.1 infra/scripts/e2e-local-ports.ts "$1"`)

  const pickLines = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => /\bspare_ports\s+\d+/.test(line))
  expect(pickLines).toHaveLength(1)

  const pickIndex = pickLines[0].index
  const count = Number(/spare_ports\s+(\d+)/.exec(pickLines[0].line)![1])
  const readLine = lines[pickIndex + 1] ?? ``
  const readMatch = /^read -r ([A-Z0-9_ ]+) <<<"\$PORTS"$/.exec(readLine.trim())
  expect(readMatch).not.toBeNull()
  expect(readMatch![1].trim().split(/\s+/)).toHaveLength(count)

  // The Postgres and Valkey container-start block must close before `spare_ports` runs, so
  // published container ports are already bound.
  const pgRun = lines.findIndex((line) =>
    line.includes(`"$CONTAINER" run`) && line.includes(`"$PG_NAME"`)
  )
  const kvRun = lines.findIndex((line) =>
    line.includes(`"$CONTAINER" run`) && line.includes(`"$KV_NAME"`)
  )
  expect(pgRun).toBeGreaterThan(-1)
  expect(kvRun).toBeGreaterThan(-1)
  const containersEnd = lines.findIndex(
    (line, index) => index > Math.max(pgRun, kvRun) && line === `fi`,
  )
  expect(containersEnd).toBeGreaterThan(Math.max(pgRun, kvRun))
  expect(
    pickIndex,
    `infra/scripts/e2e-local.sh must call spare_ports after the Postgres/Valkey container block closes`,
  ).toBeGreaterThan(containersEnd)
})

Deno.test(`infra/scripts/e2e-local.sh gives the second of two passes E2E_OFFLINE_TIMEOUT, 300 s by default, and names the pass's deadline in its timeout message`, async () => {
  const script = await read(`infra/scripts/e2e-local.sh`)
  expect(script).toContain(`DEADLINE=\${E2E_LOCAL_TIMEOUT:-1500}`)
  expect(script).toMatch(/\[ "\$i" = 0 \] \|\| DEADLINE=\$\{E2E_OFFLINE_TIMEOUT:-300\}/)
  expect(script).toContain(`timeout --kill-after=10 "$DEADLINE"`)
  expect(script).toContain(`did not finish within $DEADLINE s`)
  expect(script.match(/E2E_LOCAL_TIMEOUT:-1500/g)).toHaveLength(1)
})
