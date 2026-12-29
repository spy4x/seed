import { type APIRequestContext, expect } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

interface NewNote {
  groupId: string
  id: string
  title: string
  body: string
}

/** Use the caller's session for both the user header and the command, including refused writes. */
export async function callNote(
  request: APIRequestContext,
  headers: Record<string, string>,
  name: `note.create` | `note.update` | `note.delete`,
  data: unknown,
) {
  const me = await request.get(`${headers.origin}/api/auth/me`)
  expect(me.ok(), await me.text()).toBe(true)
  const { id } = await me.json()
  const response = await request.post(`${headers.origin}/api/call/${name}`, {
    headers: { ...headers, "x-realtime-user": String(id), "idempotency-key": uuidV7() },
    data,
  })
  // A repeated create also returns 200. Fixtures require a new note.
  if (name === `note.create` && response.ok()) {
    expect((await response.json()).result.created).toBe(true)
  }
  return response
}

export async function seedNote(
  request: APIRequestContext,
  headers: Record<string, string>,
  data: NewNote,
) {
  const response = await callNote(request, headers, `note.create`, data)
  expect(response.status(), await response.text()).toBe(200)
}
