/**
 * What the two forms that create a note say when the group's plan has no room for one more: the New
 * note dialog and the `/notes/new` page, wired to the app's stores in a browser DOM (happy-dom).
 * The test answers each billing read itself; every other read the page starts is refused, so the
 * page never reaches a server.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { type ComponentChild, render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { type GroupBilling, type Plan, type PlanRefusal, toGroupBilling } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { UserMFAStatus, UserRole } from "@domain/identity"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_PRO_PLAN,
  TEST_USER_PLAN,
  testLimits,
} from "../../../../libs/domain/billing/test-plans.ts"
import { noteAttachmentsStore } from "../state/attachments.ts"
import { groupsStore } from "../state/groups.ts"
import { leaveGuard } from "../state/leave.ts"
import { membersStore } from "../state/members.ts"
import { newNoteStore } from "../state/new-note.ts"
import { type NoteItem, notesStore } from "../state/notes.ts"
import { selectionStore } from "../state/selection.ts"
import { sessionState } from "../state/session.ts"
import { tagsStore } from "../state/tags.ts"
import { NewNoteLayer } from "./AppShell.tsx"
import { NoteEditorView } from "./NoteEditorView.tsx"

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
  "Event",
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
const WORK = "0190a000-0000-7000-8000-0000000000a2"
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
const CAP = TEST_FREE_PLAN.entitlements.limits.maxNotes!
/** The refusal the server sends for a note over the cap. */
const REFUSED: PlanRefusal = {
  code: "PLAN_LIMIT_REACHED",
  entitlement: "maxNotes",
  limit: CAP,
  canUpgrade: true,
}
/** A catalog where no plan caps the notes. */
const UNCAPPED: Plan[] = [
  { ...TEST_FREE_PLAN, entitlements: { ...TEST_FREE_PLAN.entitlements, limits: testLimits(null) } },
  TEST_PRO_PLAN,
]

/** The owner's billing of a group on Free that holds `notesUsed` notes. */
const holding = (notesUsed: number): GroupBilling => ({
  ...toGroupBilling(null, GroupRole.OWNER, true, false, new Date(), 7, 1),
  notesUsed,
})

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
  Object.assign(notesStore, {
    open: none,
    refresh: none,
    quickCreate: () => Promise.resolve({ note: NOTE }),
  })
  Object.assign(tagsStore, { open: none })
  Object.assign(membersStore, { open: none })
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
  sessionState.value = signedOut
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  newNoteStore.reset()
  notesStore.reset()
  groupsStore.groups.value = []
  groupsStore.loading.value = true
  selectionStore.groupId.value = null
})

/** The billing reads the page made, in order; each waits until the test answers it. */
interface Reads {
  groups: string[]
  answer(index: number, billing: GroupBilling | null): Promise<void>
}

/** Draws what `page` makes of the plan sources, for a person of `role` in the groups Home and Work. */
async function draw(
  page: (planSources: {
    plans: readonly Plan[]
    read: (groupId: string) => Promise<GroupBilling | null>
  }) => ComponentChild,
  { role = GroupRole.OWNER, plans = TEST_PLANS as readonly Plan[] } = {},
): Promise<Reads> {
  const groups: string[] = []
  const answers: ((billing: GroupBilling | null) => void)[] = []
  const read = (groupId: string) => {
    groups.push(groupId)
    return new Promise<GroupBilling | null>((resolve) => void answers.push(resolve))
  }
  groupsStore.groups.value = [[HOME, "Home"], [WORK, "Work"]].map(([id, name]) =>
    ({ id, name, role, changeSequence: "1" }) as typeof groupsStore.groups.value[0]
  )
  groupsStore.loading.value = false
  selectionStore.groupId.value = HOME
  const { hook } = memoryLocation({ path: "/notes/new" })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() => render(<Router hook={hook}>{page({ plans, read })}</Router>, root!))
  return {
    groups,
    answer: (index, billing) =>
      act(async () => {
        answers[index](billing)
        await Promise.resolve()
      }),
  }
}

const editor =
  (noteId: string | null = null) =>
  (sources: Parameters<typeof NoteEditorView>[0]["planSources"]) => (
    <NoteEditorView noteId={noteId} planSources={sources} />
  )
const dialog = (sources: Parameters<typeof NewNoteLayer>[0]["planSources"]) => (
  <NewNoteLayer navigate={() => {}} planSources={sources} />
)
/** The text of every plan notice on the page. */
const notices = () =>
  [...document.querySelectorAll("[data-e2e=plan-refusal]")].map((box) => box.textContent ?? "")
const open = () => act(() => newNoteStore.show())

describe("moving and deleting an existing note", () => {
  beforeEach(() => {
    notesStore.editing.value = {
      ...NOTE,
      conflict: false,
      base: { title: NOTE.title, body: NOTE.body, tagIds: NOTE.tagIds },
    }
  })

  it("locks the title, body and tags during a move and unlocks them on refusal", async () => {
    tagsStore.tags.value = [{ ...NOTE, name: "Food", color: "#123456" }]
    await draw(editor(NOTE.id))
    const locked = () =>
      ["#note-title", "#note-body", "[data-e2e=note-tags-picker] button"].map((selector) =>
        document.querySelector(selector)!.closest("fieldset[disabled]") !== null
      )
    await act(() => {
      notesStore.moving.value = true
    })
    expect(locked()).toEqual([true, true, true])
    await act(() => {
      notesStore.moveError.value = "NoteMessages.move"
      notesStore.moving.value = false
    })
    expect(locked()).toEqual([false, false, false])
  })

  afterEach(() => {
    tagsStore.tags.value = []
  })

  for (const listed of [true, false]) {
    it(`Delete names the saved note ${listed ? "on" : "off"} the list after a draft rename`, async () => {
      if (listed) notesStore.notes.value = [{ ...NOTE, title: "Updated groceries" }]
      await draw(editor(NOTE.id))
      await act(() => {
        const title = document.querySelector<HTMLTextAreaElement>("#note-title")!
        title.value = "Unsaved"
        title.dispatchEvent(new Event("input", { bubbles: true }))
      })
      expect(notesStore.editing.value!.title).toBe("Unsaved")
      await act(() => document.querySelector<HTMLElement>("[data-e2e=note-menu]")!.click())
      await act(() => document.querySelector<HTMLElement>("[data-e2e=note-delete]")!.click())
      const dialog = document.querySelector("[data-e2e=note-delete-dialog]")!
      expect(dialog.textContent).toContain(listed ? "Updated groceries" : "Groceries")
      expect(dialog.textContent).not.toContain("Unsaved")
    })
  }
})

describe("leaving an existing note", () => {
  let stub: typeof notesStore.open
  const other = { ...NOTE, id: "0190a000-0000-7000-8000-0000000000b2" }
  const leave = () => act(() => leaveGuard.navigate(() => render(null, root!)))
  const discard = () =>
    act(() => document.querySelector<HTMLElement>("[data-e2e=confirm-dialog-confirm]")!.click())

  beforeEach(async () => {
    stub = notesStore.open
    notesStore.open = realNotes.open
    notesStore.groupId.value = HOME
    notesStore.notes.value = [NOTE, other]
    await draw(editor(NOTE.id))
    await act(() => {
      notesStore.editing.value = { ...notesStore.editing.value!, title: "Changed", body: "Draft" }
      notesStore.editErrors.value = { title: "Invalid", form: null }
    })
    await leave()
  })

  afterEach(() => {
    notesStore.open = stub
  })

  it("keeps edits on Stay and reopens the saved note after Discard", async () => {
    await act(() =>
      document.querySelector<HTMLElement>("[data-e2e=confirm-dialog-cancel]")!.click()
    )
    expect(notesStore.editing.value?.body).toBe("Draft")
    await leave()
    await discard()
    expect(notesStore.editing.value?.title).toBe("Groceries")
    await notesStore.open(HOME, NOTE.id)
    expect(notesStore.editing.value?.title).toBe("Groceries")
    expect(notesStore.editing.value?.body).toBe("")
    expect(notesStore.editErrors.value.title).toBeNull()
    expect(notesStore.unsaved.value).toBe(false)
  })

  it("does not discard another note opened while confirmation was pending", async () => {
    await act(() => {
      void notesStore.open(HOME, other.id)
      notesStore.editing.value = { ...notesStore.editing.value!, title: "Keep this" }
    })
    await discard()
    expect(notesStore.editing.value?.title).toBe("Keep this")
  })
})

it(`offers Billing at the file cap only while the editor owns the group`, async () => {
  await draw(editor())
  await act(() => {
    noteAttachmentsStore.usage.value = {
      files: 1,
      maxFiles: 1,
      bytes: 100,
      maxBytes: null,
      maxPerRecord: 10,
      maxFileBytes: 1024,
    }
  })
  const notice = `[data-entitlement=maxAttachments]`
  expect(document.querySelector(`${notice} a`)?.getAttribute(`href`)).toContain(HOME)
  await act(() => {
    groupsStore.groups.value = groupsStore.groups.value.map((group) => ({
      ...group,
      role: GroupRole.EDITOR,
    }))
  })
  expect(document.querySelector(`${notice} a`) === null).toBe(true)
  expect(document.querySelector(`${notice} [data-e2e=plan-refusal-ask-owner]`) !== null).toBe(true)
})

describe("the New note page of a group at its note cap", () => {
  it("says so in a status region before anything is typed, and leaves the form usable", async () => {
    const { groups, answer } = await draw(editor())
    const region = document.querySelector("[data-e2e=note-full]")!
    expect([region.getAttribute("role"), region.textContent]).toEqual(["status", ""])

    await answer(0, holding(CAP))
    expect(groups).toEqual([HOME])
    expect(region.textContent).toContain(`up to ${CAP} notes`)
    expect(document.activeElement?.getAttribute("data-e2e")).not.toBe("plan-refusal")
    expect(document.querySelector<HTMLInputElement>("[data-e2e=note-title]")!.disabled).toBe(false)
  })

  it("says nothing one note below the cap, or when the read fails", async () => {
    for (const billing of [holding(CAP - 1), null]) {
      const { answer } = await draw(editor())
      await answer(0, billing)
      expect(notices()).toEqual([])
      await act(() => render(null, root!))
    }
  })

  it("uses the owner's lifting personal plan for the advance note cap notice", async () => {
    const ownerPlan: Plan = {
      ...TEST_USER_PLAN,
      entitlements: {
        features: { memberRoles: true },
        limits: testLimits(null, { maxNotes: 25 }),
      },
    }
    const plans = [TEST_FREE_PLAN, TEST_PRO_PLAN, ownerPlan]
    const { answer } = await draw(editor(), { plans })
    await answer(0, { ...holding(CAP), ownerPlanId: ownerPlan.id })
    expect(notices()).toEqual([])
    await act(() => render(null, root!))

    const full = await draw(editor(), { plans })
    await full.answer(0, { ...holding(25), ownerPlanId: ownerPlan.id })
    expect(notices()[0]).toContain("up to 25 notes")
  })

  it("gives way to the refusal of a save, which takes focus", async () => {
    const { answer } = await draw(editor())
    await answer(0, holding(CAP))
    await act(() => {
      notesStore.createErrors.value = { title: null, form: null, plan: REFUSED }
    })
    expect(notices()).toHaveLength(1)
    expect(document.querySelector("[data-e2e=note-full]")!.textContent).toBe("")
    expect(document.activeElement?.getAttribute("data-e2e")).toBe("plan-refusal")
  })

  it("stays out of the way while a refused save is sent again", async () => {
    const { answer } = await draw(editor())
    await answer(0, holding(CAP))
    await act(() => {
      notesStore.creating.value = true
    })
    expect(notices()).toEqual([])
    await act(() => {
      notesStore.creating.value = false
    })
    expect(notices()).toHaveLength(1)
  })

  it("drops the answer about a group the person has left", async () => {
    const { groups, answer } = await draw(editor())
    await act(() => {
      selectionStore.groupId.value = WORK
    })
    expect(groups).toEqual([HOME, WORK])
    await answer(1, holding(CAP - 1))
    await answer(0, holding(CAP))
    expect(notices()).toEqual([])
  })

  it("reads nothing for an existing note, a viewer, or a catalog with no note cap", async () => {
    for (
      const [page, options] of [
        [editor(NOTE.id), {}],
        [editor(), { role: GroupRole.VIEWER }],
        [editor(), { plans: UNCAPPED }],
      ] as const
    ) {
      expect((await draw(page, options)).groups).toEqual([])
      await act(() => render(null, root!))
    }
  })
})

describe("the New note dialog of a group at its note cap", () => {
  /** Switches groups through the dialog after Home refused the draft. */
  async function switchAfterRefusal() {
    const { answer } = await draw(dialog)
    await act(() => newNoteStore.show("Draft"))
    await answer(0, holding(CAP))
    await act(() => {
      newNoteStore.errors.value = { plan: REFUSED }
    })
    expect(notices()[0]).toContain("Home")
    const group = document.querySelector<HTMLSelectElement>("[data-e2e=new-note-group]")!
    await act(() => {
      group.focus()
      group.value = WORK
      group.dispatchEvent(new Event("change", { bubbles: true }))
    })
    return { answer, group }
  }

  it("drops a refused add when choosing a group with room and keeps the draft", async () => {
    const { answer, group } = await switchAfterRefusal()
    expect(notices()).toEqual([])
    await answer(1, holding(CAP - 1))
    expect(notices()).toEqual([])
    const title = document.querySelector<HTMLInputElement>("[data-e2e=new-note-title]")!
    expect(title.value).toBe("Draft")
    expect(document.activeElement === group).toBe(true)
  })

  it("shows only the new group's advance notice when both groups are full", async () => {
    const { answer, group } = await switchAfterRefusal()
    await answer(1, holding(CAP))
    expect(notices()).toHaveLength(1)
    expect(document.querySelector("[data-e2e=new-note-full]")!.textContent).toContain("Work")
    expect(document.activeElement === group).toBe(true)
  })

  it("reads nothing until it opens, then says so and names the group", async () => {
    const { groups, answer } = await draw(dialog)
    expect(groups).toEqual([])
    await open()
    expect(groups).toEqual([HOME])
    await answer(0, holding(CAP))
    expect(notices()).toHaveLength(1)
    expect(notices()[0]).toContain("Home")
  })

  it("says nothing one note below the cap", async () => {
    const { answer } = await draw(dialog)
    await open()
    await answer(0, holding(CAP - 1))
    expect(notices()).toEqual([])
  })

  it("asks again about another group, and drops a late answer about the first", async () => {
    const { groups, answer } = await draw(dialog)
    await open()
    await act(() => {
      newNoteStore.groupId.value = WORK
    })
    expect(groups).toEqual([HOME, WORK])
    await answer(0, holding(CAP))
    expect(notices()).toEqual([])
  })

  it("takes the notice down at once when another group is chosen", async () => {
    const { answer } = await draw(dialog)
    await open()
    await answer(0, holding(CAP))
    await act(() => {
      newNoteStore.groupId.value = WORK
    })
    expect(notices()).toEqual([])
  })

  it("reads again at each opening, so a note deleted since makes room", async () => {
    const { groups, answer } = await draw(dialog)
    await open()
    await answer(0, holding(CAP))
    await act(() => newNoteStore.close())
    await open()
    expect(groups).toEqual([HOME, HOME])
    expect(notices()).toEqual([])
    await answer(1, holding(CAP - 1))
    expect(notices()).toEqual([])
  })

  it("drops an answer that comes after it closed, also when it is open again", async () => {
    const { answer } = await draw(dialog)
    await open()
    await act(() => newNoteStore.close())
    await open()
    await answer(0, holding(CAP))
    expect(notices()).toEqual([])
  })

  it("says so after an add in it takes the last place", async () => {
    const { groups, answer } = await draw(dialog)
    await open()
    await answer(0, holding(CAP - 1))
    await act(async () => void await newNoteStore.add({ id: HOME, name: "Home" }))
    expect(groups).toEqual([HOME, HOME])
    await answer(1, holding(CAP))
    expect(notices()).toHaveLength(1)
  })
})
