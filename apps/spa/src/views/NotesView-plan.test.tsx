/**
 * The notes list and a note's page under a plan that lets no note be made, wired to the app's
 * stores in a browser DOM (happy-dom). The billing store answers from the test, the onboarding store holds a new account's
 * answer, and every other read the page starts gets a refusal, so the page never reaches a server.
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
import type { ApiResult } from "@spy4x/platform/api"
import type { Plan } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { type OnboardingStatus, UserMFAStatus, UserRole } from "@domain/identity"
import { LIST_GLOBALS } from "@ui/shell/list-testing.ts"
import { GROUP_PATHS } from "@ui/shell/progressive.tsx"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_PRO_PLAN,
  testLimits,
} from "../../../../libs/domain/billing/test-plans.ts"
import { configureSelling } from "../native-app.ts"
import { createBillingStore } from "../state/billing.ts"
import { groupsStore } from "../state/groups.ts"
import { membersStore } from "../state/members.ts"
import { notesStore } from "../state/notes.ts"
import { onboardingStore } from "../state/onboarding.ts"
import { selectionStore } from "../state/selection.ts"
import { sessionState } from "../state/session.ts"
import { tagsStore } from "../state/tags.ts"
import { toasts } from "../state/toasts.ts"
import { noteEditorPageActions, NoteEditorView } from "./NoteEditorView.tsx"
import { NotesView } from "./NotesView.tsx"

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
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "fetch",
  "CSS",
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const signedOut = sessionState.value
const realOnboarding = { ...onboardingStore }
const realNotes = { ...notesStore }
const realTags = { ...tagsStore }
const realMembers = { ...membersStore }

const fresh: OnboardingStatus = {
  steps: {
    emailVerified: false,
    noteCreated: false,
    memberInvited: false,
    notificationsOn: false,
    twoFactorOn: false,
  },
  dismissed: false,
  tourSeen: false,
}

const GROUP = "0190a000-0000-7000-8000-0000000000a1"
const NOTE = {
  id: `0190a000-0000-7000-8000-0000000000b1`,
  groupId: GROUP,
  title: `Groceries`,
  body: ``,
  tagIds: [],
  version: 1,
  changeSequence: `1`,
  createdByUserId: 1,
  updatedByUserId: 1,
  createdAt: `2026-10-01T00:00:00.000Z`,
  updatedAt: `2026-10-01T00:00:00.000Z`,
}
/** A catalog whose free plan allows nothing: no note, no file, no member but the owner. */
const NOTHING: Plan[] = [
  {
    ...TEST_FREE_PLAN,
    entitlements: { ...TEST_FREE_PLAN.entitlements, limits: testLimits(0, { maxMembers: 1 }) },
  },
  TEST_PRO_PLAN,
]
const BILLING = {
  enabled: true,
  planId: TEST_FREE_PLAN.id,
  status: 1,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  trialEnd: null,
  notice: null,
  canManage: true,
  subscribed: false,
  hasCustomer: false,
  seatPrice: null,
  period: null,
  gift: null,
}

beforeAll(() => {
  const refuse = () =>
    Promise.resolve(Response.json({ error: { code: "NO", message: "No" } }, { status: 503 }))
  Object.assign(
    globalThis,
    LIST_GLOBALS,
    Object.fromEntries(NAMES.map((name) => {
      if (name === "fetch") return [name, refuse]
      const value = (window as unknown as Record<string, unknown>)[name]
      return [
        name,
        typeof value === "function" && !/^[A-Z]/.test(name) ? value.bind(window) : value,
      ]
    })),
  )
  // The list reads nothing: it is empty and loaded, so its empty state shows.
  const none = () => Promise.resolve()
  Object.assign(notesStore, { open: none, refresh: none })
  Object.assign(tagsStore, { open: none })
  Object.assign(membersStore, { open: none })
  Object.assign(onboardingStore, {
    status: signal(fresh),
    visible: signal(true),
    open: none,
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
  Object.assign(notesStore, realNotes)
  Object.assign(tagsStore, realTags)
  Object.assign(membersStore, realMembers)
  Object.assign(onboardingStore, realOnboarding)
  sessionState.value = signedOut
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  notesStore.groupId.value = null
  notesStore.notes.value = []
  notesStore.editing.value = null
  notesStore.undo.value = null
  groupsStore.groups.value = []
  groupsStore.loading.value = true
  selectionStore.groupId.value = null
  configureSelling()
})

/**
 * Draws `/notes`, or the page of the note `noteId`, for a person of `role` in a group whose billing
 * answers `answer`: a read billing (on the given plan), a failed read, or one that never ends.
 * Returns the billing reads made.
 */
async function draw(
  { role = GroupRole.OWNER, plans = NOTHING, answer = { planId: TEST_FREE_PLAN.id }, noteId }: {
    role?: GroupRole
    plans?: readonly Plan[]
    answer?: { planId: string } | "fail" | "pending"
    noteId?: string
  } = {},
) {
  const reads: string[] = []
  const billing = createBillingStore(<T,>(url: string) => {
    reads.push(url)
    if (answer === "fail") return Promise.reject(new Error("offline"))
    if (answer === "pending") return new Promise<ApiResult<T>>(() => {})
    const data = { billing: { ...BILLING, ...answer } }
    return Promise.resolve({ ok: true, status: 200, data } as ApiResult<T>)
  }, () => {})
  groupsStore.groups.value = [
    { id: GROUP, name: `Home`, role, changeSequence: `1` } as typeof groupsStore.groups.value[0],
  ]
  groupsStore.loading.value = false
  selectionStore.groupId.value = GROUP
  notesStore.groupId.value = GROUP
  const { hook } = memoryLocation({ path: noteId ? `/notes/${noteId}` : "/notes" })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() =>
    render(
      <Router hook={hook}>
        {noteId
          ? <NoteEditorView noteId={noteId} planSources={{ plans, billing }} />
          : <NotesView planSources={{ plans, billing }} />}
      </Router>,
      root!,
    )
  )
  // The reads the page made; then one more, so the page has drawn the answer.
  const made = [...reads]
  if (made.length > 0 && answer !== "pending") await act(() => billing.load(GROUP))
  return { reads: made, html: root.innerHTML }
}

/** Whether the first-steps card lists "Write your first note" (only the next step has a link). */
const noteStep = () =>
  root!.querySelector(`[data-e2e=onboarding]`)!.textContent!.includes(`Write your first note`)
const has = (html: string, hook: string) => html.includes(`data-e2e="${hook}"`)

describe("NotesView under a plan that lets no note be made", () => {
  it("offers the owner Choose a plan in place of New note, and no note step", async () => {
    const { html, reads } = await draw()

    expect(reads).toEqual([`/api/groups/${GROUP}/billing`])
    expect(has(html, `note-new`)).toBe(false)
    expect(has(html, `note-new-empty`)).toBe(false)
    expect(root!.querySelector(`[data-e2e=notes-choose-plan]`)?.getAttribute(`href`))
      .toBe(GROUP_PATHS.billing(GROUP))
    expect(noteStep()).toBe(false)
  })

  it("offers the owner no action where the app sells nothing", async () => {
    configureSelling(false)
    const { html } = await draw()

    expect(has(html, `note-new`)).toBe(false)
    expect(has(html, `note-new-empty`)).toBe(false)
    expect(has(html, `notes-choose-plan`)).toBe(false)
  })

  it("offers a writer who is not the owner no action", async () => {
    const { html } = await draw({ role: GroupRole.EDITOR })

    expect(has(html, `note-new`)).toBe(false)
    expect(has(html, `note-new-empty`)).toBe(false)
    expect(has(html, `notes-choose-plan`)).toBe(false)
  })

  it("offers a guest no Choose a plan", async () => {
    const signedIn = sessionState.value
    sessionState.value = { ...signedIn, user: { ...signedIn.user!, guestSince: new Date() } }
    try {
      const { html } = await draw()

      expect(has(html, `note-new`)).toBe(false)
      expect(has(html, `notes-choose-plan`)).toBe(false)
    } finally {
      sessionState.value = signedIn
    }
  })

  it("lists the notes with no New note", async () => {
    notesStore.notes.value = [NOTE]
    const { html } = await draw()

    expect(html).toContain(`Groceries`)
    expect(has(html, `note-new`)).toBe(false)
  })

  it("says a note was deleted, with Undo only on a plan that lets it come back", async () => {
    const undoOffered = async (planId: string) => {
      notesStore.undo.value = { id: NOTE.id, title: NOTE.title, until: Date.now() + 10_000 }
      await draw({ answer: { planId } })
      const [toast] = toasts.list.value
      await act(() => render(null, root!))
      return [toast.dataE2E, toast.action?.dataE2E]
    }

    expect(await undoOffered(TEST_PRO_PLAN.id)).toEqual([`note-undo-toast`, `note-undo`])
    expect(await undoOffered(TEST_FREE_PLAN.id)).toEqual([`note-undo-toast`, undefined])
  })

  it("leaves Duplicate and Attach out of an open note's palette commands", async () => {
    const commands = async (planId: string) => {
      const { title, body, tagIds } = NOTE
      const text = { title, body, tagIds }
      notesStore.notes.value = [NOTE]
      notesStore.editing.value = { ...text, id: NOTE.id, version: 1, conflict: false, base: text }
      await draw({ answer: { planId }, noteId: NOTE.id })
      const offered = Object.keys(noteEditorPageActions.value ?? {}).sort()
      await act(() => render(null, root!))
      return offered
    }

    expect(await commands(TEST_PRO_PLAN.id)).toEqual([`attach`, `copyLink`, `delete`, `duplicate`])
    expect(await commands(TEST_FREE_PLAN.id)).toEqual([`copyLink`, `delete`])
  })

  for (
    const [state, options] of [
      [`on a paid plan`, { answer: { planId: TEST_PRO_PLAN.id } }],
      [`while its billing is still being read`, { answer: "pending" }],
      [`when its billing could not be read`, { answer: "fail" }],
    ] as const
  ) {
    it(`offers New note and the note step as today ${state}`, async () => {
      const { html } = await draw(options)

      expect(has(html, `note-new`)).toBe(true)
      expect(has(html, `note-new-empty`)).toBe(true)
      expect(has(html, `notes-choose-plan`)).toBe(false)
      expect(noteStep()).toBe(true)
    })
  }

  it("reads no billing and offers New note when no plan of the catalog has a cap of 0", async () => {
    const { html, reads } = await draw({ plans: TEST_PLANS })

    expect(reads).toEqual([])
    expect(has(html, `note-new`)).toBe(true)
    expect(has(html, `note-new-empty`)).toBe(true)
  })
})
