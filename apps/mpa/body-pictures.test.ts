import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { runtimeFileSystem } from "@spy4x/platform/server/runtime-fs"
import { linkPictures, shotSizes, sizePictures } from "./body-pictures.ts"

const SIZES: Record<string, { width: number; height: number }> = {
  "palette-dark-800.webp": { width: 800, height: 605 },
  "other-1.png": { width: 10, height: 20 },
}
const sizeOf = (name: string) => Object.hasOwn(SIZES, name) ? SIZES[name] : undefined
const PALETTE = `<img src="/shots/palette-dark-800.webp" alt="The palette">`

describe("sizePictures", () => {
  it("gives a known picture its width and height", () => {
    expect(sizePictures(`<p>${PALETTE}</p>`, sizeOf)).toBe(
      `<p><img src="/shots/palette-dark-800.webp" alt="The palette" width="800" height="605"></p>`,
    )
  })

  it("keeps the tag's own closing slash", () => {
    expect(sizePictures(`<img src="/shots/other-1.png"/>`, sizeOf)).toBe(
      `<img src="/shots/other-1.png" width="10" height="20"/>`,
    )
  })

  it("sizes both pictures of one chunk", () => {
    const html = `${PALETTE}<p>x</p><img src="/shots/other-1.png" alt="">`
    expect(sizePictures(html, sizeOf)).toBe(
      `<img src="/shots/palette-dark-800.webp" alt="The palette" width="800" height="605">` +
        `<p>x</p><img src="/shots/other-1.png" alt="" width="10" height="20">`,
    )
  })

  it("leaves a file the folder does not hold unchanged", () => {
    const html = `<img src="/shots/unknown.webp" alt="">`
    expect(sizePictures(html, sizeOf)).toBe(html)
  })

  it("leaves an external address unchanged", () => {
    const html = `<img src="https://example.com/palette-dark-800.webp" alt="">`
    expect(sizePictures(html, sizeOf)).toBe(html)
  })

  it("leaves a picture that already has a width or a height unchanged", () => {
    for (const own of [`width="400"`, `height="300"`]) {
      const html = `<img ${own} src="/shots/palette-dark-800.webp">`
      expect(sizePictures(html, sizeOf)).toBe(html)
    }
  })

  it("leaves a path with a traversal or another folder unchanged", () => {
    for (
      const src of [`/shots/../secret.webp`, `/other/palette-dark-800.webp`, `/shots/a/b.webp`]
    ) {
      const html = `<img src="${src}">`
      expect(
        sizePictures(html, (name) => name.endsWith(`.webp`) ? SIZES[`other-1.png`] : undefined),
      )
        .toBe(html)
    }
  })

  it("leaves a name that is not a lowercase slug with a known extension unchanged", () => {
    for (const src of [`/shots/UPPER.webp`, `/shots/a.gif`, `/shots/a%2e.webp`]) {
      const html = `<img src="${src}">`
      expect(sizePictures(html, () => SIZES[`other-1.png`])).toBe(html)
    }
  })

  it("leaves a tag without a closing bracket unchanged", () => {
    const html = `<img src="/shots/palette-dark-800.webp"`
    expect(sizePictures(html, sizeOf)).toBe(html)
  })
})

describe("linkPictures", () => {
  const SHOT = `<img src="/shots/a.png" alt="A">`

  it("wraps a picture outside any link in a link to its file", () => {
    expect(linkPictures(`<p>${SHOT}</p>`)).toBe(`<p><a href="/shots/a.png">${SHOT}</a></p>`)
  })

  it("leaves a picture that is already inside a link unchanged, so links never nest", () => {
    const linked = `<a href="https://example.com">${SHOT}</a>`
    const afterText = `<a href="x">See ${SHOT}</a>`
    expect(linkPictures(linked)).toBe(linked)
    expect(linkPictures(afterText)).toBe(afterText)
  })

  it("leaves a picture with an empty or missing alt unchanged, as its link would have no name", () => {
    for (
      const html of [
        `<img src="/shots/a.png" alt="">`,
        `<img src="/shots/a.png" alt=" ">`,
        `<img src="/shots/a.png">`,
      ]
    ) {
      expect(linkPictures(html)).toBe(html)
    }
  })

  it("wraps a picture at an https address", () => {
    const html = `<img src="https://example.com/a.png" alt="A">`
    expect(linkPictures(html)).toBe(`<a href="https://example.com/a.png">${html}</a>`)
  })

  it("leaves a picture at a data, http or protocol-relative address unchanged", () => {
    for (
      const src of [
        `data:image/png;base64,AAAA`,
        `http://example.com/a.png`,
        `//example.com/a.png`,
        `shots/a.png`,
      ]
    ) {
      const html = `<img src="${src}" alt="A">`
      expect(linkPictures(html)).toBe(html)
    }
  })

  it("wraps only the picture after a link closes", () => {
    const linked = `<a href="x">${SHOT}</a>`
    expect(linkPictures(`${linked}<p>${SHOT}</p>`)).toBe(
      `${linked}<p><a href="/shots/a.png">${SHOT}</a></p>`,
    )
  })

  it("treats a link that never closes as open to the end, and ignores a stray closing tag", () => {
    const open = `<a href="x">${SHOT}<p>${SHOT}</p>`
    expect(linkPictures(open)).toBe(open)
    expect(linkPictures(`</a></a>${SHOT}`)).toBe(`</a></a><a href="/shots/a.png">${SHOT}</a>`)
    expect(linkPictures(`</a><a href="x">${SHOT}`)).toBe(`</a><a href="x">${SHOT}`)
  })

  it("leaves an escaped picture tag in a code block unchanged", () => {
    const html = `<pre><code>&lt;img src="/shots/a.png" alt="A"&gt;</code></pre>`
    expect(linkPictures(html)).toBe(html)
  })
})

describe("shotSizes", () => {
  it("reads a real picture's size from the folder", async () => {
    const sizes = await shotSizes([`./static/shots/`], import.meta.url)()
    expect(sizes(`palette-dark-800.webp`)).toEqual({ width: 800, height: 605 })
    expect(sizes(`../deno.json`)).toBeUndefined()
    expect(sizes(`unknown.webp`)).toBeUndefined()
  })

  it("takes the first folder that exists", async () => {
    const sizes = await shotSizes([`./nope/`, `./static/shots/`], import.meta.url)()
    expect(sizes(`palette-dark-800.webp`)?.width).toBe(800)
  })

  it("leaves pictures unsized and warns once when no folder exists", async () => {
    const warnings: unknown[] = []
    const original = console.warn
    console.warn = (...args: unknown[]) => void warnings.push(args)
    try {
      const sizes = shotSizes([`./nope/`, `./nada/`], import.meta.url)
      expect((await sizes())(`palette-dark-800.webp`)).toBeUndefined()
      expect((await sizes())(`palette-dark-800.webp`)).toBeUndefined()
    } finally {
      console.warn = original
    }
    expect(warnings.length).toBe(1)
  })

  const GOOD = `palette-dark-800.webp`
  const BAD = `activity-dark-640.webp`
  const fsCalls = { readBytes: 0 }

  /** Runs `run` with `runtimeFileSystem` wrapped (`fail` decides what throws) and warnings kept. */
  async function withStubs(
    fail: { read?: () => boolean; readDir?: () => boolean },
    run: (warnings: unknown[]) => Promise<void>,
  ) {
    const { readBytes, readDir } = runtimeFileSystem
    const warn = console.warn
    const warnings: unknown[] = []
    fsCalls.readBytes = 0
    console.warn = (...args: unknown[]) => void warnings.push(args)
    runtimeFileSystem.readBytes = (path, ...rest) => {
      fsCalls.readBytes++
      if (path.endsWith(BAD) && fail.read?.()) throw new Error(`EACCES: denied`)
      return readBytes!(path, ...rest)
    }
    runtimeFileSystem.readDir = (...args) => {
      if (fail.readDir?.()) throw new Error(`EIO: gone`)
      return readDir(...args)
    }
    try {
      await run(warnings)
    } finally {
      console.warn = warn
      runtimeFileSystem.readBytes = readBytes
      runtimeFileSystem.readDir = readDir
    }
  }

  it("sizes the other pictures and warns once when one picture cannot be read", async () => {
    await withStubs({ read: () => true }, async (warnings) => {
      const sizes = await shotSizes([`./static/shots/`], import.meta.url)()
      expect(sizes(GOOD)).toEqual({ width: 800, height: 605 })
      expect(sizes(BAD)).toBeUndefined()
      expect(warnings.length).toBe(1)
      expect(String(warnings[0])).toContain(BAD)
    })
  })

  it("scans again after a failed scan and sizes the picture that failed", async () => {
    let failing = true
    await withStubs({ read: () => failing }, async () => {
      const lookup = shotSizes([`./static/shots/`], import.meta.url)
      expect((await lookup())(BAD)).toBeUndefined()
      failing = false
      expect((await lookup())(BAD)).toBeDefined()
    })
  })

  it("reads each picture once when the scan was clean", async () => {
    await withStubs({}, async () => {
      const lookup = shotSizes([`./static/shots/`], import.meta.url)
      await lookup()
      const reads = fsCalls.readBytes
      expect(reads).toBeGreaterThan(1)
      await lookup()
      expect(fsCalls.readBytes).toBe(reads)
    })
  })

  it("resolves to an empty lookup and retries when the folder cannot be listed", async () => {
    let failing = true
    await withStubs({ readDir: () => failing }, async (warnings) => {
      const lookup = shotSizes([`./static/shots/`], import.meta.url)
      expect((await lookup())(GOOD)).toBeUndefined()
      expect(warnings.length).toBe(1)
      failing = false
      expect((await lookup())(GOOD)).toEqual({ width: 800, height: 605 })
    })
  })

  it("shares one scan between concurrent calls", async () => {
    await withStubs({}, async () => {
      const lookup = shotSizes([`./static/shots/`], import.meta.url)
      await Promise.all([lookup(), lookup()])
      const once = fsCalls.readBytes
      fsCalls.readBytes = 0
      await shotSizes([`./static/shots/`], import.meta.url)()
      expect(once).toBe(fsCalls.readBytes)
    })
  })
})
