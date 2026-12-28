import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { guestTask } from "./guest-task.ts"
import { configureModules } from "./modules.ts"
import { guestBannerTask } from "./state/guest.ts"
import { type NoteItem, notesStore } from "./state/notes.ts"
import { selectionStore } from "./state/selection.ts"

const GROUP = "0190-group"

describe("the demo guest's task", () => {
  const items = new Map<string, string>()
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  } as Storage
  const on = (path: string) => guestBannerTask(guestTask, 7, path, storage)

  beforeEach(() => {
    selectionStore.groupId.value = GROUP
    notesStore.groupId.value = GROUP
    notesStore.notes.value = [{ id: "first" } as NoteItem, { id: "second" } as NoteItem]
  })

  afterEach(() => {
    items.clear()
    configureModules({})
    selectionStore.groupId.value = null
    notesStore.groupId.value = null
    notesStore.notes.value = []
  })

  it("opens the selected group's first loaded note", () => {
    expect(on("/notes")).toEqual({ href: "/notes/first", message: "GuestScreens.demoTask" })
  })

  it("waits while the loaded notes are another group's", () => {
    selectionStore.groupId.value = "0190-other"
    expect(on("/notes")).toBeNull()
  })

  it("waits while the group has no note loaded", () => {
    notesStore.notes.value = []
    expect(on("/notes")).toBeNull()
  })

  it("asks nothing with the notes off", () => {
    configureModules({ notes: false })
    expect(on("/overview")).toBeNull()
  })

  it("is not done by the page that writes a new note", () => {
    on("/notes/new")
    expect(on("/notes")).toEqual({ href: "/notes/first", message: "GuestScreens.demoTask" })
  })

  it("is gone on a note's page and stays gone after it", () => {
    expect(on("/notes/second")).toBeNull()
    expect(on("/notes")).toBeNull()
  })
})
