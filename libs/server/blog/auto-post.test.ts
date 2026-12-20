import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { blogCoverUrl } from "./auto-post.ts"

const SITE = `https://www.example.com`

describe(`blogCoverUrl`, () => {
  it(`hands mail and chat apps the post's link-preview card for an SVG cover, which they cannot show`, () => {
    const post = { slug: `hello`, coverFile: `hello.svg`, coverUrl: null }
    expect(blogCoverUrl(post, SITE)).toBe(`${SITE}/blog/og/hello.jpg`)
  })

  it(`hands over a raster cover file itself, else the post's own cover address`, () => {
    expect(blogCoverUrl({ slug: `hello`, coverFile: `hello.webp`, coverUrl: null }, SITE))
      .toBe(`${SITE}/blog/covers/hello.webp`)
    const url = `https://cdn.example.com/a.png`
    expect(blogCoverUrl({ slug: `hello`, coverFile: null, coverUrl: url }, SITE)).toBe(url)
  })
})
