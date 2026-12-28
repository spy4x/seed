import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type Context, Hono } from "hono"
import type { APIContext } from "../_types.ts"
import { requestClientIp, userThenVisitor, visitorIp, visitorRequestInfo } from "./client-ip.ts"

const TRAEFIK = `172.18.0.2`
const CLOUDFLARE = `104.16.0.1`

/** What `read` answers inside a request with these headers, opened by `peer`. */
async function inRequest<T>(
  read: (c: Context<APIContext>) => T,
  headers: Record<string, string>,
  peer?: string,
): Promise<T> {
  const answers: T[] = []
  const app = new Hono<APIContext>().get(`/`, (c) => {
    answers.push(read(c))
    return c.body(null)
  })
  await app.request(`/`, { headers }, peer ? { remoteAddr: { hostname: peer } } : {})
  return answers[0]
}

describe(`the visitor's address`, () => {
  const rows: [name: string, headers: Record<string, string>, visitor: string, peer?: string][] = [
    [`is the proxy's X-Real-IP`, { "x-real-ip": `192.0.2.1` }, `192.0.2.1`, TRAEFIK],
    [
      `ignores CF-Connecting-IP when X-Real-IP is not Cloudflare's`,
      { "x-real-ip": `192.0.2.1`, "cf-connecting-ip": `198.51.100.7` },
      `192.0.2.1`,
      TRAEFIK,
    ],
    [
      `is CF-Connecting-IP when X-Real-IP is Cloudflare's`,
      { "x-real-ip": CLOUDFLARE, "cf-connecting-ip": `198.51.100.7` },
      `198.51.100.7`,
      TRAEFIK,
    ],
    [
      `is CF-Connecting-IP over IPv6 too`,
      { "x-real-ip": `2606:4700::1`, "cf-connecting-ip": `2001:db8:9:9::1` },
      `2001:db8:9:9::1`,
      TRAEFIK,
    ],
    [
      `is Cloudflare's own without a CF-Connecting-IP`,
      { "x-real-ip": CLOUDFLARE },
      CLOUDFLARE,
      TRAEFIK,
    ],
    [
      `is Cloudflare's own when CF-Connecting-IP is empty`,
      { "x-real-ip": CLOUDFLARE, "cf-connecting-ip": `` },
      CLOUDFLARE,
      TRAEFIK,
    ],
    [
      `is Cloudflare's own when CF-Connecting-IP is not an address`,
      { "x-real-ip": CLOUDFLARE, "cf-connecting-ip": `nobody` },
      CLOUDFLARE,
      TRAEFIK,
    ],
    [
      `is the connection's peer without an X-Real-IP`,
      { "cf-connecting-ip": `198.51.100.7` },
      TRAEFIK,
      TRAEFIK,
    ],
    [
      `is the connection's peer when X-Real-IP is not an address`,
      { "x-real-ip": `nobody`, "cf-connecting-ip": `198.51.100.7` },
      TRAEFIK,
      TRAEFIK,
    ],
    [`is 0.0.0.0 without a header or a peer`, {}, `0.0.0.0`],
    [
      `never reads X-Forwarded-For`,
      { "x-forwarded-for": `203.0.113.9` },
      TRAEFIK,
      TRAEFIK,
    ],
    [
      `never reads X-Forwarded-For beside the other two`,
      {
        "x-real-ip": CLOUDFLARE,
        "cf-connecting-ip": `198.51.100.7`,
        "x-forwarded-for": `203.0.113.9`,
      },
      `198.51.100.7`,
      TRAEFIK,
    ],
  ]
  for (const [name, headers, visitor, peer] of rows) {
    it(name, async () => {
      expect(visitorIp(new Request(`http://local/`, { headers }), peer)).toBe(visitor)
      expect(await inRequest(requestClientIp, headers, peer)).toBe(visitor)
    })
  }
})

describe(`visitorRequestInfo`, () => {
  it(`names the visitor's address and browser`, async () => {
    const headers = {
      "x-real-ip": CLOUDFLARE,
      "cf-connecting-ip": `198.51.100.7`,
      "user-agent": `Test/1`,
    }
    expect(await inRequest(visitorRequestInfo, headers, TRAEFIK))
      .toEqual({ requestId: undefined, ip: `198.51.100.7`, userAgent: `Test/1` })
  })

  it(`gives no address when none is known`, async () => {
    expect((await inRequest(visitorRequestInfo, {})).ip).toBeUndefined()
  })
})

describe(`userThenVisitor`, () => {
  const key = (id: string | undefined, headers: Record<string, string>) => {
    const req = new Request(`http://local/`, { headers })
    return userThenVisitor(() => id)(req, { req })
  }

  it(`keys a signed-in person by id, wherever they are`, async () => {
    expect(await key(`7`, { "x-real-ip": `192.0.2.1` })).toBe(`user:7`)
  })

  it(`keys a request without an id, or with an empty one, by the visitor`, async () => {
    const headers = { "x-real-ip": CLOUDFLARE, "cf-connecting-ip": `198.51.100.7` }
    expect(await key(undefined, headers)).toBe(`ip:198.51.100.7`)
    expect(await key(``, headers)).toBe(`ip:198.51.100.7`)
  })

  it(`keys an IPv6 visitor by its /64`, async () => {
    const headers = { "x-real-ip": `2606:4700::1`, "cf-connecting-ip": `2001:db8:9:9::1` }
    expect(await key(undefined, headers)).toBe(`ip:2001:db8:9:9::/64`)
  })
})
