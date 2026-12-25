import { Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import { ApiTokenError, parseAppCredentialsCreateRequest } from "@domain/api-tokens"
import { isUuid } from "@spy4x/platform/universal/uuid"
import type { APIContext } from "../_types.ts"
import type { MutationGuards } from "../middlewares/mutation-guards.ts"
import type { SignIn } from "@api/services/sign-in.ts"
import type { AppCredentialsService } from "@api/services/app-credentials.ts"
import { readApiJson } from "@api/services/json-body.ts"
import { apiTokenErrorResponse } from "./api-tokens.ts"

/** What the app credentials routes call. `index.ts` passes the app's singletons. */
export interface AppCredentialsRouteDependencies {
  auth: Pick<SignIn["auth"], "isAuthenticated2FA">
  mutationGuards: MutationGuards
  /** The normal per-user budget the session routes spend too. */
  limit: MiddlewareHandler<APIContext>
  /** The budget of every password check, which a create spends before its own. */
  passwordLimit: MiddlewareHandler<APIContext>
  credentials: AppCredentialsService
}

/**
 * A person's app credentials, mounted at `/api/app-credentials`, under the rules of their API
 * tokens (`./api-tokens.ts`): a signed-in session with its second factor, never a token.
 *
 * - `GET /` lists them, newest first: `{ credentials }`. The `id` is the Client ID.
 * - `POST /` creates them from `{ name, redirectUri, password }`: 201 `{ credentials, secret }`. The
 *   secret is in this answer only. 409 `TOO_MANY_CREDENTIALS` at the cap; the password's refusals are
 *   those of a new token. The owner is mailed.
 * - `DELETE /:id` deletes them and ends the app's access: `{ success: true }`, or 404
 *   `CREDENTIALS_NOT_FOUND` when the person has none with that id.
 */
export function createAppCredentialsRoute(
  { auth, mutationGuards, limit, passwordLimit, credentials }: AppCredentialsRouteDependencies,
): Hono<APIContext> {
  return new Hono<APIContext>()
    .onError(apiTokenErrorResponse)
    .use(auth.isAuthenticated2FA)
    .use(mutationGuards.signedIn)
    .use(limit)
    .get(`/`, async (c) => {
      return c.json({ credentials: await credentials.list(c.get("auth")!.user.id) })
    })
    .post(`/`, passwordLimit, async (c) => {
      const request = parseAppCredentialsCreateRequest(await readApiJson(c))
      const created = await credentials.create(c, c.get("auth")!.user.id, request)
      // The only answer that carries the secret: no cache may keep it.
      c.header(`Cache-Control`, `no-store`)
      return c.json(created, 201)
    })
    .delete(`/:id`, async (c) => {
      const id = c.req.param("id")
      const removed = isUuid(id) && await credentials.remove(c, c.get("auth")!.user.id, id)
      if (!removed) throw new ApiTokenError("CREDENTIALS_NOT_FOUND", "Credentials not found")
      return c.json({ success: true })
    })
}
