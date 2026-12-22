import { Hono, type MiddlewareHandler } from "hono"
import { type } from "arktype"
import { randomBase64Url, sha256Hex } from "@spy4x/platform/tokens"
import type { RedisKvStore } from "@spy4x/server/kv"
import type { APIContext } from "../_types.ts"
import { isAdminHost, VIEW_AS_PATH } from "../middlewares/admin-host.ts"
import { errorResponse } from "../services/error-response.ts"
import { ViewAsError, type ViewAsOperations } from "../services/view-as.ts"
import { ADMIN_USER_NOT_FOUND, serialIdOf } from "./admin/users.ts"

const SECONDS = 60
const heldSchema = type("string.json.parse").to({
  cookieValue: "string",
  issuedAt: "number.integer",
})
const keyOf = async (code: string) => "view-as:" + await sha256Hex(code)

/** Mount the two halves before the app's session gate and behind the admin's operator gate. */
export function createViewAsRoutes(
  { signIn, kv, limit, webAppUrl, adminAppUrl, spa }: {
    signIn: Pick<ViewAsOperations, `startViewAs` | `openViewAs`>
    kv: Pick<RedisKvStore, "set" | "take">
    limit: MiddlewareHandler<APIContext>
    webAppUrl: string
    adminAppUrl: string | null
    spa: boolean
  },
) {
  const admin = new Hono<APIContext>()
  const auth = new Hono<APIContext>()
  const app = new URL(webAppUrl)
  // Cookies ignore ports. Never let the two sessions share a cookie host.
  if (!spa || !adminAppUrl || app.hostname === new URL(adminAppUrl).hostname) return { admin, auth }
  const adminOrigin = new URL(adminAppUrl).origin

  admin.post("/users/:id/view-as", limit, async (c) => {
    c.header("Cache-Control", "no-store")
    const id = serialIdOf(c.req.param("id"))
    if (!id) return errorResponse(c, "not_found", { message: ADMIN_USER_NOT_FOUND })
    try {
      const { cookieValue } = await signIn.startViewAs(c, c.get("auth")!.user.id, id)
      const code = randomBase64Url(32)
      const held = JSON.stringify({ cookieValue, issuedAt: Date.now() })
      await kv.set(await keyOf(code), held, SECONDS)
      return c.json({ url: app.origin + VIEW_AS_PATH + "?code=" + code })
    } catch (error) {
      if (!(error instanceof ViewAsError)) throw error
      return error.code === "NOT_FOUND"
        ? errorResponse(c, "not_found", { message: ADMIN_USER_NOT_FOUND })
        : errorResponse(c, "forbidden", { message: "You cannot view this account" })
    }
  })

  auth.get("/view-as", async (c) => {
    c.header("Cache-Control", "no-store")
    if (!isAdminHost(c.req.url, app.host)) {
      return errorResponse(c, "not_found", { message: "Not found" })
    }
    // A link sent by another site must never switch the visitor's account. Only a top-level
    // navigation from the configured admin origin may spend it, never a HEAD probe or an iframe.
    const referer = c.req.header("Referer")
    if (
      c.req.method !== "GET" || !referer || !URL.canParse(referer) ||
      new URL(referer).origin !== adminOrigin || c.req.header("Sec-Fetch-Mode") !== "navigate" ||
      c.req.header("Sec-Fetch-Dest") !== "document"
    ) return errorResponse(c, "forbidden", { message: "Open the view from the admin panel" })

    const codes = new URL(c.req.url).searchParams.getAll("code")
    if (codes.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(codes[0])) {
      const held = heldSchema(await kv.take(await keyOf(codes[0])))
      if (!(held instanceof type.errors)) {
        const age = Date.now() - held.issuedAt
        if (age >= 0 && age < SECONDS * 1000 && await signIn.openViewAs(c, held.cookieValue)) {
          return c.redirect("/", 303)
        }
      }
    }
    return errorResponse(c, "bad_request", { message: "Start a new view from the admin panel" })
  })
  return { admin, auth }
}
