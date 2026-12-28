/// <reference lib="deno.ns" />
/**
 * Generates VAPID keys for Web Push and writes them to infra/configs/vapid.json,
 * which compose bind-mounts into the API container as /app/vapid.json. A path given as an argument
 * is written instead; run the script directly then, with `-W=<that path>`. With `--if-missing`, as
 * `deno task dev` runs it, an existing file stays as it is.
 *
 * Uses the same `@spy4x/integrations/push` version the API imports, so the file is always in the
 * format the API reads: `{ "publicKey": <JWK>, "privateKey": <JWK> }`. Nothing is fetched from a
 * moving branch.
 */
import { generateVapidKeyPair } from "@spy4x/integrations/push"

/**
 * Writes a new VAPID key pair to `path`, readable by its owner only (mode 600), since the private
 * key lets anyone send pushes as the app. A file already at `path` is replaced and gets that mode
 * too. With `ifMissing`, anything already at `path` stays untouched, and two runs at once cannot
 * overwrite each other's keys. Returns whether it wrote the keys.
 */
export async function writeVapidKeys(
  path: string,
  { ifMissing = false } = {},
): Promise<boolean> {
  const { keys } = await generateVapidKeyPair()
  try {
    await Deno.writeTextFile(path, JSON.stringify(keys), { mode: 0o600, createNew: ifMissing })
    return true
  } catch (error) {
    if (error instanceof Deno.errors.AlreadyExists) return false
    throw error
  }
}

if (import.meta.main) {
  const flag = `--if-missing`
  const outputPath = Deno.args.find((arg) => arg !== flag) ?? `infra/configs/vapid.json`
  if (await writeVapidKeys(outputPath, { ifMissing: Deno.args.includes(flag) })) {
    console.log(`VAPID keys written to ${outputPath}`)
  }
}
