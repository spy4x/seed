import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { renderToString } from "preact-render-to-string"
import { CtaBand } from "./cta-band.tsx"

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
    const links = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, tag, text]) => ({
      text: text.replace(/<[^>]+>/g, ``).trim(),
      href: /href="([^"]*)"/.exec(tag)?.[1],
      rel: /rel="([^"]*)"/.exec(tag)?.[1],
      primary: /class="[^"]*\bbg-primary\b/.test(tag),
      event: /data-umami-event="([^"]*)"/.exec(tag)?.[1],
      from: /data-umami-event-from="([^"]*)"/.exec(tag)?.[1],
    }))

    expect(links).toEqual([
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
})
