import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import type { APIContext } from "../_types.ts"
import { generousLimits } from "../_testing/auth-routes.ts"
import { createAuthRateLimits } from "./auth-rate-limits.ts"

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
