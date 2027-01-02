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

Deno.test(`backup receives the active Compose profiles and the Garage mount`, async () => {
  const { services } = parse(await read(`infra/compose/compose.shared.yml`)) as {
    services: { backup: { environment: string[]; volumes: unknown[] } }
  }
  expect(services.backup.environment).toContain(`COMPOSE_PROFILES=\${COMPOSE_PROFILES:-}`)
  expect(services.backup.environment).toContain(`FILES_DIR=/run/files`)
  expect(services.backup.volumes).toContain(`../../.volumes/garage:/run/files:ro,z`)
  expect(services.backup.volumes).toContain(`backup-state:/var/lib/backup-state`)
  expect(services.backup.environment).toContain(`BACKUP_CHECK_FILE=/var/lib/backup-state/check`)
})

const SETTLED = new Date(Date.now() - 5 * 60 * 1000)

// Stop the real scheduler at its first sleep, or its RUNS-th. During that sleep Garage writes its
// first snapshot with APPEARS set, or loses all with LOST set. The doubles record only effects.
const backupCommands = `
restic() {
  echo "$*" >> calls
  if [[ -n "\${FAIL:-}" && "$*" == *"$FAIL"* ]]; then return 3; fi
  if [[ "$*" == "snapshots --json --host test --tag files,run-"* ]]; then
    printf '[{"short_id":"badf11e5"}]\\n'
    return 0
  fi
  if [[ "$*" == *"--tag files "* ]]; then
    if [[ "$RESULT" = rotate ]]; then mkdir -p files/meta/snapshots/03; return; fi
    if [[ "$RESULT" = truncate ]]; then : > files/meta/snapshots/01/db.sqlite; return; fi
    if [[ "$RESULT" = modify ]]; then echo changed >> files/meta/snapshots/01/db.sqlite; return; fi
    if [[ "$RESULT" = delete ]]; then rm -rf files/meta/snapshots/01; return; fi
    return "$RESULT"
  fi
}
psql() { echo status >> calls; }
sleep() {
  echo "delay $1"
  if [ -n "\${APPEARS:-}" ]; then
    mkdir -p files/data files/meta/snapshots/01
    echo metadata > files/meta/snapshots/01/db.sqlite
    touch -d '5 minutes ago' files/meta/snapshots/01/db.sqlite
  fi
  if [ -n "\${LOST:-}" ]; then rm -r files/meta/snapshots/01; fi
  echo >> slept
  [ "$(wc -l < slept)" -lt "\${RUNS:-1}" ] || exit 42
}
export -f restic psql sleep
exec bash "$@"
`

/** The two calls that mark an unfinished run's snapshots and thin out every marked one. */
const thinning = (run: string | undefined) => [
  `tag --host test --tag ${run} --add incomplete`,
  `forget --host test --tag incomplete --group-by host,paths --keep-daily 7 --keep-weekly 4 ` +
  `--keep-monthly 6 --prune`,
]

/** Runs backup.sh in `dir` against the command doubles. */
function runBackup(dir: string, mode: string, extra: Record<string, string>) {
  return new Deno.Command(`bash`, {
    args: [
      `-c`,
      backupCommands,
      `bash`,
      fromFileUrl(new URL(`infra/backup/backup.sh`, ROOT)),
      mode,
    ],
    cwd: dir,
    clearEnv: true,
    env: {
      PATH: `/usr/bin:/bin`,
      PROJECT: `test`,
      PGHOST: `db`,
      PGUSER: `test`,
      PGDATABASE: `test`,
      PGPASSWORD: `test`,
      RESTIC_PASSWORD: `test`,
      RESTIC_REPOSITORY: `repo`,
      BACKUP_OK_FILE: `ok`,
      BACKUP_CHECK_FILE: `check`,
      RESULT: `0`,
      ...extra,
    },
  }).output()
}

Deno.test(`weekly readback reports an unsaved schedule without failing the daily backup`, async () => {
  const dir = await tempDir()
  try {
    await Deno.mkdir(`${dir}/check`)
    const run = await runBackup(dir, `schedule`, {})
    expect(run.code).toBe(42)
    const output = new TextDecoder().decode(run.stdout)
    expect(output).toContain(`Could not save the weekly check schedule.`)
    expect(output).toMatch(/Backup done\.[\s\S]*Backup check failed\.\ndelay 86400/)
    expect(output).not.toContain(`BACKUP FAILED.`)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`weekly readback survives restarts and retries a failed part the next week (#2141)`, async () => {
  const dir = await tempDir()
  try {
    const schedule = async (fail = ``) => {
      const run = await runBackup(dir, `schedule`, { FAIL: fail })
      expect(run.code).toBe(42)
      return new TextDecoder().decode(run.stdout)
    }
    const nextWeek = async () => await Deno.utime(`${dir}/check`, 0, 0)
    const failed = await schedule(`check`)
    expect(failed).toMatch(/Backup done\.[\s\S]*Backup check failed\.\ndelay 86400/)
    expect(failed).not.toContain(`BACKUP FAILED.`)
    expect(await Deno.stat(`${dir}/ok`)).toBeDefined()
    await schedule()
    await nextWeek()
    expect(await schedule()).toContain(`Backup check passed.`)
    await nextWeek()
    await schedule()
    const calls = await Deno.readTextFile(`${dir}/calls`)
    expect(calls.match(/^check .+$/gm)).toEqual(
      [1, 1, 2].map((part) => `check --read-data-subset=${part}/20`),
    )
    expect(calls.match(/^status$/gm)).toHaveLength(4)
    for (const part of [`20`, `bad`]) {
      await Deno.writeTextFile(`${dir}/check`, part + `\n`)
      await nextWeek()
      await schedule()
      expect(await Deno.readTextFile(`${dir}/check`)).toBe(part === `20` ? `1\n` : `2\n`)
    }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

for (
  const [scenario, profiles, store, result, expected, delay] of [
    [`rejects missing data (#2860)`, `backup,files,monitoring`, `no data`, 0, `reject`, 3600],
    [`requires a mount path with files enabled`, `files`, `unset`, 0, `reject`, 3600],
    [`rejects linked data`, `files`, `link:data`, 0, `reject`, 3600],
    [`rejects linked snapshots`, `files`, `link:meta/snapshots`, 0, `reject`, 3600],
    [`rejects a linked folder`, `files`, `link:meta/snapshots/01`, 0, `reject`, 3600],
    [`rejects a linked db`, `files`, `link:meta/snapshots/01/db.sqlite`, 0, `reject`, 3600],
    [`waits for snapshots`, `files`, `no snapshots`, 0, `reject`, 3600],
    [
      `waits for the first snapshot in an empty folder`,
      `backup, files `,
      `empty`,
      0,
      `reject`,
      3600,
    ],
    [`waits for a Garage that has not started`, `files`, `nothing`, 0, `reject`, 3600],
    [`rejects linked data with no snapshot`, `files`, `empty link:data`, 0, `reject`, 3600],
    [
      `rejects a linked empty snapshots folder`,
      `files`,
      `empty link:meta/snapshots`,
      0,
      `reject`,
      3600,
    ],
    [`rejects a snapshot without db.sqlite`, `*`, `no db`, 0, `reject`, 3600],
    [`rejects a zero-byte db.sqlite`, `files`, `zero`, 0, `reject`, 3600],
    [`rejects a directory named db.sqlite`, `files`, `directory`, 0, `reject`, 3600],
    [
      `saves the older settled snapshot when a newer one is empty`,
      `files`,
      `partial`,
      0,
      `copy`,
      86400,
    ],
    [
      `saves the older settled snapshot when a newer one is still being written`,
      `files`,
      `fresh-newest`,
      0,
      `copy`,
      86400,
    ],
    [
      `saves the older settled snapshot when a newer one is a symlink`,
      `files`,
      `link-newest`,
      0,
      `copy`,
      86400,
    ],
    [`saves the newest snapshot when two are settled`, `files`, `two-settled`, 0, `copy`, 86400],
    [`rejects a store whose only snapshot is fresh`, `files`, `fresh-only`, 0, `reject`, 3600],
    [
      `saves the settled snapshot when Garage rotates during copy`,
      `files`,
      `ready`,
      `rotate`,
      `copy`,
      86400,
    ],
    [`rejects modification during the copy`, `files`, `ready`, `modify`, `copy`, 3600],
    [`rejects truncation during the copy`, `files`, `ready`, `truncate`, `copy`, 3600],
    [`rejects deletion during the copy`, `files`, `ready`, `delete`, `copy`, 3600],
    [`saves a complete store with empty data`, `backup,files`, `ready`, 0, `copy`, 86400],
    [`ignores stale files when disabled`, `backup`, `ready`, 0, `skip`, 86400],
    [`ignores similarly named profiles`, `backup,myfiles,files2`, `ready`, 0, `skip`, 86400],
    [`saves an explicit store outside Compose`, undefined, `ready`, 0, `copy`, 86400],
    [`works without a store outside Compose`, undefined, `unset`, 0, `skip`, 86400],
    [`retries a locked file backup hourly`, `files`, `ready`, 11, `copy`, 3600],
    [`retries other restic failures daily`, `files`, `ready`, 3, `copy`, 86400],
  ] as const
) {
  Deno.test(`backup ${scenario}`, async () => {
    const dir = await tempDir()
    try {
      const snapshots = `${dir}/files/meta/snapshots`
      const linked = store.match(/link:(.+)$/)?.[1]
      const empty = store === `empty` || store.startsWith(`empty `)
      if (store !== `no data` && store !== `nothing`) {
        await Deno.mkdir(`${dir}/files/data`, { recursive: true })
      }
      if (store !== `no snapshots` && store !== `nothing`) {
        await Deno.mkdir(empty ? snapshots : `${snapshots}/01`, { recursive: true })
        if (store === `directory`) await Deno.mkdir(`${snapshots}/01/db.sqlite`)
        else if (!empty && store !== `no db`) {
          await Deno.writeTextFile(`${snapshots}/01/db.sqlite`, store === `zero` ? `` : `metadata`)
          if (store !== `fresh-only`) {
            await Deno.utime(`${snapshots}/01/db.sqlite`, SETTLED, SETTLED)
          }
        }
        if (store === `partial`) await Deno.mkdir(`${snapshots}/02`)
        if (store === `fresh-newest` || store === `two-settled`) {
          await Deno.mkdir(`${snapshots}/02`)
          await Deno.writeTextFile(`${snapshots}/02/db.sqlite`, `metadata-2`)
          if (store === `two-settled`) {
            await Deno.utime(`${snapshots}/02/db.sqlite`, SETTLED, SETTLED)
          }
        }
        if (store === `link-newest`) {
          await Deno.mkdir(`${dir}/target-snap`)
          await Deno.writeTextFile(`${dir}/target-snap/db.sqlite`, `metadata-2`)
          await Deno.utime(`${dir}/target-snap/db.sqlite`, SETTLED, SETTLED)
          const link = await new Deno.Command(`bash`, {
            args: [`-c`, `ln -s "$1" "$2"`, `bash`, `${dir}/target-snap`, `${snapshots}/02`],
          }).output()
          expect(link.success).toBe(true)
        }
      }
      if (linked) {
        const path = `${dir}/files/${linked}`
        await Deno.rename(path, `${dir}/target`)
        const link = await new Deno.Command(`bash`, {
          args: [`-c`, `ln -s "$1" "$2"`, `bash`, `${dir}/target`, path],
        }).output()
        expect(link.success).toBe(true)
      }
      const env: Record<string, string> = { RESULT: String(result) }
      if (profiles !== undefined) env.COMPOSE_PROFILES = profiles
      if (store !== `unset`) env.FILES_DIR = `files`
      const run = (mode: string) => runBackup(dir, mode, env)
      const rejectedAfterCopy = result === `modify` || result === `truncate` || result === `delete`
      const incomplete = expected === `reject` || rejectedAfterCopy
      const success = !incomplete && (result === 0 || result === `rotate`)
      const once = await run(`once`)
      expect(once.success).toBe(success)
      const output = new TextDecoder().decode(once.stdout)
      if (incomplete) expect(output).toMatch(/Garage.*(data|snapshot)/i)
      expect(output.includes(`Backup done.`)).toBe(success)
      const calls = await Deno.readTextFile(`${dir}/calls`)
      expect(calls.includes(`status`)).toBe(success)
      expect(calls).not.toContain(`check --read-data-subset`)
      expect(calls).toContain(`--tag db`)
      const run1 = calls.match(/--tag db --tag (run-\d+) /)?.[1]
      const chosenSnapshot = store === `two-settled` ? `02` : `01`
      const files = calls.split(`\n`).filter((call) => call.includes(`--tag files `))
      expect(files).toEqual(
        expected === `copy`
          ? [
            `backup --host test --tag files --tag ${run1} ` +
            `--exclude files/meta/snapshots/* --exclude !files/meta/snapshots/${chosenSnapshot} ` +
            `-- files/data files/meta/snapshots`,
          ]
          : [],
      )
      expect(calls.split(`\n`).filter((call) => call === `forget badf11e5`)).toEqual(
        rejectedAfterCopy ? [`forget badf11e5`] : [],
      )
      // Only a run that did not finish is marked and thinned, and only marked snapshots are.
      expect(calls.split(`\n`).filter((call) => /^tag |--tag incomplete/.test(call))).toEqual(
        success ? [] : thinning(run1),
      )
      if (success) await Deno.stat(`${dir}/ok`)
      else await expect(Deno.stat(`${dir}/ok`)).rejects.toBeInstanceOf(Deno.errors.NotFound)
      if (result === `delete`) {
        await Deno.mkdir(`${snapshots}/01`, { recursive: true })
        await Deno.writeTextFile(`${snapshots}/01/db.sqlite`, `metadata`)
        await Deno.utime(`${snapshots}/01/db.sqlite`, SETTLED, SETTLED)
      }
      if (result === `rotate`) {
        await Deno.remove(`${snapshots}/03`, { recursive: true })
      }
      const schedule = await run(`schedule`)
      expect(schedule.code).toBe(42)
      const scheduled = new TextDecoder().decode(schedule.stdout)
      expect(scheduled).toContain(`delay ${delay}\n`)
      expect(scheduled.includes(`Backup check passed.`)).toBe(success)
      expect(scheduled.includes(`BACKUP FAILED.`)).toBe(!success && !scenario.startsWith(`waits `))
    } finally {
      await Deno.remove(dir, { recursive: true })
    }
  })
}

for (
  const [scenario, appears, failures] of [
    [`is quiet once, then fails every hour while no snapshot comes`, ``, 2],
    [`completes without a failure when the first snapshot comes in time`, `yes`, 0],
  ] as const
) {
  Deno.test(`scheduled backup ${scenario}`, async () => {
    const dir = await tempDir()
    try {
      const runs = appears ? 2 : 3
      const env = { FILES_DIR: `files`, RUNS: String(runs), APPEARS: appears }
      const output = new TextDecoder().decode((await runBackup(dir, `schedule`, env)).stdout)
      const lines = output.split(`\n`).filter((line) =>
        /BACKUP FAILED|Waiting|done|delay/.test(line)
      )
        .map((line) => line.replace(/^\S+Z /, ``))
      const waiting = `Waiting for Garage's first metadata snapshot. The next try is in an hour.`
      expect(lines).toEqual([
        waiting,
        `delay 3600`,
        ...appears
          ? [`Backup done.`, `delay 86400`]
          : Array(failures).fill([`BACKUP FAILED. The next try is in an hour.`, `delay 3600`])
            .flat(),
      ])
      const calls = await Deno.readTextFile(`${dir}/calls`)
      expect(calls.split(`\n`).filter((call) => call === `status`).length).toBe(appears ? 1 : 0)
      if (appears) await Deno.stat(`${dir}/ok`)
      else await expect(Deno.stat(`${dir}/ok`)).rejects.toBeInstanceOf(Deno.errors.NotFound)
    } finally {
      await Deno.remove(dir, { recursive: true })
    }
  })
}

Deno.test(`scheduled backup fails at once when a store it saved loses its snapshots`, async () => {
  const dir = await tempDir()
  try {
    await Deno.mkdir(`${dir}/files/data`, { recursive: true })
    await Deno.mkdir(`${dir}/files/meta/snapshots/01`, { recursive: true })
    await Deno.writeTextFile(`${dir}/files/meta/snapshots/01/db.sqlite`, `metadata`)
    await Deno.utime(`${dir}/files/meta/snapshots/01/db.sqlite`, SETTLED, SETTLED)
    const env = { FILES_DIR: `files`, RUNS: `2`, LOST: `yes` }
    const output = new TextDecoder().decode((await runBackup(dir, `schedule`, env)).stdout)
    expect(output).toContain(`Backup done.`)
    expect(output).not.toContain(`Waiting for`)
    expect(output).toContain(`BACKUP FAILED. The next try is in an hour.`)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

for (
  const [scenario, store, fail, code, marked] of [
    [`marks a run whose dump fails`, `no store`, `--tag db `, 3, true],
    [`marks a run whose web push keys fail to save`, `no store`, `--tag vapid `, 3, true],
    [`keeps the run's exit code when marking fails`, `empty store`, `--add incomplete`, 76, true],
    [`keeps the run's exit code when thinning fails`, `empty store`, `--tag incomplete`, 76, true],
    [`does not mark a run whose final clean-up fails`, `no store`, `--keep-within`, 3, false],
  ] as const
) {
  Deno.test(`backup ${scenario}`, async () => {
    const dir = await tempDir()
    try {
      await Deno.writeTextFile(`${dir}/vapid.json`, `{}`)
      const env: Record<string, string> = { VAPID_FILE: `vapid.json`, FAIL: fail }
      if (store === `empty store`) env.FILES_DIR = `files`
      const once = await runBackup(dir, `once`, env)
      expect(once.code).toBe(code)
      const calls = (await Deno.readTextFile(`${dir}/calls`)).split(`\n`)
      const run = calls.join(`\n`).match(/--tag db --tag (run-\d+) /)?.[1]
      const expected = !marked ? [] : thinning(run)
      // A failed `restic tag` leaves nothing marked, so there is nothing to thin yet.
      expect(calls.filter((call) => /^tag |--tag incomplete/.test(call))).toEqual(
        fail === `--add incomplete` ? expected.slice(0, 1) : expected,
      )
      expect(calls).not.toContain(`status`)
    } finally {
      await Deno.remove(dir, { recursive: true })
    }
  })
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
    `infra/scripts/container-provider.sh`,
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
      [`${dir}/getent`]: `exit 0`,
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

Deno.test(`infra/scripts/e2e-local.sh builds the SPA for nginx in its own scratch folder, never in apps/spa, where another step builds it too`, async () => {
  const script = await read(`infra/scripts/e2e-local.sh`)
  const fix = `In infra/scripts/e2e-local.sh, build into "$SCRATCH/spa/dist" and copy from there.`
  expect(script.match(/deno task spa:build.*/g), fix).toEqual([
    `deno task spa:build --outDir "$SCRATCH/spa/dist" --emptyOutDir \\`,
  ])
  expect(script, fix).toContain(`cp -r "$SCRATCH/spa/dist/." "$html/"`)
  expect(script, fix).toContain(`cp "$SCRATCH/spa/security-headers.conf" /etc/nginx/spa/`)
  expect(script, fix).not.toMatch(/apps\/spa\/(dist|security-headers)/)
})

Deno.test(`infra/scripts/e2e-local.sh gives the second of two passes E2E_OFFLINE_TIMEOUT, 300 s by default, and names the pass's deadline in its timeout message`, async () => {
  const script = await read(`infra/scripts/e2e-local.sh`)
  expect(script).toContain(`DEADLINE=\${E2E_LOCAL_TIMEOUT:-1500}`)
  expect(script).toMatch(/\[ "\$i" = 0 \] \|\| DEADLINE=\$\{E2E_OFFLINE_TIMEOUT:-300\}/)
  expect(script).toContain(`timeout --kill-after=10 "$DEADLINE"`)
  expect(script).toContain(`did not finish within $DEADLINE s`)
  expect(script.match(/E2E_LOCAL_TIMEOUT:-1500/g)).toHaveLength(1)
})
