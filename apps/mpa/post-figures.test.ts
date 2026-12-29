import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { absoluteAddresses } from "@ui/blog/post-figures.tsx"

describe("absoluteAddresses", () => {
  it("resolves relative addresses and leaves scheme addresses byte-for-byte", () => {
    const html = [
      `<p>`,
      `<a href="/docs">docs</a>`,
      `<img src="shot.webp" alt="">`,
      `<a href="https://example.com/x">https</a>`,
      `<a href="HTTPS://Example.COM/Path">uppercase scheme</a>`,
      `<a href="mailto:hi@example.com">mail</a>`,
      `</p>`,
    ].join(``)

    expect(absoluteAddresses(html, `https://www.example.com/blog/post`)).toBe(
      [
        `<p>`,
        `<a href="https://www.example.com/docs">docs</a>`,
        `<img src="https://www.example.com/blog/shot.webp" alt="">`,
        `<a href="https://example.com/x">https</a>`,
        `<a href="HTTPS://Example.COM/Path">uppercase scheme</a>`,
        `<a href="mailto:hi@example.com">mail</a>`,
        `</p>`,
      ].join(``),
    )
  })
})
