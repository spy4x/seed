import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { shotSizes, sizePictures } from "./body-pictures.ts"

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

  it("leaves a tag without a closing bracket unchanged", () => {
    const html = `<img src="/shots/palette-dark-800.webp"`
    expect(sizePictures(html, sizeOf)).toBe(html)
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
})
