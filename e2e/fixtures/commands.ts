import { type APIRequestContext, expect } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

/** Use the caller's session for both the user header and the command, including refused writes. */
export async function callCommand(
  request: APIRequestContext,
  headers: Record<string, string>,
  name: string,
  data: unknown,
) {
  const me = await request.get(`${headers.origin}/api/auth/me`)
  expect(me.ok(), await me.text()).toBe(true)
  const { id } = await me.json()
  return await request.post(`${headers.origin}/api/call/${name}`, {
    headers: { ...headers, "x-realtime-user": String(id), "idempotency-key": uuidV7() },
    data,
  })
}

export async function seedGroup(
  request: APIRequestContext,
  headers: Record<string, string>,
  data: { id: string; name: string; color?: string; emoji?: string },
) {
  const response = await callCommand(request, headers, `group.create`, data)
  expect(response.status(), await response.text()).toBe(200)
  // A repeated create also returns 200. Fixtures require a new group.
  expect((await response.json()).result.created).toBe(true)
}
