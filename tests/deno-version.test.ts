/// <reference lib="deno.ns" />
/**
 * Holds every Deno version pin of the repository to `DENO_VERSION` in `infra/envs/.env.example`.
 *
 * A pin is an `image: denoland/deno:X`, a `FROM …denoland/deno:alpine-X@sha256:…`, a
 * `releases/download/vX` URL, an `ARG DENO_VERSION=X`, a `DENO_VERSION:-X` default and a
 * `deno-version: vX` of setup-deno. A bump
 * changes `.env.example` first, then every line this test names. It does not check the digest
 * after `@sha256:`: refresh that by hand ([docs/woodpecker-ci-setup.md](../docs/woodpecker-ci-setup.md)).
 * Tests and the blog's posts are left out: their versions are fixtures and prose.
 */
import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"

const ROOT = fromFileUrl(new URL("../", import.meta.url))
const VERSION = String.raw`\d+\.\d+\.\d+`
const PIN = new RegExp(
  `denoland/deno:(?:alpine-)?(${VERSION})|DENO_VERSION(?:=|:-)(${VERSION})|` +
    `denoland/deno/releases/download/v(${VERSION})|deno-version: v(${VERSION})`,
  `g`,
)

/** Every `path:line: version` of a Deno pin in the lines of a `git grep -n` output. */
export function pinsOf(grepOutput: string): { where: string; version: string }[] {
  const pins = []
  for (const line of grepOutput.split(`\n`)) {
    const [path, number, ...rest] = line.split(`:`)
    for (const match of rest.join(`:`).matchAll(PIN)) {
      pins.push({
        where: `${path}:${number}`,
        version: match[1] ?? match[2] ?? match[3] ?? match[4],
      })
    }
  }
  return pins
}

/** The pins whose version differs from `expected`, as `path:line has X`. */
export function drifted(grepOutput: string, expected: string): string[] {
  return pinsOf(grepOutput).filter((pin) => pin.version !== expected)
    .map((pin) => `${pin.where} has ${pin.version}`)
}

async function trackedPinLines(): Promise<string> {
  const { stdout, stderr, success } = await new Deno.Command(`git`, {
    args: [
      `grep`,
      `-nE`,
      `denoland/deno:(alpine-)?[0-9]|DENO_VERSION(=|:-)[0-9]|denoland/deno/releases/download/v[0-9]|deno-version: v[0-9]`,
      `--`,
      `:!deno.lock`,
      `:!*.age`,
      `:!libs/server/blog`,
      `:!tests`,
      `:!*.test.ts`,
      `:!*.test.tsx`,
    ],
    cwd: ROOT,
    stdout: `piped`,
    stderr: `piped`,
  }).output()
  if (!success) throw new Error(`git grep failed: ${new TextDecoder().decode(stderr)}`)
  return new TextDecoder().decode(stdout)
}

const expectedVersion = async () =>
  (await Deno.readTextFile(`${ROOT}infra/envs/.env.example`)).match(
    new RegExp(`^DENO_VERSION=(${VERSION})$`, `m`),
  )?.[1] ?? ``

Deno.test(`every Deno pin of the repository equals DENO_VERSION in infra/envs/.env.example`, async () => {
  const expected = await expectedVersion()
  expect(expected).toMatch(new RegExp(`^${VERSION}$`))
  const lines = await trackedPinLines()
  // A search that finds too little must not pass: the CI, release, Dockerfile and e2e pins exist.
  expect(pinsOf(lines).length).toBeGreaterThan(20)
  expect(drifted(lines, expected)).toEqual([])
})

Deno.test(`a pin of each kind is read and compared`, () => {
  const kinds = {
    "a workflow image": `.woodpecker/ci.yml:114:    image: denoland/deno:2.9.6`,
    "a digest-pinned image": `.woodpecker/ci.yml:402:    image: denoland/deno:2.9.6@sha256:ab`,
    "a release URL":
      `infra/ci/playwright.dockerfile:19:RUN curl https://github.com/denoland/deno/releases/download/v2.9.6/x.zip`,
    "an ARG default": `Dockerfile.base:6:ARG DENO_VERSION=2.9.6`,
    "an alpine FROM":
      `apps/api/dockerfile.node:9:FROM docker.io/denoland/deno:alpine-2.9.6@sha256:ab AS build`,
    "a shell default": `e2e/spa/run.sh:43:DENO_VERSION=\${DENO_VERSION:-2.9.6}`,
    "a setup-deno input": `.github/workflows/browser.yml:40:          deno-version: v2.9.6`,
  }
  for (const [kind, line] of Object.entries(kinds)) {
    expect(drifted(line, `2.9.7`), kind).toEqual([
      `${line.split(`:`).slice(0, 2).join(`:`)} has 2.9.6`,
    ])
    expect(drifted(line.replaceAll(`2.9.6`, `2.9.7`), `2.9.7`), kind).toEqual([])
  }
})
