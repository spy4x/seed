import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { renderToString } from "preact-render-to-string"
import { FeatureSection } from "./features-section.tsx"

const TITLE = `Budgets`
const LEAD = `See what is left this month.`

describe("FeatureSection without facts and code", () => {
  it("draws the heading, the text, one link and the picture, and nothing empty", () => {
    const html = renderToString(
      <FeatureSection
        id="budgets"
        title={TITLE}
        lead={LEAD}
        more={{ href: `/features/budgets` }}
        visual={<img src="/budgets.webp" alt="" />}
      />,
    )

    expect(html.match(/<a\b/g)).toHaveLength(1)
    expect(html).not.toMatch(/<ul\b/)
    expect(html).not.toMatch(/<(div|p|span|a|ul)\b[^>]*><\/\1>/)
    expect(html).not.toContain(`For developers`)
    // The text block holds the heading and the lead alone.
    expect(html).toMatch(/<\/h3><p\b[^>]*>See what is left this month\.<\/p><\/div><div\b/)
    expect(html).toContain(`<img src="/budgets.webp"`)
  })
})
