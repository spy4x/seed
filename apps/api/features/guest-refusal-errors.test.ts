import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type Context, Hono } from "hono"
import { type GuestLimitedAction, guestRefusal, GuestRefusalError } from "@domain/identity"
import type { APIContext } from "../_types.ts"
import { billingErrorResponse } from "./billing/errors.ts"
import { groupErrorResponse } from "./groups/errors.ts"
import { invitationErrorResponse } from "./groups/invitation-errors.ts"
import { importErrorResponse } from "./imports/errors.ts"

type ErrorMapper = (c: Context<APIContext>, error: unknown) => Response

/** Each route's error mapper that a guest's refused command passes through, with its action. */
const MAPPERS: [string, ErrorMapper, GuestLimitedAction][] = [
  ["invitationErrorResponse", invitationErrorResponse, "invite"],
  ["groupErrorResponse", groupErrorResponse, "upload"],
  ["importErrorResponse", importErrorResponse, "upload"],
  ["billingErrorResponse", billingErrorResponse, "billing"],
]

describe("a feature's error mapper", () => {
  for (const [name, mapper, action] of MAPPERS) {
    it(`${name} answers a guest's refused command with 403 and the guest refusal`, async () => {
      const app = new Hono<APIContext>()
      app.post("/", (c) => mapper(c, new GuestRefusalError(action)))

      const response = await app.request("/", { method: "POST" })

      expect(response.status).toBe(403)
      expect(await response.json()).toEqual(guestRefusal(action))
    })
  }
})
