/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { parse } from "@std/yaml"

interface Step {
  commands: string[]
  depends_on: string[]
  environment: Record<string, unknown>
  image: string
  when?: unknown
  failure?: string
}

const workflow = await Deno.readTextFile(`.woodpecker/release.yml`)
const { steps } = parse(workflow) as { steps: Record<string, Step> }
const render = steps[`render-assets`]
const release = steps[`github-release`]

Deno.test(`only GitHub CLI receives the release token, after all pushes and rendering succeed`, () => {
  const pushes = Object.keys(steps).filter((name) => name.startsWith(`publish-`))
  expect(pushes).toHaveLength(10)
  expect(render?.depends_on?.toSorted()).toEqual(pushes.sort())
  expect(release.depends_on).toEqual([`render-assets`])
  for (const name of [...pushes, `render-assets`, `github-release`]) {
    expect(steps[name].when).toBeUndefined()
    expect(steps[name].failure).not.toBe(`ignore`)
  }
  expect(JSON.stringify(render)).not.toContain(`from_secret`)
  expect(release.image).toMatch(/^ghcr\.io\/supportpal\/github-gh-cli:[\d.]+@sha256:[a-f0-9]{64}$/)
  expect(release.environment).toEqual({ GH_TOKEN: { from_secret: `github_release_token` } })
  expect(workflow.match(/from_secret:\s*github_release_token/g)).toHaveLength(1)
})

/** Run the workflow commands in a disposable workspace with a recording gh shell function. */
async function run(step: Step, cwd: string, tag: string, existing = false) {
  const commands = step.commands.join(`\n`).replaceAll(`$$`, () => `$`)
  const script = `
    exec 3>&1
    gh() {
      test "$PWD" = /tmp || exit 1
      echo "$@" >&3
      if [ "$2" = view ]; then return ${existing ? 0 : 1}; fi
    }
    ${commands}
  `
  const { success, stdout } = await new Deno.Command(`bash`, {
    args: [`-ec`, script],
    cwd,
    clearEnv: true,
    env: { CI_REPO: `example/app`, CI_COMMIT_TAG: tag, IMAGE_PREFIX: `example/product` },
  }).output()
  return { success, calls: new TextDecoder().decode(stdout).trim().split(`\n`) }
}

for (const tag of [`v1.2.3`, `v0.0.0-rc.1`]) {
  Deno.test(`release ${tag} pins both downloads and retries the same upload`, async () => {
    expect(render).toBeDefined()
    const cwd = await Deno.makeTempDir()
    try {
      const compose = `infra/compose/compose.images.yml`
      const env = `infra/envs/images.env.example`
      for (const path of [compose, env]) {
        await Deno.mkdir(`${cwd}/${path.slice(0, path.lastIndexOf(`/`))}`, { recursive: true })
        await Deno.copyFile(path, `${cwd}/${path}`)
      }
      expect((await run(render, cwd, tag)).success).toBe(true)
      const files = `${cwd}/release-assets`
      expect(await Deno.readTextFile(`${files}/compose.images.yml`)).toBe(
        (await Deno.readTextFile(compose)).replaceAll(
          `\${IMAGE_PREFIX:?Set IMAGE_PREFIX}`,
          `example/product`,
        )
          .replaceAll(`\${TAG:?Set TAG}`, tag),
      )
      expect(await Deno.readTextFile(`${files}/images.env.example`)).toBe(
        (await Deno.readTextFile(env)).replace(`example/app`, `example/product`).replace(
          `v1.0.0`,
          tag,
        ),
      )
      const flags = tag.includes(`-`) ? ` --prerelease --latest=false` : ``
      const view = `release view ${tag} --repo example/app`
      const upload =
        `release upload ${tag} --repo example/app --clobber ${files}/compose.images.yml ${files}/images.env.example`
      const publish = `release edit ${tag} --repo example/app --draft=false${flags}`
      const create = `release create ${tag} --repo example/app --verify-tag --draft --notes ${tag}`
      expect(await run(release, cwd, tag)).toEqual({
        success: true,
        calls: [view, create, upload, publish],
      })
      expect(await run(release, cwd, tag, true)).toEqual({
        success: true,
        calls: [view, upload, publish],
      })
      await Deno.remove(`${files}/images.env.example`)
      await Deno.symlink(`compose.images.yml`, `${files}/images.env.example`)
      expect((await run(release, cwd, tag)).success).toBe(false)
    } finally {
      await Deno.remove(cwd, { recursive: true })
    }
  })
}

Deno.test(`a malformed tag stops rendering before writing downloads`, async () => {
  expect(render).toBeDefined()
  const cwd = await Deno.makeTempDir()
  try {
    expect((await run(render, cwd, `v1/bad`)).success).toBe(false)
    expect(Array.from(Deno.readDirSync(cwd))).toEqual([])
  } finally {
    await Deno.remove(cwd, { recursive: true })
  }
})
