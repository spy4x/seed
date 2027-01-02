/**
 * Sign out from the real shell around the real note editor, in a browser DOM (happy-dom): what is
 * asked first, in which order, and whether the server is told to end the session. A fake `fetch`
 * refuses every read and records the sign-outs, so the page never reaches a server.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { createMemoryOutboxStore } from "@spy4x/realtime/outbox"
import { GroupRole } from "@domain/groups"
import { UserMFAStatus, UserRole } from "@domain/identity"
import { configureModules, startModules, stopChanges } from "../modules.ts"
import { noteAttachmentsStore } from "../state/attachments.ts"
import { type ApiTokensStore, createApiTokensStore } from "../state/api-tokens.ts"
import { demoMode, demoSignUpUrl } from "../state/demo.ts"
import { guestRefusal } from "../state/guest-refusal.ts"
import { groupsStore } from "../state/groups.ts"
import { membersStore } from "../state/members.ts"
import { type NoteItem, notesStore } from "../state/notes.ts"
import { selectionStore } from "../state/selection.ts"
import { sessionState, type SessionUser, signOutChosen } from "../state/session.ts"
import { tagsStore } from "../state/tags.ts"
import { App } from "../app.tsx"
import { ApiTokenNewView } from "./ApiTokenNewView.tsx"
import { AppShell } from "./AppShell.tsx"
import { GroupEditorView } from "./GroupEditorView.tsx"
import { noteEditorPageActions, NoteEditorView } from "./NoteEditorView.tsx"
import { TagEditorView } from "./TagEditorView.tsx"

const window = new Window({ url: "http://app.localhost/" })
const NAMES = [
  "document",
  "location",
  "history",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "HTMLElement",
  "Element",
  "HTMLAnchorElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "FormData",
  "fetch",
  "CSS",
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const signedOut = sessionState.value
const realNotes = { ...notesStore }
const realTags = { ...tagsStore }
const realMembers = { ...membersStore }

const HOME = "0190a000-0000-7000-8000-0000000000a1"
const NOTE: NoteItem = {
  id: "0190a000-0000-7000-8000-0000000000b1",
  groupId: HOME,
  title: "Groceries",
  body: "",
  tagIds: [],
  version: 1,
  changeSequence: "1",
  createdByUserId: 1,
  updatedByUserId: 1,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
}
const ADA: SessionUser = {
  id: 1,
  firstName: "Ada",
  lastName: "Lovelace",
  mfa: UserMFAStatus.NOT_CONFIGURED,
  role: UserRole.VIEWER,
  createdAt: new Date("2026-10-01T00:00:00Z"),
  updatedAt: new Date("2026-10-01T00:00:00Z"),
  deletedAt: null,
  lastLoginAt: new Date("2026-10-01T00:00:00Z"),
}
const GUEST: SessionUser = { ...ADA, guestSince: new Date("2026-10-01T00:00:00Z") }

/** How many times the server was told to end the session. */
let signOuts = 0
let root: HTMLElement | null = null

beforeAll(() => {
  const answer = (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.endsWith("/api/auth/sign-out")) {
      signOuts++
      return Promise.resolve(Response.json({ success: true }))
    }
    return Promise.resolve(Response.json({ error: { code: "NO", message: "No" } }, { status: 503 }))
  }
  Object.assign(
    globalThis,
    Object.fromEntries(NAMES.map((name) => {
      if (name === "fetch") return [name, answer]
      const value = (window as unknown as Record<string, unknown>)[name]
      return [
        name,
        typeof value === "function" && !/^[A-Z]/.test(name) ? value.bind(window) : value,
      ]
    })),
  )
  const none = () => Promise.resolve()
  Object.assign(notesStore, { open: none })
  Object.assign(tagsStore, { open: none })
  Object.assign(membersStore, { open: none })
})

beforeEach(() => {
  signOuts = 0
  groupsStore.groups.value = [
    {
      id: HOME,
      name: "Home",
      role: GroupRole.OWNER,
      changeSequence: "1",
    } as typeof groupsStore.groups.value[0],
  ]
  groupsStore.loading.value = false
  selectionStore.groupId.value = HOME
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  noteEditorPageActions.value = null
  stopChanges()
  configureModules({})
  notesStore.reset()
  tagsStore.closeForm()
  groupsStore.discard()
  groupsStore.groups.value = []
  groupsStore.loading.value = true
  selectionStore.reset()
  sessionState.value = signedOut
  signOutChosen.value = false
  demoMode.value = false
  demoSignUpUrl.value = null
})

afterAll(async () => {
  Object.assign(globalThis, own)
  Object.assign(notesStore, realNotes)
  Object.assign(tagsStore, realTags)
  Object.assign(membersStore, realMembers)
  await window.happyDOM.close()
})

/** Lets the reads a press starts end, the queue's included. */
const settle = () =>
  act(async () => {
    for (let turn = 0; turn < 10; turn++) await new Promise((resolve) => setTimeout(resolve, 0))
  })

/** Draws the shell around the requested editor, the API token page over `tokens`. */
async function draw(
  { noteId = null, user = ADA, editor = "notes", tokens }: {
    noteId?: string | null
    user?: SessionUser
    editor?: "notes" | "tags" | "groups" | "tokens"
    tokens?: ApiTokensStore
  },
) {
  sessionState.value = { ...signedOut, isReady: true, user }
  if (noteId) {
    const { id, title, body, tagIds, version } = NOTE
    notesStore.notes.value = [NOTE]
    notesStore.editing.value = {
      id,
      title,
      body,
      tagIds,
      version,
      conflict: false,
      base: { title, body, tagIds },
    }
  }
  const path = noteId ? `/notes/${noteId}` : `/${editor}/new`
  const { hook } = memoryLocation({ path })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() =>
    render(
      <Router hook={hook}>
        <AppShell user={user} wsStatus="open">
          {editor === "tokens"
            ? <ApiTokenNewView store={tokens} />
            : editor === "groups"
            ? <GroupEditorView />
            : editor === "tags"
            ? <TagEditorView />
            : <NoteEditorView noteId={noteId} />}
        </AppShell>
      </Router>,
      root!,
    )
  )
  await settle()
}

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)
const title = () => find<HTMLInputElement>("[data-e2e=note-title]")

async function type(text: string, input = title()!) {
  await act(() => {
    input.value = text
    input.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

async function press(control: HTMLElement | null | undefined, name: string) {
  if (!control) throw new Error(`the page has no ${name}`)
  await act(() => control.click())
  await settle()
}

/** Types `query` in the shell's palette and presses the first row whose text matches `label`. */
async function pickInPalette(query: string, label: RegExp) {
  await press(find("[data-e2e=search-root] button"), "palette button")
  await type(query, find<HTMLInputElement>("[data-e2e=search] [role=combobox]")!)
  // The list answers a moment after the typing.
  const row = () =>
    [...document.querySelectorAll<HTMLElement>("[data-e2e=search] [role=option]")]
      .find((option) => label.test(option.textContent?.trim() ?? ""))
  for (let turn = 0; turn < 50 && !row(); turn++) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
  }
  await press(row(), `${label} row`)
}

/** Picks "Sign out" in the account menu. */
async function signOut() {
  await press(find("[data-e2e=account-menu-button]"), "account menu")
  const items = [...document.querySelectorAll<HTMLElement>("[role=menuitem]")]
  await press(items.find((item) => item.textContent?.trim() === "Sign out"), "Sign out item")
}

const leaveQuestions = () => [...document.querySelectorAll<HTMLElement>("[role=alertdialog]")]
/** Answers the leave question with the button that reads `answer`. */
const answerLeave = (answer: "Stay" | "Leave" | "Keep editing") =>
  press(
    [...leaveQuestions()[0]?.querySelectorAll("button") ?? []]
      .find((button) => button.textContent?.trim() === answer),
    `${answer} button`,
  )

/** What the person sees of the sign-out: each question open, and the sign-outs sent. */
const seen = () => ({
  leave: leaveQuestions().length,
  guest: document.querySelectorAll("[data-e2e=guest-sign-out]").length,
  queue: document.querySelectorAll("[data-e2e=unsent-dialog]").length,
  signOuts,
})
const NOTHING = { leave: 0, guest: 0, queue: 0, signOuts: 0 }

it("offers real signup after the API refuses a demo guest", async () => {
  demoMode.value = true
  demoSignUpUrl.value = "https://app.example.com/sign-up"
  await draw({ user: GUEST })
  try {
    await act(() => {
      guestRefusal.value = "push"
    })
    expect(find("[data-e2e=guest-refusal] a")?.getAttribute("href")).toBe(demoSignUpUrl.value)
    await press(find("[data-e2e=guest-refusal-close]"), "Not now")
    expect(guestRefusal.value).toBeNull()
  } finally {
    guestRefusal.value = null
  }
})

it("links demo guests to the configured real sign-up page at sign-out", async () => {
  demoMode.value = true
  demoSignUpUrl.value = "https://app.example.com/sign-up"
  await draw({ user: GUEST })
  await signOut()
  const link = find("[data-e2e=guest-sign-out] a")
  expect(link?.getAttribute("href")).toBe("https://app.example.com/sign-up")
  await press(find("[data-e2e=guest-sign-out-cancel]"), "Cancel")
  expect(seen()).toEqual(NOTHING)
})

it("links demo guests to the configured real sign-up page in the banner", async () => {
  demoMode.value = true
  demoSignUpUrl.value = "https://app.example.com/sign-up"
  await draw({ user: GUEST })
  expect(find("[data-e2e=guest-banner] a")?.getAttribute("href")).toBe(demoSignUpUrl.value)
})

it("switching groups keeps a new tag without asking, then sign-out still asks", async () => {
  const work = "0190a000-0000-7000-8000-0000000000a2"
  const [home] = groupsStore.groups.value
  groupsStore.groups.value = [home, { ...home, id: work, name: "Work" }]
  await draw({ editor: "tags" })
  const name = () => find<HTMLInputElement>("[data-e2e=tag-name]")
  await type("Errands", name()!)

  await press(find("[data-e2e=group-picker]"), "group picker")
  await press(find(`[data-e2e=group-picker-${work}]`), "Work")
  expect(leaveQuestions().length).toBe(0)
  expect(find("[data-e2e=tags-group]")?.textContent).toBe("Work")
  expect(name()?.value).toBe("Errands")

  await signOut()
  expect(seen()).toEqual({ ...NOTHING, leave: 1 })
})

it("switching groups keeps a new group name without asking, then Profile and sign-out ask", async () => {
  const work = "0190a000-0000-7000-8000-0000000000a2"
  const [home] = groupsStore.groups.value
  groupsStore.groups.value = [home, { ...home, id: work, name: "Work" }]
  await draw({ editor: "groups" })
  const name = () => find<HTMLInputElement>("[data-e2e=group-name]")
  await type("Errands", name()!)

  await press(find("[data-e2e=group-picker]"), "group picker")
  await press(find(`[data-e2e=group-picker-${work}]`), "Work")
  expect(leaveQuestions().length).toBe(0)
  expect(selectionStore.groupId.value).toBe(work)
  expect(name()?.value).toBe("Errands")

  await press(find("[data-e2e=account-menu-button]"), "account menu")
  await press(find('a[href="/profile"]'), "Profile")
  expect(leaveQuestions().length).toBe(1)
  await answerLeave("Keep editing")
  expect(leaveQuestions().length).toBe(0)
  expect(name()?.value).toBe("Errands")

  await signOut()
  expect(seen()).toEqual({ ...NOTHING, leave: 1 })
})

const WORK = "0190a000-0000-7000-8000-0000000000a2"
const SIDE = "0190a000-0000-7000-8000-0000000000a3"
const SECRET = "tpl_shown-once-secret0000"

const field = (hook: string) => find<HTMLInputElement>(`[data-e2e=${hook}]`)!
const secretShown = () => find("[data-e2e=api-token-secret]")?.textContent?.includes(SECRET)

/**
 * The shell around `/tokens/new`, over a token store with a fake API, with Home selected and the
 * form filled in for Side: neither the group switched from nor the one switched to.
 */
async function drawToken() {
  const [home] = groupsStore.groups.value
  groupsStore.groups.value = [
    home,
    { ...home, id: WORK, name: "Work" },
    { ...home, id: SIDE, name: "Side" },
  ]
  const store = createApiTokensStore({
    list: () => Promise.resolve({ ok: true, data: { tokens: [] } }),
    create: ({ name, groupId, access }) =>
      Promise.resolve({
        ok: true,
        data: {
          token: {
            id: "0190a000-0000-7000-8000-0000000000c1",
            name,
            groupId,
            groupName: "Side",
            access,
            createdAt: "2026-10-01T00:00:00.000Z",
            expiresAt: null,
            lastUsedAt: null,
          },
          secret: SECRET,
        },
      }),
    revoke: () => Promise.resolve({ ok: true, data: {} }),
  })
  await draw({ editor: "tokens", tokens: store })
  await type("Zapier", field("api-token-name"))
  await type("correct horse battery", field("api-token-password"))
  await press(find(`[data-e2e=api-token-group] input[value="${SIDE}"]`), "Side chip")
  return store
}

/** The two places in the shell that switch the selected group. */
const SWITCHES = {
  picker: async () => {
    await press(find("[data-e2e=group-picker]"), "group picker")
    await press(find(`[data-e2e=group-picker-${WORK}]`), "Work")
  },
  // The row reads as the group name and role; "Switch to …" is one of the words that finds it.
  palette: () => pickInPalette("Switch to Work", /^Work/),
}

async function openProfile() {
  await press(find("[data-e2e=account-menu-button]"), "account menu")
  await press(find('a[href="/profile"]'), "Profile")
}

for (const [way, switchToWork] of Object.entries(SWITCHES)) {
  it(`switching groups in the ${way} keeps a new API token form without asking`, async () => {
    const store = await drawToken()
    const form = () => ({
      name: field("api-token-name").value,
      password: field("api-token-password").value,
      groupId: store.values.value.groupId,
    })
    const filled = { name: "Zapier", password: "correct horse battery", groupId: SIDE }
    expect(form()).toEqual(filled)

    await switchToWork()
    expect(leaveQuestions().length).toBe(0)
    expect(selectionStore.groupId.value).toBe(WORK)
    expect(form()).toEqual(filled)

    await openProfile()
    expect(leaveQuestions().length).toBe(1)
    await answerLeave("Keep editing")
    expect(leaveQuestions().length).toBe(0)
    expect(form()).toEqual(filled)

    await signOut()
    expect(seen()).toEqual({ ...NOTHING, leave: 1 })
  })

  it(`switching groups in the ${way} keeps a new token's secret until Done`, async () => {
    const store = await drawToken()
    await press(find("[data-e2e=api-token-create]"), "Create button")
    expect(secretShown()).toBe(true)

    await switchToWork()
    expect(leaveQuestions().length).toBe(0)
    expect(selectionStore.groupId.value).toBe(WORK)
    expect(secretShown()).toBe(true)

    await openProfile()
    expect(leaveQuestions().length).toBe(1)
    await answerLeave("Stay")
    expect(secretShown()).toBe(true)

    await signOut()
    expect(seen()).toEqual({ ...NOTHING, leave: 1 })
    await answerLeave("Stay")
    expect(seen()).toEqual(NOTHING)

    await press(find("[data-e2e=api-token-done]"), "Done button")
    expect(secretShown()).toBeUndefined()
    expect(store.created.value).toBeNull()
  })
}

describe("Sign out in the account menu", () => {
  for (const noteId of [NOTE.id, null]) {
    const page = noteId ? "an edited note" : "a new note"

    it(`asks before dropping the text of ${page}, and Stay keeps the text and the session`, async () => {
      await draw({ noteId })
      await type("Half a thought")

      await signOut()
      expect(seen()).toEqual({ ...NOTHING, leave: 1 })

      await answerLeave("Stay")
      expect(seen()).toEqual(NOTHING)
      expect(title()?.value).toBe("Half a thought")
      expect(sessionState.value.user?.id).toBe(ADA.id)
    })

    it(`signs out of ${page} once after Leave, also when pressed twice`, async () => {
      await draw({ noteId })
      await type("Half a thought")

      await signOut()
      await signOut()
      expect(seen()).toEqual({ ...NOTHING, leave: 1 })

      await answerLeave("Leave")
      expect(seen()).toEqual({ ...NOTHING, signOuts: 1 })
      expect(sessionState.value.user).toBe(null)
    })
  }

  it("asks before dropping a file that is not uploaded yet, with no text typed", async () => {
    await draw({})
    await act(() =>
      noteAttachmentsStore.add([new File(["scan"], "scan.pdf", { type: "application/pdf" })])
    )

    await signOut()
    expect(seen()).toEqual({ ...NOTHING, leave: 1 })

    await answerLeave("Stay")
    expect(seen()).toEqual(NOTHING)
    expect(noteAttachmentsStore.rows.value.map((row) => row.name)).toEqual(["scan.pdf"])
  })

  it("signs out at once with nothing unsaved", async () => {
    await draw({ noteId: NOTE.id })

    await signOut()

    expect(seen()).toEqual({ ...NOTHING, signOuts: 1 })
  })

  it("asks a guest about unsaved text first, and about losing the account only after Leave", async () => {
    await draw({ user: GUEST })
    await type("Half a thought")

    await signOut()
    expect(seen()).toEqual({ ...NOTHING, leave: 1 })
    await answerLeave("Stay")
    expect(seen()).toEqual(NOTHING)

    await signOut()
    await answerLeave("Leave")
    expect(seen()).toEqual({ ...NOTHING, guest: 1 })
    await press(find("[data-e2e=guest-sign-out-anyway]"), "Sign out anyway button")
    expect(seen()).toEqual({ ...NOTHING, signOuts: 1 })
  })

  // Goes when the offline layer goes: docs/offline.md, "Removing the layer".
  it("asks about unsaved text first, and about unsent changes only after Leave", async () => {
    // The layer is off, so the sign-out reads the queue an earlier visit left on the device.
    configureModules({ offline: false })
    const queue = createMemoryOutboxStore()
    await queue.putEntry({
      key: "key-1",
      entityId: NOTE.id,
      kind: "update",
      payload: { groupId: HOME, title: "Plan", body: "" },
      baseVersion: 1,
      attempted: false,
      status: "pending",
      queuedAt: "2026-10-01T08:00:00.000Z",
    })
    await draw({ noteId: NOTE.id })
    const none = () => Promise.resolve()
    startModules(ADA.id, { pull: none, check: none }, {
      storage: { openQueue: () => queue } as never,
      databases: { list: () => Promise.resolve([`offline:user:${ADA.id}:outbox`]), delete: none },
    })
    await type("Half a thought")

    await signOut()
    expect(seen()).toEqual({ ...NOTHING, leave: 1 })

    await answerLeave("Leave")
    expect(seen()).toEqual({ ...NOTHING, queue: 1 })
    await press(find("[data-e2e=unsent-sign-out-anyway]"), "Sign out anyway button")
    expect(seen()).toEqual({ ...NOTHING, signOuts: 1 })
  })
})

describe("with notes switched off", () => {
  it("keeps a signed-out visit to /notes on the not-found page", async () => {
    configureModules({ notes: false })
    const { hook, history } = memoryLocation({ path: `/notes`, record: true })
    root = document.createElement(`div`)
    document.body.append(root)
    await act(() =>
      render(
        <Router hook={hook}>
          <App />
        </Router>,
        root!,
      )
    )
    await settle()
    expect(history).toEqual([`/notes`])
    expect(find(`[data-e2e=not-found]`)).not.toBeNull()
  })

  it("keeps tag shortcuts and palette commands but hides even a registered note action", async () => {
    configureModules({ notes: false })
    noteEditorPageActions.value = { duplicate: () => {} }
    await draw({ editor: "tags" })
    await pickInPalette(`Keyboard shortcuts`, /^Keyboard shortcuts/)
    const dialog = find(`[data-e2e=shortcuts-footer]`)!.closest(`dialog`)!
    expect(dialog.textContent).toContain(`TagsG then T`)
    expect(dialog.textContent).toContain(`New tag`)
    expect(dialog.textContent).not.toContain(`Notes`)
    expect(dialog.textContent).not.toContain(`Duplicate this note`)
  })
})

describe("Sign out in the palette", () => {
  it("asks before dropping unsaved text", async () => {
    await draw({})
    await type("Half a thought")

    await pickInPalette("sign out", /^Sign out(?! of)/)

    expect(seen()).toEqual({ ...NOTHING, leave: 1 })
  })
})
