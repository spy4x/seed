/// <reference lib="deno.ns" />
/**
 * A hash of each settings file the services mount, for a label in the service's definition
 * (`infra/compose`). Compose recreates a container only when its definition changes, never when the
 * content of a mounted file does, and a deploy replaces a changed file with a new one that a
 * running container does not see. With the hash in the definition, `up` recreates exactly the
 * services whose files changed.
 */

/**
 * The web push keys: a private key, so never read or hashed. They are made once on the server and
 * a deploy never replaces them.
 */
const PRIVATE_KEY_FILE = `vapid.json`

/** The variable that holds a settings file's hash: `vector.yml` is `SETTINGS_VECTOR_YML`. */
export function settingsVariable(file: string): string {
  return `SETTINGS_${file.toUpperCase().replace(/[^A-Z0-9]/g, `_`)}`
}

/**
 * The short SHA-256 of every file in `dir`, by its variable, and none when `dir` is missing. It
 * throws when two files would share a variable, since one change would then go unnoticed.
 */
export async function settingsHashes(dir: string): Promise<Record<string, string>> {
  const hashes: Record<string, string> = {}
  try {
    for await (const { name, isFile } of Deno.readDir(dir)) {
      if (!isFile || name === PRIVATE_KEY_FILE) continue
      const variable = settingsVariable(name)
      if (variable in hashes) {
        throw new Error(`Rename ${dir}/${name}: another file there also gives ${variable}.`)
      }
      const digest = await crypto.subtle.digest(`SHA-256`, await Deno.readFile(`${dir}/${name}`))
      hashes[variable] = [...new Uint8Array(digest, 0, 8)]
        .map((byte) => byte.toString(16).padStart(2, `0`)).join(``)
    }
  } catch (error) {
    if (!(error instanceof Deno.errors.NotFound)) throw error
  }
  return hashes
}
