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

function archive(
  version = `1.2.3`,
  extra = `docs/info.md`,
  name = `@spy4x/platform`,
  member = `./demo`,
) {
  return zipSync({
    [ROOT + `deno.jsonc`]: strToU8(
      `{"workspace":["./platform","${member}"],"imports":{"fflate":"npm:fflate@0.8.2","extra":"jsr:@std/jsonc@1.0.3"}}`,
    ),
    [ROOT + `platform/deno.json`]: strToU8(JSON.stringify({
      name,
      version,
      exports: `./mod.ts`,
    })),
    [ROOT + `platform/mod.ts`]: strToU8(`#!/usr/bin/env deno\nexport const value = 42\n`),
    [ROOT + `platform/mod.test.ts`]: strToU8(`throw 1`),
    [ROOT + `demo/deno.json`]: strToU8(`{}`),
    [ROOT + extra]: strToU8(`bad`),
  })
}

/** An archive whose first entry claims to unpack to just over the 128 MiB limit. */
function oversized() {
  const bytes = archive()
  const view = new DataView(bytes.buffer)
  let entry = 0
  while (view.getUint32(entry, true) !== 0x02014b50) entry++ // The zip index's first record.
  view.setUint32(entry + 24, 128 * 1024 * 1024 + 1, true) // Its unpacked size.
  return bytes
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
    await linked(dir, [`release`])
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

function run(dir: string, preload: string, action = `install`) {
  return new Deno.Command(`deno`, {
    cwd: dir,
    args: [
      `run`,
      `--no-config`,
      `--no-lock`,
      `-R=.`,
      `-W=vendor`,
      `--preload=./${preload}`,
      import.meta.resolve(`./linked.ts`),
      action,
    ],
  }).output()
}

Deno.test(`rejected links, pins and archives exit with 65, and no failure leaves a checkout`, () =>
  fixture(async (dir) => {
    // The library server's reply: an archive, an HTTP status, or no answer in time.
    await Deno.writeTextFile(
      `${dir}/download.js`,
      `globalThis.fetch = async () => {
        console.log("download")
        const status = Number(Deno.readTextFileSync("status"))
        if (!status) throw new DOMException("Signal timed out.", "TimeoutError")
        return new Response(status === 200 ? Deno.readFileSync("library.zip") : null, { status })
      }`,
    )
    const line = `ts-libs ${SHA}`
    const config = CONFIG.replace(`{`, `{"links":["./vendor/ts-libs"],`)
    const member = archive(undefined, undefined, undefined, `../demo`)
    for (
      const [text, app, reply, message, code] of [
        [`ts-libs bad`, config, undefined, /40-character hexadecimal commit/, 65],
        [`${line}\n${line}`, config, undefined, /Duplicate library/, 65],
        [line, CONFIG, undefined, /links match linked.txt/, 65],
        [line, config, archive(`1.0.0`), /1.0.0.*1.2.3/, 65],
        [line, config, archive(undefined, undefined, `@spy4x/other`), /No linked package/, 65],
        [
          line,
          config,
          archive(undefined, `../outside`),
          /Unsafe library archive path: .*outside/,
          65,
        ],
        [line, config, oversized(), /Library archive is too large/, 65],
        [line, config, member, /Invalid archive workspace member: ..\/demo/, 65],
        [line, config, 404, /Cannot fetch .*a{40} \(HTTP 404\)/, 65],
        [line, config, 429, /HTTP 429/, 1],
        [line, config, 503, /HTTP 503/, 1],
        [line, config, 0, /timed out/, 1],
        [line, config, archive().slice(0, 200), /invalid zip data/, 1],
      ] as const
    ) {
      await Deno.writeTextFile(`${dir}/linked.txt`, text)
      await Deno.writeTextFile(`${dir}/deno.jsonc`, app)
      await Deno.writeTextFile(`${dir}/status`, `${typeof reply === `number` ? reply : 200}`)
      if (typeof reply === `object`) await Deno.writeFile(`${dir}/library.zip`, reply)
      const result = await run(dir, `download.js`)
      expect(new TextDecoder().decode(result.stderr)).toMatch(message)
      expect([message, result.code]).toEqual([message, code])
      expect(new TextDecoder().decode(result.stdout)).toBe(
        reply === undefined ? `` : `download\n`,
      )
      expect([...Deno.readDirSync(`${dir}/vendor`)]).toEqual([])
    }
  }))

for (
  const [stderr, success, code, diagnostic] of [
    [`Linked package @spy4x/platform was not used`, true, 65, /does not match the app pin/],
    [`connection reset`, false, 1, /deno install failed/],
  ] as const
) {
  Deno.test(`install exits with ${code} when Deno reports "${stderr}"`, () =>
    fixture(async (dir) => {
      await Deno.writeTextFile(
        `${dir}/install.js`,
        `Deno.Command = class {
          output() {
            return { success: ${success}, stderr: new TextEncoder().encode("${stderr}") }
          }
        }`,
      )
      const result = await run(dir, `install.js`)
      const message = new TextDecoder().decode(result.stderr)
      expect(message).toContain(stderr)
      expect(message).toMatch(diagnostic)
      expect(result.code).toBe(code)
    }))
}

/** Write linked.txt and a deno.jsonc whose links match its libraries, with any extra keys. */
async function link(dir: string, text: string, extra = ``) {
  await Deno.writeTextFile(`${dir}/linked.txt`, text)
  const paths = text.trimEnd().split(`\n`).map((line) => `./vendor/${line.split(` `)[0]}`)
  await Deno.writeTextFile(
    `${dir}/deno.jsonc`,
    CONFIG.replace(`{`, `{ "links": ${JSON.stringify(paths)}, ${extra}`),
  )
}

const status = (value: unknown) => () =>
  Promise.resolve(new TextEncoder().encode(JSON.stringify({ status: value })))

const BOTH = `ts-libs ${SHA}\npreact-components ${`b`.repeat(40)}\n`

for (const answer of [`ahead`, `identical`]) {
  Deno.test(`the merge check accepts both libraries when main is ${answer}, and changes nothing`, () =>
    fixture(async (dir) => {
      await link(dir, BOTH)
      const urls: string[] = []
      await linked(dir, [`merge`], (url) => {
        urls.push(url)
        return status(answer)()
      })
      const api = `https://api.github.com/repos/spy4x`
      expect(urls).toEqual([
        `${api}/ts-libs/compare/${SHA}...main?per_page=1`,
        `${api}/preact-components/compare/${`b`.repeat(40)}...main?per_page=1`,
      ])
      expect([...Deno.readDirSync(`${dir}/vendor`)]).toEqual([])
    }))
}

for (const answer of [`behind`, `diverged`, `new`, undefined, null, [`ahead`]]) {
  Deno.test(`the merge check refuses a commit GitHub calls ${JSON.stringify(answer)}`, () =>
    fixture(async (dir) => {
      await link(dir, `ts-libs ${SHA}\n`)
      await expect(linked(dir, [`merge`], status(answer))).rejects.toThrow(
        /ts-libs a{40} is not on the library's main.*Merge its pull request first/,
      )
    }))
}

Deno.test(`the merge check refuses two libraries when only the second is not on main`, () =>
  fixture(async (dir) => {
    await link(dir, BOTH)
    await expect(
      linked(dir, [`merge`], (url) => status(url.includes(`/ts-libs/`) ? `ahead` : `diverged`)()),
    ).rejects.toThrow(/preact-components b{40} is not on the library's main/)
  }))

Deno.test(`the merge check passes an unlinked checkout and refuses a bad manifest, with no request`, () =>
  fixture(async (dir) => {
    const check = () =>
      linked(dir, [`merge`], () => {
        throw Error(`unexpected request`)
      })
    await check()
    const line = `ts-libs ${SHA}`
    await link(dir, line, `"patch": ["./local"],`)
    await expect(check()).rejects.toThrow(/Remove the patch key/)
    await link(dir, line)
    await Deno.writeTextFile(`${dir}/deno.jsonc`, CONFIG)
    await expect(check()).rejects.toThrow(/links match linked.txt/)
    for (
      const [text, message] of [
        [``, /full 40-character/],
        [`ts-libs main`, /full 40-character/],
        [`${line}\n${line}`, /Duplicate library/],
      ] as const
    ) {
      await link(dir, text)
      await expect(check()).rejects.toThrow(message)
    }
    await Deno.remove(`${dir}/linked.txt`)
    for (const [key, message] of [[`links`, /linked.txt/], [`patch`, /patch key/]] as const) {
      for (const value of [`[]`, `["./vendor/ts-libs"]`]) {
        await Deno.writeTextFile(`${dir}/deno.jsonc`, `{ "${key}": ${value} }`)
        await expect(check()).rejects.toThrow(message)
      }
    }
  }))

Deno.test(`the merge check fails closed on any answer but success`, () =>
  fixture(async (dir) => {
    await link(dir, `ts-libs ${SHA}\n`)
    await Deno.writeTextFile(
      `${dir}/api.js`,
      `globalThis.fetch = async (_url, { redirect, signal }) => {
        if (redirect !== "error" || !signal) throw Error("unsafe request")
        const [kind, body] = JSON.parse(Deno.readTextFileSync("reply"))
        if (kind === 0) throw new DOMException("Signal timed out.", "TimeoutError")
        if (kind === 302) throw new TypeError("redirect")
        return new Response(body, { status: kind })
      }`,
    )
    const ahead = `{"status":"ahead"}`
    for (
      const [reply, body, message, code] of [
        [200, ahead, /^$/, 0],
        [404, ahead, /not on the library's main/, 65],
        [403, ahead, /Restart this step/, 1],
        [429, ahead, /Restart this step/, 1],
        [500, ahead, /Restart this step/, 1],
        [0, ahead, /Restart this step/, 1],
        [302, ahead, /Restart this step/, 1],
        [200, `<html>`, /Restart this step/, 1],
        [200, `null`, /Restart this step/, 1],
      ] as const
    ) {
      await Deno.writeTextFile(`${dir}/reply`, JSON.stringify([reply, body]))
      const result = await run(dir, `api.js`, `merge`)
      const stderr = new TextDecoder().decode(result.stderr)
      expect(stderr).toMatch(message)
      expect(stderr).not.toContain(`unsafe request`)
      expect([reply, body, result.code]).toEqual([reply, body, code])
    }
  }))

Deno.test(`the release check refuses linked.txt, a links key and a patch key`, () =>
  fixture(async (dir) => {
    await Deno.writeTextFile(`${dir}/linked.txt`, ``)
    await expect(linked(dir, [`release`])).rejects.toThrow(/deno task unlink/)
    await Deno.remove(`${dir}/linked.txt`)
    await Deno.writeTextFile(`${dir}/deno.jsonc`, `{"patch": ["./local"]}`)
    await expect(linked(dir, [`release`])).rejects.toThrow(/deno task unlink/)
    await Deno.writeTextFile(`${dir}/deno.jsonc`, `{ // a local checkout\n "links": [] }`)
    await expect(linked(dir, [`release`])).rejects.toThrow(/deno task unlink/)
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
    await linked(dir, [`release`])
  }))

Deno.test(`link twice, use the trimmed package with Deno, restore a clean checkout and unlink`, () =>
  fixture(async (dir) => {
    await mainLock(dir, BASE)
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
    await linked(dir, [`release`])
    expect([...Deno.readDirSync(`${dir}/vendor`)]).toEqual([])
  }))

Deno.test(`unlink starts from the released lock so dependencies used only in the link disappear`, () =>
  fixture(async (dir) => {
    await mainLock(dir, BASE)
    // Use a real package in the test cache so the release installs offline.
    await Deno.writeTextFile(
      `${dir}/deno.jsonc`,
      CONFIG.replaceAll(`@spy4x/platform`, `@std/path`).replace(`1.2.3`, `1.1.6`),
    )
    await linked(
      dir,
      [`link`, `ts-libs`, SHA],
      () => Promise.resolve(archive(`1.1.6`, undefined, `@std/path`)),
    )
    expect(await Deno.readTextFile(`${dir}/vendor/ts-libs/deno.jsonc`)).toContain(
      `npm:fflate@0.8.3`,
    )
    expect(await Deno.readTextFile(`${dir}/deno.lock`)).toContain(`@std/jsonc@`)
    await linked(dir, [`unlink`])
    expect(await Deno.readTextFile(`${dir}/deno.lock`)).not.toContain(`@std/jsonc@`)
  }))

/** Make an actual released commit in the fixture and advance its remote-tracking main. */
async function mainLock(dir: string, lock: string) {
  const git = async (...args: string[]) => {
    const result = await new Deno.Command(`git`, { cwd: dir, args }).output()
    if (!result.success) throw Error(new TextDecoder().decode(result.stderr))
  }
  await git(`init`, `-q`)
  await Deno.writeTextFile(`${dir}/deno.lock`, lock)
  await git(`add`, `deno.lock`)
  await git(
    `-c`,
    `user.name=Fixture`,
    `-c`,
    `user.email=test@example.com`,
    `-c`,
    `commit.gpgSign=false`,
    `commit`,
    `-qm`,
    `release`,
  )
  await git(`update-ref`, `refs/remotes/origin/main`, `HEAD`)
}

const BASE = `{\n  "version": "5",\n  "specifiers": {}\n}\n`

Deno.test(`a branch switch cannot strand the next link`, () =>
  fixture(async (dir) => {
    await mainLock(dir, BASE)
    const link = () => linked(dir, [`link`, `ts-libs`, SHA], () => Promise.resolve(archive()))
    await link()
    await Deno.writeTextFile(`${dir}/deno.jsonc`, CONFIG)
    await Deno.writeTextFile(`${dir}/deno.lock`, BASE)
    await Deno.remove(`${dir}/linked.txt`)
    await link()
    expect(await Deno.readTextFile(`${dir}/linked.txt`)).toBe(`ts-libs ${SHA}\n`)
  }))

for (const source of [`main`, `this branch`]) {
  Deno.test(`unlink keeps a newer lock from ${source} during the link`, () =>
    fixture(async (dir) => {
      await mainLock(dir, BASE)
      await linked(dir, [`link`, `ts-libs`, SHA], () => Promise.resolve(archive()))
      // Deno preserves an unrelated resolution from the incoming lock.
      const updated =
        `{\n  "version": "5",\n  "specifiers": {},\n  "remote": {\n    "https://example.com/mod.ts": "${
          "a".repeat(64)
        }"\n  }\n}\n`
      if (source === `main`) await mainLock(dir, updated)
      else await Deno.writeTextFile(`${dir}/deno.lock`, updated)
      await Deno.writeTextFile(
        `${dir}/deno.jsonc`,
        `{\n  "links": ["./vendor/ts-libs"],\n  "imports": {}\n}\n`,
      )
      await linked(dir, [`unlink`])
      expect(await Deno.readTextFile(`${dir}/deno.lock`)).toContain(`https://example.com/mod.ts`)
    }))
}

for (const args of [[], [`ts-libs=1.163.0`]]) {
  Deno.test(`${[`unlink`, ...args].join(` `)} succeeds when main raises the pin past the link`, () =>
    fixture(async (dir) => {
      await mainLock(dir, BASE)
      const file = `${dir}/deno.jsonc`
      const app = CONFIG.replaceAll(`@spy4x/platform`, `@std/assert`).replace(`1.2.3`, `0.222.1`)
      await Deno.writeTextFile(file, app)
      await linked(
        dir,
        [`link`, `ts-libs`, SHA],
        () => Promise.resolve(archive(`0.222.1`, undefined, `@std/assert`)),
      )
      const bump = (s: string) =>
        s.replace(`0.222.1`, `1.0.19`).replace(
          `"imports": {`,
          `"imports": {"@std/expect":"jsr:@std/expect@1.0.17",`,
        )
      await Deno.writeTextFile(file, bump(await Deno.readTextFile(file)))
      await linked(dir, [`unlink`, ...args])
      expect(await Deno.readTextFile(file)).toBe(bump(app))
      await linked(dir, [`release`])
    }))
}
