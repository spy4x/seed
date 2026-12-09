import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { FileSystemPort, RunCommandResult } from "@spy4x/platform/server"
import { type CoverDeps, CoverError, coverPrompt, HOUSE_STYLE, makeCover } from "./blog-cover.ts"

/** Stand-ins for `agy`, `magick` and the file system, recording what the run asked of each. */
function deps(
  options: { agyFails?: boolean; agySavesNothing?: boolean; magickFails?: boolean } = {},
) {
  const calls = { run: [] as string[][], removed: [] as string[] }
  const saved = new Set<string>()
  const result: CoverDeps = {
    fs: {
      exists: (path: string) => Promise.resolve(saved.has(path)),
      remove: (path: string) => {
        calls.removed.push(path)
        return Promise.resolve()
      },
    } as unknown as FileSystemPort,
    run: (command) => {
      calls.run.push([...command])
      let success = !options.magickFails
      if (command[0] === `agy`) {
        success = !options.agyFails
        if (success && !options.agySavesNothing) saved.add(`/covers/.hello.source.jpg`)
      }
      return Promise.resolve(
        {
          success,
          code: success ? 0 : 1,
          stdout: ``,
          stderr: success ? `` : `boom`,
        } as RunCommandResult,
      )
    },
    dir: `/covers`,
  }
  return { deps: result, calls }
}

describe(`blog cover script`, () => {
  it(`puts the house style before the post's scene`, () => {
    expect(coverPrompt(`  A seedling.  `)).toBe(`${HOUSE_STYLE}\n\nScene: A seedling.`)
  })

  it(`asks agy for a 16:9 image of the prompt, saved unchanged to the source path`, async () => {
    const { deps: d, calls } = deps()
    await makeCover(`hello`, `A seedling.`, d)
    const agy = calls.run[0]
    expect(agy[0]).toBe(`agy`)
    const request = agy[agy.indexOf(`-p`) + 1]
    expect(request).toContain(coverPrompt(`A seedling.`))
    expect(request).toContain(`16:9`)
    expect(request).toContain(`/covers/.hello.source.jpg`)
  })

  it(`writes a 1600x900, a 960x540 and a 640x360 cover without metadata, then removes the source`, async () => {
    const { deps: d, calls } = deps()
    const written = await makeCover(`hello`, `A seedling.`, d)
    expect(written).toEqual([
      `/covers/hello.webp`,
      `/covers/hello-960.webp`,
      `/covers/hello-640.webp`,
    ])
    const magick = calls.run.slice(1)
    expect(
      magick.map((
        command,
      ) => [command[1], command.at(-1), command[command.indexOf(`-extent`) + 1]]),
    )
      .toEqual([
        [`/covers/.hello.source.jpg`, `/covers/hello.webp`, `1600x900`],
        [`/covers/.hello.source.jpg`, `/covers/hello-960.webp`, `960x540`],
        [`/covers/.hello.source.jpg`, `/covers/hello-640.webp`, `640x360`],
      ])
    expect(magick.every((command) => command.includes(`-strip`))).toBe(true)
    expect(calls.removed).toEqual([`/covers/.hello.source.jpg`])
  })

  it(`reports agy's error and removes the source`, async () => {
    const { deps: d, calls } = deps({ agyFails: true })
    await expect(makeCover(`hello`, `A seedling.`, d)).rejects.toThrow(`agy failed: boom`)
    expect(calls.run).toHaveLength(1)
    expect(calls.removed).toEqual([`/covers/.hello.source.jpg`])
  })

  it(`fails clearly when agy saves no image`, async () => {
    const { deps: d, calls } = deps({ agySavesNothing: true })
    await expect(makeCover(`hello`, `A seedling.`, d)).rejects.toThrow(`agy saved no image`)
    expect(calls.run).toHaveLength(1)
  })

  it(`removes the source when magick fails`, async () => {
    const { deps: d, calls } = deps({ magickFails: true })
    await expect(makeCover(`hello`, `A seedling.`, d)).rejects.toThrow(CoverError)
    expect(calls.removed).toEqual([`/covers/.hello.source.jpg`])
  })
})
