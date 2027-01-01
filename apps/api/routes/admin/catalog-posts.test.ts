import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createQuotaMeter, type QuotaKey, type QuotaStore } from "@spy4x/server/quota"
import { CatalogError, type CatalogItem, type CatalogLinkSource } from "@domain/catalog"
import {
  CATALOG_AI_PRINCIPAL,
  CATALOG_AI_WINDOW_SECONDS,
  createCatalogPostWriter,
} from "./catalog-posts.ts"

const NOW = `2026-10-28T10:00:00.000Z`
const KEY = `sentinel-key`
const REPLY = `Sentinel reply 7d2a: a T-shirt you will love.`
const SETTINGS = { currency: `VND`, languages: [`vi`, `en`] }

const item: CatalogItem = {
  id: `019a2f6c-0c00-7000-8000-00000000c001`,
  slug: `ao-thun`,
  categoryId: null,
  name: { vi: `Áo thun sentinel-name`, en: `T-shirt` },
  description: {},
  material: {},
  fit: {},
  care: {},
  price: 250_000,
  colours: [],
  sizes: [{
    id: `019a2f6c-0c00-7000-8000-00000000c003`,
    label: `M`,
    heightCm: null,
    weightKg: null,
  }],
  soldOut: [],
  status: `published`,
  publishedAt: NOW,
  photos: [],
  createdAt: NOW,
  updatedAt: NOW,
  version: 1,
}

const source: CatalogLinkSource = {
  id: `019a2f6c-0c00-7000-8000-00000000c004`,
  name: `Zalo group A`,
  slug: `zalo-a`,
  tone: `Sentinel tone: short and warm.`,
  position: 0,
  linkCount: 0,
  createdAt: NOW,
  updatedAt: NOW,
  version: 1,
}

/** The quota counters in a map: the meter's own logic over a store that needs no database. */
function memoryStore(): QuotaStore {
  const counters = new Map<string, number>()
  const id = (key: QuotaKey) => `${key.principal}|${key.window}`
  const set = (key: QuotaKey, value: number) => (counters.set(id(key), value), value)
  return {
    read: (key) => Promise.resolve(counters.get(id(key)) ?? 0),
    increment: (key, count) => Promise.resolve(set(key, (counters.get(id(key)) ?? 0) + count)),
    reserve(key, count, limit) {
      const used = counters.get(id(key)) ?? 0
      if (used + count > limit) return Promise.resolve({ granted: false, used })
      return Promise.resolve({ granted: true, used: set(key, used + count) })
    },
    release: (key, count) =>
      Promise.resolve(set(key, Math.max(0, (counters.get(id(key)) ?? 0) - count))),
  }
}

/** A model reply of `content` with the usage it reports. */
const reply = (content: string) =>
  Response.json({
    choices: [{ message: { content }, finish_reason: `stop` }],
    usage: { prompt_tokens: 120, completion_tokens: 30 },
  })

/** A writer over a fake model that answers `answer` and records every request it gets. */
function build(answer: () => Promise<Response>, limit = 1_000_000) {
  const sent: { url: string; headers: Headers; body: string }[] = []
  const logged: string[] = []
  const meter = createQuotaMeter({
    policy: { limit, windowSeconds: CATALOG_AI_WINDOW_SECONDS },
    store: memoryStore(),
    meteredResourceAvailable: true,
  })
  const write = createCatalogPostWriter({
    ai: { baseUrl: `https://llm.example/v1`, model: `small`, apiKey: KEY, monthlyTokens: limit },
    settings: SETTINGS,
    meter,
    fetch: (input, init) => {
      sent.push({
        url: String(input),
        headers: new Headers(init?.headers),
        body: String(init?.body),
      })
      return answer()
    },
    log: (...data) => logged.push(data.map(String).join(` `)),
  })
  return { write, sent, logged, meter }
}

describe(`catalog posts: the model's writer`, () => {
  it(`answers the model's text and spends the tokens the reply used`, async () => {
    const { write, sent, meter } = build(() =>
      Promise.resolve(reply(JSON.stringify({ text: ` ${REPLY} ` })))
    )
    expect(await write(item, source)).toBe(REPLY)

    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe(`https://llm.example/v1/chat/completions`)
    const prompt = sent[0].body
    expect(prompt).toContain(`sentinel-name`)
    expect(prompt).toContain(`Sentinel tone`)
    expect(prompt).toContain(`Zalo group A`)
    expect((await meter.get(CATALOG_AI_PRINCIPAL)).used).toBe(150)
  })

  it(`refuses with AI_BUDGET_SPENT and sends nothing once the cap is spent`, async () => {
    const { write, sent } = build(() => Promise.resolve(reply(`{}`)), 100)
    const error = await write(item, source).catch((error) => error)
    expect(error).toBeInstanceOf(CatalogError)
    expect(error.code).toBe(`AI_BUDGET_SPENT`)
    expect(sent).toEqual([])
  })

  const failures: [string, string, () => Promise<Response>][] = [
    [`a refused key`, `bad-key`, () => Promise.resolve(new Response(REPLY, { status: 401 }))],
    [`a server error`, `unavailable`, () => Promise.resolve(new Response(REPLY, { status: 500 }))],
    [
      `a timeout`,
      `timeout`,
      () => Promise.reject(new DOMException(`The request timed out.`, `TimeoutError`)),
    ],
    [`a reply that is no JSON`, `invalid-reply`, () => Promise.resolve(reply(REPLY))],
  ]
  for (const [what, code, answer] of failures) {
    it(`answers AI_FAILED after ${what}, logging the code without the key, prompt or reply`, async () => {
      const { write, logged } = build(answer)
      const error = await write(item, source).catch((error) => error)

      expect(error).toBeInstanceOf(CatalogError)
      expect(error.code).toBe(`AI_FAILED`)
      expect(logged).toEqual([`catalog post failed: ${code}`])
      const leaked = JSON.stringify([error.message, error.field, logged])
      for (const secret of [KEY, `sentinel-name`, `Sentinel tone`, `Sentinel reply`]) {
        expect(leaked).not.toContain(secret)
      }
    })
  }
})
