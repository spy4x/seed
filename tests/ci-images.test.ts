/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"
import { IMAGES, runsFor, stages, type Step } from "./woodpecker-when.ts"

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
  for (const path of [`ci.yml`, `ci-browser.yml`, `e2e-shards.yml`]) {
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
    `tar -czf /kaniko/context.tar.gz --exclude ./tests --exclude ./node_modules --exclude ./.git --exclude ./.deno-cache .`
  for (const event of [`cron:nightly`, `tag`, `pull_request`, `pull_request_metadata`]) {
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

const read = async (file: string) =>
  parse(await Deno.readTextFile(DIR + file)) as {
    steps: Record<string, Step>
    services?: Record<string, Step>
  }

Deno.test(`every run fetches linked commits before it installs, audits or builds an app image`, async () => {
  const runs = [`push`, `cron`, `tag`, `pull_request`, `pull_request_metadata`]
    .map((event) => [`ci.yml`, event])
  for (const [file, event] of [...runs, [`image-scan.yml`, `cron`]]) {
    const { steps } = await read(file)
    // A change of deno.lock builds the app images, and says nothing about linked.txt.
    const [first, ...later] = stages({ steps }, event, `main`, [`deno.lock`])
    expect(first, `Run fetch-linked first on ${event} in .woodpecker/${file}.`)
      .toContain(`fetch-linked`)
    const readers = Object.keys(steps).filter((name) =>
      runsFor(steps[name], event, `main`, [`deno.lock`]) &&
      /^(install|audit|build-.*|image-(?!backup|db).*)$/.test(name)
    )
    expect(readers).toContain(`audit`)
    for (const name of readers) {
      expect(
        later.flat(),
        `${name} reads vendor/: make it wait for fetch-linked in .woodpecker/${file}.`,
      ).toContain(name)
    }
  }
})

Deno.test(`every pull request checks its linked libraries last, whatever it changes`, async () => {
  const browser = await read(`ci-browser.yml`)
  const step = browser.steps[`linked-libraries`]
  for (const event of [`pull_request`, `pull_request_metadata`]) {
    for (const file of [`deno.jsonc`, `docs/capacity.md`, `linked.txt`, `README.md`]) {
      expect(
        stages(browser, event, `main`, [file]).at(-1),
        `A pull request that changes only ${file} can still carry a link: run linked-libraries on every ${event}, after the browser steps, in .woodpecker/ci-browser.yml.`,
      ).toEqual([`linked-libraries`])
    }
  }
  expect(step.failure, `Let linked-libraries fail the pipeline.`).toBeUndefined()
  for (const event of [`push`, `tag`, `cron`]) {
    expect(runsFor(step, event, `main`), `linked-libraries decides a merge, not a ${event}.`)
      .toBe(false)
  }
})

/** The image steps that run for `event` on `main` when `changed` files changed. */
const imagesFor = async (event: string, changed: string[]) => {
  const steps = (await read(`ci.yml`)).steps
  return IMAGES.filter((name) => steps[name] && runsFor(steps[name], event, `main`, changed))
}

Deno.test("a pull request that changes only source, a push to main and the hourly run build no image, and a tag and the nightly run build all nine", async () => {
  const files = [
    `docs/screenshots/a.png`,
    `README.md`,
    `tests/x.test.ts`,
    `.claude/x.md`,
    `apps/mpa/routes/index.tsx`,
    `libs/server/db/x.ts`,
    `i18n/de.json`,
    `docs/billing.md`,
    `media/demo/demo.webm`,
    `apps/api/+main.ts`,
    `infra/compose/x.yml`,
  ]
  for (const file of files) {
    expect({ file, images: await imagesFor(`pull_request`, [file]) }).toEqual({ file, images: [] })
  }
  const fix = `Build the images on the nightly run and a tag: fix image_when in .woodpecker/ci.yml.`
  for (const changed of [[`apps/api/+main.ts`], [`deno.lock`, `.woodpecker/ci.yml`]]) {
    expect(await imagesFor(`push`, changed), fix).toEqual([])
  }
  expect(await imagesFor(`cron:hourly`, []), fix).toEqual([])
  expect(await imagesFor(`cron:nightly`, []), fix).toEqual(IMAGES)
  // release.yml publishes the images one by one and waits for ci, so all nine must build first.
  expect(await imagesFor(`tag`, []), fix).toEqual(IMAGES)
})

Deno.test("the registry service runs exactly when the image steps do", async () => {
  const registry = (await read(`ci.yml`)).services!.registry
  expect(registry).toBeDefined()
  for (
    const event of [
      `pull_request`,
      `pull_request_metadata`,
      `push`,
      `tag`,
      `cron:nightly`,
      `cron:hourly`,
    ]
  ) {
    for (const changed of [[`apps/api/+main.ts`], [`apps/admin/dockerfile.prod`]]) {
      expect({ event, changed, runs: runsFor(registry, event, `main`, changed) }).toEqual({
        event,
        changed,
        runs: (await imagesFor(event, changed)).length > 0,
      })
    }
  }
})

Deno.test("a pull request that changes a Dockerfile, .dockerignore, the manifest, the lockfile or the workflow builds all nine images", async () => {
  const files = [
    `Dockerfile.base`,
    `apps/api/dockerfile`,
    `apps/api/dockerfile.node`,
    `apps/api/dockerfile.bun`,
    `apps/spa/dockerfile.prod`,
    `apps/mpa/dockerfile.prod`,
    `apps/mpa/dockerfile.node`,
    `apps/mpa/dockerfile.bun`,
    `apps/admin/dockerfile.prod`,
    `.dockerignore`,
    `deno.jsonc`,
    `deno.lock`,
    `.woodpecker/ci.yml`,
  ]
  for (const file of files) {
    expect({ file, images: await imagesFor(`pull_request`, [file]) }).toEqual({
      file,
      images: IMAGES,
    })
  }
})
