/// <reference lib="deno.ns" />
// This must start with --no-config on a fresh checkout. The workspace links do not exist yet.
import { parse } from "jsr:@std/jsonc@1.0.3"
import { strFromU8, unzipSync } from "npm:fflate@0.8.3"

const LIBRARIES = [`ts-libs`, `preact-components`]
const COMMIT = /^[0-9a-f]{40}$/
const PACKAGE = /"((?:npm|jsr):(?:@[^/"]+\/)?[^@/"]+)@([^/"]+)(\/[^"]*)?"/g
const RELEASE = `Release the library, then run deno task unlink.`

/** A failure that another attempt would only repeat. `linked.sh` does not retry it. */
class InvalidLink extends Error {}

interface Manifest {
  workspace?: string[]
  links?: string[]
  imports?: Record<string, string>
  name?: string
  version?: string
}

function manifest(text: string): Manifest {
  return parse(text) as Manifest
}

function optional(path: string) {
  try {
    if (!Deno.lstatSync(path).isFile) throw Error(`Expected a regular file at ${path}`)
    return Deno.readTextFileSync(path)
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return undefined
    throw error
  }
}

function commit(line: string): [string, string] {
  const parts = line.split(/\s+/)
  const library = LIBRARIES.find((name) => name === parts[0])
  if (!library || parts.length !== 2 || !COMMIT.test(parts[1])) {
    throw new InvalidLink(
      `Use ts-libs or preact-components and a full 40-character hexadecimal commit.`,
    )
  }
  return [library, parts[1]]
}

async function download(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { redirect: `error`, signal: AbortSignal.timeout(120_000) })
  if (!response.ok) {
    const message = `Cannot fetch ${url} (HTTP ${response.status})`
    // The library has no such commit. Any other status can pass.
    throw response.status === 404 ? new InvalidLink(message) : Error(message)
  }
  return new Uint8Array(await response.arrayBuffer())
}

/**
 * Refuse a commit that is not in the history of the library's main. GitHub serves commits of forks
 * and open pull requests under the library's own address, so only a comparison with main tells them
 * apart. Any answer but `ahead` or `identical` is a refusal.
 */
async function onMain(library: string, sha: string, get: typeof download) {
  const url = `https://api.github.com/repos/spy4x/${library}/compare/${sha}...main?per_page=1`
  let status
  try {
    status = JSON.parse(new TextDecoder().decode(await get(url))).status
  } catch (error) {
    // A 404 is an answer: the library has no such commit.
    if (!(error instanceof InvalidLink)) {
      throw Error(
        `Cannot compare ${library} ${sha} with its main. Restart this step in a while: GitHub ` +
          `limits requests per hour.`,
        { cause: error },
      )
    }
  }
  if (status !== `ahead` && status !== `identical`) {
    throw new InvalidLink(
      `${library} ${sha} is not on the library's main (GitHub says ${status ?? `unknown`}). ` +
        `Merge its pull request first, then run deno task link ${library} <its commit on main>.`,
    )
  }
}

/** Only align a dependency when the app uses one exact version across its workspace. */
function appPins(configs: Map<string, string>) {
  const pins = new Map<string, string | undefined>()
  for (const text of configs.values()) {
    for (const [, name, version] of text.matchAll(PACKAGE)) {
      pins.set(name, pins.has(name) && pins.get(name) !== version ? undefined : version)
    }
  }
  return pins
}

/** Unpack regular files only, in a new directory. No archive entry becomes a filesystem link. */
function extract(
  data: Uint8Array,
  prefix: string,
  dir: string,
  pins: ReturnType<typeof appPins>,
  imports: Record<string, string>,
) {
  let size = 0
  const files = unzipSync(data, {
    filter({ name, originalSize }) {
      if (
        !name.startsWith(prefix) || /[\\:\0]/.test(name) ||
        name.includes(`//`) ||
        name.split(`/`).some((part) => part === `..` || part === `.`)
      ) {
        throw new InvalidLink(`Unsafe library archive path: ${name}`)
      }
      if ((size += originalSize) > 128 * 1024 * 1024) {
        throw new InvalidLink(`Library archive is too large`)
      }
      return !name.endsWith(`/`) &&
        !/(^|\/)(docs|media|infra|tests?|node_modules)\/|\.(test|spec)\.tsx?$/.test(name)
    },
  })
  const root = manifest(strFromU8(files[prefix + `deno.jsonc`]))
  const packages = new Map<string, Manifest>()
  for (const member of root.workspace ?? []) {
    if (!/^\.\/[\w-]+$/.test(member)) {
      throw new InvalidLink(`Invalid archive workspace member: ${member}`)
    }
    const folder = member.slice(2)
    const file = files[prefix + folder + `/deno.json`] ?? files[prefix + folder + `/deno.jsonc`]
    if (!file) continue
    const pkg = manifest(strFromU8(file))
    if (pkg.name) packages.set(folder, pkg)
  }
  let used = 0
  for (const { name, version } of packages.values()) {
    const pin = imports[name!]
    if (!pin) continue
    if (pin !== `jsr:${name}@${version}`) {
      throw new InvalidLink(
        `Linked package ${name}@${version} does not match ${pin}. Choose a matching commit.`,
      )
    }
    used++
  }
  if (!used) throw new InvalidLink(`No linked package matches an app pin`)
  root.workspace = Array.from(packages.keys(), (name) => `./${name}`)
  const align = (text: string) =>
    text.replace(
      PACKAGE,
      (_, name, version, suffix = ``) => `"${name}@${pins.get(name) ?? version}${suffix}"`,
    )
  Deno.writeTextFileSync(`${dir}/deno.jsonc`, align(JSON.stringify(root)))
  for (const [name, bytes] of Object.entries(files)) {
    const path = name.slice(prefix.length)
    if (!packages.has(path.split(`/`)[0])) continue
    const target = `${dir}/${path}`
    Deno.mkdirSync(target.slice(0, target.lastIndexOf(`/`)), { recursive: true })
    if (/\/deno\.jsonc?$/.test(path)) {
      Deno.writeTextFileSync(target, align(strFromU8(bytes)))
    } else if (/\.tsx?$/.test(path)) {
      Deno.writeTextFileSync(
        target,
        strFromU8(bytes).replace(/^(#![^\n]*\n)?/, `$1// @ts-nocheck\n`),
      )
    } else Deno.writeFileSync(target, bytes)
  }
}

/** Publish only complete directories. Concurrent CI readers may finish the same download first. */
async function prepare(
  vendor: string,
  library: string,
  sha: string,
  configs: Map<string, string>,
  get: typeof download,
) {
  if (!Deno.lstatSync(vendor).isDirectory) throw Error(`Expected a real vendor directory`)
  const target = `${vendor}/${library}`
  const marker = `${target}/.linked`
  const pins = appPins(configs)
  const key = `${sha}\n${JSON.stringify([...pins])}`
  const current = optional(marker)
  if (current === key) return
  const bytes = await get(`https://codeload.github.com/spy4x/${library}/zip/${sha}`)
  const temp = Deno.makeTempDirSync({ dir: vendor })
  let published = false
  try {
    extract(
      bytes,
      `${library}-${sha}/`,
      temp,
      pins,
      manifest(configs.get(`deno.jsonc`)!).imports ?? {},
    )
    Deno.writeTextFileSync(`${temp}/.linked`, key)
    if (optional(marker) === key) return
    if (current !== undefined) Deno.removeSync(target, { recursive: true })
    try {
      Deno.renameSync(temp, target)
      published = true
    } catch (error) {
      if (optional(marker) !== key) throw error
    }
  } finally {
    if (!published) Deno.removeSync(temp, { recursive: true })
  }
}

/** Restore published JSR and npm pins together. Keep deliberately old protocol aliases intact. */
function release(configs: Map<string, string>, library: string, version: string) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error(`Use a released version such as 1.2.3`)
  const preact = library === `preact-components`
  for (const [file, text] of configs) {
    configs.set(
      file,
      text.replace(PACKAGE, (match, name, _old, suffix = ``) => {
        const pkg = /^(?:jsr:@spy4x\/|npm:@jsr\/spy4x__)([\w-]+)$/.exec(name)?.[1]
        if (!pkg || pkg.startsWith(`preact-`) !== preact || suffix === `/protocol`) return match
        return `"${name}@${version}${suffix}"`
      }),
    )
  }
}

/** Only local unlink uses Git. A fresh checkout and a branch that merged main need the same base.
 * If that commit is already linked, start from the parent of the commit that added linked.txt.
 * Replay the link against that lock before restoring it, so an independent update is never undone.
 */
async function releasedLock(dir: string, current: string) {
  const git = async (...args: string[]) => {
    const result = await new Deno.Command(`git`, { cwd: dir, args }).output()
    if (!result.success) {
      throw Error(`Cannot read the released lock. Fetch origin/main, then retry unlink.`)
    }
    return new TextDecoder().decode(result.stdout)
  }
  const base = (await git(`merge-base`, `HEAD`, `origin/main`)).trim()
  let released: string
  if ((await git(`ls-tree`, `--name-only`, base, `--`, `linked.txt`)).trim()) {
    const parent = (await git(
      `log`,
      `--first-parent`,
      `-m`,
      `--diff-filter=A`,
      `--format=%P`,
      `-n`,
      `1`,
      base,
      `--`,
      `linked.txt`,
    )).trim().split(/\s+/)[0]
    if (!parent) return current
    try {
      released = await git(`show`, `${parent}:deno.lock`)
    } catch {
      return current
    }
  } else {
    released = await git(`show`, `${base}:deno.lock`)
  }
  if (released === current) return current
  const temp = Deno.makeTempFileSync({ dir: `${dir}/vendor` })
  try {
    Deno.writeTextFileSync(temp, released)
    const lock = Deno.realPathSync(temp)
    try {
      await install(dir, false, [`--lock=${lock}`, `--lockfile-only`])
      await install(dir, false, [`--lock=${lock}`, `--lockfile-only`])
    } catch {
      // A merged pin can already be newer than the link. Only the released install must succeed.
      return current
    }
    return Deno.readTextFileSync(temp) === current ? released : current
  } finally {
    Deno.removeSync(temp)
  }
}

/** Catch a linked-package fallback even if Deno exits successfully. */
async function install(dir: string, frozen: boolean, extra: string[] = []) {
  const result = await new Deno.Command(`deno`, {
    cwd: dir,
    args: [`install`, `--frozen=${frozen}`, ...extra],
    stdout: `inherit`,
    stderr: `piped`,
  }).output()
  const stderr = new TextDecoder().decode(result.stderr)
  if (stderr) console.error(stderr.trimEnd())
  if (/Linked package .*was not used/.test(stderr)) {
    throw new InvalidLink(`Linked version does not match the app pin.`)
  }
  if (!result.success) throw Error(`deno install failed`)
}

/**
 * Link, bootstrap a checkout before Deno reads its workspace, or return to released packages.
 * `merge` lets only library commits on the library's main into Seed's main; `release` refuses any
 * linked library, and guards every deploy and tag.
 */
export async function linked(dir: string, [action, ...args]: string[], get = download) {
  const path = `${dir}/linked.txt`
  const text = optional(path)
  if ((action === `fetch` || action === `unlink`) && text === undefined) return
  const original = Deno.readTextFileSync(`${dir}/deno.jsonc`)
  const app = manifest(original)
  if (action === `release`) {
    if (text !== undefined || `links` in app || `patch` in app) throw Error(RELEASE)
    return
  }
  if (action === `merge`) {
    // Deno reads both keys as links, and only links has a linked.txt that names its commits.
    if (`patch` in app) throw new InvalidLink(`Remove the patch key from deno.jsonc.`)
    if (`links` in app && text === undefined) {
      throw new InvalidLink(`Use deno task link, which writes linked.txt beside the links key.`)
    }
  }
  const links = new Map<string, string>()
  for (const line of text?.trimEnd().split(/\r?\n/) ?? []) {
    const [library, sha] = commit(line)
    if (links.has(library)) throw new InvalidLink(`Duplicate library in linked.txt: ${library}`)
    links.set(library, sha)
  }
  const paths = () => Array.from(links.keys(), (name) => `./vendor/${name}`)
  if (JSON.stringify(app.links ?? []) !== JSON.stringify(paths())) {
    throw new InvalidLink(`Make deno.jsonc links match linked.txt. ${RELEASE}`)
  }
  if (action === `merge`) {
    for (const [library, sha] of links) await onMain(library, sha, get)
    return
  }
  const configs = new Map([[`deno.jsonc`, original]])
  for (const member of app.workspace ?? []) {
    const file = `${member}/deno.json`
    const config = optional(`${dir}/${file}`)
    if (config) configs.set(file, config)
  }
  const before = new Map(configs)
  const vendor = `${dir}/vendor`
  if (action === `link`) links.set(...commit(args.join(` `)))
  if (action === `unlink`) {
    for (const arg of args) {
      const [library, version] = arg.split(`=`)
      if (!links.has(library)) {
        throw Error(`Use a linked library name and version, e.g. ts-libs=1.2.3`)
      }
      release(configs, library, version)
    }
  } else {
    for (const [library, sha] of links) {
      await prepare(vendor, library, sha, configs, get)
      console.log(`Linked ${library} ${sha} in vendor/${library}`)
    }
    if (action === `fetch`) return
    if (action === `install`) return await install(dir, true)
    if (action !== `link`) throw Error(`Expected link, unlink, fetch, install, merge or release`)
  }
  const root = configs.get(`deno.jsonc`)!.replace(/^ {2}"links": \[.*\],\n/m, ``)
  const adding = action === `link`
  const line = `  "links": [${paths().map((p) => JSON.stringify(p)).join(`, `)}],\n`
  configs.set(`deno.jsonc`, adding ? root.replace(/{\n/, `{\n${line}`) : root)
  // Deno retains extra specifiers from a removed link when starting from the linked lock.
  const lock = optional(`${dir}/deno.lock`)
  if (!Deno.lstatSync(vendor).isDirectory) throw Error(`Expected a real vendor directory`)
  const released = !adding && lock ? await releasedLock(dir, lock) : undefined
  try {
    for (const [file, config] of configs) {
      if (config !== before.get(file)) Deno.writeTextFileSync(`${dir}/${file}`, config)
    }
    if (!adding && released !== undefined) Deno.writeTextFileSync(`${dir}/deno.lock`, released)
    await install(dir, false)
    if (adding) await install(dir, false)
    if (adding) {
      Deno.writeTextFileSync(
        path,
        [...links].map(([lib, sha]) => `${lib} ${sha}\n`).join(``),
      )
    } else if (text !== undefined) Deno.removeSync(path)
  } catch (error) {
    for (const [file, config] of before) {
      if (config !== configs.get(file)) Deno.writeTextFileSync(`${dir}/${file}`, config)
    }
    if (lock !== undefined) Deno.writeTextFileSync(`${dir}/deno.lock`, lock)
    throw error
  }
  if (!adding) {
    for (const library of links.keys()) {
      if (optional(`${vendor}/${library}/.linked`)) {
        Deno.removeSync(`${vendor}/${library}`, { recursive: true })
      }
    }
  }
}

if (import.meta.main) {
  try {
    await linked(`.`, Deno.args)
  } catch (error) {
    if (!(error instanceof InvalidLink)) throw error
    console.error(error.message)
    Deno.exitCode = 65
  }
}
