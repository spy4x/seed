// Seed's own site: see docs/start-a-product.md
import type { Locator } from "playwright"

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-512", bytes))))
}

/** Only let a verified pair of Geist files reach either card renderer. */
export async function ensureGeist(
  pins: { archive: string; files: Record<string, string> },
  read: (name: string) => Promise<Uint8Array<ArrayBuffer> | undefined>,
  download: () => Promise<Response>,
  unpack: (bytes: Uint8Array<ArrayBuffer>) => Promise<void>,
) {
  async function invalidFont() {
    for (const [name, hash] of Object.entries(pins.files)) {
      const file = await read(name)
      if (!file || await digest(file) !== hash) return name
    }
  }
  if (!await invalidFont()) return
  const response = await download()
  if (!response.ok) throw new Error(`Geist download failed (${response.status})`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (await digest(bytes) !== pins.archive) throw new Error("Geist archive failed integrity check")
  await unpack(bytes)
  const bad = await invalidFont()
  if (bad) throw new Error(`Geist font ${bad} failed integrity check after extraction`)
}

/** Wait for the image's terminal state before photographing the page. */
export async function waitForShot(locator: (selector: string) => Pick<Locator, "getAttribute">) {
  const error = await locator("body[data-ready], body[data-error]").getAttribute("data-error", {
    timeout: 30_000,
  })
  if (error !== null) throw new Error(`Failed to load preview image ${error}`)
}

/** Clear stale people first, then remove even a partially seeded group. */
export async function withPeople(
  cleanup: () => Promise<void>,
  capture: () => Promise<void>,
  failures: string[],
) {
  await cleanup()
  const errors: unknown[] = []
  try {
    await capture()
  } catch (error) {
    errors.push(error)
  }
  try {
    await cleanup()
  } catch (error) {
    const prior = [...failures, ...errors]
    if (!prior.length) throw error
    throw new AggregateError([...prior, error], `${prior.join("\n")}. Cleanup failed: ${error}`)
  }
  if (errors.length) throw errors[0]
}
