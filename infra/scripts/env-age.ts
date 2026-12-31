/// <reference lib="deno.ns" />
/**
 * Keeps a deploy from sending a decrypted env file that its committed `.age` file has moved past.
 *
 * @module
 */

import { resolve } from "@std/path"
import { decodeEnvValue, decryptValue, parseEnvFile, readAgeKey } from "@spy4x/server/env-age64"
import { parseEnvValues } from "./env-file.ts"

/** The modification time of the file at `path`, or `undefined` when there is none. */
async function modifiedAt(path: string): Promise<number | undefined> {
  try {
    return (await Deno.stat(path)).mtime?.getTime()
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) return undefined
    throw err
  }
}

/**
 * The sorted names of the variables whose values differ between the env file and its `.age` file,
 * a name only one of them has included. The decrypted values stay in memory.
 */
async function differingNames(envPath: string, identity: string): Promise<string[]> {
  const plain = parseEnvValues(await Deno.readTextFile(envPath), envPath)
  const encrypted: Record<string, string> = {}
  const agePath = `${envPath}.age`
  for (const { assignment } of parseEnvFile(await Deno.readTextFile(agePath), agePath)) {
    if (!assignment) continue
    encrypted[assignment.key] = decodeEnvValue(await decryptValue(assignment.value, identity))
  }
  const names = new Set([...Object.keys(plain), ...Object.keys(encrypted)])
  return [...names].filter((name) => plain[name] !== encrypted[name]).sort()
}

/**
 * Stops a deploy when `<envFilePath>.age` is newer than the env file and their values differ, or
 * comparison fails with a key present. Without a key, self-hosters keep their local settings.
 * It goes on when there is no `.age` file, since a product may not encrypt, and
 * when there is no env file, which the planning reports. The dates only decide whether to decrypt:
 * `env:encrypt` rewrites the `.age` file, so it is newer after an edit that is already in it.
 *
 * @param cwd The checkout that holds the files and the key.
 * @throws {Error} Naming both files, what to run and the variables that differ, never a value.
 */
export async function refuseOutdatedEnv(envFilePath: string, cwd = `.`): Promise<void> {
  const envPath = resolve(cwd, envFilePath)
  const ageChanged = await modifiedAt(`${envPath}.age`)
  const envChanged = await modifiedAt(envPath)
  if (ageChanged === undefined || envChanged === undefined || ageChanged <= envChanged) return

  let problem: string
  try {
    const key = await readAgeKey(cwd).catch((err) => {
      if (err instanceof Error && err.message.startsWith(`age key not found: `)) return
      throw err
    })
    if (!key) {
      console.warn(
        `No age key found. Using local ${envFilePath} without comparing it to the newer ${envFilePath}.age.`,
      )
      return
    }
    const names = await differingNames(envPath, key.identity)
    if (names.length === 0) return
    problem = `their values differ in ${names.join(`, `)}.`
  } catch (err) {
    problem = `the deploy cannot compare them: ${err instanceof Error ? err.message : String(err)}.`
  }
  throw new Error(
    `${envFilePath}.age is newer than ${envFilePath}, and ${problem}\n` +
      `Run \`deno task env:decrypt\`, then deploy again. It overwrites the plain env files, so ` +
      `first save any edit in them that you never encrypted.`,
  )
}
