/// <reference lib="deno.ns" />
/**
 * Holds the Postgres version and its data directory. Development and production
 * (`infra/compose/compose.shared.yml`), CI (`ci.yml`, `ci-browser.yml`, `e2e-shards.yml` and
 * `e2e-switched.yml` in `.woodpecker/`) and the local browser run
 * (`infra/scripts/e2e-local.sh`) must name the same minor version of the
 * current major ({@link CURRENT_MAJOR}), or a test passes on one version and production runs
 * another. The document that prints the image must name it too; `deno task
 * test:integration:throwaway` takes it from `.woodpecker/ci.yml`. The image keeps its data under
 * `/var/lib/postgresql`, in a host directory of its own: mounted on an older version's directory,
 * it would start empty or not at all (docs/postgres-upgrade.md). Its memory settings must fit the
 * memory limit the example env file gives the container, and stay settable for a server with a
 * larger limit. It writes less WAL without giving up any durability. The published-image stack
 * (`compose.images.yml`) runs Postgres with the same settings, for its fixed memory limit.
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { CURRENT_MAJOR, DATA_DIR, dataDir, OLDER_MAJORS } from "../infra/scripts/postgres-data.ts"

const ROOT = new URL("../", import.meta.url)
const read = (path: string) => Deno.readTextFile(fromFileUrl(new URL(path, ROOT)))

const COMPOSE = "infra/compose/compose.shared.yml"
/** Every file that names the Postgres image, and how many times it must. */
const IMAGE_PLACES = [
  COMPOSE,
  "infra/postgres/Dockerfile",
  ".woodpecker/ci.yml",
  ".woodpecker/ci-browser.yml",
  ".woodpecker/e2e-shards.yml",
  ".woodpecker/e2e-switched.yml",
  "infra/scripts/e2e-local.sh",
  "docs/woodpecker-ci-setup.md",
]

/** The tags of every `postgres:<tag>` image in `text`. Other images (`postgres-exporter`) are not matched. */
export function postgresTags(text: string): string[] {
  return [...text.matchAll(/(?<![\w-])postgres:([\w.-]+)/g)].map((match) => match[1])
}

/**
 * `19.0` and `19.0-alpine` give `19.0`; a tag that is not an exact minor of the current major
 * ({@link CURRENT_MAJOR}) gives `undefined`.
 */
export function pinnedMinor(tag: string): string | undefined {
  const minor = /^(\d+)\.\d+(?=(-alpine)?$)/.exec(tag)
  return minor && Number(minor[1]) === CURRENT_MAJOR ? minor[0] : undefined
}

interface DbService {
  image?: string
  build?: { context?: string; args?: string[] }
  volumes?: string[]
  command?: string[]
  mem_limit?: string
}

async function dbService(path = COMPOSE): Promise<DbService> {
  const compose = parse(await read(path)) as { services?: Record<string, DbService> }
  const db = compose.services?.db
  if (!db) throw new Error(`${path} has no db service`)
  return db
}

Deno.test("only an exact minor of the current Postgres major counts as pinned", () => {
  expect(pinnedMinor("19.0")).toBe("19.0")
  expect(pinnedMinor("19.0-alpine")).toBe("19.0")
  for (
    const loose of [
      "19",
      "19-alpine",
      "latest",
      "16.4",
      "18.6",
      "18.6-alpine",
      "19.x",
      "19.0-trixie",
    ]
  ) {
    expect({ tag: loose, minor: pinnedMinor(loose) }).toEqual({ tag: loose, minor: undefined })
  }
})

Deno.test("the Compose database is built on a minor version of the current Postgres major", async () => {
  const args = (await dbService()).build?.args ?? []
  const image = /^POSTGRES_IMAGE=docker\.io\/library\/(postgres:.+)$/.exec(args[0] ?? "")?.[1] ?? ""
  expect({ image, minor: pinnedMinor(image.slice("postgres:".length)) }).not.toEqual({
    image,
    minor: undefined,
  })
})

// Browsers still report old zone names (`Asia/Saigon`, `Asia/Calcutta`), and the stock Debian
// image refuses them in `AT TIME ZONE`, so every per-day count fails for those people.
Deno.test("the Compose database image adds the old zone names browsers report", async () => {
  expect((await dbService()).build?.context).toBe("../postgres")
  const dockerfile = await read("infra/postgres/Dockerfile")
  // Copied from the Alpine image without overwriting Debian's own files: no build needs a mirror.
  expect(dockerfile).toMatch(/^FROM docker\.io\/library\/postgres:[\w.]+-alpine AS zones$/m)
  expect(dockerfile).toMatch(/^COPY --from=zones \/usr\/share\/zoneinfo (\S+)$/m)
  expect(dockerfile).toMatch(/\bcp -an\b[^\n]* \/usr\/share\/zoneinfo\//)
  expect(dockerfile).not.toMatch(/apt-get/)
})

Deno.test("Compose, CI, the local browser run and the docs name the same Postgres minor", async () => {
  const minors: Record<string, (string | undefined)[]> = {}
  for (const place of IMAGE_PLACES) {
    const tags = postgresTags(await read(place))
    // A place that stops naming the image must leave this list, not pass unseen.
    expect(
      { place, images: tags.length > 0 },
      `Every place in IMAGE_PLACES names the Postgres image (tests/compose-postgres.test.ts); remove the place below from IMAGE_PLACES if it no longer does.`,
    ).toEqual({ place, images: true })
    minors[place] = tags.map(pinnedMinor)
  }
  const expected = pinnedMinor(postgresTags(await read(COMPOSE))[0])
  expect(expected).toBeDefined()
  for (const place of IMAGE_PLACES) {
    expect(
      { place, minors: minors[place] },
      `Every place names the Postgres ${CURRENT_MAJOR} minor of ${COMPOSE} (tests/compose-postgres.test.ts); change the postgres: tag in the place below to ${expected}.`,
    ).toEqual({
      place,
      minors: minors[place].map(() => expected),
    })
  }
})

Deno.test("the current Postgres keeps its data under /var/lib/postgresql, in a directory of its own", async () => {
  const mounts = ((await dbService()).volumes ?? []).map((volume) => volume.split(":"))
  // Compose resolves the host path from infra/compose, the scripts from the root.
  const host = (dir: string) => dir.replace(/^\.\//, "../../")
  expect(mounts).toEqual([[host(DATA_DIR), "/var/lib/postgresql", "Z"]])
  expect(OLDER_MAJORS.map(dataDir)).not.toContain(DATA_DIR)
})

Deno.test("the Compose database writes less WAL and keeps every durability protection", async () => {
  const command = (await dbService()).command ?? []
  expect(command).toContain("wal_compression=zstd")
  expect(command).toContain("checkpoint_timeout=15min")
  // `full_page_writes` is on unless set: a crash in the middle of a page write needs it.
  const durability = command.filter((part) =>
    /^(--)?(fsync|synchronous_commit|full_page_writes)=/.test(part)
  )
  expect(
    durability,
    `The persistent database must survive a crash: keep fsync=on and synchronous_commit=on, and never turn full_page_writes off, in ${COMPOSE}.`,
  ).toEqual(["fsync=on", "synchronous_commit=on"])
})

/** `512MB` and `2048m` give megabytes; anything else gives `undefined`. */
export function megabytes(size: string): number | undefined {
  const match = /^(\d+)(MB|m)$/.exec(size)
  return match ? Number(match[1]) : undefined
}

/** The env variable and the default of one `name=${VARIABLE:-default}` server setting. */
function setting(command: string[], name: string): { variable?: string; fallback?: string } {
  const value = command.find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1) ?? ""
  const match = /^\$\{(DB_[A-Z_]+):-([^}]+)\}$/.exec(value)
  return { variable: match?.[1], fallback: match?.[2] }
}

Deno.test("Postgres' memory settings come from the env file and their defaults fit the example memory limit", async () => {
  const command = (await dbService()).command ?? []
  const names = {
    shared_buffers: "DB_SHARED_BUFFERS",
    work_mem: "DB_WORK_MEM",
    maintenance_work_mem: "DB_MAINTENANCE_WORK_MEM",
    effective_cache_size: "DB_EFFECTIVE_CACHE_SIZE",
    autovacuum_work_mem: "DB_AUTOVACUUM_WORK_MEM",
  }
  const defaults: Record<string, number> = {}
  for (const [name, variable] of Object.entries(names)) {
    const found = setting(command, name)
    // A fixed number here would take memory from a server whose env file raises the limit.
    expect({ name, variable: found.variable }).toEqual({ name, variable })
    const size = megabytes(found.fallback ?? "")
    expect({ name, megabytes: size }).not.toEqual({ name, megabytes: undefined })
    defaults[name] = size!
  }
  const example = await read("infra/envs/.env.example")
  const limit = megabytes(/^DB_MEM_LIMIT=(.+)$/m.exec(example)?.[1] ?? "")
  expect(limit).toBeDefined()
  const connections = Number(
    command.find((part) => part.startsWith("max_connections="))?.split("=")[1],
  )
  expect(connections).toBeGreaterThan(0)
  // The most Postgres takes at once: its shared buffers, one sort per connection, one
  // maintenance run and the three autovacuum workers it starts by default.
  const most = defaults.shared_buffers + connections * defaults.work_mem +
    defaults.maintenance_work_mem + 3 * defaults.autovacuum_work_mem
  expect({ most, fits: most <= limit! }).toEqual({ most, fits: true })
  // The planner's hint counts the page cache too, but never more than the container may hold.
  expect(defaults.effective_cache_size).toBeLessThanOrEqual(limit!)
  // The example file names every variable, so the person who raises the limit sees them.
  for (const variable of Object.values(names)) {
    expect({ variable, named: example.includes(`${variable}=`) }).toEqual({ variable, named: true })
  }
})

Deno.test("the published-image database runs with production's settings and memory limit", async () => {
  const images = "infra/compose/compose.images.yml"
  const db = await dbService(images)
  const production = ((await dbService()).command ?? []).map((part) =>
    part.replace(/\$\{\w+:-([^}]*)\}/g, "$1")
  )
  expect(
    db.command,
    `Both database recipes run the same Postgres settings; make db.command in ${images} and ${COMPOSE} match, with each default written out in ${images}.`,
  ).toEqual(production)
  const example = await read("infra/envs/.env.example")
  expect(
    db.mem_limit,
    `The published-image database has production's example memory limit; set db.mem_limit in ${images} to DB_MEM_LIMIT of infra/envs/.env.example.`,
  ).toBe(/^DB_MEM_LIMIT=(.+)$/m.exec(example)?.[1])
})
