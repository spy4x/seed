/**
 * The offline status on the notes page, in a browser DOM (happy-dom). It lives in this folder
 * because only the composition root may import the offline layer from outside it, so a product
 * that removes the layer removes this test with it. Every read the page starts gets a refusal, so
 * the page never reaches a server.
 */
import "@preact/signals"
import { signal } from "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { act } from "preact/test-utils"
import type { CallPort } from "@spy4x/realtime/calls"
import { UserMFAStatus, UserRole } from "@domain/identity"
import { GroupRole } from "@domain/groups"
import { groupsStore } from "../state/groups.ts"
import { notesStore } from "../state/notes.ts"
import { tagsStore } from "../state/tags.ts"
import { toasts } from "../state/toasts.ts"
import { NoteEditorView } from "../views/NoteEditorView.tsx"
import { TagEditorView } from "../views/TagEditorView.tsx"
import { onboardingStore } from "../state/onboarding.ts"
import { selectionStore } from "../state/selection.ts"
import { sessionState } from "../state/session.ts"
import { NotesView } from "../views/NotesView.tsx"
import { startOffline, stopOffline } from "./index.ts"
import { createMemoryStorage } from "./memory-storage.ts"

const window = new Window({ url: "http://app.localhost/" })
const NAMES = [
  "document",
  "location",
  "history",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "FormData",
  "Element",
  "fetch",
  "CSS",
  "matchMedia",
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const signedOut = sessionState.value
const realStore = { ...onboardingStore }

beforeAll(() => {
  // As in `views/NotesView.test.tsx`: Preact, the router and the library's tour read these.
  const refuse = () =>
    Promise.resolve(Response.json({ error: { code: "NO", message: "No" } }, { status: 503 }))
  Object.assign(
    globalThis,
    Object.fromEntries(NAMES.map((name) => {
      if (name === "fetch") return [name, refuse]
      if (name === "matchMedia") return [name, undefined]
      const value = (window as unknown as Record<string, unknown>)[name]
      return [
        name,
        typeof value === "function" && !/^[A-Z]/.test(name) ? value.bind(window) : value,
      ]
    })),
  )
  // No first-steps card: the status is the only thing between the header and the list.
  Object.assign(onboardingStore, {
    status: signal(null),
    visible: signal(false),
    open: () => Promise.resolve(),
    close: () => {},
  })
  sessionState.value = {
    ...signedOut,
    isReady: true,
    user: {
      id: 1,
      firstName: "Ada",
      lastName: "Lovelace",
      mfa: UserMFAStatus.NOT_CONFIGURED,
      role: UserRole.VIEWER,
      createdAt: new Date("2026-10-01T00:00:00Z"),
      updatedAt: new Date("2026-10-01T00:00:00Z"),
      deletedAt: null,
      lastLoginAt: new Date("2026-10-01T00:00:00Z"),
    },
  }
})

afterAll(async () => {
  Object.assign(globalThis, own)
  Object.assign(onboardingStore, realStore)
  sessionState.value = signedOut
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  selectionStore.groupId.value = null
  await stopOffline()
})

/** Lets the layer read its queues. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn++) await new Promise((resolve) => setTimeout(resolve, 0))
}

describe(`editor save feedback (#3606)`, () => {
  const groupId = `g-1`
  const id = `0190a000-0000-7000-8000-0000000000b2`
  const now = `2026-10-01T08:00:00.000Z`
  const row = {
    id,
    groupId,
    version: 1,
    changeSequence: `1`,
    createdByUserId: 1,
    updatedByUserId: 1,
    createdAt: now,
    updatedAt: now,
  }
  const note = { ...row, title: `Mine`, body: ``, tagIds: [] }
  const tag = { ...row, name: `Mine`, color: `#b91c1c` }
  const notes = { ...notesStore }
  const tags = { ...tagsStore }

  afterEach(() => {
    Object.assign(notesStore, notes)
    Object.assign(tagsStore, tags)
    notesStore.reset()
    tagsStore.reset()
    groupsStore.reset()
    toasts.clear()
  })

  for (const kind of [`note`, `tag`] as const) {
    for (const creating of [true, false]) {
      for (const outcome of [`pending`, `conflict`, `sent`, `direct`, `failed`] as const) {
        it(`${kind} ${creating ? "create" : "edit"} reports ${outcome} for this record only`, async () => {
          const layer = outcome === `direct` ? null : startOffline(
            1,
            { calls: {} as CallPort, canSend: () => false },
            createMemoryStorage(),
          )
          await settle()
          selectionStore.groupId.value = groupId
          groupsStore.groups.value = [{
            id: groupId,
            name: `Home`,
            role: GroupRole.OWNER,
            authorizationRevision: `1`,
            changeSequence: `1`,
            updatedAt: now,
          }]
          groupsStore.loading.value = false
          notesStore.groupId.value = tagsStore.groupId.value = groupId
          notesStore.notes.value = [note]
          tagsStore.tags.value = [tag]
          notesStore.open = () => Promise.resolve()
          notesStore.editing.value = creating ? null : { ...note, conflict: false, base: note }
          const save = <T,>(result: T) => {
            if (outcome === `failed`) return Promise.resolve(null)
            if (!layer) return Promise.resolve(result)
            const entry = {
              key: `key`,
              kind: creating ? `create` as const : `update` as const,
              baseVersion: 1,
              attempted: true,
              queuedAt: now,
              status: outcome === `conflict` ? `conflict` as const : `pending` as const,
              conflict: outcome === `conflict`
                ? {
                  reason: creating ? `rejected` as const : `version` as const,
                  message: `Refused`,
                  server: null,
                }
                : undefined,
            }
            const ids = (collection: string) =>
              outcome !== `sent` || collection !== kind
                ? [{ entityId: id, groupId }]
                : [{ entityId: `other`, groupId }, { entityId: id, groupId: `other` }]
            layer.entries.value = ids(`note`).map(({ entityId, groupId }) => ({
              ...entry,
              entityId,
              payload: { ...note, groupId },
            }))
            layer.tagEntries.value = ids(`tag`).map(({ entityId, groupId }) => ({
              ...entry,
              entityId,
              payload: { ...tag, groupId },
            }))
            return Promise.resolve(result)
          }
          notesStore.create = () => save(note)
          notesStore.save = async () => !!await save(true)
          tagsStore.save = () => save(tag)
          const editorId = creating ? null : id
          const { hook } = memoryLocation({ path: `/${kind}s/${editorId ?? "new"}` })
          root = document.createElement(`div`)
          document.body.appendChild(root)
          await act(() =>
            render(
              <Router hook={hook}>
                {kind === `note`
                  ? <NoteEditorView noteId={editorId} />
                  : <TagEditorView tagId={editorId} />}
              </Router>,
              root!,
            )
          )
          await act(async () => {
            const field = root!.querySelector<HTMLInputElement>(
              `[data-e2e=${kind === "note" ? "note-title" : "tag-name"}]`,
            )!
            field.value = `Changed`
            field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
          })
          await act(async () => {
            root!.querySelector(`[data-e2e=${kind}-save]`)!.closest(`form`)!.dispatchEvent(
              new window.SubmitEvent(`submit`, {
                bubbles: true,
                cancelable: true,
              }) as unknown as Event,
            )
            await settle()
          })
          if (outcome === `failed`) {
            expect(toasts.list.value).toEqual([])
            return
          }
          const success = kind === `note`
            ? (creating ? `Note added` : `Note saved`)
            : (creating ? `Tag created` : `Tag saved`)
          const expected = outcome === `sent` || outcome === `direct`
            ? { type: `success`, title: success }
            : outcome === `pending`
            ? {
              type: `info`,
              title: `Saved on this device`,
              body: `This ${kind} is waiting to sync.`,
            }
            : {
              type: `error`,
              title: `Couldn't sync changes`,
              body: `Review your changes at the top of the page.`,
            }
          expect(toasts.list.value).toHaveLength(1)
          expect(toasts.list.value[0]).toMatchObject(expected)
        })
      }
    }
  }
})

describe("the notes page's offline status", () => {
  it("sits under the notes heading, which starts the page", async () => {
    // A tag made on this device that has not reached the server yet: the status shows.
    const storage = createMemoryStorage()
    await storage.of(1).tagsQueue.putEntry({
      key: "tag-key",
      entityId: "t-1",
      kind: "create",
      baseVersion: 0,
      payload: { groupId: "g-1", name: "Mine", color: "#b91c1c" },
      attempted: false,
      status: "pending",
      queuedAt: "2026-10-01T08:00:00.000Z",
    })
    startOffline(1, { calls: {} as unknown as CallPort, canSend: () => false }, storage)
    await settle()
    selectionStore.groupId.value = "g-1"
    const { hook } = memoryLocation({ path: "/notes" })
    root = window.document.createElement("div") as unknown as HTMLElement
    window.document.body.appendChild(root as never)

    await act(() =>
      render(
        <Router hook={hook}>
          <NotesView />
        </Router>,
        root!,
      )
    )

    const status = root.querySelector("[data-e2e=offline-status]")
    const heading = root.querySelector("h1")
    expect(status).not.toBe(null)
    expect(heading).not.toBe(null)
    expect(heading!.compareDocumentPosition(status!) & 4).toBe(4)
  })
})
