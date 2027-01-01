import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import type { APIContext } from "../_types.ts"
import { generousLimits } from "../_testing/auth-routes.ts"
import { createAuthRateLimits, signUpClient } from "./auth-rate-limits.ts"

describe("the strict and normal limits count an IPv6 client by its /64", () => {
  const limits = createAuthRateLimits({ ...generousLimits, strictLimit: 1, limit: 1 })
  const strictApp = new Hono<APIContext>().get(`/`, limits.strictByIp, (c) => c.text(`ok`))
  const normalApp = new Hono<APIContext>().get(`/`, limits.normal, (c) => c.text(`ok`))
  const apps = { strict: strictApp, normal: normalApp }

  for (const name of [`strict`, `normal`] as const) {
    it(`shares the ${name} budget inside one /64 and gives another /64 of the /48 its own`, async () => {
      const app = apps[name]
      const status = async (ip: string) =>
        (await app.request(`/`, { headers: { "x-real-ip": ip } })).status

      // Fresh store per limits object, so use one distinct /48 per test.
      const prefix = name === `strict` ? `2001:db8:1` : `2001:db8:2`
      expect(await status(`${prefix}:1::1`)).toBe(200)
      expect(await status(`${prefix}:1::2`)).toBe(429)
      expect(await status(`${prefix}:2::1`)).toBe(200)
    })
  }
})

describe("signUpClient reads the connection's address", () => {
  const app = new Hono<APIContext>().get(`/`, (c) => c.text(signUpClient(c)))
  const client = async (peer: string) =>
    await (await app.request(`/`, {}, { remoteAddr: { hostname: peer } })).text()

  it(`counts an IPv4 peer as its own address`, async () => {
    expect(await client(`192.0.2.7`)).toBe(`192.0.2.7`)
  })

  it(`tells two IPv4 peers apart`, async () => {
    expect(await client(`192.0.2.8`)).not.toBe(await client(`192.0.2.7`))
  })

  it(`puts two IPv6 peers of one /48 in one bucket`, async () => {
    expect(await client(`2001:db8:1:2::1`)).toBe(await client(`2001:db8:1:1::1`))
  })

  it(`puts an IPv6 peer of another /48 in another bucket`, async () => {
    expect(await client(`2001:db8:2::1`)).not.toBe(await client(`2001:db8:1:1::1`))
  })

  it(`counts an IPv4-mapped IPv6 peer as its IPv4 address`, async () => {
    expect(await client(`::ffff:192.0.2.7`)).toBe(`192.0.2.7`)
  })

  it(`counts a visitor behind Cloudflare as their own address`, async () => {
    const headers = { "x-real-ip": `104.16.0.1`, "cf-connecting-ip": `198.51.100.7` }
    expect(await (await app.request(`/`, { headers })).text()).toBe(`198.51.100.7`)
  })
})
