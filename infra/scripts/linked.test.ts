/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { strToU8, zipSync } from "fflate"
import { linked } from "./linked.ts"

const SHA = `a`.repeat(40)
const CONFIG = `{
  // Keep comments and the old protocol test.
  "imports": {
    "@spy4x/platform": "jsr:@spy4x/platform@1.2.3",
    "fflate": "npm:fflate@0.8.3"
  }
}
`
const ROOT = `ts-libs-${SHA}/`

function archive(version = `1.2.3`, extra = `docs/info.md`) {
  return zipSync({
    [ROOT + `deno.jsonc`]: strToU8(
      `{"workspace":["./platform","./demo"],"imports":{"fflate":"npm:fflate@0.8.2","extra":"jsr:@std/jsonc@1.0.3"}}`,
    ),
    [ROOT + `platform/deno.json`]: strToU8(JSON.stringify({
      name: `@spy4x/platform`,
      version,
      exports: `./mod.ts`,
    })),
    [ROOT + `platform/mod.ts`]: strToU8(`#!/usr/bin/env deno\nexport const value = 42\n`),
    [ROOT + `platform/mod.test.ts`]: strToU8(`throw 1`),
    [ROOT + `demo/deno.json`]: strToU8(`{}`),
    [ROOT + extra]: strToU8(`bad`),
  })
}

async function fixture(test: (dir: string) => Promise<void>) {
  const dir = await Deno.makeTempDir()
  try {
    await Deno.mkdir(`${dir}/vendor`)
    await Deno.writeTextFile(`${dir}/deno.jsonc`, CONFIG)
    await test(dir)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

Deno.test(`no linked.txt means no downloads, installs or writes`, () =>
  fixture(async (dir) => {
    await linked(dir, [`fetch`], () => {
      throw Error(`unexpected download`)
    })
    expect(Array.from(Deno.readDirSync(dir), (f) => f.name).sort()).toEqual([
      `deno.jsonc`,
      `vendor`,
    ])
    await linked(dir, [`gate`])
  }))

Deno.test(`only the two library names and a full commit can reach the downloader`, () =>
  fixture(async (dir) => {
    for (
      const line of [
        `../ts-libs ${SHA}`,
        `other ${SHA}`,
        `ts-libs ${SHA}0`,
        `ts-libs HEAD`,
        `ts-libs ${SHA.slice(1)}`,
        `ts-libs ${SHA.slice(1)}x`,
        `ts-libs ${SHA} extra`,
      ]
    ) {
      await Deno.writeTextFile(`${dir}/linked.txt`, line)
      await expect(linked(dir, [`fetch`], () => {
        throw Error(`download`)
      })).rejects.toThrow(/commit/)
    }
  }))

Deno.test(`either linked.txt or a links key blocks the merge`, () =>
  fixture(async (dir) => {
    await Deno.writeTextFile(`${dir}/linked.txt`, ``)
    await expect(linked(dir, [`gate`])).rejects.toThrow(/deno task unlink/)
    await Deno.remove(`${dir}/linked.txt`)
    await Deno.writeTextFile(`${dir}/deno.jsonc`, `{ // a local checkout\n "links": [] }`)
    await expect(linked(dir, [`gate`])).rejects.toThrow(/deno task unlink/)
  }))

Deno.test(`unsafe archive entries and incompatible versions leave no partial checkout or link`, () =>
  fixture(async (dir) => {
    const link = (bytes: Uint8Array) =>
      linked(dir, [`link`, `ts-libs`, SHA], () => Promise.resolve(bytes))
    for (
      const path of [`platform/../../outside`, `../outside`, `platform/..\\..\\outside`, `/abs`]
    ) {
      await expect(link(archive(undefined, path))).rejects.toThrow(/archive/)
    }
    await expect(link(archive(`1.0.0`))).rejects.toThrow(/1.0.0.*1.2.3/)
    expect([...Deno.readDirSync(`${dir}/vendor`)]).toEqual([])
    expect(await Deno.readTextFile(`${dir}/deno.jsonc`)).toBe(CONFIG)
    await linked(dir, [`gate`])
  }))

Deno.test(`link twice, use the trimmed package with Deno, restore a clean checkout and unlink`, () =>
  fixture(async (dir) => {
    // Use a dependency the test itself imports, so its package is already cached.
    const original = CONFIG
    await Deno.writeTextFile(`${dir}/deno.jsonc`, original)
    const download = (url: string) => {
      expect(url).toBe(`https://codeload.github.com/spy4x/ts-libs/zip/${SHA}`)
      const files = archive()
      return Promise.resolve(files)
    }
    for (let i = 0; i < 2; i++) await linked(dir, [`link`, `ts-libs`, SHA], download)
    expect(await Deno.readTextFile(`${dir}/linked.txt`)).toBe(`ts-libs ${SHA}\n`)
    const pkg = `${dir}/vendor/ts-libs`
    await Deno.remove(pkg, { recursive: true })
    await linked(dir, [`fetch`], download)
    expect(await Deno.readTextFile(`${pkg}/platform/mod.ts`)).toMatch(/^#!.*\n\/\/ @ts-nocheck/)
    for (const file of [`demo`, `docs`, `platform/mod.test.ts`]) {
      await expect(Deno.stat(`${pkg}/${file}`)).rejects.toThrow(Deno.errors.NotFound)
    }
    const result = await new Deno.Command(`deno`, {
      cwd: dir,
      args: [
        `eval`,
        `--cached-only`,
        `import { value } from "@spy4x/platform"; console.log(value)`,
      ],
    }).output()
    expect(new TextDecoder().decode(result.stdout).trim()).toBe(`42`)
    // Drop the fixture dependency so restoring the release needs no network.
    const released = (s: string) => s.replace(`"jsr:@spy4x/platform@1.2.3"`, `"./local.ts"`)
    await Deno.writeTextFile(
      `${dir}/deno.jsonc`,
      released(await Deno.readTextFile(`${dir}/deno.jsonc`)),
    )
    await linked(dir, [`unlink`])
    expect(await Deno.readTextFile(`${dir}/deno.jsonc`)).toBe(released(original))
    await linked(dir, [`gate`])
    expect([...Deno.readDirSync(`${dir}/vendor`)]).toEqual([])
  }))

Deno.test(`unlink starts from the released lock so dependencies used only in the link disappear`, () =>
  fixture(async (dir) => {
    const lock = `{\n  "version": "5",\n  "specifiers": {}\n}\n`
    await Deno.writeTextFile(`${dir}/deno.lock`, lock)
    await linked(dir, [`link`, `ts-libs`, SHA], () => Promise.resolve(archive()))
    expect(await Deno.readTextFile(`${dir}/vendor/ts-libs/deno.jsonc`)).toContain(
      `npm:fflate@0.8.3`,
    )
    await Deno.writeTextFile(
      `${dir}/deno.jsonc`,
      `{\n  "links": ["./vendor/ts-libs"],\n  "imports": {}\n}\n`,
    )
    await linked(dir, [`unlink`])
    expect(await Deno.readTextFile(`${dir}/deno.lock`)).not.toContain(`@std/jsonc@`)
  }))
