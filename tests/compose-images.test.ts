/// <reference lib="deno.ns" />
/**
 * Holds every Compose file to images that name their registry (`docker.io/valkey/valkey:8.1`). A
 * short name such as `valkey/valkey` pulls nothing on a Podman host without search registries, and
 * on a host set up to search another registry first it can pull a stranger's image. The project's
 * own images, `${PROJECT}/…`, are built on the machine and pulled from nowhere.
 */

import { namesRegistry } from "./image-registry.ts"
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"

interface ComposeFile {
  services?: Record<string, { image?: string }>
}

const DIRECTORY = fromFileUrl(new URL(`../infra/compose/`, import.meta.url))

/** The name of every Compose file in `infra/compose`, sorted. */
async function composeFiles(): Promise<string[]> {
  const names: string[] = []
  for await (const entry of Deno.readDir(DIRECTORY)) {
    if (entry.isFile && /^compose.*\.yml$/.test(entry.name)) names.push(entry.name)
  }
  return names.sort()
}

/** Each service's image as `service: image`, for the images that name no registry. */
export function imagesWithoutRegistry(compose: ComposeFile): string[] {
  return Object.entries(compose.services ?? {}).flatMap(([name, { image }]) =>
    image === undefined || namesRegistry(image) || image.startsWith(`\${PROJECT}/`)
      ? []
      : [`${name}: ${image}`]
  )
}

Deno.test("every image of every Compose file names its registry, the project's own aside", async () => {
  const names = await composeFiles()
  // A wrong directory or pattern must not pass by checking nothing.
  expect(names).toEqual(expect.arrayContaining([`compose.shared.yml`, `compose.proxy.yml`]))
  const short: string[] = []
  let images = 0
  for (const name of names) {
    const compose = parse(await Deno.readTextFile(`${DIRECTORY}${name}`)) as ComposeFile
    images += Object.values(compose.services ?? {}).filter(({ image }) => image).length
    short.push(...imagesWithoutRegistry(compose).map((image) => `${name}: ${image}`))
  }
  expect(images).toBeGreaterThan(0)
  expect(
    short,
    `Every Compose image names its registry, so no host pulls a stranger's image (tests/compose-images.test.ts); prefix each image below with its registry, such as docker.io/.`,
  ).toEqual([])
})

Deno.test("an image names its registry when its first part is a host, a port or localhost", () => {
  const rows: [string, boolean][] = [
    [`docker.io/x/y:1`, true],
    [`quay.io/a/b`, true],
    [`localhost/app/x`, true],
    [`host:5000/x`, true],
    [`valkey/valkey:8.1`, false],
    [`traefik:3.7.13`, false],
    [`\${PROJECT}/deno-base:x`, false],
  ]
  expect(rows.map(([image]) => [image, namesRegistry(image)])).toEqual(rows)
})

Deno.test("only a leading ${PROJECT}/ exempts an image without a registry", () => {
  expect(imagesWithoutRegistry({
    services: {
      own: { image: `\${PROJECT}/deno-base:x` },
      named: { image: `docker.io/valkey/valkey:8.1` },
      built: {},
      short: { image: `valkey/valkey:8.1` },
      bare: { image: `traefik:3.7.13` },
      other: { image: `\${PROJECTS}/deno-base:x` },
      inside: { image: `team/\${PROJECT}/deno-base:x` },
    },
  })).toEqual([
    `short: valkey/valkey:8.1`,
    `bare: traefik:3.7.13`,
    `other: \${PROJECTS}/deno-base:x`,
    `inside: team/\${PROJECT}/deno-base:x`,
  ])
})
