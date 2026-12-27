import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { renderToString } from "preact-render-to-string"
import { WhoBuilds } from "./who-builds.tsx"

const EYEBROW = `The maker`
const TITLE = `Built by Jane`
const TEXT = `Jane keeps her own books with it.`

describe("WhoBuilds", () => {
  it("draws the maker, texts and links it is given", () => {
    const html = renderToString(
      <WhoBuilds
        photo={{ src: `/jane.webp`, name: `Jane Doe` }}
        eyebrow={EYEBROW}
        title={TITLE}
        text={TEXT}
        links={[
          { label: `About Jane`, href: `https://example.com/about`, "data-umami-event": `about` },
          { label: `Report a problem`, href: `https://example.com/issues` },
        ]}
      />,
    )
    const text = html.replace(/<[^>]+>/g, ` `).replace(/\s+/g, ` `)
    const links = [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)]

    expect(html).toContain(`/jane.webp`)
    for (const part of [EYEBROW, TITLE, TEXT]) {
      expect(text).toContain(part)
    }
    expect(links.map(([, href, label]) => [label, href])).toEqual([
      [`About Jane`, `https://example.com/about`],
      [`Report a problem`, `https://example.com/issues`],
    ])
    expect(links[0][0]).toContain(`data-umami-event="about"`)
  })
})
