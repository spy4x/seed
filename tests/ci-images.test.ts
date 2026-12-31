/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { runsFor, stages, type Step } from "./woodpecker-when.ts"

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

Deno.test("a CI service starts from an entrypoint list, never from commands", async () => {
  // A `commands` list runs under a shell that ignores the stop signal, so the run killed the
  // service after 20 s and showed it failed on a green pipeline.
  for (const path of [`ci.yml`, `ci-browser.yml`, `e2e-full.yml`]) {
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

/** The images that hold and back up a product's data, by the ci.yml step that builds each. */
const DATA_IMAGES = { "image-backup": `infra/backup`, "image-db": `infra/postgres` }

Deno.test("a pull request that changes the backup or database folder or ci.yml builds both images, pushing nothing", async () => {
  const { steps } = parse(await Deno.readTextFile(`${DIR}ci.yml`)) as {
    steps: Record<string, Step>
  }
  const builds = [
    `infra/backup/Dockerfile`,
    `infra/backup/backup.sh`,
    `infra/postgres/Dockerfile`,
    `.woodpecker/ci.yml`,
  ]
  for (const [name, folder] of Object.entries(DATA_IMAGES)) {
    const step = steps[name]
    expect(step, `.woodpecker/ci.yml has no step ${name}: add it to build ${folder}/Dockerfile.`)
      .toBeDefined()
    for (const event of [`pull_request`, `pull_request_metadata`]) {
      for (const file of builds) {
        expect(
          runsFor(step, event, `main`, [file]),
          `${name} skips a ${event} that changes ${file}: list it in data_image_paths in .woodpecker/ci.yml.`,
        ).toBe(true)
      }
      expect(
        runsFor(step, event, `main`, [`apps/api/+main.ts`]),
        `${name} runs on a ${event} no data image reads: narrow data_image_paths in .woodpecker/ci.yml.`,
      ).toBe(false)
    }
    for (const event of [`push`, `tag`, `cron`]) {
      expect(
        runsFor(step, event, `main`, builds),
        `${name} runs on ${event}: keep data_image_when to pull request events.`,
      ).toBe(false)
    }
    const command =
      `executor --context "$$PWD/${folder}" --dockerfile ${folder}/Dockerfile --no-push --registry-mirror mirror.gcr.io`
    expect(step.commands, `Set the command of ${name} in .woodpecker/ci.yml to: ${command}`)
      .toEqual([command])
    expect(
      JSON.stringify(step),
      `${name} runs the Dockerfile's RUN lines, so it takes no secret: remove from_secret.`,
    ).not.toContain(`from_secret`)
  }
})

Deno.test("an image step beside check builds from an archive without tests/", async () => {
  // `check` deletes scratch folders under tests/ while kaniko lists its context, and kaniko fails
  // on a folder that vanishes, even one .dockerignore leaves out.
  const ci = parse(await Deno.readTextFile(`${DIR}ci.yml`)) as { steps: Record<string, Step> }
  const archive =
    `tar -czf /kaniko/context.tar.gz --exclude ./tests --exclude ./node_modules --exclude ./.git .`
  for (const event of [`push`, `pull_request`, `pull_request_metadata`]) {
    const beside = stages(ci, event, `main`, [`deno.lock`]).find((names) => names.includes(`check`))
    const images = (beside ?? []).filter((name) =>
      ci.steps[name].commands?.some((line) => line.startsWith(`executor `))
    )
    expect(images.sort()).toEqual([`image-admin`, `image-api`, `image-mpa`, `image-spa`])
    for (const name of images) {
      const [first, build] = ci.steps[name].commands ?? []
      const fix =
        `${name} runs beside check on ${event}: in .woodpecker/ci.yml, archive the checkout without tests/ and build from the archive, as image-api does.`
      expect(first, fix).toBe(archive)
      expect(build, fix).toMatch(/^executor --context tar:\/\/\/kaniko\/context\.tar\.gz /)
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

Deno.test(`fetch linked commits before installs and images, and keep the release gate last`, async () => {
  const read = async (file: string) =>
    parse(await Deno.readTextFile(DIR + file)) as { steps: Record<string, Step> }
  const ci = await read(`ci.yml`)
  const browser = await read(`ci-browser.yml`)
  const images = Object.keys(ci.steps).filter((name) =>
    /^image-(base|api|spa|mpa|admin|node|bun)/.test(name)
  )
  for (const event of [`pull_request`, `pull_request_metadata`]) {
    const order = stages(ci, event, `main`, [`linked.txt`])
    expect(order[0]).toContain(`fetch-linked`)
    for (const step of [`install`, `audit`, ...images]) {
      expect(order.slice(1).flat(), `Run ${step} after fetch-linked in .woodpecker/ci.yml.`)
        .toContain(step)
    }
    expect(stages(ci, event, `main`, [`deno.lock`])[0]).toContain(`image-base`)
    expect(stages(browser, event, `main`, [`deno.jsonc`]).flat()).not.toContain(
      `released-libraries`,
    )
    expect(stages(browser, event, `main`, [`linked.txt`]).at(-1)).toEqual([`released-libraries`])
    expect(browser.steps[`released-libraries`].failure).not.toBe(`ignore`)
  }
})
