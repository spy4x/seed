import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { configureAnalytics, track } from "./analytics.ts"

const ID = "0199f1a2-0000-7000-8000-00000000e2e0"

// Deno has no page: this one is on an invitation link, whose token must never be sent.
Object.defineProperty(globalThis, "location", {
  value: new URL("https://app.example.com/invite/not-a-real-token"),
  configurable: true,
})

interface Sent {
  url: string
  body: { type: string; payload: Record<string, unknown> }
}

/** A fetch that records each request and answers 200. */
function recording(): { fetcher: typeof fetch; calls: Sent[] } {
  const calls: Sent[] = []
  const fetcher = ((url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) })
    return Promise.resolve(new Response("{}", { status: 200 }))
  }) as unknown as typeof fetch
  return { fetcher, calls }
}

/** Lets the fire-and-forget request run to its end. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("product events", () => {
  it("posts the event to the configured Umami under the website id", async () => {
    const { fetcher, calls } = recording()
    configureAnalytics({ origin: "https://stats.example.com", websiteId: ID }, fetcher)

    track("signed-up")
    await settle()

    expect(calls.length).toBe(1)
    expect(calls[0].url).toBe("https://stats.example.com/api/send")
    expect(calls[0].body.type).toBe("event")
    expect(calls[0].body.payload.website).toBe(ID)
    expect(calls[0].body.payload.name).toBe("signed-up")
  })

  it("posts to the origin only when the configured address has a path", async () => {
    const { fetcher, calls } = recording()
    configureAnalytics({ origin: "https://stats.example.com/umami/", websiteId: ID }, fetcher)

    track("signed-up")
    await settle()

    expect(calls.map((call) => call.url)).toEqual(["https://stats.example.com/api/send"])
  })

  it("makes no request when the configured address cannot be parsed", async () => {
    const { fetcher, calls } = recording()
    configureAnalytics({ origin: "not an address", websiteId: ID }, fetcher)

    track("signed-up")
    await settle()

    expect(calls).toEqual([])
  })

  describe("Do Not Track", () => {
    const set = (value: string | undefined) =>
      Object.defineProperty(navigator, "doNotTrack", { value, configurable: true })
    const restore = () => Reflect.deleteProperty(navigator, "doNotTrack")

    it("sends nothing when the browser sends Do Not Track", async () => {
      const { fetcher, calls } = recording()
      configureAnalytics({ origin: "https://stats.example.com", websiteId: ID }, fetcher)
      set("1")
      try {
        track("signed-up")
        await settle()
      } finally {
        restore()
      }

      expect(calls).toEqual([])
    })

    it("sends when Do Not Track is off or not set", async () => {
      const { fetcher, calls } = recording()
      configureAnalytics({ origin: "https://stats.example.com", websiteId: ID }, fetcher)
      for (const value of ["0", undefined]) {
        set(value)
        try {
          track("signed-up")
          await settle()
        } finally {
          restore()
        }
      }

      expect(calls.length).toBe(2)
    })
  })

  it("sends the address `/` and no data, title, referrer or screen", async () => {
    const { fetcher, calls } = recording()
    configureAnalytics({ origin: "https://stats.example.com", websiteId: ID }, fetcher)

    track("first-note")
    await settle()

    const payload = calls[0].body.payload
    expect(payload.url).toBe("/")
    expect(payload.hostname).toBe("app.example.com")
    expect(payload.language).toBe(navigator.language)
    expect(payload.data).toBeUndefined()
    expect(payload.title).toBeUndefined()
    expect(payload.referrer).toBeUndefined()
    expect(payload.screen).toBeUndefined()
  })

  for (
    const [label, config] of [
      ["no website id", { origin: "https://stats.example.com" }],
      ["a blank website id", { origin: "https://stats.example.com", websiteId: "" }],
      ["no origin", { websiteId: ID }],
      ["a blank origin", { origin: "", websiteId: ID }],
      ["no configuration", {}],
    ] as const
  ) {
    it(`makes no request with ${label}`, async () => {
      const { fetcher, calls } = recording()
      configureAnalytics(config, fetcher)

      track("upgraded")
      await settle()

      expect(calls).toEqual([])
    })
  }

  it("reads nothing from the page while it is off", () => {
    const page = Object.getOwnPropertyDescriptor(globalThis, "location")!
    Object.defineProperty(globalThis, "location", {
      get: () => {
        throw new Error("the page was read")
      },
      configurable: true,
    })
    try {
      configureAnalytics({ origin: "https://stats.example.com", websiteId: "" })
      expect(track("signed-up")).toBeUndefined()
    } finally {
      Object.defineProperty(globalThis, "location", page)
    }
  })

  it("ignores a request that rejects", async () => {
    const fetcher = (() => Promise.reject(new TypeError("offline"))) as typeof fetch
    configureAnalytics({ origin: "https://stats.example.com", websiteId: ID }, fetcher)

    expect(track("invited-member")).toBeUndefined()
    await settle()
  })

  it("ignores a fetch that throws at once", async () => {
    const fetcher = (() => {
      throw new TypeError("blocked")
    }) as typeof fetch
    configureAnalytics({ origin: "https://stats.example.com", websiteId: ID }, fetcher)

    expect(track("invited-member")).toBeUndefined()
    await settle()
  })
})
