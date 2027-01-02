import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { readShareResultsSetup, shareReadDue, shareTarget } from "./blog-share-results-job.ts"

const DAY = 86_400_000
const HOUR = 3_600_000
const NOW = new Date(`2026-11-06T10:17:00.000Z`)
const ago = (ms: number) => new Date(NOW.getTime() - ms)

describe(`shareReadDue`, () => {
  it(`reads a copy the job never read, however young`, () => {
    expect(shareReadDue(ago(60_000), null, NOW)).toBe(true)
  })

  it(`reads a copy under 14 days old once a day`, () => {
    expect(shareReadDue(ago(3 * DAY), ago(DAY), NOW)).toBe(true)
    expect(shareReadDue(ago(3 * DAY), ago(12 * HOUR), NOW)).toBe(false)
  })

  it(`reads a copy 14 days old or older once a week`, () => {
    expect(shareReadDue(ago(14 * DAY), ago(2 * DAY), NOW)).toBe(false)
    expect(shareReadDue(ago(30 * DAY), ago(6 * DAY), NOW)).toBe(false)
    expect(shareReadDue(ago(30 * DAY), ago(7 * DAY), NOW)).toBe(true)
  })

  it(`counts a copy due up to an hour early, so an hourly run does not drift a day later`, () => {
    expect(shareReadDue(ago(3 * DAY), ago(DAY - HOUR), NOW)).toBe(true)
    expect(shareReadDue(ago(3 * DAY), ago(DAY - HOUR - 60_000), NOW)).toBe(false)
    expect(shareReadDue(ago(30 * DAY), ago(7 * DAY - HOUR), NOW)).toBe(true)
  })

  it(`never reads a copy 90 days old or older again, even one never read`, () => {
    expect(shareReadDue(ago(90 * DAY - 60_000), ago(8 * DAY), NOW)).toBe(true)
    expect(shareReadDue(ago(90 * DAY), ago(8 * DAY), NOW)).toBe(false)
    expect(shareReadDue(ago(90 * DAY), null, NOW)).toBe(false)
  })
})

describe(`shareTarget`, () => {
  const MASTODON = `@seed@mastodon.social`

  it(`takes a Dev.to article address`, () => {
    expect(shareTarget(`devto`, `https://dev.to/seed/backups-1a2b`, ``)).toEqual({ kind: `devto` })
    expect(shareTarget(`devto`, `https://dev.to/seed`, ``)).toHaveProperty(`error`)
    expect(shareTarget(`devto`, `https://evil.example/seed/post`, ``)).toHaveProperty(`error`)
  })

  it(`takes the post id from each Reddit address form`, () => {
    expect(shareTarget(`reddit`, `https://www.reddit.com/r/selfhosted/comments/1ABC2d/x/`, ``))
      .toEqual({ kind: `reddit`, id: `1abc2d` })
    expect(shareTarget(`reddit`, `https://old.reddit.com/comments/1abc2d`, ``))
      .toEqual({ kind: `reddit`, id: `1abc2d` })
    expect(shareTarget(`reddit`, `https://redd.it/1abc2d`, ``)).toEqual({
      kind: `reddit`,
      id: `1abc2d`,
    })
    expect(shareTarget(`reddit`, `https://www.reddit.com/r/selfhosted/`, ``)).toHaveProperty(
      `error`,
    )
    expect(shareTarget(`reddit`, `https://reddit.example/r/x/comments/1abc2d`, ``))
      .toHaveProperty(`error`)
  })

  it(`takes the item id from a Hacker News address`, () => {
    expect(shareTarget(`hackernews`, `https://news.ycombinator.com/item?id=42`, ``))
      .toEqual({ kind: `hackernews`, id: 42 })
    expect(shareTarget(`hackernews`, `https://news.ycombinator.com/item?id=0`, ``))
      .toHaveProperty(`error`)
    expect(shareTarget(`hackernews`, `https://news.ycombinator.com/user?id=42`, ``))
      .toHaveProperty(`error`)
  })

  it(`reads a Mastodon status only on the channel's own instance`, () => {
    expect(shareTarget(`mastodon`, `https://mastodon.social/@seed/1134`, MASTODON)).toEqual({
      kind: `mastodon`,
      instanceUrl: `https://mastodon.social`,
      statusId: `1134`,
    })
    expect(shareTarget(`mastodon`, `https://internal.example/@seed/1134`, MASTODON))
      .toHaveProperty(`error`)
    expect(shareTarget(`mastodon`, `https://10.0.0.1/@seed/1134`, `@seed@10.0.0.1`))
      .toHaveProperty(`error`)
    expect(shareTarget(`mastodon`, `https://mastodon.social/@seed`, MASTODON)).toHaveProperty(
      `error`,
    )
  })

  it(`turns a Bluesky post page naming the account by did or by handle into its at:// address`, () => {
    expect(shareTarget(`bluesky`, `https://bsky.app/profile/did:plc:abc123/post/3kxyz`, ``))
      .toEqual({ kind: `bluesky`, uri: `at://did:plc:abc123/app.bsky.feed.post/3kxyz` })
    expect(shareTarget(`bluesky`, `https://bsky.app/profile/Seed.bsky.social/post/3kxyz`, ``))
      .toEqual({ kind: `bluesky`, uri: `at://seed.bsky.social/app.bsky.feed.post/3kxyz` })
  })

  it(`refuses a Bluesky link whose account is neither a did nor a domain handle`, () => {
    for (const account of [`seed`, `127.0.0.1`, `seed..bsky.social`, `-seed.bsky.social`]) {
      expect(shareTarget(`bluesky`, `https://bsky.app/profile/${account}/post/3kxyz`, ``))
        .toHaveProperty(`error`)
    }
    expect(shareTarget(`bluesky`, `https://bsky.app/profile/seed.bsky.social/post/3kxyz`, ``))
      .not.toHaveProperty(`error`)
  })

  it(`answers a broken % code in a Bluesky account as not a post, and decodes a whole one`, () => {
    expect(shareTarget(`bluesky`, `https://bsky.app/profile/%zz/post/3kxyz`, ``))
      .toEqual({
        error: `The link is not a Bluesky post (https://bsky.app/profile/name.bsky.social/post/…).`,
      })
    expect(shareTarget(`bluesky`, `https://bsky.app/profile/did%3Aplc%3Aabc123/post/3kxyz`, ``))
      .toEqual({ kind: `bluesky`, uri: `at://did:plc:abc123/app.bsky.feed.post/3kxyz` })
  })

  it(`takes a punycode top-level domain from Bluesky, Mastodon and Hashnode`, () => {
    for (const handle of [`seed.xn--p1ai`, `SEED.XN--P1AI`]) {
      expect(shareTarget(`bluesky`, `https://bsky.app/profile/${handle}/post/3kxyz`, ``))
        .toEqual({ kind: `bluesky`, uri: `at://seed.xn--p1ai/app.bsky.feed.post/3kxyz` })
    }
    expect(shareTarget(`mastodon`, `https://social.xn--p1ai/@you/123`, `@you@social.xn--p1ai`))
      .toEqual({ kind: `mastodon`, instanceUrl: `https://social.xn--p1ai`, statusId: `123` })
    expect(shareTarget(`hashnode`, `https://blog.xn--p1ai/post`, ``))
      .toEqual({ kind: `hashnode`, host: `blog.xn--p1ai`, slug: `post` })
  })

  it(`still refuses a numeric, bare or hyphen-ended top level and a private host`, () => {
    const tooLong = `xn--${`a`.repeat(60)}`
    for (const top of [`123`, `xn--`, `xn--p1ai-`, tooLong]) {
      expect(shareTarget(`bluesky`, `https://bsky.app/profile/seed.${top}/post/3kxyz`, ``))
        .toHaveProperty(`error`)
    }
    for (const host of [`127.0.0.1`, `10.0.0.1`, `localhost`, `intranet`, `[::1]`]) {
      expect(shareTarget(`mastodon`, `https://${host}/@you/123`, `@you@${host}`))
        .toHaveProperty(`error`)
      expect(shareTarget(`hashnode`, `https://${host}/post`, ``)).toHaveProperty(`error`)
    }
  })

  it(`takes a Hashnode post's host and slug`, () => {
    expect(shareTarget(`hashnode`, `https://blog.example.com/backups`, ``))
      .toEqual({ kind: `hashnode`, host: `blog.example.com`, slug: `backups` })
    expect(shareTarget(`hashnode`, `https://blog.example.com/a/b`, ``)).toHaveProperty(`error`)
    for (const host of [`localhost`, `127.0.0.1`, `[::1]`, `intranet`]) {
      expect(shareTarget(`hashnode`, `https://${host}/post`, ``)).toHaveProperty(`error`)
    }
  })

  it(`takes the video id from each YouTube address form and refuses anything else`, () => {
    for (
      const url of [
        `https://youtube.com/watch?v=dQw4w9WgXcQ`,
        `https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10`,
        `https://m.youtube.com/watch?v=dQw4w9WgXcQ`,
        `https://youtube.com/shorts/dQw4w9WgXcQ`,
        `https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share`,
        `https://m.youtube.com/shorts/dQw4w9WgXcQ`,
        `https://youtu.be/dQw4w9WgXcQ?si=abc`,
      ]
    ) {
      expect(shareTarget(`youtube`, url, ``), url).toEqual({
        kind: `youtube`,
        videoId: `dQw4w9WgXcQ`,
      })
    }
    for (
      const url of [
        `https://www.youtube.com/@seed`,
        `https://www.youtube.com/channel/UC1234567890123456789012`,
        `https://www.youtube.com/playlist?list=PL123`,
        `https://www.youtube.com/watch`,
        `https://www.youtube.com/shorts/dQw4w9WgXcQ/extra`,
        `https://youtu.be/`,
        `https://youtu.be/a/b`,
        `https://evil.example/watch?v=dQw4w9WgXcQ`,
        `https://www.youtube.com/watch?v=bad!id`,
        `https://www.youtube.com/watch?v=${`a`.repeat(65)}`,
        `http://www.youtube.com/watch?v=dQw4w9WgXcQ`,
        `https://www.youtube.com:8443/watch?v=dQw4w9WgXcQ`,
        `https://user:pw@youtu.be/dQw4w9WgXcQ`,
      ]
    ) {
      expect(shareTarget(`youtube`, url, ``), url).toHaveProperty(`error`)
    }
  })

  it(`refuses a link that is not plain https on the default port, and kinds it cannot read`, () => {
    expect(shareTarget(`hackernews`, `http://news.ycombinator.com/item?id=42`, ``))
      .toHaveProperty(`error`)
    expect(shareTarget(`hackernews`, `https://news.ycombinator.com:8443/item?id=42`, ``))
      .toHaveProperty(`error`)
    expect(shareTarget(`reddit`, `https://user:pw@redd.it/1abc2d`, ``)).toHaveProperty(`error`)
    expect(shareTarget(`reddit`, `not a link`, ``)).toHaveProperty(`error`)
    expect(shareTarget(`linkedin`, `https://www.linkedin.com/posts/x`, ``)).toHaveProperty(`error`)
  })
})

describe(`readShareResultsSetup`, () => {
  const env = (values: Record<string, string>) => ({ get: (name: string) => values[name] })

  it(`reads Hacker News, Mastodon, Bluesky and Hashnode with no key`, () => {
    const setup = readShareResultsSetup(env({}), `prod`)
    expect(Object.keys(setup.readers).sort()).toEqual([
      `bluesky`,
      `hackernews`,
      `hashnode`,
      `mastodon`,
    ])
    expect(setup.missing).toEqual({
      devto: `DEVTO_API_KEY is unset`,
      reddit: `MPA_DOMAIN is unset`,
      youtube: `YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN are unset`,
    })
  })

  it(`adds Reddit with the website's domain, and Dev.to with its key as well`, () => {
    const site = readShareResultsSetup(env({ MPA_DOMAIN: `www.example.com` }), `prod`)
    expect(site.readers.reddit).toBeDefined()
    expect(site.missing).toEqual({
      devto: `DEVTO_API_KEY is unset`,
      youtube: `YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN are unset`,
    })
    const keyOnly = readShareResultsSetup(env({ DEVTO_API_KEY: `<REDACTED:API_KEY>` }), `prod`)
    expect(keyOnly.readers.devto).toBeUndefined()
    expect(keyOnly.missing.devto).toBe(`MPA_DOMAIN is unset`)
    const both = readShareResultsSetup(
      env({ MPA_DOMAIN: `www.example.com`, DEVTO_API_KEY: `<REDACTED:API_KEY>` }),
      `prod`,
    )
    expect(both.readers.devto).toBeDefined()
    expect(both.missing).toEqual({
      youtube: `YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN are unset`,
    })
    expect(both.siteUrl).toBe(`https://www.example.com`)
  })

  it(`adds YouTube only when all three YouTube settings are set, naming only missing keys`, () => {
    const secret = `secret-value-never-shown`
    const partial = readShareResultsSetup(
      env({ YOUTUBE_CLIENT_ID: `id-value`, YOUTUBE_CLIENT_SECRET: secret }),
      `prod`,
    )
    expect(partial.readers.youtube).toBeUndefined()
    expect(partial.missing.youtube).toBe(`YOUTUBE_REFRESH_TOKEN is unset`)
    expect(partial.missing.youtube).not.toContain(secret)

    const twoMissing = readShareResultsSetup(
      env({ YOUTUBE_CLIENT_ID: `id-value` }),
      `prod`,
    )
    expect(twoMissing.readers.youtube).toBeUndefined()
    expect(twoMissing.missing.youtube).toBe(
      `YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN are unset`,
    )

    const all = readShareResultsSetup(
      env({
        YOUTUBE_CLIENT_ID: `id-value`,
        YOUTUBE_CLIENT_SECRET: secret,
        YOUTUBE_REFRESH_TOKEN: `refresh-value`,
      }),
      `prod`,
    )
    expect(all.readers.youtube).toBeDefined()
    expect(all.missing.youtube).toBeUndefined()
  })

  it(`never lets the Mastodon reader reach a private address`, async () => {
    const realFetch = globalThis.fetch
    const seen: string[] = []
    globalThis.fetch = (input: RequestInfo | URL) => {
      seen.push(input instanceof Request ? input.url : String(input))
      return Promise.resolve(Response.json({}))
    }
    try {
      const { readers } = readShareResultsSetup(env({}), `prod`)
      const read = await readers.mastodon!({
        kind: `mastodon`,
        instanceUrl: `https://127.0.0.1`,
        statusId: `1`,
      })
      expect(read.success).toBe(false)
      expect(seen).toEqual([])
    } finally {
      globalThis.fetch = realFetch
    }
  })
})

describe(`YouTube share results reader`, () => {
  const CLIENT_ID = `yt-client-id`
  const CLIENT_SECRET = `yt-client-secret-999`
  const REFRESH_TOKEN = `yt-refresh-token-888`
  const ACCESS_1 = `yt-access-token-111`
  const ACCESS_2 = `yt-access-token-222`
  const YT_ENV = {
    get: (name: string) =>
      ({
        YOUTUBE_CLIENT_ID: CLIENT_ID,
        YOUTUBE_CLIENT_SECRET: CLIENT_SECRET,
        YOUTUBE_REFRESH_TOKEN: REFRESH_TOKEN,
      })[name],
  }

  const tokenOk = (token: string, expiresIn = 3600) =>
    Response.json({ access_token: token, expires_in: expiresIn, token_type: `Bearer` })

  const totalsOk = (views = 123, minutes = 456, duration = 225, subs = 7) =>
    Response.json({
      columnHeaders: [
        { name: `views` },
        { name: `estimatedMinutesWatched` },
        { name: `averageViewDuration` },
        { name: `subscribersGained` },
      ],
      rows: [[views, minutes, duration, subs]],
    })

  const sourcesOk = (rows: [string, number][] = [[`YT_SEARCH`, 80], [`SUBSCRIBER`, 43]]) =>
    Response.json({
      columnHeaders: [
        { name: `insightTrafficSourceType` },
        { name: `views` },
      ],
      rows,
    })

  async function withFetch(
    handler: (url: URL, init?: RequestInit) => Response | Promise<Response>,
    body: () => Promise<void>,
  ): Promise<void> {
    const realFetch = globalThis.fetch
    globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      return Promise.resolve(handler(url, init))
    }
    try {
      await body()
    } finally {
      globalThis.fetch = realFetch
    }
  }

  it(`reads analytics with startDate one day before sharedAt and caches the access token until 60s before expiry`, async () => {
    const calls: { url: URL; auth: string | null }[] = []
    let tokenCalls = 0
    const realNow = Date.now
    let clock = Date.parse(`2026-11-06T10:17:00.000Z`)
    Date.now = () => clock
    try {
      await withFetch((url, init) => {
        const headers = new Headers(init?.headers)
        calls.push({ url, auth: headers.get(`authorization`) })
        if (url.hostname === `oauth2.googleapis.com`) {
          tokenCalls++
          return tokenOk(tokenCalls === 1 ? ACCESS_1 : ACCESS_2, 3600)
        }
        if (url.searchParams.get(`dimensions`) === `insightTrafficSourceType`) {
          return sourcesOk()
        }
        return totalsOk()
      }, async () => {
        const reader = readShareResultsSetup(YT_ENV, `prod`).readers.youtube!
        const first = await reader({
          videoId: `dQw4w9WgXcQ`,
          sharedAt: new Date(`2026-11-05T23:30:00.000Z`),
          now: new Date(clock),
        })
        expect(first).toEqual({
          success: true,
          output: {
            views: 123,
            reactions: null,
            comments: null,
            score: null,
            minutesWatched: 456,
            averageViewDurationSeconds: 225,
            subscribersGained: 7,
            trafficSources: [
              { source: `YT_SEARCH`, views: 80 },
              { source: `SUBSCRIBER`, views: 43 },
            ],
          },
          error: ``,
        })
        expect(calls[1].url.searchParams.get(`startDate`)).toBe(`2026-11-04`)
        expect(calls[1].url.searchParams.get(`endDate`)).toBe(`2026-11-06`)
        expect(tokenCalls).toBe(1)

        // Still outside the 60s refresh window: reuses ACCESS_1.
        clock += 3539_000
        await reader({
          videoId: `dQw4w9WgXcQ`,
          sharedAt: new Date(`2026-11-08T10:00:00.000Z`),
          now: new Date(clock),
        })
        expect(tokenCalls).toBe(1)
        const futureCall = calls.at(-2)!
        expect(futureCall.url.searchParams.get(`startDate`)).toBe(
          futureCall.url.searchParams.get(`endDate`),
        )

        // Inside the 60s refresh window: refreshes to ACCESS_2.
        clock += 2_000
        await reader({
          videoId: `dQw4w9WgXcQ`,
          sharedAt: new Date(`2026-11-05T23:30:00.000Z`),
          now: new Date(clock),
        })
        expect(tokenCalls).toBe(2)
        expect(calls.at(-1)?.auth).toBe(`Bearer ${ACCESS_2}`)
      })
    } finally {
      Date.now = realNow
    }
  })

  it(`refreshes once and retries once after a 401 from YouTube Analytics`, async () => {
    let tokenCalls = 0
    let analyticsCalls = 0
    await withFetch((url, init) => {
      if (url.hostname === `oauth2.googleapis.com`) {
        tokenCalls++
        return tokenOk(tokenCalls === 1 ? ACCESS_1 : ACCESS_2)
      }
      if (url.searchParams.get(`dimensions`) === `insightTrafficSourceType`) return sourcesOk()
      analyticsCalls++
      const auth = new Headers(init?.headers).get(`authorization`)
      if (analyticsCalls === 1 && auth === `Bearer ${ACCESS_1}`) {
        return new Response(`unauthorized`, { status: 401 })
      }
      return totalsOk(50, 100, 120, 2)
    }, async () => {
      const reader = readShareResultsSetup(YT_ENV, `prod`).readers.youtube!
      const result = await reader({
        videoId: `dQw4w9WgXcQ`,
        sharedAt: new Date(`2026-11-05T10:00:00.000Z`),
        now: NOW,
      })
      expect(result.success).toBe(true)
      expect(result.output?.views).toBe(50)
      expect(tokenCalls).toBe(2)
      expect(analyticsCalls).toBe(2)
    })
  })

  it(`returns sign-in-expired on invalid_grant refresh, on refresh invalid_grant after 401, and on retry 401`, async () => {
    const cases = [
      {
        name: `initial invalid_grant`,
        handler: (url: URL) =>
          url.hostname === `oauth2.googleapis.com`
            ? Response.json({ error: `invalid_grant` }, { status: 400 })
            : totalsOk(),
      },
      {
        name: `invalid_grant on refresh after 401`,
        handler: (() => {
          let tokens = 0
          return (url: URL) => {
            if (url.hostname === `oauth2.googleapis.com`) {
              tokens++
              return tokens === 1
                ? tokenOk(ACCESS_1)
                : Response.json({ error: `invalid_grant` }, { status: 400 })
            }
            return new Response(`unauthorized`, { status: 401 })
          }
        })(),
      },
      {
        name: `401 on retry after refresh`,
        handler: (url: URL) =>
          url.hostname === `oauth2.googleapis.com`
            ? tokenOk(ACCESS_2)
            : new Response(`unauthorized`, { status: 401 }),
      },
    ]
    for (const testCase of cases) {
      await withFetch(testCase.handler, async () => {
        const reader = readShareResultsSetup(YT_ENV, `prod`).readers.youtube!
        const result = await reader({
          videoId: `dQw4w9WgXcQ`,
          sharedAt: new Date(`2026-11-05T10:00:00.000Z`),
          now: NOW,
        })
        expect(result, testCase.name).toEqual({
          success: false,
          output: null,
          error: `sign-in-expired`,
        })
      })
    }
  })

  it(`scrubs client secret, refresh token and access token from error text`, async () => {
    await withFetch((url) => {
      if (url.hostname === `oauth2.googleapis.com`) {
        return Response.json(
          { error: `bad`, error_description: `${CLIENT_SECRET} ${REFRESH_TOKEN}` },
          { status: 400 },
        )
      }
      return totalsOk()
    }, async () => {
      const reader = readShareResultsSetup(YT_ENV, `prod`).readers.youtube!
      const result = await reader({
        videoId: `dQw4w9WgXcQ`,
        sharedAt: new Date(`2026-11-05T10:00:00.000Z`),
        now: NOW,
      })
      expect(result.success).toBe(false)
      expect(result.error).not.toContain(CLIENT_SECRET)
      expect(result.error).not.toContain(REFRESH_TOKEN)
    })

    await withFetch((url) => {
      if (url.hostname === `oauth2.googleapis.com`) return tokenOk(ACCESS_1)
      return Response.json(
        { error: { message: `leaked ${CLIENT_SECRET} ${REFRESH_TOKEN} ${ACCESS_1}` } },
        { status: 403 },
      )
    }, async () => {
      const reader = readShareResultsSetup(YT_ENV, `prod`).readers.youtube!
      const result = await reader({
        videoId: `dQw4w9WgXcQ`,
        sharedAt: new Date(`2026-11-05T10:00:00.000Z`),
        now: NOW,
      })
      expect(result.success).toBe(false)
      expect(result.error).not.toContain(CLIENT_SECRET)
      expect(result.error).not.toContain(REFRESH_TOKEN)
      expect(result.error).not.toContain(ACCESS_1)
    })

    let tokenCalls = 0
    await withFetch((url) => {
      if (url.hostname === `oauth2.googleapis.com`) {
        tokenCalls++
        if (tokenCalls === 1) return tokenOk(ACCESS_1)
        return Response.json(
          { error: `bad`, error_description: `${CLIENT_SECRET} ${REFRESH_TOKEN} ${ACCESS_1}` },
          { status: 400 },
        )
      }
      return new Response(`unauthorized`, { status: 401 })
    }, async () => {
      const reader = readShareResultsSetup(YT_ENV, `prod`).readers.youtube!
      const result = await reader({
        videoId: `dQw4w9WgXcQ`,
        sharedAt: new Date(`2026-11-05T10:00:00.000Z`),
        now: NOW,
      })
      expect(result.success).toBe(false)
      expect(result.error).not.toContain(CLIENT_SECRET)
      expect(result.error).not.toContain(REFRESH_TOKEN)
      expect(result.error).not.toContain(ACCESS_1)
    })
  })
})
