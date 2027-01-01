import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { renderToString } from "preact-render-to-string"
import { Button } from "@spy4x/preact-ui/button"
import { CtaBand } from "./cta-band.tsx"

const lookOf = (tag: string) => /class="([^"]*)"/.exec(tag)?.[1]

/** The library's own primary button, so a restyled button changes no test here. */
const PRIMARY_LOOK = lookOf(
  renderToString(<Button href="/" variant="primary" size="lg" />),
)

/** The links of `html` as a visitor meets them, with what each click is counted as. */
function linksOf(html: string) {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, tag, text]) => ({
    text: text.replace(/<[^>]+>/g, ``).trim(),
    href: /href="([^"]*)"/.exec(tag)?.[1],
    rel: /rel="([^"]*)"/.exec(tag)?.[1],
    primary: lookOf(tag) === PRIMARY_LOOK,
    event: /data-umami-event="([^"]*)"/.exec(tag)?.[1],
    from: /data-umami-event-from="([^"]*)"/.exec(tag)?.[1],
  }))
}

describe("CtaBand asking for an account", () => {
  it("offers the demo first as the primary button, then an account, each counted", () => {
    const html = renderToString(
      <CtaBand
        ask="account"
        demoHref="https://app.example.com/try"
        signUpHref="https://app.example.com/sign-up"
        from="home"
      />,
    )
    expect(linksOf(html)).toEqual([
      {
        text: `Try the live demo`,
        href: `https://app.example.com/try`,
        rel: `nofollow`,
        primary: true,
        event: `try-demo`,
        from: `home`,
      },
      {
        text: `Create an account`,
        href: `https://app.example.com/sign-up`,
        rel: undefined,
        primary: false,
        event: `sign-up`,
        from: `home`,
      },
    ])
  })

  it("offers only the account, as the primary button, for a product without a demo", () => {
    const html = renderToString(
      <CtaBand ask="account" signUpHref="https://app.example.com/sign-up" from="home" />,
    )

    expect(linksOf(html)).toEqual([{
      text: `Create an account`,
      href: `https://app.example.com/sign-up`,
      rel: undefined,
      primary: true,
      event: `sign-up`,
      from: `home`,
    }])
  })
})

describe("CtaBand asking a visitor to sign in", () => {
  const signIn = {
    text: `Sign in`,
    href: `https://app.example.com/sign-in`,
    rel: undefined,
    event: `sign-in`,
    from: `home`,
  }

  it("offers sign-in in the account's place, primary only without a demo", () => {
    const alone = renderToString(
      <CtaBand ask="account" signInHref="https://app.example.com/sign-in" from="home" />,
    )
    expect(linksOf(alone)).toEqual([{ ...signIn, primary: true }])

    const beside = renderToString(
      <CtaBand
        ask="account"
        demoHref="https://app.example.com/try"
        signInHref="https://app.example.com/sign-in"
        from="home"
      />,
    )
    expect(linksOf(beside)[1]).toEqual({ ...signIn, primary: false })
    expect(beside).not.toContain("You need an invitation to create an account.")
  })

  it("draws no second button without an account or a sign-in address", () => {
    const html = renderToString(<CtaBand ask="account" demoHref="https://app.example.com/try" />)

    expect(linksOf(html).map((link) => link.href)).toEqual([`https://app.example.com/try`])
    expect(html).not.toContain(`<button`)
  })
})

describe("the lead of CtaBand", () => {
  const promise = /guest|sample|sign(ing)? up|day one|demo|starter/i
  const leadOf = (html: string) => /<\/h2>\s*<p\b[^>]*>([^<]*)</.exec(html)?.[1]

  it("promises nothing by default that a product's own demo may lack", () => {
    const lead = leadOf(renderToString(<CtaBand demoHref="https://demo.example.com" />))

    expect(lead).toMatch(/\w/)
    expect(lead).not.toMatch(promise)
  })

  it("is the page's own when the page gives one", () => {
    const html = renderToString(
      <CtaBand
        demoHref="https://demo.example.com"
        lead="Open the shared budget of a sample family."
      />,
    )

    expect(leadOf(html)).toBe("Open the shared budget of a sample family.")
  })
})
