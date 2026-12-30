import { type APIRequestContext, expect } from "@playwright/test"
import { callCommand } from "./commands.ts"

interface NewNote {
  groupId: string
  id: string
  title: string
  body: string
}

export async function callNote(
  request: APIRequestContext,
  headers: Record<string, string>,
  name: `note.create` | `note.update` | `note.delete`,
  data: unknown,
) {
  const response = await callCommand(request, headers, name, data)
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
