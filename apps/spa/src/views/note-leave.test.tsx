/**
 * The palette's Duplicate and the New note dialog's "open" ask before unsaved text is left
 * (spy4x/seed#2536): the note page and the dialog, wired to the app's stores in a browser DOM
 * (happy-dom). The test answers each create itself; every other read the page starts is refused,
 * so the page never reaches a server.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Route, Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { GroupRole } from "@domain/groups"
import { UserMFAStatus, UserRole } from "@domain/identity"
import { noteAttachmentsStore } from "../state/attachments.ts"
import { groupsStore } from "../state/groups.ts"
import { leaveGuard } from "../state/leave.ts"
import { membersStore } from "../state/members.ts"
import { newNoteStore } from "../state/new-note.ts"
import { type NoteItem, notesStore } from "../state/notes.ts"
import { selectionStore } from "../state/selection.ts"
import { sessionState } from "../state/session.ts"
import { tagsStore } from "../state/tags.ts"
import { toasts } from "../state/toasts.ts"
import { NewNoteLayer } from "./AppShell.tsx"
import { noteEditorPageActions, NoteEditorView } from "./NoteEditorView.tsx"

const window = new Window({ url: "http://app.localhost/" })
const NAMES = [
  "document",
  "location",
  "history",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "HTMLElement",
  "HTMLAnchorElement",
  "Element",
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
const realFiles = { ...noteAttachmentsStore }
const realSelect = selectionStore.select
const realToasts = { ...toasts }

const HOME = "0190a000-0000-7000-8000-0000000000a1"
const WORK = "0190a000-0000-7000-8000-0000000000a2"
const NOTE: NoteItem = {
  id: "0190a000-0000-7000-8000-0000000000b1",
  groupId: HOME,
  title: "Packing list",
  body: "Socks",
  tagIds: [],
  version: 1,
  changeSequence: "1",
  createdByUserId: 1,
  updatedByUserId: 1,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
}
const COPY_ID = "0190a000-0000-7000-8000-0000000000b2"
const FILE = {
  id: "0190a000-0000-7000-8000-0000000000c1",
  name: "scan.pdf",
  size: 10,
  type: "application/pdf",
}
const EDITOR = `/notes/${NOTE.id}`
const COPY = `/notes/${COPY_ID}`

/** The creates asked for, in order; each waits until the test answers it. */
let creates: {
  input: { groupId: string; title: string; body?: string }
  made: () => Promise<void>
  refused: () => Promise<void>
}[] = []
let errors = 0
let selected: string[] = []

beforeAll(() => {
  const refuse = () =>
    Promise.resolve(Response.json({ error: { code: "NO", message: "No" } }, { status: 503 }))
  Object.assign(
    globalThis,
    Object.fromEntries(NAMES.map((name) => {
      if (name === "fetch") return [name, refuse]
      const value = (window as unknown as Record<string, unknown>)[name]
      return [
        name,
        typeof value === "function" && !/^[A-Z]/.test(name) ? value.bind(window) : value,
      ]
    })),
  )
  const none = () => Promise.resolve()
  const quickCreate: typeof notesStore.quickCreate = (input) =>
    new Promise((resolve) => {
      const answer = (outcome: Awaited<ReturnType<typeof notesStore.quickCreate>>) =>
        act(async () => {
          resolve(outcome)
          await settle()
        })
      creates.push({
        input,
        made: () =>
          answer({
            note: { ...NOTE, id: COPY_ID, groupId: input.groupId, title: input.title },
          }),
        refused: () => answer({ errors: { title: null, form: null } }),
      })
    })
  Object.assign(notesStore, { open: none, refresh: none, quickCreate })
  Object.assign(tagsStore, { open: none })
  Object.assign(membersStore, { open: none })
  Object.assign(noteAttachmentsStore, { open: none, flush: none })
  Object.assign(toasts, { success: () => {}, error: () => void errors++ })
  selectionStore.select = (groupId: string) => {
    selected.push(groupId)
    selectionStore.groupId.value = groupId
    return Promise.resolve()
  }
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
  Object.assign(notesStore, realNotes)
  Object.assign(tagsStore, realTags)
  Object.assign(membersStore, realMembers)
  Object.assign(noteAttachmentsStore, realFiles)
  Object.assign(toasts, realToasts)
  selectionStore.select = realSelect
  sessionState.value = signedOut
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  newNoteStore.reset()
  notesStore.notes.value = []
  notesStore.editing.value = null
  noteAttachmentsStore.rows.value = []
  groupsStore.groups.value = []
  groupsStore.loading.value = true
  selectionStore.groupId.value = null
  creates = []
  selected = []
  errors = 0
})

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

/** Draws the page of {@link NOTE} with the New note dialog over it, as the signed-in app does. */
async function draw(creating = false) {
  groupsStore.groups.value = [[HOME, "Home"], [WORK, "Work"]].map(([id, name]) =>
    ({ id, name, role: GroupRole.OWNER, changeSequence: "1" }) as typeof groupsStore.groups.value[0]
  )
  groupsStore.loading.value = false
  selectionStore.groupId.value = HOME
  notesStore.notes.value = [NOTE]
  notesStore.editing.value = creating ? null : {
    ...NOTE,
    conflict: false,
    base: { title: NOTE.title, body: NOTE.body, tagIds: NOTE.tagIds },
  }
  const location = memoryLocation({ path: creating ? "/notes/new" : EDITOR, record: true })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() =>
    render(
      <Router hook={location.hook}>
        {creating
          ? (
            <>
              <Route path="/notes/new">
                <NoteEditorView key="new" />
              </Route>
              <Route path={EDITOR}>
                <NoteEditorView key={NOTE.id} noteId={NOTE.id} />
              </Route>
            </>
          )
          : <NoteEditorView noteId={NOTE.id} />}
        <NewNoteLayer navigate={location.navigate} />
      </Router>,
      root!,
    )
  )
  return { path: () => location.history.at(-1), navigate: location.navigate }
}

const type = (body: string) =>
  act(() => {
    notesStore.editing.value = { ...notesStore.editing.value!, body }
  })
const typed = () => notesStore.editing.value?.body
const attach = (status: "uploading" | "waiting" | "ready") =>
  act(() => {
    noteAttachmentsStore.rows.value = [{ ...FILE, status }]
  })
const duplicate = () => act(() => noteEditorPageActions.value!.duplicate!())
/** The open "Leave without saving?" question, if any. */
const question = () =>
  [...document.querySelectorAll("dialog[open]")].find((dialog) =>
    dialog.textContent?.includes("Leave without saving?")
  )
/** Whether it is open. Assert this, not the node: a failed diff of a DOM node takes minutes. */
const asked = () => question() !== undefined
const answer = (choice: "confirm" | "cancel") =>
  act(async () => {
    question()!.querySelector<HTMLElement>(`[data-e2e=confirm-dialog-${choice}]`)!.click()
    await settle()
  })
const leave = () => answer("confirm")
const stay = () => answer("cancel")

it("refreshes files on reconnect and retries without replacing the draft or queued file", async () => {
  const { flush } = noteAttachmentsStore
  const reasons: unknown[] = []
  let retries = 0
  try {
    noteAttachmentsStore.flush = (reason) => Promise.resolve(void reasons.push(reason))
    await draw()
    expect(reasons).toEqual([undefined])
    dispatchEvent(new Event("online"))
    expect(reasons).toEqual([undefined, "online"])
    await type("Socks and gloves")
    noteAttachmentsStore.flush = () => {
      retries++
      noteAttachmentsStore.loading.value = true
      return Promise.resolve()
    }
    await act(() => {
      noteAttachmentsStore.groupId.value = HOME
      noteAttachmentsStore.recordId.value = NOTE.id
      noteAttachmentsStore.error.value = { text: "internal failure" }
    })
    await attach("waiting")
    const section = document.querySelector("[data-e2e=note-attachments]")!
    expect(section.textContent).toContain("Could not load the files")
    expect(section.textContent).not.toContain("internal failure")
    const retry = [...section.querySelectorAll("button")].find((b) =>
      b.textContent === "Try again"
    )!
    expect(retry.type).toBe("button")
    retry.focus()
    await act(() => retry.click())
    await act(() => retry.click())
    expect(retries).toBe(1)
    expect(section.textContent).toContain(FILE.name)
    expect(section.querySelector("[data-e2e=note-attachments-count]") === null).toBe(true)
    await act(() => {
      noteAttachmentsStore.loading.value = false
    })
    expect(document.activeElement === retry).toBe(true)
    await act(() => retry.click())
    expect(retries).toBe(2)
    await act(() => {
      noteAttachmentsStore.loading.value = false
      noteAttachmentsStore.error.value = null
    })
    expect(section.textContent).not.toContain("Try again")
    expect(section.textContent).toContain(FILE.name)
    expect(document.activeElement?.id).toBe("note-attachments-attach")
    expect(typed()).toBe("Socks and gloves")
  } finally {
    noteAttachmentsStore.flush = flush
    noteAttachmentsStore.groupId.value = null
    noteAttachmentsStore.recordId.value = null
    noteAttachmentsStore.error.value = null
    noteAttachmentsStore.loading.value = false
  }
})

describe("a group change in another tab (spy4x/seed#2695)", () => {
  const changed = "Your group changed elsewhere. Save or discard this draft to switch."
  const switchTo = (id: string) =>
    act(() => {
      selectionStore.groupId.value = id
    })
  const loseAccess = () =>
    act(() => {
      groupsStore.groups.value = groupsStore.groups.value.filter((group) => group.id !== HOME)
    })
  const save = () =>
    act(async () => {
      document.querySelector("[data-e2e=note-save]")!.closest("form")!.dispatchEvent(
        new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
      )
      await settle()
    })
  let original: typeof notesStore.open
  let opened: string[] = []
  let writes: string[] = []
  const input = (name: string, value: string) =>
    act(() => {
      const field = document.querySelector<HTMLTextAreaElement>(`[data-e2e=note-${name}]`)!
      field.value = value
      field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
    })
  afterEach(() => {
    Object.assign(notesStore, { open: original, create: realNotes.create, save: realNotes.save })
    notesStore.reset()
    opened = []
    writes = []
  })

  /** Record the same group a save would use, and let the real store reset on a switch. */
  async function editor(creating = false) {
    original = notesStore.open
    notesStore.groupId.value = HOME
    notesStore.open = (id, noteId) => {
      opened.push(id)
      if (id === notesStore.groupId.value) return realNotes.open(id, noteId)
      if (id !== notesStore.groupId.value) notesStore.reset()
      notesStore.groupId.value = id
      return Promise.resolve()
    }
    notesStore.create = () => {
      writes.push(notesStore.groupId.value!)
      notesStore.discardDraft()
      return Promise.resolve(NOTE)
    }
    notesStore.save = () => {
      writes.push(notesStore.groupId.value!)
      return Promise.resolve(true)
    }
    return await draw(creating)
  }

  it("follows a new selection when clean", async () => {
    await editor(true)
    await switchTo(WORK)
    expect(opened).toEqual([HOME, WORK])
  })

  for (const creating of [true, false]) {
    const kind = creating ? "new note" : "edit"
    const write = async () => {
      await input("title", "My title")
      await input("body", "My text")
    }
    it(`keeps focus and saves the ${kind} in its original group before returning to notes`, async () => {
      const { path } = await editor(creating)
      await write()
      const body = document.querySelector<HTMLTextAreaElement>("[data-e2e=note-body]")!
      body.focus()
      await switchTo(WORK)
      expect(opened).toEqual([HOME])
      expect(document.activeElement === body).toBe(true)
      expect(body.value).toBe("My text")
      expect(document.querySelector("[data-e2e=notes-group]")?.textContent).toContain("Home")
      expect(document.querySelector("[role=status]")?.textContent).toContain(changed)
      await save()
      expect(writes).toEqual([HOME])
      expect(path()).toBe("/notes")
      expect(selectionStore.groupId.value).toBe(WORK)
      expect(selected).toEqual([])
    })

    for (const first of ["membership", "selection"]) {
      it(`keeps the ${kind} for copying when access is lost (${first} first)`, async () => {
        await editor(creating)
        await write()
        if (first === "membership") await loseAccess()
        await switchTo(WORK)
        if (first === "selection") await loseAccess()
        expect(root!.textContent).toContain(
          "You no longer have access to this group. Copy your draft before leaving.",
        )
        expect(
          [...root!.querySelectorAll("textarea")].map((field) => [field.value, field.readOnly]),
        )
          .toEqual([["My title", true], ["My text", true]])
        expect(root!.querySelector("form, [data-e2e=notes-group]") === null).toBe(true)
        expect(noteEditorPageActions.value === null).toBe(true)
        let left = false
        await act(() =>
          leaveGuard.navigate(() => {
            left = true
          })
        )
        expect(asked()).toBe(true)
        await stay()
        expect(left).toBe(false)
        await act(() =>
          leaveGuard.navigate(() => {
            left = true
          })
        )
        await leave()
        expect(left).toBe(true)
        expect(opened).toEqual([HOME, WORK])
        expect(writes).toEqual([])
      })
    }
  }

  it("keeps a failed save and clears the notice if selection returns", async () => {
    const { path } = await editor()
    await type("My text")
    await switchTo(WORK)
    notesStore.save = () => Promise.resolve(false)
    expect(typed()).toBe("My text")
    await save()
    expect([typed(), path()]).toEqual(["My text", EDITOR])
    expect(root!.textContent).toContain(changed)
    await switchTo(HOME)
    expect(root!.textContent).not.toContain(changed)
    expect(opened).toEqual([HOME])
  })

  for (const outcome of ["finish", "discard", "switch back", "plan refusal", "content refusal"]) {
    it(`keeps uploads on the saved note and later files separate (${outcome})`, async () => {
      const stub = noteAttachmentsStore.open
      noteAttachmentsStore.open = realFiles.open
      try {
        const { path, navigate } = await editor(true)
        await input("title", NOTE.title)
        const files = noteAttachmentsStore
        const add = (name: string) =>
          act(() => files.add([new File(["a"], name, { type: FILE.type })]))
        await add(FILE.name)
        await switchTo(WORK)
        await save()
        expect(path()).toBe(EDITOR)
        expect(asked()).toBe(false)
        expect(document.querySelector<HTMLTextAreaElement>("#note-title")!.value).toBe(NOTE.title)
        expect([files.groupId.value, files.recordId.value]).toEqual([HOME, NOTE.id])
        expect(files.rows.value.map((row) => row.name)).toEqual([FILE.name])
        if (outcome === "switch back") {
          await switchTo(HOME)
          await attach("ready")
          expect(path()).toBe(EDITOR)
        } else if (outcome === "plan refusal" || outcome === "content refusal") {
          await act(() => {
            if (outcome === "plan refusal") {
              files.plan.value = {
                code: "PLAN_LIMIT_REACHED",
                entitlement: "maxAttachments",
                limit: 100,
                canUpgrade: true,
              }
            } else {
              files.refusals.value = [{
                key: "AttachmentMessages.notReallyPdf",
                values: { name: FILE.name },
              }]
            }
            files.rows.value = []
          })
          expect(path()).toBe(EDITOR)
          expect(root!.textContent).toContain(
            outcome === "plan refusal" ? "has reached its file limit" : "isn't really a PDF",
          )
          expect(root!.textContent).not.toContain(changed)
          expect(files.groupId.value).toBe(HOME)
          await act(() => leaveGuard.navigate(() => navigate("/notes")))
          expect(asked()).toBe(false)
        } else if (outcome === "finish") await attach("ready")
        else {
          await act(() => leaveGuard.navigate(() => {}))
          await stay()
          expect(path()).toBe(EDITOR)
          await act(() => leaveGuard.navigate(() => {}))
          await leave()
        }
        if (outcome !== "switch back") expect(path()).toBe("/notes")
        await act(() => navigate("/notes/new"))
        expect(document.querySelector<HTMLTextAreaElement>("#note-title")!.value).toBe("")
        await add("later.pdf")
        expect(files.groupId.value).toBe(outcome === "switch back" ? HOME : WORK)
        expect(files.recordId.value).toBe(null)
        expect(files.rows.value.map((row) => row.name)).toEqual(["later.pdf"])
      } finally {
        noteAttachmentsStore.open = stub
        await realFiles.open(HOME, null)
      }
    })
  }

  it("keeps waiting files with their group until discarded", async () => {
    await editor()
    await attach("waiting")
    await switchTo(WORK)
    expect(opened).toEqual([HOME])
    await act(() => leaveGuard.navigate(() => {}))
    await leave()
    expect(opened.at(-1)).toBe(WORK)
  })
})

describe("the palette's Duplicate on the note page", () => {
  it("copies at once and ignores repeated Duplicate picks while the copy is pending", async () => {
    const { path } = await draw()
    await duplicate()
    expect(creates).toHaveLength(1)
    await duplicate()
    expect(asked()).toBe(false)
    expect(creates).toHaveLength(1)
    await creates[0].made()
    expect(asked()).toBe(false)
    expect(path()).toBe(COPY)
  })

  it("asks before copying unsaved text, and Stay creates nothing", async () => {
    const { path } = await draw()
    await type("Socks and a hat")
    await duplicate()
    expect(asked()).toBe(true)
    await stay()
    expect([creates.length, typed(), path()]).toEqual([0, "Socks and a hat", EDITOR])
  })

  it("keeps unsaved text on refusal and copies the saved note on retry after Leave", async () => {
    const { path } = await draw()
    await type("Socks and a hat")
    await duplicate()
    expect(asked()).toBe(true)
    expect(creates).toHaveLength(0)
    await leave()
    expect(creates).toHaveLength(1)
    await creates[0].refused()
    expect([errors, typed(), path()]).toEqual([1, "Socks and a hat", EDITOR])
    await duplicate()
    expect(asked()).toBe(true)
    await leave()
    expect(creates.map((create) => create.input.body)).toEqual(["Socks", "Socks"])
    await creates[1].made()
    expect(asked()).toBe(false)
    expect(path()).toBe(COPY)
  })

  it("ignores another pick after an edit but asks before opening the copy", async () => {
    const { path } = await draw()
    await duplicate()
    await type("Socks and a hat")
    await duplicate()
    expect([asked(), creates.length]).toEqual([false, 1])
    await creates[0].made()
    expect(asked()).toBe(true)
    await stay()
    expect([typed(), path()]).toEqual(["Socks and a hat", EDITOR])

    await duplicate()
    await leave()
    await type("Socks, a hat and gloves")
    await creates[1].made()
    expect(asked()).toBe(true)
    await leave()
    expect(path()).toBe(COPY)
  })

  it("asks before the copy opens over a file added while it was made", async () => {
    const { path } = await draw()
    await duplicate()
    await attach("waiting")
    await creates[0].made()
    expect(asked()).toBe(true)
    await stay()
    expect(path()).toBe(EDITOR)
  })

  it("asks again about a second file added after Leave, while the copy was made", async () => {
    const { path } = await draw()
    await attach("waiting")
    await duplicate()
    expect(asked()).toBe(true)
    await leave()
    await act(() => {
      noteAttachmentsStore.rows.value = [
        ...noteAttachmentsStore.rows.value,
        { ...FILE, id: "0190a000-0000-7000-8000-0000000000c2", status: "waiting" },
      ]
    })
    await creates[0].made()
    expect(asked()).toBe(true)
    await leave()
    expect(path()).toBe(COPY)
  })

  it("asks about an unsent file once, also when its upload finishes during the copy", async () => {
    for (const later of ["uploading", "ready"] as const) {
      const { path } = await draw()
      await attach("uploading")
      await duplicate()
      expect(asked()).toBe(true)
      await leave()
      await attach(later)
      await creates.at(-1)!.made()
      expect(asked()).toBe(false)
      expect(path()).toBe(COPY)
      await act(() => render(null, root!))
    }
  })
})

describe("opening a note added in the New note dialog", () => {
  /** Opens the dialog over unsaved or saved text and types a title. */
  async function compose(groupId: string | null = null) {
    await act(() => {
      newNoteStore.show("Buy milk")
      newNoteStore.groupId.value = groupId
    })
  }

  /** Presses Enter in the title, with Ctrl when `open` asks to open the note, and adds it. */
  async function submit(open: boolean) {
    const title = document.querySelector("[data-e2e=new-note-title]")!
    const form = title.closest("form")!
    const send = () =>
      void form.dispatchEvent(
        new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
      )
    // happy-dom names the form itself as the submitter of a bare `requestSubmit()`, which
    // `FormData` then refuses; this submits as a browser does.
    form.requestSubmit = send
    await act(() => {
      if (!open) return send()
      title.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: "Enter",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }) as unknown as Event,
      )
    })
    await creates.at(-1)!.made()
  }

  const addedLine = () =>
    document.querySelector("[data-e2e=new-note-added]")?.textContent?.includes("Buy milk")

  it("Ctrl Enter opens the note at once when nothing is unsaved", async () => {
    const { path } = await draw()
    await compose()
    await submit(true)
    expect(asked()).toBe(false)
    expect([newNoteStore.open.value, path()]).toEqual([false, COPY])
  })

  it("Ctrl Enter asks over unsaved text, and Stay keeps the dialog and the text", async () => {
    const { path } = await draw()
    await type("Socks and a hat")
    await compose(WORK)
    await submit(true)
    expect(asked()).toBe(true)
    await stay()
    expect([newNoteStore.open.value, addedLine(), selected, typed(), path()])
      .toEqual([true, true, [], "Socks and a hat", EDITOR])
  })

  it("Ctrl Enter and Leave selects the note's group, then opens it", async () => {
    const { path } = await draw()
    await type("Socks and a hat")
    await compose(WORK)
    await submit(true)
    expect([asked(), selected]).toEqual([true, []])
    await leave()
    expect([newNoteStore.open.value, selected, path()]).toEqual([false, [WORK], COPY])
  })

  it('"Open note" asks over unsaved text, and opens only after Leave', async () => {
    const { path } = await draw()
    await type("Socks and a hat")
    await compose(WORK)
    await submit(false)
    const open = () =>
      act(() => document.querySelector<HTMLElement>("[data-e2e=new-note-open]")!.click())
    await open()
    expect(asked()).toBe(true)
    await stay()
    expect([newNoteStore.open.value, selected, path()]).toEqual([true, [], EDITOR])
    await open()
    await leave()
    expect([newNoteStore.open.value, selected, path()]).toEqual([false, [WORK], COPY])
  })
})

describe("a write that finishes after its page was left (spy4x/seed#3023)", () => {
  const input = (name: string, value: string) =>
    act(() => {
      const field = document.querySelector<HTMLTextAreaElement>(`[data-e2e=note-${name}]`)!
      field.value = value
      field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
    })
  const save = () =>
    act(() => {
      document.querySelector("[data-e2e=note-save]")!.closest("form")!.dispatchEvent(
        new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
      )
    })
  const created = { ...NOTE, id: COPY_ID, title: "First" }
  const stubs = { open: notesStore.open, attached: noteAttachmentsStore.created }
  let adopted: string[] = []

  beforeEach(() => {
    stubs.open = notesStore.open
    notesStore.open = realNotes.open
    notesStore.groupId.value = HOME
    noteAttachmentsStore.created = (id) => Promise.resolve(void adopted.push(id))
  })
  afterEach(() => {
    Object.assign(notesStore, { open: stubs.open, create: realNotes.create, save: realNotes.save })
    noteAttachmentsStore.created = stubs.attached
    notesStore.reset()
    adopted = []
  })

  /** Starts a create the test answers with the returned function. */
  async function startCreate() {
    const page = await draw(true)
    const answer = Promise.withResolvers<NoteItem | null>()
    notesStore.create = () => answer.promise
    await input("title", created.title)
    await save()
    const finish = () =>
      act(async () => {
        answer.resolve(created)
        await settle()
      })
    return { ...page, finish }
  }

  it("keeps another note's draft open when the create finishes", async () => {
    const { path, navigate, finish } = await startCreate()
    await act(() => leaveGuard.navigate(() => navigate(EDITOR)))
    await leave()
    expect(path()).toBe(EDITOR)
    await input("body", "Socks and gloves")

    await finish()
    expect([path(), typed(), asked()]).toEqual([EDITOR, "Socks and gloves", false])
    expect(adopted).toEqual([])
  })

  it("stays on the page the person went to when the create finishes", async () => {
    const { path, navigate, finish } = await startCreate()
    await act(() => leaveGuard.navigate(() => navigate("/notes")))
    await leave()
    await finish()
    expect(path()).toBe("/notes")
  })

  it("opens the created note when the person stayed", async () => {
    const { path, finish } = await startCreate()
    await finish()
    expect([path(), adopted]).toEqual([`/notes/${COPY_ID}`, [COPY_ID]])
  })

  it("keeps the page the person went to when a save finishes", async () => {
    const { path, navigate } = await draw(true)
    await act(() => navigate(EDITOR))
    const answer = Promise.withResolvers<boolean>()
    notesStore.save = () => answer.promise
    await input("body", "Socks and gloves")
    await save()
    await act(() => leaveGuard.navigate(() => navigate("/notes/new")))
    await leave()
    await input("title", "Second")

    await act(async () => {
      answer.resolve(true)
      await settle()
    })
    expect([path(), notesStore.draft.value.title]).toEqual(["/notes/new", "Second"])
  })
})
