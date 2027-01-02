/// <reference lib="deno.ns" />
/**
 * Tests `infra/scripts/container-provider.sh` and that the local browser and container test
 * scripts auto-detect Podman or Docker, honour `CONTAINER_PROVIDER`, and skip the container tool
 * when they do not need one. `e2e-local.sh` must also fail before starting anything when
 * `app.localhost` does not resolve.
 */
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

const ROOT = new URL(`../../`, import.meta.url)
const HELPER = fromFileUrl(new URL(`infra/scripts/container-provider.sh`, ROOT))

const BASE_TOOLS = [
  `bash`,
  `sh`,
  `env`,
  `dirname`,
  `basename`,
  `mktemp`,
  `mkdir`,
  `cp`,
  `ln`,
  `rm`,
  `find`,
  `cat`,
  `sed`,
  `grep`,
  `head`,
  `cut`,
  `tr`,
  `id`,
  `chmod`,
  `date`,
  `sleep`,
  `seq`,
  `timeout`,
  `setsid`,
  `touch`,
  `readlink`,
  `uname`,
]

/** Creates a temp `bin` directory with symlinks to basic tools, never `podman` or `docker`. */
async function makeCleanBin(dir: string, fakes: Record<string, string> = {}): Promise<string> {
  const bin = `${dir}/bin`
  await Deno.mkdir(bin, { recursive: true })
  const resolve = await new Deno.Command(`bash`, {
    args: [
      `-c`,
      `for t in "$@"; do p=$(command -v "$t") && printf '%s\\t%s\\n' "$t" "$p"; done`,
      `x`,
      ...BASE_TOOLS,
    ],
  }).output()
  for (const line of new TextDecoder().decode(resolve.stdout).split(`\n`).filter(Boolean)) {
    const [name, target] = line.split(`\t`)
    if (name && target && !(name in fakes)) await Deno.symlink(target, `${bin}/${name}`)
  }
  for (const [name, body] of Object.entries(fakes)) {
    await Deno.writeTextFile(`${bin}/${name}`, `#!/usr/bin/env bash\n${body}\n`)
    await Deno.chmod(`${bin}/${name}`, 0o755)
  }
  return bin
}

/** Runs `bash -c <command>` with `PATH` restricted strictly to `bin` after bash starts. */
function runWithCleanPath(
  bin: string,
  command: string,
  args: string[] = [],
  options: { cwd?: string; env?: Record<string, string> } = {},
) {
  return new Deno.Command(`bash`, {
    args: [`-c`, `export PATH="$1"; shift; ${command}`, `x`, bin, ...args],
    cwd: options.cwd,
    clearEnv: true,
    env: { PATH: `/usr/bin:/bin`, ...options.env },
  }).output()
}

async function runResolve(
  fakes: Record<string, string>,
  extraEnv: Record<string, string> = {},
) {
  const dir = await Deno.makeTempDir()
  try {
    const bin = `${dir}/bin`
    await Deno.mkdir(bin, { recursive: true })
    for (const [name, body] of Object.entries(fakes)) {
      await Deno.writeTextFile(`${bin}/${name}`, `#!/usr/bin/env bash\n${body}\n`)
      await Deno.chmod(`${bin}/${name}`, 0o755)
    }
    const result = await runWithCleanPath(
      bin,
      `source "$1" && resolve_container_provider`,
      [HELPER],
      { env: extraEnv },
    )
    return {
      code: result.code,
      stdout: new TextDecoder().decode(result.stdout).trim(),
      stderr: new TextDecoder().decode(result.stderr).trim(),
    }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

Deno.test(`resolve_container_provider prefers podman when both podman and docker are on PATH`, async () => {
  const res = await runResolve({ podman: ``, docker: `` })
  expect(res).toEqual({ code: 0, stdout: `podman`, stderr: `` })
})

Deno.test(`resolve_container_provider picks docker when only docker is on PATH`, async () => {
  const res = await runResolve({ docker: `` })
  expect(res).toEqual({ code: 0, stdout: `docker`, stderr: `` })
})

Deno.test(`resolve_container_provider picks podman when only podman is on PATH`, async () => {
  const res = await runResolve({ podman: `` })
  expect(res).toEqual({ code: 0, stdout: `podman`, stderr: `` })
})

Deno.test(`resolve_container_provider fails and names both engines when neither is on PATH`, async () => {
  const res = await runResolve({})
  expect(res.code).toBe(1)
  expect(res.stdout).toBe(``)
  expect(res.stderr).toContain(`podman`)
  expect(res.stderr).toContain(`docker`)
})

Deno.test(`resolve_container_provider honours explicit CONTAINER_PROVIDER over PATH detection`, async () => {
  const res = await runResolve({ podman: ``, docker: `` }, { CONTAINER_PROVIDER: `docker` })
  expect(res).toEqual({ code: 0, stdout: `docker`, stderr: `` })
})

Deno.test(`resolve_container_provider fails and names a missing explicit CONTAINER_PROVIDER`, async () => {
  const res = await runResolve({ podman: `` }, { CONTAINER_PROVIDER: `no-such-engine` })
  expect(res.code).toBe(1)
  expect(res.stdout).toBe(``)
  expect(res.stderr).toContain(`no-such-engine`)
})

Deno.test(`resolve_container_provider treats empty CONTAINER_PROVIDER the same as unset`, async () => {
  const res = await runResolve({ docker: `` }, { CONTAINER_PROVIDER: `` })
  expect(res).toEqual({ code: 0, stdout: `docker`, stderr: `` })
})

Deno.test(`resolve_container_provider accepts a full executable path in CONTAINER_PROVIDER`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    const engine = `${dir}/custom-engine`
    await Deno.writeTextFile(engine, `#!/usr/bin/env bash\n`)
    await Deno.chmod(engine, 0o755)
    const res = await runResolve({}, { CONTAINER_PROVIDER: engine })
    expect(res).toEqual({ code: 0, stdout: engine, stderr: `` })
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

/** Copies the given repo-relative files into `dir/repo`. */
async function copyFiles(dir: string, files: string[]) {
  const repo = `${dir}/repo`
  for (const rel of files) {
    const dst = `${repo}/${rel}`
    await Deno.mkdir(dst.slice(0, dst.lastIndexOf(`/`)), { recursive: true })
    await Deno.copyFile(new URL(rel, ROOT), dst)
  }
  return repo
}

async function readLines(path: string): Promise<string[]> {
  const text = await Deno.readTextFile(path).catch((error) => {
    if (error instanceof Deno.errors.NotFound) return ``
    throw error
  })
  return text.split(`\n`).filter(Boolean)
}

Deno.test(`e2e-local.sh auto-detects docker when only docker is on PATH`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    const log = `${dir}/docker.log`
    const bin = await makeCleanBin(dir, {
      docker:
        `echo "$*" >>"${log}"\ncase "$1" in exec) exit 1 ;; port) echo 127.0.0.1:5555 ;; esac`,
      deno:
        `echo "$*" >>"${dir}/deno.log"\ncase "$*" in *e2e-local-plan.ts*) echo "pass dev " ;; esac`,
      openssl: `echo fake`,
      curl: `exit 0`,
      getent: `exit 0`,
    })
    const result = await runWithCleanPath(
      bin,
      `exec bash "$1"`,
      [fromFileUrl(new URL(`infra/scripts/e2e-local.sh`, ROOT))],
      { env: { TMPDIR: dir } },
    )
    expect(result.code).not.toBe(0)
    const calls = await readLines(log)
    expect(calls.some((line) => line.startsWith(`run `))).toBe(true)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`e2e-local.sh stops before starting anything when app.localhost does not resolve`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    const tmp = `${dir}/tmp`
    await Deno.mkdir(tmp)
    const bin = await makeCleanBin(dir, {
      docker: `echo "$*" >>"${dir}/engine.log"`,
      podman: `echo "$*" >>"${dir}/engine.log"`,
      deno:
        `echo "$*" >>"${dir}/deno.log"\ncase "$*" in *e2e-local-plan.ts*) echo "pass dev " ;; esac`,
      openssl: `echo fake`,
      curl: `exit 0`,
      getent: `exit 2`,
    })
    const result = await runWithCleanPath(
      bin,
      `exec bash "$1"`,
      [fromFileUrl(new URL(`infra/scripts/e2e-local.sh`, ROOT))],
      { env: { TMPDIR: tmp } },
    )
    const stderr = new TextDecoder().decode(result.stderr)
    expect(result.code).not.toBe(0)
    expect(stderr).toContain(`127.0.0.1 app.localhost`)
    expect(await readLines(`${dir}/engine.log`)).toEqual([])
    const denoCalls = await readLines(`${dir}/deno.log`)
    expect(denoCalls.some((line) => line.startsWith(`install`))).toBe(false)
    const leftInTmp = (await Array.fromAsync(Deno.readDir(tmp))).map((entry) => entry.name)
    expect(leftInTmp).toEqual([])
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`e2e-local.sh does not require podman or docker with E2E_SERVICES=environment and E2E_BUILT=nginx`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    const bin = await makeCleanBin(dir, {
      deno: `case "$*" in *e2e-local-plan.ts*) echo "pass built " ;; *install*) exit 9 ;; esac`,
      openssl: `echo fake`,
      curl: `exit 0`,
      nginx: `exit 0`,
      getent: `exit 0`,
      sleep: `exit 0`,
    })
    const result = await runWithCleanPath(
      bin,
      `exec bash "$1"`,
      [fromFileUrl(new URL(`infra/scripts/e2e-local.sh`, ROOT))],
      { env: { TMPDIR: dir, E2E_SERVICES: `environment`, E2E_BUILT: `nginx` } },
    )
    const stderr = new TextDecoder().decode(result.stderr)
    const stdout = new TextDecoder().decode(result.stdout)
    // Fails at our fake `deno install` (exit 9), not for a missing container tool.
    expect({ code: result.code, out: stdout + stderr }).toMatchObject({ code: 9 })
    expect(stdout + stderr).not.toContain(`need podman or docker`)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`run-throwaway.sh auto-detects podman when only podman is on PATH`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    const log = `${dir}/podman.log`
    const bin = await makeCleanBin(dir, {
      podman:
        `echo "$*" >>"${log}"\ncase "$1" in exec) exit 1 ;; port) echo 127.0.0.1:5555 ;; esac`,
      openssl: `echo fake`,
    })
    const result = await runWithCleanPath(
      bin,
      `exec bash "$1" true`,
      [fromFileUrl(new URL(`tests/integration/run-throwaway.sh`, ROOT))],
      { env: { TMPDIR: dir } },
    )
    expect(result.code).not.toBe(0)
    const calls = await readLines(log)
    expect(calls.some((line) => line.startsWith(`run `))).toBe(true)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`run-throwaway.sh exits non-zero naming both engines when neither is on PATH`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    const bin = await makeCleanBin(dir, { openssl: `echo fake` })
    const result = await runWithCleanPath(
      bin,
      `exec bash "$1" true`,
      [fromFileUrl(new URL(`tests/integration/run-throwaway.sh`, ROOT))],
      { env: { TMPDIR: dir } },
    )
    const stderr = new TextDecoder().decode(result.stderr)
    expect(result.code).not.toBe(0)
    expect(stderr).toContain(`podman`)
    expect(stderr).toContain(`docker`)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`e2e/spa/run.sh runs with SPA_SERVER=nginx when neither podman nor docker is on PATH`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    const repo = await copyFiles(dir, [
      `e2e/spa/run.sh`,
      `infra/scripts/close-fds.sh`,
      `infra/scripts/e2e-local-reclaim.sh`,
      `infra/scripts/container-provider.sh`,
    ])
    const bin = await makeCleanBin(dir, {
      id: `echo 0`,
      nginx: `exit 0`,
      deno: `case "$*" in *stack-database.ts*) exit 9 ;; esac`,
      curl: `exit 0`,
      openssl: `echo fake`,
    })
    const result = await runWithCleanPath(
      bin,
      `exec bash "$1"`,
      [`${repo}/e2e/spa/run.sh`],
      { cwd: repo, env: { TMPDIR: dir, SPA_SERVER: `nginx`, DB_NAME: `test` } },
    )
    const stderr = new TextDecoder().decode(result.stderr)
    const stdout = new TextDecoder().decode(result.stdout)
    expect(stdout + stderr).not.toContain(`need podman or docker`)
    expect(result.code).toBe(9)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`e2e/spa/run.sh auto-detects docker with SPA_SERVER=container`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    const repo = await copyFiles(dir, [
      `e2e/spa/run.sh`,
      `infra/scripts/close-fds.sh`,
      `infra/scripts/e2e-local-reclaim.sh`,
      `infra/scripts/container-provider.sh`,
    ])
    const log = `${dir}/docker.log`
    const bin = await makeCleanBin(dir, {
      docker: `echo "$*" >>"${log}"\ncase "$1" in build) exit 9 ;; esac`,
      deno: `exit 0`,
      curl: `exit 0`,
      openssl: `echo fake`,
    })
    await Deno.writeTextFile(`${repo}/vapid.json`, ``)
    const result = await runWithCleanPath(
      bin,
      `exec bash "$1"`,
      [`${repo}/e2e/spa/run.sh`],
      { cwd: repo, env: { TMPDIR: dir, SPA_SERVER: `container`, DB_NAME: `test` } },
    )
    // Reclaim ran `docker ps` without failing on missing container tool.
    expect(result.code).toBe(1)
    const calls = await readLines(log)
    expect(calls.some((line) => line.startsWith(`ps `))).toBe(true)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`tests/files/run.sh auto-detects podman when only podman is on PATH`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    const log = `${dir}/podman.log`
    const bin = await makeCleanBin(dir, {
      podman: `echo "$*" >>"${log}"\ncase "$1" in network) exit 9 ;; esac`,
      openssl: `echo fake`,
    })
    const result = await runWithCleanPath(
      bin,
      `exec bash "$1"`,
      [fromFileUrl(new URL(`tests/files/run.sh`, ROOT))],
      { env: { TMPDIR: dir } },
    )
    expect(result.code).toBe(9)
    const calls = await readLines(log)
    expect(calls.some((line) => line.startsWith(`network create`))).toBe(true)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

Deno.test(`infra/backup/test-local.sh auto-detects podman when only podman is on PATH`, async () => {
  const dir = await Deno.makeTempDir()
  try {
    const log = `${dir}/podman.log`
    const bin = await makeCleanBin(dir, {
      podman: `echo "$*" >>"${log}"\ncase "$1" in build) exit 9 ;; esac`,
    })
    const result = await runWithCleanPath(
      bin,
      `exec bash "$1"`,
      [fromFileUrl(new URL(`infra/backup/test-local.sh`, ROOT))],
      { env: { TMPDIR: dir } },
    )
    expect(result.code).toBe(9)
    const calls = await readLines(log)
    expect(calls.some((line) => line.startsWith(`build `))).toBe(true)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})
