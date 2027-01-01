import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  type AutoPostChannel,
  BLOG_COPY_DELAY_MAX_DAYS,
  BLOG_FULL_COPY_KINDS,
  blogAutoPostTargets,
  blogChannelHref,
  blogShareState,
  blogSharingCounts,
  BlogSharingError,
  blogSharingToDo,
  blogSubmitUrl,
  channelPostCount,
  channelPostsAutomatically,
  linkedinSignInState,
  missingAutoPostKeys,
  parseBlogChannelFields,
  parseBlogShareFields,
  type SharingChannel,
  type SharingPost,
  withUtmSource,
} from "./sharing.ts"

const CHANNEL: SharingChannel = {
  id: `channel-1`,
  languages: [`en`, `ru`],
  startsAt: null,
  archivedAt: null,
}
const POST: SharingPost = {
  id: `post-1`,
  language: `en`,
  translationOf: null,
  status: `published`,
  publishedAt: `2026-11-01T10:00:00.000Z`,
}
const TRANSLATION: SharingPost = { ...POST, id: `post-2`, language: `ru`, translationOf: `post-1` }

describe(`the gap rule`, () => {
  it(`lists a live post with no row as to do, old posts included when the channel has no start`, () => {
    const old = { ...POST, publishedAt: `2020-01-01T00:00:00.000Z` }
    expect(blogShareState(CHANNEL, old, null, null)).toBe(`todo`)
  })

  it(`counts a todo row as to do, and suggested, posted and skipped rows as handled`, () => {
    const toDo = (status: `todo` | `suggested` | `posted` | `skipped`) =>
      blogSharingToDo(POST, [CHANNEL], () => ({ status }))
    expect([toDo(`todo`), toDo(`suggested`), toDo(`posted`), toDo(`skipped`)]).toEqual([1, 0, 0, 0])
  })

  it(`never lists a post on an archived channel`, () => {
    const archived = { ...CHANNEL, archivedAt: `2026-11-02T00:00:00.000Z` }
    expect(blogShareState(archived, POST, null, null)).toBe(null)
    expect(blogSharingToDo(POST, [archived], () => undefined)).toBe(0)
  })

  it(`leaves out posts that went live before the channel's start, and keeps the one at its start`, () => {
    const from = { ...CHANNEL, startsAt: `2026-11-01T10:00:00.000Z` }
    expect(blogShareState(from, POST, null, null)).toBe(`todo`)
    const before = { ...POST, publishedAt: `2026-11-01T09:59:59.999Z` }
    expect(blogShareState(from, before, null, null)).toBe(null)
  })

  it(`leaves out drafts, scheduled posts and languages the channel does not take`, () => {
    expect(blogShareState(CHANNEL, { ...POST, status: `draft`, publishedAt: null }, null, null))
      .toBe(null)
    expect(blogShareState(CHANNEL, { ...POST, status: `scheduled` }, null, null)).toBe(null)
    expect(blogShareState(CHANNEL, { ...POST, language: `de` }, null, null)).toBe(null)
  })

  it(`covers a translation with no row of its own when the original was posted or suggested`, () => {
    expect(blogShareState(CHANNEL, TRANSLATION, null, { status: `posted` })).toBe(`covered`)
    expect(blogShareState(CHANNEL, TRANSLATION, null, { status: `suggested` })).toBe(`covered`)
    expect(
      blogSharingToDo(
        TRANSLATION,
        [CHANNEL],
        (post) => post === `post-1` ? { status: `posted` } : undefined,
      ),
    ).toBe(0)
  })

  it(`keeps a translation to do when the original was skipped, or when it has a todo row of its own`, () => {
    expect(blogShareState(CHANNEL, TRANSLATION, null, { status: `skipped` })).toBe(`todo`)
    expect(blogShareState(CHANNEL, TRANSLATION, { status: `todo` }, { status: `posted` }))
      .toBe(`todo`)
  })
})

describe(`channelPostCount`, () => {
  it(`counts the live posts a channel's languages and start would list`, () => {
    const posts = [
      { language: `en` as const, publishedAt: `2026-10-01T00:00:00.000Z` },
      { language: `en` as const, publishedAt: `2026-11-05T00:00:00.000Z` },
      { language: `de` as const, publishedAt: `2026-11-05T00:00:00.000Z` },
    ]
    expect(channelPostCount(posts, [`en`], null)).toBe(2)
    expect(channelPostCount(posts, [`en`, `de`], `2026-11-01T00:00:00.000Z`)).toBe(2)
  })
})

describe(`links`, () => {
  it(`tags a link with utm_source, and leaves it clean without one`, () => {
    const url = `https://seedsaas.com/blog/hello`
    expect(withUtmSource(url, `r-selfhosted`)).toBe(`${url}?utm_source=r-selfhosted`)
    expect(withUtmSource(url, null)).toBe(url)
  })

  it(`fills Reddit's and Hacker News' submit forms with the title and the link`, () => {
    const link = `https://seedsaas.com/blog/hello?utm_source=hn`
    expect(blogSubmitUrl({ kind: `hackernews`, address: `news.ycombinator.com` }, `Hi & bye`, link))
      .toBe(
        `https://news.ycombinator.com/submitlink?u=${encodeURIComponent(link)}&t=Hi+%26+bye`,
      )
    expect(blogSubmitUrl({ kind: `reddit`, address: `r/selfhosted` }, `Hi`, link)).toBe(
      `https://www.reddit.com/r/selfhosted/submit?url=${encodeURIComponent(link)}&title=Hi`,
    )
    expect(blogSubmitUrl({ kind: `telegram`, address: `https://t.me/x` }, `Hi`, link)).toBe(null)
  })

  it(`opens a channel's own page from its address`, () => {
    expect(blogChannelHref({ kind: `reddit`, address: `r/selfhosted` }))
      .toBe(`https://www.reddit.com/r/selfhosted/`)
    expect(blogChannelHref({ kind: `mastodon`, address: `@you@mastodon.social` }))
      .toBe(`https://mastodon.social/@you`)
    expect(blogChannelHref({ kind: `bluesky`, address: `you.bsky.social` }))
      .toBe(`https://bsky.app/profile/you.bsky.social`)
    expect(blogChannelHref({ kind: `other`, address: `javascript:alert(1)` })).toBe(null)
  })
})

describe(`parseBlogChannelFields`, () => {
  const FIELDS = {
    name: ` r/selfhosted `,
    kind: `reddit`,
    address: `r/selfhosted`,
    utmSource: `r-selfhosted`,
    addUtm: true,
    languages: [`en` as const],
    startsAt: null,
  }

  const failure = (input: Partial<typeof FIELDS>) => {
    try {
      parseBlogChannelFields({ ...FIELDS, ...input })
    } catch (error) {
      if (error instanceof BlogSharingError) {
        return [error.field, error.fields?.[error.field!]?.code]
      }
    }
    return null
  }

  it(`keeps a copy delay only for full articles and clears it on a change to links`, () => {
    expect([...BLOG_FULL_COPY_KINDS]).toEqual([`devto`, `hashnode`])
    expect(BLOG_COPY_DELAY_MAX_DAYS).toBe(365)
    const fields = { ...FIELDS, address: `https://example.com` }
    for (const kind of BLOG_FULL_COPY_KINDS) {
      expect(parseBlogChannelFields({ ...fields, kind, copyDelayDays: 3 }))
        .toMatchObject({ copyDelayDays: 3 })
      expect(parseBlogChannelFields({ ...fields, kind, copyDelayDays: BLOG_COPY_DELAY_MAX_DAYS }))
        .toMatchObject({ copyDelayDays: BLOG_COPY_DELAY_MAX_DAYS })
      expect(parseBlogChannelFields({ ...fields, kind }).copyDelayDays).toBeUndefined()
    }
    expect(parseBlogChannelFields(FIELDS)).toMatchObject({ copyDelayDays: 0 })
    expect(() => parseBlogChannelFields({ ...fields, kind: `telegram`, copyDelayDays: 3 }))
      .toThrow(BlogSharingError)
  })

  it(`trims the fields and fills Hacker News' address in`, () => {
    expect(parseBlogChannelFields(FIELDS).name).toBe(`r/selfhosted`)
    expect(parseBlogChannelFields({ ...FIELDS, kind: `hackernews`, address: `` }).address)
      .toBe(`news.ycombinator.com`)
  })

  it(`takes a YouTube channel only at an https address`, () => {
    const address = `https://www.youtube.com/@seed`
    expect(parseBlogChannelFields({ ...FIELDS, kind: `youtube`, address }))
      .toMatchObject({ kind: `youtube`, address, autoPost: false })
    expect(failure({ kind: `youtube`, address: `http://www.youtube.com/@seed` }))
      .toEqual([`address`, `channelHttps`])
  })

  it(`names the field and the reason of each refusal`, () => {
    expect(failure({ name: ` ` })).toEqual([`name`, `channelName`])
    expect(failure({ address: `` })).toEqual([`address`, `channelAddress`])
    expect(failure({ kind: `telegram`, address: `http://t.me/x` })).toEqual([
      `address`,
      `channelHttps`,
    ])
    expect(failure({ utmSource: `` })).toEqual([`utmSource`, `channelSource`])
    expect(failure({ utmSource: `R_Self` })).toEqual([`utmSource`, `slug`])
    expect(failure({ languages: [] })).toEqual([`languages`, `channelLanguages`])
  })
})

describe(`parseBlogShareFields`, () => {
  it(`refuses a link that is not https and keeps a reason only on a skip`, () => {
    expect(() => parseBlogShareFields({ status: `posted`, url: `http://x.com/1` }))
      .toThrow(BlogSharingError)
    expect(parseBlogShareFields({ status: `posted`, url: ` https://x.com/1 `, skipReason: `x` }))
      .toEqual({ url: `https://x.com/1`, skipReason: null })
    expect(parseBlogShareFields({ status: `skipped`, skipReason: ` Not a fit ` }))
      .toEqual({ url: null, skipReason: `Not a fit` })
  })
})

describe(`blogSharingCounts`, () => {
  it(`counts every row shown, an archived channel's posted row among the done`, () => {
    const row = (
      state: `todo` | `suggested` | `posted` | `skipped` | `covered`,
      archived = false,
    ) => ({
      channel: { archivedAt: archived ? `2026-11-02T00:00:00.000Z` : null },
      state,
    })
    const rows = [
      row(`posted`),
      row(`covered`),
      row(`todo`),
      row(`todo`),
      row(`suggested`),
      row(`skipped`),
      row(`posted`, true),
    ]
    expect(blogSharingCounts(rows)).toEqual({ total: 7, done: 3, toDo: 2, suggested: 1 })
  })
})

describe(`the automatic posts`, () => {
  const auto = (id: string, kind: AutoPostChannel[`kind`], fields: Partial<AutoPostChannel> = {}) =>
    ({ ...CHANNEL, id, kind, autoPost: true, ...fields }) satisfies AutoPostChannel
  const TELEGRAM = auto(`telegram`, `telegram`)
  const DEVTO = auto(`devto`, `devto`)
  const none = () => undefined

  it(`posts a live post to each automatic channel that has it to do`, () => {
    const channels = [
      TELEGRAM,
      DEVTO,
      auto(`reddit`, `reddit`),
      auto(`off`, `mastodon`, {
        autoPost: false,
      }),
    ]
    expect(blogAutoPostTargets(POST, channels, none).map((c) => c.id)).toEqual([
      `telegram`,
      `devto`,
    ])
  })

  it(`posts nothing where the row is posted, suggested or skipped`, () => {
    for (const status of [`posted`, `suggested`, `skipped`] as const) {
      expect(blogAutoPostTargets(POST, [TELEGRAM], () => ({ status }))).toEqual([])
    }
    expect(blogAutoPostTargets(POST, [TELEGRAM], () => ({ status: `todo` }))).toEqual([TELEGRAM])
  })

  it(`posts nothing for a draft, an archived channel or a language the channel does not list`, () => {
    expect(blogAutoPostTargets({ ...POST, status: `draft`, publishedAt: null }, [TELEGRAM], none))
      .toEqual([])
    expect(
      blogAutoPostTargets(POST, [auto(`a`, `telegram`, { archivedAt: POST.publishedAt })], none),
    )
      .toEqual([])
    expect(blogAutoPostTargets(POST, [auto(`de`, `telegram`, { languages: [`de`] })], none))
      .toEqual([])
  })

  it(`never posts a translation where its original was posted or suggested`, () => {
    const original = (status: `posted` | `suggested` | `skipped`) => (postId: string) =>
      postId === POST.id ? { status } : undefined
    expect(blogAutoPostTargets(TRANSLATION, [TELEGRAM], original(`posted`))).toEqual([])
    expect(blogAutoPostTargets(TRANSLATION, [TELEGRAM], original(`suggested`))).toEqual([])
    expect(blogAutoPostTargets(TRANSLATION, [TELEGRAM], original(`skipped`))).toEqual([TELEGRAM])
  })

  it(`never posts a translation to Dev.to`, () => {
    expect(blogAutoPostTargets(TRANSLATION, [DEVTO, TELEGRAM], none)).toEqual([TELEGRAM])
    expect(channelPostsAutomatically(DEVTO, true)).toBe(false)
    expect(channelPostsAutomatically(DEVTO, false)).toBe(true)
  })
})

describe(`missingAutoPostKeys`, () => {
  const ALL_SET: Record<string, string> = {
    DEVTO_API_KEY: `devto-key`,
    TELEGRAM_BOT_TOKEN: `telegram-token`,
    MASTODON_ACCESS_TOKEN: `mastodon-token`,
    MASTODON_INSTANCE_URL: `https://mastodon.example`,
    BLUESKY_IDENTIFIER: `seed.example`,
    BLUESKY_APP_PASSWORD: `bluesky-password`,
    HASHNODE_TOKEN: `hashnode-token`,
    HASHNODE_PUBLICATION_ID: `publication`,
    LINKEDIN_ACCESS_TOKEN: `linkedin-token`,
    LINKEDIN_MEMBER_ID: `member`,
    MPA_DOMAIN: `https://example.com`,
  }
  const envOf = (values: Record<string, string>) => ({ get: (name: string) => values[name] })

  it(`names only the instance URL for Mastodon when the token is set`, () => {
    const { MASTODON_INSTANCE_URL: _, ...env } = ALL_SET
    expect(missingAutoPostKeys(envOf(env)).mastodon).toEqual([`MASTODON_INSTANCE_URL`])
  })

  it(`names MPA_DOMAIN for every automatic kind when only it is unset`, () => {
    const { MPA_DOMAIN: _, ...env } = ALL_SET
    const missing = missingAutoPostKeys(envOf(env))
    expect(missing.mastodon).toEqual([`MPA_DOMAIN`])
    expect(missing.devto).toEqual([`MPA_DOMAIN`])
  })

  it(`counts a whitespace-only value as unset`, () => {
    const missing = missingAutoPostKeys(envOf({ ...ALL_SET, LINKEDIN_MEMBER_ID: `  ` }))
    expect(missing.linkedin).toEqual([`LINKEDIN_MEMBER_ID`])
  })

  it(`lists nothing for a kind whose keys are all set, and no manual kind`, () => {
    expect(missingAutoPostKeys(envOf(ALL_SET))).toEqual({
      devto: [],
      telegram: [],
      mastodon: [],
      bluesky: [],
      hashnode: [],
      linkedin: [],
    })
  })

  it(`lists each kind's keys, then MPA_DOMAIN, in an empty env`, () => {
    const missing = missingAutoPostKeys(envOf({}))
    expect(missing.bluesky).toEqual([`BLUESKY_IDENTIFIER`, `BLUESKY_APP_PASSWORD`, `MPA_DOMAIN`])
    expect(missing.reddit).toBeUndefined()
  })
})

describe(`linkedinSignInState`, () => {
  const EXPIRES = `2027-01-15T00:00:00.000Z`
  const daysBefore = (days: number) => Date.parse(EXPIRES) - days * 86_400_000

  it(`is none without an expiry date`, () => {
    expect(linkedinSignInState(null, daysBefore(1))).toEqual({ state: `none` })
  })

  it(`warns from 14 days before the expiry, and not at 15`, () => {
    expect(linkedinSignInState(EXPIRES, daysBefore(15)).state).toBe(`ok`)
    expect(linkedinSignInState(EXPIRES, daysBefore(14))).toEqual({
      state: `soon`,
      expiresAt: EXPIRES,
      daysLeft: 14,
    })
    expect(linkedinSignInState(EXPIRES, daysBefore(0.5))).toMatchObject({ daysLeft: 1 })
  })

  it(`is expired from the expiry on`, () => {
    expect(linkedinSignInState(EXPIRES, daysBefore(0)).state).toBe(`expired`)
    expect(linkedinSignInState(EXPIRES, daysBefore(-3)).state).toBe(`expired`)
  })
})
