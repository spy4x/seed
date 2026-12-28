/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { parseEnvValues } from "./env-file.ts"
import {
  chooseEngine,
  engineProblem,
  KEEPS_OLD_DATA,
  nameFlag,
  nextSteps,
  prepareEnv,
  projectSlug,
  randomHex,
  recordSeedCommit,
  type Run,
  SECRET_PREFIXES,
  SECRETS,
  SEED_REPOSITORY,
  seedCommit,
  withEngine,
  writeSafely,
  writeSecrets,
} from "./init.ts"

const example = await Deno.readTextFile(`infra/envs/.env.example`)
const fake = (bytes: number) => `x`.repeat(bytes * 2)
/** The value `prepareEnv` writes for `key` with the fake generator. */
const faked = (key: string) => (SECRET_PREFIXES[key] ?? ``) + fake(SECRETS[key])

Deno.test("a fresh env file gets the project name and every secret", () => {
  const { text, changed } = prepareEnv(example, undefined, `acme`, fake)
  const values = parseEnvValues(text, `.env`)
  expect(values.PROJECT).toBe(`acme`)
  for (const key of Object.keys(SECRETS)) expect(values[key], key).toBe(faked(key))
  expect(changed).toEqual([`PROJECT`, ...Object.keys(SECRETS)])
})

Deno.test("only the secret lines change; comments and other values stay as written", () => {
  const { text } = prepareEnv(example, undefined, `app`, fake)
  const changedLines = text.split(`\n`).filter((line, i) => line !== example.split(`\n`)[i])
  expect(changedLines.map((line) => line.split(`=`)[0])).toEqual(Object.keys(SECRETS))
})

Deno.test("a second run changes nothing", () => {
  const first = prepareEnv(example, undefined, `acme`).text
  const second = prepareEnv(example, first, `other`)
  expect(second.changed).toEqual([])
  expect(second.text).toBe(first)
})

Deno.test("a secret someone set is kept, a placeholder left in an old file is replaced", () => {
  const old = example.replace(/^AUTH_PEPPER=.*$/m, `AUTH_PEPPER=mine-mine-mine`)
  const { text, changed } = prepareEnv(example, old, undefined, fake)
  const values = parseEnvValues(text, `.env`)
  expect(values.AUTH_PEPPER).toBe(`mine-mine-mine`)
  expect(values.KV_PASSWORD).toBe(fake(SECRETS.KV_PASSWORD))
  expect(changed).not.toContain(`AUTH_PEPPER`)
  expect(changed).not.toContain(`PROJECT`)
})

Deno.test("generated secrets meet the API's lengths and are hex", () => {
  expect(randomHex(SECRETS.AUTH_COOKIE_SECRET).length).toBeGreaterThanOrEqual(32)
  const seed = randomHex(SECRETS.SEED_PASSWORD)
  expect(seed.length).toBeGreaterThanOrEqual(8)
  expect(seed.length).toBeLessThanOrEqual(50)
  expect(seed).toMatch(/^[0-9a-f]+$/)
  expect(randomHex(24)).not.toBe(randomHex(24))
})

Deno.test("init fills GlitchTip's three secrets, which the example leaves empty", () => {
  // Empty in the example, so a deploy without the errors profile need not set them
  // (deploy.ts's unsafeSecretsIn); init fills them so turning the profile on needs no edit.
  const keys = [`GLITCHTIP_DB_PASS`, `GLITCHTIP_SECRET_KEY`, `GLITCHTIP_ADMIN_PASSWORD`]
  const shipped = parseEnvValues(example, `.env.example`)
  for (const key of keys) expect(shipped[key], key).toBe(``)
  const values = parseEnvValues(prepareEnv(example, undefined, `acme`, fake).text, `.env`)
  for (const key of keys) expect(values[key], key).toMatch(/^x{40,}$/)
})

Deno.test("a project name becomes a Compose project name", () => {
  expect(projectSlug(`My Product`)).toBe(`my-product`)
  expect(projectSlug(` Pursekin! `)).toBe(`pursekin`)
  expect(() => projectSlug(`!!!`)).toThrow(`no letter or digit`)
})

Deno.test("a placeholder keeps its quotes and its note", () => {
  const old = example.replace(/^KV_PASSWORD=.*$/m, `KV_PASSWORD="change-me" # dev only`)
  const { text } = prepareEnv(example, old, undefined, fake)
  expect(text).toContain(`KV_PASSWORD="${fake(SECRETS.KV_PASSWORD)}" # dev only\n`)
})

Deno.test("a placeholder written with export or spaces is replaced, so a second run is quiet", () => {
  const old = example
    .replace(/^KV_PASSWORD=.*$/m, `export KV_PASSWORD=change-me`)
    .replace(/^GRAFANA_PASS=.*$/m, `GRAFANA_PASS = change-me`)
  const first = prepareEnv(example, old, undefined, fake)
  expect(first.text).toContain(`export KV_PASSWORD=${fake(SECRETS.KV_PASSWORD)}\n`)
  expect(first.text).toContain(`GRAFANA_PASS = ${fake(SECRETS.GRAFANA_PASS)}\n`)
  expect(prepareEnv(example, first.text, undefined).changed).toEqual([])
})

Deno.test("a key set twice: the line Compose reads is replaced, the other is kept", () => {
  const old = example.replace(/^KV_PASSWORD=.*$/m, `KV_PASSWORD=mine\nKV_PASSWORD=change-me`)
  const { text } = prepareEnv(example, old, undefined, fake)
  expect(text).toContain(`KV_PASSWORD=mine\nKV_PASSWORD=${fake(SECRETS.KV_PASSWORD)}\n`)
  expect(parseEnvValues(text, `.env`).KV_PASSWORD).toBe(fake(SECRETS.KV_PASSWORD))
})

Deno.test("the file store's key and secrets take the form Garage accepts", () => {
  const values = parseEnvValues(prepareEnv(example, undefined, `acme`).text, `.env`)
  expect(values.S3_ACCESS_KEY_ID).toMatch(/^GK[0-9a-f]{24}$/)
  expect(values.S3_SECRET_ACCESS_KEY).toMatch(/^[0-9a-f]{64}$/)
  expect(values.GARAGE_RPC_SECRET).toMatch(/^[0-9a-f]{64}$/)
  const placeholders = parseEnvValues(example, `.env.example`)
  for (const key of [`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `GARAGE_RPC_SECRET`]) {
    expect(values[key], key).not.toBe(placeholders[key])
  }
})

Deno.test("the pepper and the Grafana password carry a warning, the others do not", () => {
  expect(Object.keys(KEEPS_OLD_DATA).sort()).toEqual([`AUTH_PEPPER`, `GRAFANA_PASS`])
  for (const key of Object.keys(KEEPS_OLD_DATA)) expect(SECRETS).toHaveProperty(key)
})

Deno.test("--name needs a value", () => {
  expect(nameFlag([])).toBeUndefined()
  expect(nameFlag([`--yes`, `--name`, `Acme`])).toBe(`Acme`)
  expect(() => nameFlag([`--name`])).toThrow(`--name needs a value`)
  expect(() => nameFlag([`--name`, `--yes`])).toThrow(`--name needs a value`)
})

/** Runs `body` in a fresh folder under tests/ (gitignored), removed afterwards. */
async function inScratch(body: (dir: string) => Promise<void>) {
  const dir = await Deno.makeTempDir({ dir: `tests`, prefix: `.scratch-init-` })
  try {
    await body(dir)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

const modeOf = async (path: string) => (await Deno.stat(path)).mode! & 0o777

Deno.test("a safe write creates the file with the mode asked for, and leaves no temporary file", () =>
  inScratch(async (dir) => {
    await writeSafely(`${dir}/vapid.json`, `{}`, 0o600)
    expect(await Deno.readTextFile(`${dir}/vapid.json`)).toBe(`{}`)
    expect(await modeOf(`${dir}/vapid.json`)).toBe(0o600)
    expect([...Deno.readDirSync(dir)].map((entry) => entry.name)).toEqual([`vapid.json`])
  }))

Deno.test("a safe write keeps the mode of the file it replaces", () =>
  inScratch(async (dir) => {
    await Deno.writeTextFile(`${dir}/.env`, `A=1`)
    await Deno.chmod(`${dir}/.env`, 0o600)
    await writeSafely(`${dir}/.env`, `A=2`)
    expect(await Deno.readTextFile(`${dir}/.env`)).toBe(`A=2`)
    expect(await modeOf(`${dir}/.env`)).toBe(0o600)
  }))

Deno.test("a new secrets file is readable by its owner only", () =>
  inScratch(async (dir) => {
    await writeSecrets(`${dir}/.env`, `A=1`)
    expect(await modeOf(`${dir}/.env`)).toBe(0o600)
  }))

Deno.test("init writes the env file and the push keys as secrets files", async () => {
  const source = await Deno.readTextFile(`infra/scripts/init.ts`)
  expect(source).toContain(`writeSecrets(ENV_PATH,`)
  expect(source).toContain(`writeSecrets(VAPID_PATH,`)
})

Deno.test("a temporary file left by a crash does not bring its mode along", () =>
  inScratch(async (dir) => {
    await Deno.writeTextFile(`${dir}/vapid.json.tmp`, `half`, { mode: 0o644 })
    await Deno.chmod(`${dir}/vapid.json.tmp`, 0o644)
    await writeSafely(`${dir}/vapid.json`, `{}`, 0o600)
    expect(await modeOf(`${dir}/vapid.json`)).toBe(0o600)
    expect([...Deno.readDirSync(dir)].map((entry) => entry.name)).toEqual([`vapid.json`])
  }))

/**
 * A `Run` that answers each command from `answers` by its words, and records what it ran. A
 * command it has no answer for could not start, as when the program is not installed.
 */
function fakeRun(answers: Record<string, { code: number; stdout?: string; stderr?: string }>) {
  const ran: string[] = []
  const run: Run = (command) => {
    const line = command.join(` `)
    ran.push(line)
    const answer = answers[line]
    if (answer === undefined) {
      return Promise.resolve({ success: false, code: -1, stdout: ``, stderr: ``, error: `missing` })
    }
    return Promise.resolve({ success: answer.code === 0, stdout: ``, stderr: ``, ...answer })
  }
  return { run, ran }
}

const SHA = `0123456789abcdef0123456789abcdef01234567`
const OLDER = `1`.repeat(40)
const FETCH = `git fetch --quiet --no-tags ${SEED_REPOSITORY} +main:refs/seed/main`
const SEED_LOG = `git log --format=%H %T refs/seed/main`
const ROOTS = `git log --max-parents=0 --format=%T %at HEAD`
const HISTORY = `git log --first-parent --format=%H %ct refs/seed/main`
/** A product whose one root commit holds the files of Seed's older commit, `OLDER`. */
const PRODUCT = {
  [`git remote get-url origin`]: { code: 0, stdout: `git@github.com:acme/product.git\n` },
  [FETCH]: { code: 0 },
  [SEED_LOG]: { code: 0, stdout: `${SHA} ${`a`.repeat(40)}\n${OLDER} ${`b`.repeat(40)}\n` },
  [ROOTS]: { code: 0, stdout: `${`b`.repeat(40)} 200\n` },
}
const roots = (...trees: string[]) => ({ [ROOTS]: { code: 0, stdout: `${trees.join(`\n`)}\n` } })

Deno.test("a missing container engine is named, with where to install it", async () => {
  const docker = await engineProblem(`docker`, fakeRun({}).run)
  expect(docker).toContain(`docker is not installed`)
  expect(docker).toContain(`https://docs.docker.com/`)
  expect(await engineProblem(`podman`, fakeRun({}).run)).toContain(`https://podman.io/`)
})

Deno.test("an engine that is installed but stopped is told how to start", async () => {
  const stopped = { [`docker info`]: { code: 1 }, [`podman info`]: { code: 125 } }
  const docker = await engineProblem(`docker`, fakeRun(stopped).run)
  expect(docker).toContain(`docker is installed but not running`)
  expect(docker).toContain(`systemctl start docker`)
  expect(await engineProblem(`podman`, fakeRun(stopped).run)).toContain(`podman machine start`)
})

Deno.test("an account outside the docker group is told to join it, not to start Docker", async () => {
  const denied = `permission denied while trying to connect to the Docker daemon socket at ` +
    `unix:///var/run/docker.sock: Get "http://%2Fvar%2Frun%2Fdocker.sock/v1.47/info": ` +
    `dial unix /var/run/docker.sock: connect: permission denied\n`
  const docker = await engineProblem(
    `docker`,
    fakeRun({ [`docker info`]: { code: 1, stderr: denied } }).run,
  )
  expect(docker).toContain(`sudo usermod -aG docker $USER`)
  expect(docker).toContain(`sign out and back in`)
  expect(docker).toContain(`deno task init again`)
  expect(docker).not.toContain(`systemctl start docker`)
})

Deno.test("a docker that cannot reach its daemon for another reason is told how to start", async () => {
  const stopped = `Cannot connect to the Docker daemon at unix:///var/run/docker.sock. ` +
    `Is the docker daemon running?\n`
  const docker = await engineProblem(
    `docker`,
    fakeRun({ [`docker info`]: { code: 1, stderr: stopped } }).run,
  )
  expect(docker).toContain(`systemctl start docker`)
  expect(docker).not.toContain(`usermod`)
})

Deno.test("a running engine passes the check", async () => {
  expect(await engineProblem(`docker`, fakeRun({ [`docker info`]: { code: 0 } }).run))
    .toBeUndefined()
})

Deno.test("a fresh clone with only Podman running takes Podman", async () => {
  const podmanOnly = fakeRun({ [`podman info`]: { code: 0 } }).run
  expect(await chooseEngine(undefined, podmanOnly)).toEqual({ engine: `podman` })
  const sample = `PROJECT=x\nCONTAINER_PROVIDER=docker # or "podman"\nDEV_USER=1000:1000\n`
  expect(withEngine(sample, `podman`)).toContain(`CONTAINER_PROVIDER=podman # or "podman"`)
  // Rootless Podman's root is the host's user, so its dev containers run as root.
  expect(withEngine(sample, `podman`)).toContain(`\nDEV_USER=0:0\n`)
  expect(withEngine(sample, `docker`)).toBe(sample)
})

Deno.test("an env file that names Docker is never switched to Podman", async () => {
  const podmanOnly = fakeRun({ [`podman info`]: { code: 0 } }).run
  const { engine, problem } = await chooseEngine(`CONTAINER_PROVIDER=docker\n`, podmanOnly)
  expect(engine).toBe(`docker`)
  expect(problem).toContain(`docker is not installed`)
})

Deno.test("an env file that names an unknown engine is a problem to print, not a crash", async () => {
  const never = fakeRun({}).run
  const { problem } = await chooseEngine(`CONTAINER_PROVIDER=nope\n`, never)
  expect(problem).toBe(`CONTAINER_PROVIDER must be "docker" or "podman", not "nope"`)
})

Deno.test("a copy of an older Seed commit records that commit, not Seed's main", async () => {
  expect(await seedCommit(fakeRun(PRODUCT).run)).toEqual({ commit: OLDER })
})

Deno.test("a copy of Seed's main records main", async () => {
  const run = fakeRun({ ...PRODUCT, ...roots(`${`a`.repeat(40)} 200`) }).run
  expect(await seedCommit(run)).toEqual({ commit: SHA })
})

Deno.test("an unmatched copy records the newest Seed commit before the earliest root as a guess", () =>
  inScratch(async (dir) => {
    const path = `${dir}/.seed/commit`
    const run = fakeRun({
      ...PRODUCT,
      ...roots(`c 300`, `d 200`),
      [HISTORY]: { code: 0, stdout: `${SHA} 250\n${OLDER} 199\n${`2`.repeat(40)} 100\n` },
    }).run
    const message = await recordSeedCommit(path, run)
    expect(await Deno.readTextFile(path)).toBe(`${OLDER}\n`)
    expect(message).toMatch(/guess/i)
    expect(message).toMatch(/check/i)
  }))

Deno.test("with two root commits, the one that matches a Seed commit decides", async () => {
  const run = fakeRun({ ...PRODUCT, ...roots(`c 100`, `${`b`.repeat(40)} 200`) }).run
  expect(await seedCommit(run)).toEqual({ commit: OLDER })
})

Deno.test("with two matching roots, the newest exact Seed commit wins regardless of date", async () => {
  const run =
    fakeRun({ ...PRODUCT, ...roots(`${`b`.repeat(40)} 100`, `${`a`.repeat(40)} 200`) }).run
  expect(await seedCommit(run)).toEqual({ commit: SHA })
})

Deno.test("no roots, failed history or only equal and newer commits leave the base unwritten", () =>
  inScratch(async (dir) => {
    const path = `${dir}/.seed/commit`
    for (
      const [command, result] of [
        [ROOTS, { code: 128 }],
        [ROOTS, { code: 0, stdout: `` }],
        [HISTORY, { code: 128 }],
        [HISTORY, { code: 0, stdout: `${SHA} 300\n${OLDER} 200\n` }],
      ] as const
    ) {
      const run = fakeRun({ ...PRODUCT, ...roots(`c 200`), [command]: result }).run
      expect(await recordSeedCommit(path, run)).toContain(`docs/products.md`)
      await expect(Deno.lstat(path)).rejects.toBeInstanceOf(Deno.errors.NotFound)
    }
  }))

Deno.test("a clone of Seed itself records no commit and does not ask GitHub", async () => {
  for (const url of [`https://github.com/spy4x/seed.git`, `git@github.com:spy4x/seed.git`]) {
    const { run, ran } = fakeRun({
      ...PRODUCT,
      [`git remote get-url origin`]: { code: 0, stdout: url },
    })
    expect((await seedCommit(run)).note, url).toContain(`clone of Seed itself`)
    expect(ran, url).not.toContain(FETCH)
  }
})

Deno.test("offline, no commit is recorded and the note says to run init again", async () => {
  const offline = await seedCommit(fakeRun({ ...PRODUCT, [FETCH]: { code: 128 } }).run)
  expect(offline).toEqual({ note: expect.stringContaining(`when online`) })
})

Deno.test("a fetch that never answers ends at the deadline and says to run init again", async () => {
  const run: Run = (command, options) => {
    const line = command.join(` `)
    if (line === `git remote get-url origin`) {
      return Promise.resolve({
        success: true,
        code: 0,
        stdout: `git@github.com:acme/product.git\n`,
        stderr: ``,
      })
    }
    if (line === FETCH) {
      return new Promise((resolve) => {
        options?.signal?.addEventListener(
          `abort`,
          () => resolve({ success: false, code: -1, stdout: ``, stderr: ``, error: `aborted` }),
        )
      })
    }
    return Promise.resolve({ success: false, code: -1, stdout: ``, stderr: ``, error: `missing` })
  }

  const started = performance.now()
  const result = await seedCommit(run, 50)
  expect(result.note).toContain(`when online`)
  expect(performance.now() - started).toBeLessThan(1_000)
})

Deno.test("without git, no commit is recorded and the note says git is missing", async () => {
  expect(await seedCommit(fakeRun({}).run)).toEqual({
    note: expect.stringContaining(`git is not installed`),
  })
})

Deno.test("the Seed commit is written once: a second run keeps the file and asks nothing", () =>
  inScratch(async (dir) => {
    const path = `${dir}/.seed/commit`
    expect(await recordSeedCommit(path, fakeRun(PRODUCT).run)).toContain(OLDER.slice(0, 7))
    expect(await Deno.readTextFile(path)).toBe(`${OLDER}\n`)

    const later = fakeRun({ ...PRODUCT, ...roots(`a`.repeat(40)) })
    expect(await recordSeedCommit(path, later.run)).toBeUndefined()
    expect(await Deno.readTextFile(path)).toBe(`${OLDER}\n`)
    expect(later.ran).toEqual([])
  }))

Deno.test("the last lines name the next command and only the apps the env file turns on", () => {
  const values = parseEnvValues(example, `.env.example`)
  const lines = nextSteps(values)
  expect(lines).toContain(`  deno task dev\n`)
  expect(lines).toContain(`http://app.localhost`)
  expect(lines).toContain(`http://localhost:3000`)
  expect(lines).not.toContain(`admin.localhost`)

  const all = nextSteps({ ...values, COMPOSE_PROFILES: `admin,mpa`, MPA_DOMAIN: `site.localhost` })
  expect(all).toContain(`http://admin.localhost`)
  expect(all).toContain(`http://site.localhost`)
  expect(all).not.toContain(`Grafana`)
})
