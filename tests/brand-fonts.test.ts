/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

const CSS = await Deno.readTextFile(new URL(`../libs/ui/brand.css`, import.meta.url))

type Range = [number, number]

/** Every `@font-face` of brand.css as its family, file and code point ranges. */
function faces(): { family: string; file: string; ranges: Range[] }[] {
  return [...CSS.matchAll(/@font-face\s*{([^}]*)}/g)].flatMap(([, body]) => {
    const list = body.match(/unicode-range:([^;]*);/)?.[1]
    if (!list) return []
    return [{
      family: body.match(/font-family: "([^"]*)"/)![1],
      file: body.match(/\/fonts\/([^"]*)"/)![1],
      ranges: list.split(`,`).map((part: string) => {
        const [from, to = from] = part.trim().replace(/U\+/g, ``).split(`-`)
        return [parseInt(from, 16), parseInt(to, 16)] as Range
      }),
    }]
  })
}

const holds = (ranges: Range[], point: number) =>
  ranges.some(([from, to]) => point >= from && point <= to)

Deno.test(`brand.css puts the shortcut arrow and the wave dash in the subset faces`, () => {
  const all = faces()
  expect(all.length).toBe(4)
  for (const face of all) {
    const subset = face.file.includes(`-latin-cyrillic`)
    for (const point of [0x21e7, 0x301c]) {
      expect(holds(face.ranges, point), `${face.file} U+${point.toString(16)}`).toBe(subset)
    }
  }
})

Deno.test(`brand.css never lets the two faces of a family claim the same code point`, () => {
  const all = faces()
  for (const family of new Set(all.map((face) => face.family))) {
    const [a, b] = all.filter((face) => face.family === family)
    for (const [from, to] of a.ranges) {
      for (let point = from; point <= to; point++) {
        expect(holds(b.ranges, point), `${family} U+${point.toString(16)}`).toBe(false)
      }
    }
  }
})
