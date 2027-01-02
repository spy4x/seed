import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { CHANGES_WINDOW_MAX, DEFAULT_OFFLINE_WINDOW } from "@domain/groups"
import { billingOn, DEFAULT_RUNTIME_CONFIG, loadRuntimeConfig } from "./runtime-config.ts"
import { startErrorReporting } from "@platform/error-reporting.ts"

function serving(
  body: string,
  status = 200,
): { fetcher: typeof fetch; urls: string[]; inits: (RequestInit | undefined)[] } {
  const urls: string[] = []
  const inits: (RequestInit | undefined)[] = []
  const fetcher = ((url: string, init?: RequestInit) => {
    urls.push(url)
    inits.push(init)
    return Promise.resolve(new Response(body, { status }))
  }) as unknown as typeof fetch
  return { fetcher, urls, inits }
}

/** Runs `run` with `console.warn` captured, so a fallback's warning is checked, not printed. */
async function warned<T>(run: () => Promise<T>): Promise<{ result: T; warnings: unknown[][] }> {
  const original = console.warn
  const warnings: unknown[][] = []
  console.warn = (...args: unknown[]) => void warnings.push(args)
  try {
    return { result: await run(), warnings }
  } finally {
    console.warn = original
  }
}

describe("the SPA's runtime configuration", () => {
  it("enables referral links only with billing and explicit opt-in", async () => {
    for (
      const [env, billingProvider, referrals, expected] of [
        [`dev`, ``, `true`, true],
        [`prod`, ``, `true`, false],
        [`dev`, `off`, `true`, false],
        [`prod`, `stripe`, `true`, true],
        [`dev`, `fake`, `false`, false],
        [`prod`, `stripe`, undefined, false],
      ] as const
    ) {
      const body = JSON.stringify({ env, billingProvider, referrals })
      expect((await loadRuntimeConfig(serving(body).fetcher)).referrals === true).toBe(expected)
    }
  })

  it("reads billing as the API does: the fake provider in development, off elsewhere, unless named", () => {
    for (
      const [env, billingProvider, expected] of [
        [`dev`, undefined, true],
        [`dev`, ``, true],
        [`dev`, `off`, false],
        [`prod`, undefined, false],
        [`prod`, `off`, false],
        [`prod`, `stripe`, true],
        [undefined, undefined, false],
      ] as const
    ) {
      expect([env, billingProvider, billingOn({ env, billingProvider })])
        .toEqual([env, billingProvider, expected])
    }
  })

  it("reads the environment label and the DSN from /config.json", async () => {
    const { fetcher, urls } = serving(
      `{"env":"stag","errorReportDsn":"https://k@tracker.example/1"}`,
    )

    const config = await loadRuntimeConfig(fetcher)

    expect(config).toEqual({ env: "stag", errorReportDsn: "https://k@tracker.example/1" })
    expect(urls).toEqual(["/config.json"])
  })

  it("reads searchInsights as the API reads SEARCH_INSIGHTS: off only for false", async () => {
    for (
      const [body, expected] of [
        [`{}`, undefined],
        [`{"searchInsights":"true"}`, true],
        [`{"searchInsights":"0"}`, true],
        [`{"searchInsights":"FALSE"}`, true],
        [`{"searchInsights":"false"}`, false],
        [`{"searchInsights":" false "}`, false],
      ] as const
    ) {
      const config = await loadRuntimeConfig(serving(body).fetcher)
      expect(config.searchInsights, body).toBe(expected)
    }
  })

  it("reads the Turnstile site key the bot check runs with", async () => {
    const { fetcher } = serving(`{"turnstileSiteKey":"1x00000000000000000000AA"}`)

    expect(await loadRuntimeConfig(fetcher)).toEqual({
      turnstileSiteKey: "1x00000000000000000000AA",
    })
  })

  it("reads the Umami origin and website id the app's events go to", async () => {
    const { fetcher } = serving(
      `{"umamiOrigin":"https://stats.example.com","umamiWebsiteId":"0199f1a2-0000-7000-8000-00000000e2e0"}`,
    )

    expect(await loadRuntimeConfig(fetcher)).toEqual({
      umamiOrigin: "https://stats.example.com",
      umamiWebsiteId: "0199f1a2-0000-7000-8000-00000000e2e0",
    })
  })

  it("asks the network, not the browser's HTTP cache", async () => {
    const { fetcher, inits } = serving(`{}`)

    await loadRuntimeConfig(fetcher)

    expect(inits[0]?.cache).toBe("no-store")
  })

  it("drops keys the schema does not name", async () => {
    const { fetcher } = serving(`{"env":"prod","secret":"x"}`)

    expect(await loadRuntimeConfig(fetcher)).toEqual({ env: "prod" })
  })

  it("distinguishes an empty config from the fallback by identity", async () => {
    expect(await loadRuntimeConfig(serving(`{}`).fetcher)).not.toBe(DEFAULT_RUNTIME_CONFIG)
  })

  it("falls back to the defaults for a file of the wrong shape, a bad status or bad JSON", async () => {
    for (const bad of [serving(`{"env":5}`), serving(`{}`, 404), serving(`<html>`)]) {
      const { result, warnings } = await warned(() => loadRuntimeConfig(bad.fetcher))
      expect(result).toBe(DEFAULT_RUNTIME_CONFIG)
      expect(result).toEqual({})
      expect(warnings.length).toBe(1)
    }
  })

  it("keeps the real product's sign-up address of the demo", async () => {
    const demoSignUpUrl = "https://app.example.com/sign-up"
    const config = await loadRuntimeConfig(serving(JSON.stringify({ demoSignUpUrl })).fetcher)
    expect(config).toEqual({ demoSignUpUrl })
  })

  it("turns the demo flag on for true only, and keeps the rest of the file for any value", async () => {
    for (
      const [value, demo] of [[`"true"`, true], [`true`, true], [`"1"`, false], [`"no"`, false]]
    ) {
      const config = await loadRuntimeConfig(serving(`{"env":"prod","demo":${value}}`).fetcher)
      expect(config).toEqual({ env: "prod", demo })
    }
  })

  it("turns guest accounts off for false only, so an unset switch keeps them on", async () => {
    for (
      const [value, guest] of [[`"false"`, false], [`false`, false], [`"FALSE"`, false], [
        `""`,
        true,
      ], [`"true"`, true]]
    ) {
      const config = await loadRuntimeConfig(serving(`{"guest":${value}}`).fetcher)
      expect(config).toEqual({ guest })
    }
  })

  it("reads the sign-up mode as invite only for the text invite, as the API reads SIGN_UP", async () => {
    for (
      const [value, signUp] of [
        [`"invite"`, `invite`],
        [`"INVITE"`, `open`],
        [`" invite"`, `open`],
        [`"open"`, `open`],
        [`""`, `open`],
        [`"junk"`, `open`],
        [`true`, `open`],
      ]
    ) {
      const config = await loadRuntimeConfig(serving(`{"env":"prod","signUp":${value}}`).fetcher)
      expect(config).toEqual({ env: "prod", signUp })
    }
    expect(await loadRuntimeConfig(serving(`{}`).fetcher)).toEqual({})
  })

  it(`keeps the data protection page as written`, async () => {
    expect(await loadRuntimeConfig(serving(`{"securityPage":"/security"}`).fetcher))
      .toEqual({ securityPage: `/security` })
  })

  it("reads the module switches, written as booleans or as the container's text", async () => {
    const asBooleans = await loadRuntimeConfig(serving(`{"realtime":false,"offline":true}`).fetcher)
    const asText = await loadRuntimeConfig(serving(`{"realtime":"false","offline":"true"}`).fetcher)

    expect(asBooleans).toEqual({ realtime: false, offline: true })
    expect(asText).toEqual({ realtime: false, offline: true })
  })

  it("switches a module off for 0 and on for 1, as the container writes them", async () => {
    const { result, warnings } = await warned(() =>
      loadRuntimeConfig(serving(`{"realtime":"1","offline":"0"}`).fetcher)
    )

    expect(result).toEqual({ realtime: true, offline: false })
    expect(warnings).toEqual([])
  })

  it("reads the offline window, keeps every note on 0, and defaults empty or invalid values", async () => {
    for (
      const [value, offlineWindow, warns] of [
        [`"500"`, 500, false],
        [`500`, 500, false],
        [`"100000"`, CHANGES_WINDOW_MAX, false],
        [`"0"`, 0, false],
        [`0`, 0, false],
        [`""`, DEFAULT_OFFLINE_WINDOW, false],
        [`"abc"`, DEFAULT_OFFLINE_WINDOW, true],
        [`"-1"`, DEFAULT_OFFLINE_WINDOW, true],
        [`"1.5"`, DEFAULT_OFFLINE_WINDOW, true],
        [`"01"`, DEFAULT_OFFLINE_WINDOW, true],
        [`"00"`, DEFAULT_OFFLINE_WINDOW, true],
        [`"100001"`, DEFAULT_OFFLINE_WINDOW, true],
      ] as const
    ) {
      const { result, warnings } = await warned(() =>
        loadRuntimeConfig(serving(`{"env":"prod","offlineWindow":${value}}`).fetcher)
      )
      expect(result, value).toEqual({ env: "prod", offlineWindow })
      expect(warnings.length, value).toBe(warns ? 1 : 0)
      if (warns) {
        expect(String(warnings[0][0])).toContain(`0 or 1 to ${CHANGES_WINDOW_MAX}`)
      }
    }
    expect(await loadRuntimeConfig(serving(`{}`).fetcher)).toEqual({})
  })

  it("reads a switch written in capitals", async () => {
    const config = await loadRuntimeConfig(serving(`{"realtime":"FALSE","offline":"True"}`).fetcher)

    expect(config).toEqual({ realtime: false, offline: true })
  })

  it("keeps the error tracker's address when a switch is set to 0", async () => {
    const file = `{"env":"prod","errorReportDsn":"https://k@tracker.example/1","offline":"0"}`

    const config = await loadRuntimeConfig(serving(file).fetcher)

    expect(config.errorReportDsn).toBe("https://k@tracker.example/1")
    expect(config.env).toBe("prod")
    expect(config.offline).toBe(false)
  })

  it("refuses a switch it cannot read aloud, runs the module and keeps the rest of the file", async () => {
    const file = `{"errorReportDsn":"https://k@tracker.example/1","offline":"off","realtime":2}`

    const { result, warnings } = await warned(() => loadRuntimeConfig(serving(file).fetcher))

    expect(result).toEqual({
      errorReportDsn: "https://k@tracker.example/1",
      offline: true,
      realtime: true,
    })
    expect(warnings.map((warning) => String(warning[0])).sort().reverse()).toEqual([
      `Runtime config: "realtime" must be true, false, 1 or 0, so it is ignored and the module runs.`,
      `Runtime config: "offline" must be true, false, 1 or 0, so it is ignored and the module runs.`,
    ])
  })

  it("falls back to the defaults when the network fails", async () => {
    const fetcher = (() => Promise.reject(new TypeError("offline"))) as unknown as typeof fetch

    const { result, warnings } = await warned(() => loadRuntimeConfig(fetcher))
    expect(result).toBe(DEFAULT_RUNTIME_CONFIG)
    expect(result).toEqual({})
    expect(warnings.length).toBe(1)
  })

  it("makes one build report to the tracker its config file names, and to none without one", async () => {
    const sent: string[] = []
    const tracker = ((url: string) => {
      sent.push(url)
      return Promise.resolve(new Response("{}"))
    }) as unknown as typeof fetch
    const files = [
      `{"errorReportDsn":"https://k@one.example/1"}`,
      `{"errorReportDsn":"https://k@two.example/2"}`,
      `{}`,
    ]

    for (const file of files) {
      const config = await loadRuntimeConfig(serving(file).fetcher)
      const target = new EventTarget()
      startErrorReporting(
        { ERROR_REPORT_DSN: config.errorReportDsn, ENV: config.env },
        target,
        () => "https://a.example/",
        tracker,
      )
      target.dispatchEvent(Object.assign(new Event("error"), { error: new Error("boom") }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    }

    expect(sent.length).toBe(2)
    expect(sent[0]).toContain("one.example")
    expect(sent[1]).toContain("two.example")
  })
})
