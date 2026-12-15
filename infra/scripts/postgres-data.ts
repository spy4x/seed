/// <reference lib="deno.ns" />
/**
 * Where Postgres keeps its data on the host, and the check that stops `deno task compose` from
 * starting the current Postgres empty beside an older version's data directory that was never
 * moved over, or on a copy that a rollback has made stale.
 *
 * A new Postgres major version cannot open an older one's data directory, so the Compose file
 * gives each major version a directory of its own. Without this check a deploy on a server that
 * still has an older directory would start an empty database, run the migrations on it and serve
 * it. The only way from the old directory to the new one is `deno task db:upgrade`
 * (docs/postgres-upgrade.md), which writes {@link upgradeMarker} into the new directory once the
 * row counts match.
 *
 * The next major version is a one-line change here ({@link CURRENT_MAJOR}) plus the new directory
 * in `infra/compose/compose.shared.yml`.
 *
 * @module
 */

/** The Postgres major version this project runs: `infra/compose/compose.shared.yml` pins it. */
export const CURRENT_MAJOR = 19
/** The first version this project ran, whose directory has no version in its name. */
const FIRST_MAJOR = 16

/** The host directory of one major version's container. */
export function dataDir(major: number): string {
  return major === FIRST_MAJOR ? `./.volumes/postgres` : `./.volumes/postgres${major}`
}

/**
 * The host directory Postgres `major` keeps its data in, whose modification time moves each time
 * it starts or stops (it creates and removes `postmaster.pid` there). Compose mounted 16's
 * directory as its data directory. From 18 on it mounts {@link dataDir} at /var/lib/postgresql,
 * and the image keeps the data in `<major>/docker` below it, so the mount directory itself never
 * changes again.
 */
export function writtenDir(major: number): string {
  return major === FIRST_MAJOR ? dataDir(major) : `${dataDir(major)}/${major}/docker`
}

/** Host directory of the current version: `infra/compose/compose.shared.yml` mounts it. */
export const DATA_DIR = dataDir(CURRENT_MAJOR)

/** File name, inside {@link DATA_DIR}, that says its data came from that older version. */
export const upgradeMarker = (from: number): string => `upgraded-from-${from}`

/**
 * Every version before the current one, newest first. A version this project never ran has no
 * directory, so looking for one costs a missing path.
 */
export const OLDER_MAJORS: number[] = Array.from(
  { length: CURRENT_MAJOR - FIRST_MAJOR },
  (_, index) => CURRENT_MAJOR - 1 - index,
)

/** What is on the host's disk; read by {@link readPostgresDataFacts}. */
export interface PostgresDataFacts {
  /**
   * The newest older version whose directory exists: the one an upgrade dumps from. An older
   * directory beside it (16 beside 18) is what the move before left behind.
   */
  source: number | undefined
  /** The current version's directory is there, filled or not. */
  dataExists: boolean
  /** The version the marker in the current directory names: the upgrade from it finished. */
  markedFrom: number | undefined
  /**
   * The version the marker names may have run again after the marker was written: its
   * {@link writtenDir} is newer than the marker, or cannot be read while its directory exists. If
   * it ran, the server was rolled back, and the current directory misses everything written since.
   */
  markedSourceChanged: boolean
}

/**
 * The upgrade finished: a marker names the source directory, or a version newer than every older
 * directory left (the owner removed the source afterwards). A marker from an older version than
 * the source does not count: the source holds data the upgrade never read.
 */
export function upgradeFinished(facts: PostgresDataFacts): boolean {
  return facts.markedFrom !== undefined &&
    (facts.source === undefined || facts.markedFrom >= facts.source)
}

/**
 * Compose commands that can start the database, or create its container. `start` and `restart`
 * are here too: after a failed upgrade the stopped container is a half-filled new Postgres.
 */
const STARTING_COMMANDS = [`up`, `start`, `restart`, `run`, `create`, `scale`, `watch`]

/**
 * The reason `deno task compose <args>` must not run, or `undefined` when it may. It refuses a
 * command that can start the database in two cases: an older directory exists and no upgrade from
 * it has finished (the current Postgres would start empty), or the upgrade finished and the
 * version it came from may have run again afterwards (the current Postgres would serve the copy
 * from before the rollback). A machine with no older directory (a fresh install) and one whose
 * owner removed the source after the upgrade are never refused, and neither is a command that starts nothing
 * (`ps`, `logs`, `stop`, `down`, `build`).
 */
export function postgresUpgradeRefusal(
  args: string[],
  facts: PostgresDataFacts,
): string | undefined {
  if (facts.source === undefined) return undefined
  const finished = upgradeFinished(facts)
  if (finished && !facts.markedSourceChanged) return undefined
  if (!args.some((arg) => STARTING_COMMANDS.includes(arg))) return undefined
  if (finished) {
    const from = facts.markedFrom!
    return [
      `Refusing to start: Postgres ${from} may have run again after the upgrade to Postgres`,
      `${CURRENT_MAJOR} finished (a rollback): ${writtenDir(from)} changed after the marker`,
      `was written, or cannot be read to prove it did not. If it ran, ${DATA_DIR} misses`,
      `everything written since, and starting now would serve that older copy.`,
      `Nothing was changed.`,
      `- To upgrade again: move ${DATA_DIR} away, then deno task db:upgrade`,
      `  (docs/postgres-upgrade.md, "Rolling back").`,
    ].join(`\n`)
  }
  return [
    `Refusing to start: ${dataDir(facts.source)} holds a Postgres ${facts.source} database, and`,
    `Postgres ${CURRENT_MAJOR} keeps its data in ${DATA_DIR}. Starting now would serve an empty`,
    `database. Nothing was changed.`,
    `- To move the data: deno task db:upgrade (docs/postgres-upgrade.md).`,
    `- On a development machine whose data you do not need: move or delete ${
      dataDir(facts.source)
    }.`,
  ].join(`\n`)
}

/** The part of `Deno.stat` the facts need; replaceable in tests. */
export type StatModified = (path: string) => Promise<{ mtime: Date | null }>

/** When `path` was last modified, or `undefined` when it is missing or cannot be read. */
async function modified(stat: StatModified, path: string): Promise<Date | undefined> {
  try {
    // A file system without modification times gives no proof either way: the epoch makes the
    // path count as present and as older than everything.
    return (await stat(path)).mtime ?? new Date(0)
  } catch (error) {
    // The container's user owns the directories, so a file inside may be unreadable to the person
    // who deploys. An unreadable marker counts as missing: the check refuses instead of guessing.
    if (error instanceof Deno.errors.NotFound || error instanceof Deno.errors.PermissionDenied) {
      return undefined
    }
    throw error
  }
}

/**
 * Reads the facts from the working directory, which every script takes to be the app's root.
 *
 * Postgres creates `postmaster.pid` in its data directory when it starts and removes it when it
 * stops, and each moves that directory's modification time. The upgrade writes the marker after
 * the old Postgres has stopped, so a {@link writtenDir} of the version the marker names that is
 * newer than the marker means that Postgres started again. While its mounted directory exists, a
 * data directory that is missing or cannot be read counts as newer: nothing proves it did not
 * run. Only the version the marker names is compared: an even older one (16 beside 18) is what
 * an earlier move left behind. Reading a time needs search access to the directories above it,
 * not read access to the data.
 */
export async function readPostgresDataFacts(
  stat: StatModified = Deno.stat,
): Promise<PostgresDataFacts> {
  let source: number | undefined
  for (const major of OLDER_MAJORS) {
    if ((await modified(stat, dataDir(major))) !== undefined) {
      source = major
      break
    }
  }
  let markedFrom: number | undefined
  let markerTime: Date | undefined
  for (const major of OLDER_MAJORS) {
    markerTime = await modified(stat, `${DATA_DIR}/${upgradeMarker(major)}`)
    if (markerTime !== undefined) {
      markedFrom = major
      break
    }
  }
  let markedSourceChanged = false
  if (markedFrom !== undefined && (await modified(stat, dataDir(markedFrom))) !== undefined) {
    const written = await modified(stat, writtenDir(markedFrom))
    markedSourceChanged = written === undefined || written > markerTime!
  }
  return {
    source,
    dataExists: (await modified(stat, DATA_DIR)) !== undefined,
    markedFrom,
    markedSourceChanged,
  }
}
