import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render as mountDom } from "preact"
import { act } from "preact/test-utils"
import { renderToString } from "preact-render-to-string"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { type GroupBilling, PRO_PLAN_ID } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { GroupTab } from "@ui/groups/group-editor-screen.tsx"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import appDe from "@i18n/app/de.ts"
import appEn from "@i18n/app/en.ts"
import appRu from "@i18n/app/ru.ts"
import { billingStore } from "../state/billing.ts"
import { groupsStore } from "../state/groups.ts"
import { leaveGuard } from "../state/leave.ts"
import { createInvitationsStore, invitationsStore } from "../state/invitations.ts"
import { membersStore } from "../state/members.ts"
import {
  createAndOpen,
  GroupEditorView,
  GroupTransfer,
  saveAndAnnounce,
  transferAndRefresh,
} from "./GroupEditorView.tsx"
import { type ChoicePorts, runChoice } from "./palette-choice.ts"

const known = {
  id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001",
  name: "Secret Team",
  role: GroupRole.ADMIN,
  authorizationRevision: "1",
  changeSequence: "1",
  updatedAt: "2026-10-02T00:00:00.000Z",
}
const strangerId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111999"
const subscribed: GroupBilling = {
  enabled: true,
  planId: PRO_PLAN_ID,
  ownerPlanId: null,
  status: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  cancelAt: null,
  canManage: true,
  subscribed: true,
  hasCustomer: true,
  trialEnd: null,
  notice: null,
  owned: false,
  seatPrice: null,
  founding: false,
  foundingOffer: null,
  period: null,
  gift: null,
  referralCode: null,
  products: [],
  purchases: [],
  notesUsed: null,
  membersUsed: null,
}
const notice =
  "Your subscription ends at the end of the current billing period, and the new owner chooses a plan."

/** The transfer dialog's body on the server, for the group `known` held by its owner. */
const renderTransfer = () =>
  renderToString(
    <GroupTransfer
      groupId={known.id}
      group={{ ...known, role: GroupRole.OWNER }}
      onClose={() => {}}
    />,
  )

/** The view on the server: the router needs a path, because there is no `location`. */
const render = (groupId: string | null, tab = GroupTab.GENERAL) =>
  renderToString(
    <Router ssrPath="/">
      <GroupEditorView groupId={groupId} tab={tab} />
    </Router>,
  )

describe("GroupEditorView", () => {
  afterEach(() => {
    groupsStore.reset()
    membersStore.reset()
    billingStore.reset()
    invitationsStore.reset()
  })

  it("says the group does not exist, and shows no other group, for an address that names a group the person is not in", () => {
    groupsStore.groups.value = [known]
    // The list has been read: until then the page cannot say which groups exist.
    groupsStore.loading.value = false

    const html = render(strangerId)

    expect(html).toContain("This group does not exist.")
    expect(html).not.toContain("Secret Team")
    expect(html).not.toContain("Admin")
  })

  it("shows the group's name and role when the address names a group in the list", () => {
    groupsStore.groups.value = [known]

    const html = render(known.id)

    expect(html).toContain("Secret Team")
    expect(html).toContain("Admin")
  })

  it("draws the create page with empty fields and Create group for no group id", () => {
    groupsStore.groups.value = [known]

    const html = render(null)

    expect(html).toContain("New group")
    expect(html).toContain(`data-e2e="group-create"`)
    // An empty value renders as a bare `value` attribute.
    expect(html).toMatch(/<input data-e2e="group-name"[^>]* value /)
    expect(html).not.toContain("Secret Team")
  })

  it("shows what was typed for this group, and the saved group when the draft is another's", () => {
    groupsStore.groups.value = [known]
    groupsStore.edit(known.id, {
      name: "Crew",
      description: "",
      color: null,
      emoji: "",
      timeZone: "UTC",
    })

    expect(render(known.id)).toMatch(/<input [^>]*data-e2e="group-name"[^>]*value="Crew"/)
    expect(render(known.id)).toContain(`data-e2e="group-save"`)

    groupsStore.edit(strangerId, {
      name: "Crew",
      description: "",
      color: null,
      emoji: "",
      timeZone: "UTC",
    })
    expect(render(known.id)).toMatch(/<input [^>]*data-e2e="group-name"[^>]*value="Secret Team"/)
    expect(render(known.id)).not.toContain(`data-e2e="group-save"`)
  })

  it("shows the error, not a loading message, when the first read failed and nothing is held", () => {
    groupsStore.loadError.value =
      "We could not load your groups. Check your connection and try again."

    const html = render(known.id)

    expect(html).toContain("We could not load your groups. Check your connection and try again.")
    expect(html).not.toContain("Loading the group…")
  })

  it("shows the members the store holds for this group, and never another group's", () => {
    groupsStore.groups.value = [known]
    membersStore.members.value = [{
      userId: 2,
      name: "Vera Viewer",
      email: null,
      role: GroupRole.VIEWER,
      joinedAt: "2026-10-01T00:00:00.000Z",
      isYou: false,
    }]

    membersStore.groupId.value = strangerId
    expect(render(known.id, GroupTab.MEMBERS)).not.toContain("Vera Viewer")

    membersStore.groupId.value = known.id
    expect(render(known.id, GroupTab.MEMBERS)).toContain("Vera Viewer")
  })

  it("links Invite to the group's invitation page, and offers no invite dialog", () => {
    groupsStore.groups.value = [known]

    const html = render(known.id, GroupTab.MEMBERS)

    const invite = html.match(/<a[^>]*data-e2e="invite-open"[^>]*>/)?.[0] ?? ""
    expect(invite).toContain(`href="/groups/${known.id}/invitations/new"`)
    expect(html).not.toContain("invite-dialog")
  })

  it("offers the owner every other member of this group to transfer it to", () => {
    const vera = {
      userId: 2,
      name: "Vera Viewer",
      email: null,
      role: GroupRole.VIEWER,
      joinedAt: "2026-10-01T00:00:00.000Z",
      isYou: false,
    }
    membersStore.groupId.value = known.id
    membersStore.members.value = [{
      ...vera,
      userId: 1,
      name: "Olga Owner",
      role: GroupRole.OWNER,
      isYou: true,
    }, vera]

    membersStore.groupId.value = strangerId
    expect(renderTransfer()).not.toContain(`data-e2e="group-section-transfer"`)

    membersStore.groupId.value = known.id
    const html = renderTransfer()
    expect(html).toContain(`data-e2e="group-section-transfer"`)
    expect(html).toMatch(/<option[^>]*value="2"[^>]*>Vera Viewer<\/option>/)
    expect(html).not.toMatch(/<option[^>]*>Olga Owner<\/option>/)
  })

  it("explains the end of the subscription only when transferring the subscribed group", () => {
    groupsStore.groups.value = [{ ...known, role: GroupRole.OWNER }]
    membersStore.groupId.value = known.id
    membersStore.members.value = [
      {
        userId: 1,
        name: "Olga Owner",
        email: null,
        role: GroupRole.OWNER,
        joinedAt: "2026-10-01T00:00:00.000Z",
        isYou: true,
      },
      {
        userId: 2,
        name: "Vera Viewer",
        email: null,
        role: GroupRole.VIEWER,
        joinedAt: "2026-10-01T00:00:00.000Z",
        isYou: false,
      },
    ]

    expect(render(known.id)).toContain("group-transfer-open")
    expect(renderTransfer()).not.toContain(notice)
    billingStore.current.value = { groupId: strangerId, billing: subscribed }
    expect(renderTransfer()).not.toContain(notice)
    billingStore.current.value = { groupId: known.id, billing: subscribed }
    const html = renderTransfer()
    expect(html).toContain(notice)
    expect(html.indexOf(notice)).toBeGreaterThan(html.indexOf("group-transfer-explanation"))
    expect(html.indexOf(notice)).toBeLessThan(html.indexOf("New owner"))
    expect(render(known.id)).not.toContain("group-transfer-why")
    billingStore.current.value = {
      groupId: known.id,
      billing: { ...subscribed, subscribed: false },
    }
    expect(renderTransfer()).not.toContain(notice)
  })
})

describe("transferAndRefresh", () => {
  it("reads the groups again after a transfer that worked, so the new role shows", async () => {
    let reads = 0
    const moved = await transferAndRefresh(
      { transfer: () => Promise.resolve(true) },
      { refreshFromUser: () => Promise.resolve(void reads++) },
    )

    expect(moved).toBe(true)
    expect(reads).toBe(1)
  })

  it("leaves the groups alone after a refused transfer", async () => {
    let reads = 0
    const moved = await transferAndRefresh(
      { transfer: () => Promise.resolve(false) },
      { refreshFromUser: () => Promise.resolve(void reads++) },
    )

    expect(moved).toBe(false)
    expect(reads).toBe(0)
  })
})

/** The toasts' English, as an app without another language reads it. */
const EN = createTranslator({ language: `en`, catalogs: [{ source: appEn }] })

describe("createAndOpen", () => {
  const created = { ...known, name: "Trip" }

  it("puts the new group's page in place of the create page, makes it current and says so", async () => {
    const visits: [string, { replace: boolean }][] = []
    const selected: string[] = []
    const notices: unknown[] = []
    const done = await createAndOpen(
      { create: () => Promise.resolve(created) },
      { select: (id: string) => Promise.resolve(void selected.push(id)) },
      (to, options) => visits.push([to, options]),
      { success: (notice) => String(notices.push(notice)) },
      EN,
    )

    expect(done).toBe(true)
    expect(visits).toEqual([[`/groups/${known.id}`, { replace: true }]])
    expect(selected).toEqual([known.id])
    expect(notices).toEqual([{
      title: "Group created",
      body: `"\u2068Trip\u2069" is now your current group.`,
      dataE2E: "group-created",
    }])
  })

  it("stays on the create page and selects nothing when the create was refused", async () => {
    const visits: string[] = []
    const selected: string[] = []
    const notices: unknown[] = []
    const done = await createAndOpen(
      { create: () => Promise.resolve(null) },
      { select: (id: string) => Promise.resolve(void selected.push(id)) },
      (to) => visits.push(to),
      { success: (notice) => String(notices.push(notice)) },
      EN,
    )

    expect(done).toBe(false)
    expect([visits, selected, notices]).toEqual([[], [], []])
  })
})

describe("saveAndAnnounce", () => {
  const groups = (saved: boolean) =>
    ({
      save: () => Promise.resolve(saved),
      groups: { value: [{ ...known, name: "Crew" }] },
    }) as unknown as Parameters<typeof saveAndAnnounce>[0]

  it("says the changes are saved, with the group's new name, once the save worked", async () => {
    const notices: unknown[] = []
    const done = await saveAndAnnounce(groups(true), known.id, {
      success: (notice) => String(notices.push(notice)),
    }, EN)

    expect(done).toBe(true)
    expect(notices).toEqual([{
      title: "Group saved",
      body: `"\u2068Crew\u2069" saved.`,
      dataE2E: "group-saved",
    }])
  })

  it("says nothing when the save was refused", async () => {
    const notices: unknown[] = []
    const done = await saveAndAnnounce(groups(false), known.id, {
      success: (notice) => String(notices.push(notice)),
    }, EN)

    expect(done).toBe(false)
    expect(notices).toEqual([])
  })
})

const DE = createTranslator({ language: `de`, catalogs: [{ source: appEn, translation: appDe }] })
const RU = createTranslator({ language: `ru`, catalogs: [{ source: appEn, translation: appRu }] })

describe("GroupEditorView move-all fallback", () => {
  const window = new Window({ url: "http://app.localhost/" })
  const own = {
    document: globalThis.document,
    window: globalThis.window,
    getComputedStyle: globalThis.getComputedStyle,
    fetch: globalThis.fetch,
    FormData: globalThis.FormData,
  }

  beforeAll(() => {
    Object.assign(globalThis, {
      document: window.document,
      window,
      getComputedStyle: window.getComputedStyle.bind(window),
      // EnhancedForm reads a submitted form with `new FormData(form)`, which only the DOM's can do.
      FormData: window.FormData,
    })
  })

  afterAll(async () => {
    Object.assign(globalThis, own)
    await window.happyDOM.close()
  })

  let newGroupRoot: HTMLElement | undefined
  afterEach(async () => {
    if (newGroupRoot) await act(() => mountDom(null, newGroupRoot!))
    newGroupRoot = undefined
    globalThis.fetch = own.fetch
    groupsStore.reset()
    membersStore.reset()
    billingStore.reset()
    invitationsStore.reset()
    document.body.innerHTML = ""
  })

  async function mountNewGroup() {
    const location = memoryLocation({ path: `/groups/new`, record: true })
    const root = document.createElement(`div`)
    newGroupRoot = root
    document.body.append(root)
    await act(() =>
      mountDom(
        <Router hook={location.hook}>
          <GroupEditorView />
        </Router>,
        root,
      )
    )
    return { location, root }
  }

  function pickGroup(visits: string[], reply?: Promise<void>) {
    const ports: Partial<ChoicePorts> = {
      leave: leaveGuard.navigate,
      navigate: (to) => visits.push(to),
      fillForm: (_, name) => groupsStore.startCreate(name),
      createFromForm: async () => {
        await reply
        groupsStore.editorErrors.value = { form: { text: `Create refused` } }
        return null
      },
    }
    return runChoice(
      { kind: `quick-create`, entity: `group`, title: `Groceries`, now: !!reply },
      ports as ChoicePorts,
    )
  }

  for (const stay of [true, false]) {
    it(`Create group ${stay ? "keeps the draft on Stay" : "opens the filled form once on Leave"}`, async () => {
      await mountNewGroup()
      await act(() => groupsStore.edit(null, { ...groupsStore.draft(null), name: `Draft` }))
      const visits: string[] = []
      await act(() => pickGroup(visits))
      expect(visits).toEqual([])
      const button = stay ? `cancel` : `confirm`
      await act(() =>
        document.querySelector<HTMLElement>(`[data-e2e=confirm-dialog-${button}]`)!.click()
      )
      expect(groupsStore.draft(null).name).toBe(stay ? `Draft` : `Groceries`)
      expect(visits).toEqual(stay ? [] : [`/groups/new`])
    })
  }

  it(`keeps a refused Ctrl Enter group and its error without asking to discard`, async () => {
    const { root } = await mountNewGroup()
    const visits: string[] = []
    const reply = Promise.withResolvers<void>()
    await act(() => {
      void pickGroup(visits, reply.promise)
    })
    await act(() => {
      reply.resolve()
      return reply.promise
    })
    expect(document.querySelectorAll(`dialog[open]`).length).toBe(0)
    expect(visits).toEqual([`/groups/new`])
    expect(groupsStore.draft(null).name).toBe(`Groceries`)
    expect(root.textContent).toContain(`Create refused`)
  })

  it(`asks before a shortcut or the palette leaves an unsaved group`, async () => {
    const { location } = await mountNewGroup()
    await act(() => groupsStore.edit(null, { ...groupsStore.draft(null), name: `Trip` }))
    const leave = () => act(() => leaveGuard.navigate(() => location.navigate(`/profile`)))
    await leave()
    expect(location.history).toEqual([`/groups/new`])

    await act(() =>
      document.querySelector<HTMLElement>(`[data-e2e=confirm-dialog-cancel]`)!.click()
    )
    expect(location.history).toEqual([`/groups/new`])
    expect(groupsStore.draft(null).name).toBe(`Trip`)

    await leave()
    await act(() =>
      document.querySelector<HTMLElement>(`[data-e2e=confirm-dialog-confirm]`)!.click()
    )
    expect(location.history).toEqual([`/groups/new`, `/profile`])
  })

  it("uses the unnamed move-all sentence in English, German and Russian when the target group is no longer in the list", async () => {
    globalThis.fetch =
      (() => Promise.resolve(Response.json({ members: [], invitations: [] }))) as typeof fetch
    const other = { ...known, id: "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002", name: "Archive" }
    groupsStore.groups.value = [known, other]
    groupsStore.moved.value = { groupId: known.id, toGroupId: strangerId, count: 2, tags: 1 }

    for (
      const [translator, expected] of [
        [EN, `Moved 2 notes and 1 tag from "Secret Team" to the other group.`],
        [DE, `2 Notizen und 1 Tag aus „Secret Team“ in die andere Gruppe verschoben.`],
        [RU, `Перенесли 2 заметки и 1 метку из «Secret Team» в другую группу.`],
      ] as const
    ) {
      const root = document.createElement("div")
      document.body.append(root)
      const location = memoryLocation({ path: `/groups/${known.id}` })
      await act(() =>
        mountDom(
          <I18nContext.Provider value={translator}>
            <Router hook={location.hook}>
              <GroupEditorView groupId={known.id} tab={GroupTab.GENERAL} />
            </Router>
          </I18nContext.Provider>,
          root,
        )
      )
      await act(() => (root.querySelector("[data-e2e=group-move-all-open]") as HTMLElement).click())
      const done = document.body.querySelector("[data-e2e=group-move-all-done]")!
      expect(done.textContent).toContain(expected)
      expect([...done.querySelectorAll("bdi")].map((node) => node.textContent)).toEqual([
        `Secret Team`,
      ])
      await act(() => mountDom(null, root))
      root.remove()
    }
  })

  // https://github.com/spy4x/seed/issues/2611
  it("sends both invitation revokes confirmed one after the other, before the first is answered", async () => {
    const invitation = (id: string) => ({
      id,
      email: `${id}@example.com`,
      role: GroupRole.VIEWER,
      uses: 0,
      maxUses: 1,
      expiresAt: "2026-10-09T00:00:00.000Z",
      createdBy: { id: 1, name: "Olga" },
    })
    const sent: string[] = []
    // The app's store took `fetch` when it was made, so the page gets one of its kind.
    const own = { ...invitationsStore }
    const fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        sent.push(String(input).split("/").at(-1)!)
        return new Promise<Response>(() => {})
      }
      return Promise.resolve(
        Response.json({ members: [], invitations: [invitation("i-1"), invitation("i-2")] }),
      )
    }
    Object.assign(invitationsStore, createInvitationsStore({ fetch }))
    groupsStore.groups.value = [known]
    const root = document.createElement("div")
    document.body.append(root)
    const location = memoryLocation({ path: `/groups/${known.id}/members` })
    await act(() =>
      mountDom(
        <Router hook={location.hook}>
          <GroupEditorView groupId={known.id} tab={GroupTab.MEMBERS} />
        </Router>,
        root,
      )
    )
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))

    const press = (selector: string, label?: string) =>
      act(() => {
        const button = [...document.querySelectorAll<HTMLElement>(selector)]
          .find((one) => label === undefined || one.textContent?.trim() === label)
        button!.click()
      })
    for (const id of ["i-1", "i-2"]) {
      await press(`[data-invitation-id=${id}] [data-e2e=invitation-revoke-open]`)
      await press("[data-e2e=invitation-revoke-dialog] button", "Revoke")
      await press("[data-e2e=invitation-revoke-dialog] button", "Cancel")
    }
    await act(() => mountDom(null, root))
    root.remove()
    Object.assign(invitationsStore, own)
    expect(sent).toEqual(["i-1", "i-2"])
  })

  it("loads the group's subscription when transfer opens before Billing", async () => {
    const reads: string[] = []
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith("/api/auth/methods")) {
        return Promise.resolve(Response.json({ methods: [], available: [] }))
      }
      reads.push(new URL(url, window.location.href).pathname)
      return Promise.resolve(Response.json({ billing: subscribed }))
    }) as typeof fetch
    membersStore.groupId.value = known.id
    membersStore.members.value = [
      { userId: 1, name: "Olga", role: GroupRole.OWNER, joinedAt: known.updatedAt, isYou: true },
      { userId: 2, name: "Eddie", role: GroupRole.EDITOR, joinedAt: known.updatedAt, isYou: false },
    ]
    const root = document.createElement("div")
    expect(billingStore.current.value).toBeNull()
    try {
      await act(() =>
        mountDom(
          <GroupTransfer
            groupId={known.id}
            group={{ ...known, role: GroupRole.OWNER }}
            onClose={() => {}}
          />,
          root,
        )
      )
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
      expect(reads).toEqual([`/api/groups/${known.id}/billing`])
      expect(root.textContent).toContain(notice)
    } finally {
      await act(() => mountDom(null, root))
    }
  })

  // https://github.com/spy4x/seed/issues/1723
  it("transfers for an owner with no password without asking for one, and turns to sign in again when the server says the sign-in is old", async () => {
    const methodReads: string[] = []
    const transfers: unknown[] = []
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith("/api/auth/methods")) {
        // The first read finds a sign-in a moment ago; the read after the refusal finds none.
        const fresh = methodReads.push(url) === 1
        return Promise.resolve(Response.json({
          methods: [{
            id: 1,
            kind: "google",
            email: null,
            current: true,
            canUnlink: false,
            createdAt: "2026-10-12T09:00:00.000Z",
          }],
          available: [],
          providerProofUntil: fresh ? "2999-01-01T00:00:00.000Z" : null,
          emailLink: false,
        }))
      }
      if (url.endsWith(`/api/groups/${known.id}/billing`)) {
        return Promise.resolve(Response.json({ billing: { ...subscribed, subscribed: false } }))
      }
      if (url.endsWith(`/api/groups/${known.id}/transfer`)) {
        transfers.push(JSON.parse(String(init?.body)))
        return Promise.resolve(Response.json({
          error: {
            code: "bad_request",
            message: "Sign in again",
            reason: "PROVIDER_PROOF_REQUIRED",
          },
        }, { status: 400 }))
      }
      return Promise.reject(new Error(`unexpected ${url}`))
    }) as typeof fetch
    membersStore.groupId.value = known.id
    membersStore.members.value = [
      { userId: 1, name: "Olga", role: GroupRole.OWNER, joinedAt: known.updatedAt, isYou: true },
      { userId: 2, name: "Eddie", role: GroupRole.EDITOR, joinedAt: known.updatedAt, isYou: false },
    ]
    membersStore.transferDraft.value = { userId: 2, name: "Secret Team", password: "" }
    const root = document.createElement("div")
    document.body.append(root)
    const transferBody = (
      <GroupTransfer
        groupId={known.id}
        group={{ ...known, role: GroupRole.OWNER }}
        onClose={() => {}}
      />
    )
    await act(() => mountDom(transferBody, root))
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))

    // Booleans, not nodes: a failed match on a DOM node prints a diff that takes minutes.
    const drawn = () => ({
      password: root.querySelector("[data-e2e=group-transfer-password]") !== null,
      transfer: root.querySelector("[data-e2e=group-transfer]") !== null,
      fresh: root.querySelector("[data-e2e=provider-proof-fresh]") !== null,
      needed: root.querySelector("[data-e2e=provider-proof-needed]") !== null,
    })

    expect(drawn()).toEqual({ password: false, transfer: true, fresh: true, needed: false })

    const form = root.querySelector("form")!
    form.querySelector<HTMLButtonElement>("button[type=submit]")!.focus()
    const submit = new window.SubmitEvent("submit", { bubbles: true, cancelable: true })
    await act(async () => {
      form.dispatchEvent(submit as unknown as Event)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(transfers).toEqual([{ userId: 2, name: "Secret Team", password: "" }])
    expect(methodReads).toHaveLength(2)
    expect(drawn()).toEqual({ password: false, transfer: false, fresh: false, needed: true })
    await act(() => mountDom(null, root))
    root.remove()
  })
})
