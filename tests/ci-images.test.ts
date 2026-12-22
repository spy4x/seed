/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"

const DIR = fromFileUrl(new URL("../.woodpecker/", import.meta.url))

async function workflows(): Promise<{ name: string; text: string }[]> {
  const found = []
  for await (const entry of Deno.readDir(DIR)) {
    if (/\.yml(\.example)?$/.test(entry.name)) {
      found.push({ name: entry.name, text: await Deno.readTextFile(`${DIR}${entry.name}`) })
    }
  }
  expect(found.length).toBeGreaterThan(0)
  return found
}

Deno.test("every image in a workflow is pinned by its digest", async () => {
  for (const { name, text } of await workflows()) {
    const images = text.split(`\n`).filter((line) => /^\s*image:/.test(line))
    for (const line of images) {
      expect(
        line,
        `A tag can change what CI runs without a commit: pin the image in .woodpecker/${name} as image: <name>:<tag>@sha256:<64 hex digits>.`,
      ).toMatch(/^\s*image:\s+\S+@sha256:[0-9a-f]{64}\s*$/)
    }
  }
})

Deno.test("a CI service runs its server as the entrypoint, with no shell around it", async () => {
  // A `commands` list runs under a shell that ignores the stop signal, so the run killed the
  // service after 20 s and showed it failed on a green pipeline.
  for (const path of [`ci.yml`, `ci-browser.yml`]) {
    const { services } = parse(await Deno.readTextFile(`${DIR}${path}`)) as {
      services: Record<string, { commands?: unknown; entrypoint?: unknown }>
    }
    expect(Object.keys(services).length).toBeGreaterThan(0)
    for (const [name, service] of Object.entries(services)) {
      const where = `service ${name} in .woodpecker/${path}`
      expect(service.commands, `${where} has commands: use an entrypoint list`).toBeUndefined()
      expect(Array.isArray(service.entrypoint), `${where} has no entrypoint list`).toBe(true)
    }
  }
})

Deno.test("the weekly image scan starts only on its own cron, never on a pull request", async () => {
  const { when } = parse(await Deno.readTextFile(`${DIR}image-scan.yml`)) as { when: unknown }
  expect(
    when,
    `.woodpecker/image-scan.yml must run only on the image-scan cron, or every pull request builds all the images: set when: [{ event: cron, cron: image-scan }].`,
  ).toEqual([{ event: `cron`, cron: `image-scan` }])
})
