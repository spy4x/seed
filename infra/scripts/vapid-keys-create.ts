/// <reference lib="deno.ns" />
/**
 * Generates VAPID keys for Web Push and writes them to infra/configs/vapid.json,
 * which compose bind-mounts into the API container as /app/vapid.json. A path given as the first
 * argument is written instead; run the script directly then, with `-W=<that path>`.
 *
 * Uses the same `@spy4x/integrations/push` version the API imports, so the file is always in the
 * format the API reads: `{ "publicKey": <JWK>, "privateKey": <JWK> }`. Nothing is fetched from a
 * moving branch.
 */
import { generateVapidKeyPair } from "@spy4x/integrations/push"

/**
 * Writes a new VAPID key pair to `path`, readable by its owner only (mode 600), since the private
 * key lets anyone send pushes as the app. A file already at `path` is replaced and gets that mode
 * too.
 */
export async function writeVapidKeys(path: string): Promise<void> {
  const { keys } = await generateVapidKeyPair()
  await Deno.writeTextFile(path, JSON.stringify(keys), { mode: 0o600 })
}

if (import.meta.main) {
  const outputPath = Deno.args[0] ?? `infra/configs/vapid.json`
  await writeVapidKeys(outputPath)
  console.log(`VAPID keys written to ${outputPath}`)
}
