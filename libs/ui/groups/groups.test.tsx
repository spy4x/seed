// deno-lint-ignore-file ui-text/no-literal
/**
 * The group screens driven in a browser DOM (happy-dom): the groups list, a group's settings with
 * its menu and dialogs, the members, the invitations, the transfer and the invitation page. These
 * screens are drawn by the SPA only, so every test runs them with their callbacks, the way the app
 * does.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { renderToString } from "preact-render-to-string"
import { act } from "preact/test-utils"
import {
  assertRoomFor,
  BillingPeriod,
  entitlementsOf,
  FREE_PLAN_ID,
  type LimitKey,
  type PlanError,
  type PlanRefusal,
  PRO_PLAN_ID,
  toPlanRefusal,
} from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { TEST_PLANS } from "../../domain/billing/test-plans.ts"
import { PlanRefusalNotice, SeatPriceConfirm, SellingContext } from "../billing/+lib.ts"
import {
  type CreatedInvitation,
  EMPTY_INVITATION_DRAFT,
  type InvitationDraft,
  type InvitationPreviewRow,
  type InvitationRow,
  InvitationScreen,
  InviteForm,
  type InviteFormProps,
  MyInvitationsSection,
  PendingInvitations,
  type PendingInvitationsProps,
} from "./group-invitations.tsx"
import {
  type GroupMemberRow,
  GroupMembersSection,
  type GroupMembersSectionProps,
} from "./group-members.tsx"
import { groupLabel, GroupMark } from "./group-appearance.tsx"
import { GroupPicker } from "./group-picker.tsx"
import { FORM_WIDTH } from "../notes/+lib.ts"
import {
  EMPTY_GROUP_DRAFT,
  type GroupDialog,
  type GroupDraft,
  GroupEditorScreen,
  type GroupEditorScreenProps,
  groupMenuActions,
  GroupTab,
  groupTabOf,
} from "./group-editor-screen.tsx"
import {
  EMPTY_TRANSFER_DRAFT,
  GroupTransferForm,
  type GroupTransferFormProps,
  transferCandidates,
  type TransferDraft,
} from "./group-transfer.tsx"
import { GroupsScreen, type GroupsScreenProps, NEW_GROUP_PATH } from "./groups-screen.tsx"
import { InvitationNewScreen } from "./invitation-new-screen.tsx"
import appEn from "@i18n/app/en.ts"
import appRu from "@i18n/app/ru.ts"
import { GROUP_PATHS, SCREEN_PATHS } from "../shell/+lib.ts"
import type { MessageValues } from "@spy4x/platform/universal/i18n"
import { englishLeft, PSEUDO, ZONE_LABEL } from "../shell/i18n-testing.ts"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { type ActivityRow, GroupActivityPanel } from "./group-activity-panel.tsx"
import { GroupImportScreen, type GroupImportState } from "./group-import-screen.tsx"
import { GroupMoveAllForm } from "./group-move-all.tsx"
import { GroupSheet } from "./group-picker.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  HTMLElement: globalThis.HTMLElement,
  location: globalThis.location,
}

beforeAll(() => {
  // Preact draws into `document`; EnhancedForm reads a form with `new FormData(form)`, which only
  // the DOM's own FormData can do. Opening a dialog locks the page's scroll, which reads the
  // page's computed overflow. HoverCard checks `showPopover` on `HTMLElement.prototype`.
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    HTMLElement: window.HTMLElement,
    // A link follows `navigate` only to the page's own origin, which it reads from `location`.
    location: window.location,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
})

/** Renders `node` into a fresh element in the page, effects run. */
async function mount(node: VNode): Promise<HTMLElement> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
  return root
}

/** Renders `node` in place of what `mount` drew, the way an app re-renders with new props. */
async function rerender(node: VNode): Promise<void> {
  await act(() => render(node, root!))
}

/** The one element `selector` finds, or a failure naming it. */
function find<T extends Element = HTMLElement>(selector: string): T {
  const element = root?.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

/** Whether anything matches `selector`. */
function has(selector: string): boolean {
  return root?.querySelector(selector) != null
}

/** The text of every element `selector` finds, trimmed. */
function texts(selector: string): string[] {
  return [...root!.querySelectorAll(selector)].map((element) => element.textContent!.trim())
}

/** Types `value` into a field the way a person does: the value changes, then `input` fires. */
async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

/** Picks `value` in a select, then `change` fires. */
async function choose(selector: string, value: string): Promise<void> {
  const field = find<HTMLSelectElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event)
  })
}

/**
 * Submits the form around `selector` from its submit button, and lets EnhancedForm's callback run.
 * Returns whether the native post was cancelled.
 */
async function submit(selector: string): Promise<boolean> {
  const form = find(selector).closest("form")
  if (!form) throw new Error(`no form around ${selector}`)
  form.querySelector<HTMLButtonElement>("button[type=submit]")?.focus()
  const event = new window.SubmitEvent("submit", { bubbles: true, cancelable: true })
  await act(async () => {
    form.dispatchEvent(event as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return event.defaultPrevented
}

/** Clicks an element, and lets a returned promise settle. */
async function click(selector: string): Promise<void> {
  const event = new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
  await act(async () => {
    find(selector).dispatchEvent(event as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** Clicks the button inside `scope` whose text is `text`. */
async function clickText(scope: string, text: string): Promise<void> {
  const button = [...find(scope).querySelectorAll("button")]
    .find((candidate) => candidate.textContent?.trim() === text)
  if (!button) throw new Error(`no button "${text}" in ${scope}`)
  const event = new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
  await act(async () => {
    button.dispatchEvent(event as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/**
 * What has focus: its `data-e2e`, or its tag name when it has none. A string, so a failed check
 * prints two names instead of diffing two DOM nodes, which never finishes.
 */
function focused(): string | undefined {
  const element = document.activeElement
  return element?.getAttribute("data-e2e") ?? element?.tagName
}

/**
 * Whether each link or button whose text is one of `labels` is at least 44 px tall on a phone.
 * happy-dom draws no layout, so this reads the class that sets the height (`min-h-11`).
 */
function tapTargets(labels: string[]): Record<string, boolean> {
  const controls = [...root!.querySelectorAll("a, button")]
  return Object.fromEntries(labels.map((label) => {
    const control = controls.find((element) => element.textContent?.trim() === label)
    if (!control) throw new Error(`no link or button reads ${label}`)
    return [label, control.classList.contains("min-h-11")]
  }))
}

/** Records every call made to the function it hands out. */
function spy<A extends unknown[]>(): { calls: A[]; fn: (...args: A) => void } {
  const calls: A[] = []
  return { calls, fn: (...args: A) => void calls.push(args) }
}

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001"
const team = { id: groupId, name: "Team", role: GroupRole.OWNER }
/** A day in January, when Berlin is at GMT+1, so a zone's label does not move with the season. */
const WINTER = new Date("2026-01-15T12:00:00Z")

describe("GroupsScreen", () => {
  const defaults: GroupsScreenProps = {
    groups: [
      { ...team, memberCount: 3, members: [{ name: "Ann Lee" }, { name: "Bo Kim" }] },
      { id: "g-2", name: "Family", role: GroupRole.VIEWER },
      { id: "g-3", name: "Solo", role: GroupRole.OWNER, memberCount: 1 },
    ],
    selectedId: groupId,
    loading: false,
    error: null,
  }

  it("draws a skeleton with a status line, not an empty-state card, while the groups load", async () => {
    await mount(<GroupsScreen {...defaults} groups={[]} loading />)
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)))
    expect(find("[data-e2e=list-loading] [role=status]").textContent).toBe("Loading groups…")
    expect(has("h2")).toBe(false)
    expect(has("[data-e2e=group-new-empty]")).toBe(false)

    await mount(<GroupsScreen {...defaults} groups={[]} />)
    expect(has("[data-e2e=list-loading]")).toBe(false)
    expect(find("h2").textContent).toBe("No groups yet")
    expect(has("[data-e2e=group-new-empty]")).toBe(true)
  })

  it("links each group's name to its page and puts its actions in the row menu", async () => {
    await mount(<GroupsScreen {...defaults} />)
    expect(texts("[data-e2e=group-item-name]")).toEqual(["Team", "Family", "Solo"])
    expect(find(`[data-e2e=group-${groupId}]`).textContent).toContain("Owner")
    expect(find("[data-e2e=group-g-2]").textContent).toContain("Viewer")
    const link = find("[data-e2e=group-g-2] [data-e2e=group-open]")
    expect(link.tagName).toBe("A")
    expect(link.getAttribute("href")).toBe(GROUP_PATHS.settings("g-2"))
    // The link is just the group's name, not stretched over the row menu.
    expect(link.className).not.toContain("after:absolute")
    expect(link.className).not.toContain("after:inset-0")
    expect(link.getAttribute("title")).toBeNull()
    for (const id of [groupId, "g-2"]) {
      expect(has(`[data-e2e=group-${id}] [data-e2e=group-open]`)).toBe(true)
      expect(has(`[data-e2e=group-${id}] [data-e2e=group-item-menu]`)).toBe(true)
    }
    expect(has("[data-e2e=group-settings]")).toBe(false)
    expect(has(`[aria-label^="Members of"]`)).toBe(false)
  })

  it("counts each group's members on its row, says Only you for one, and nothing while unknown", async () => {
    await mount(<GroupsScreen {...defaults} />)
    expect(find(`[data-e2e=group-${groupId}] [data-e2e=group-item-members]`).textContent)
      .toBe(" · 3 members")
    expect(find("[data-e2e=group-g-3] [data-e2e=group-item-members]").textContent)
      .toBe(" · Only you")
    expect(has("[data-e2e=group-g-2] [data-e2e=group-item-members]")).toBe(false)
  })

  it("follows a row's link through the app's navigate, without a page load", async () => {
    const navigate = spy<[string]>()
    await mount(<GroupsScreen {...defaults} navigate={navigate.fn} />)
    await click("[data-e2e=group-g-2] [data-e2e=group-open]")
    expect(navigate.calls).toEqual([[GROUP_PATHS.settings("g-2")]])
  })

  it("links New group in the header and in the empty state to the create page", async () => {
    await mount(<GroupsScreen {...defaults} groups={[]} />)
    expect(NEW_GROUP_PATH).toBe("/groups/new")
    expect(find("[data-e2e=group-new]").getAttribute("href")).toBe(NEW_GROUP_PATH)
    expect(find("[data-e2e=group-new-empty]").getAttribute("href")).toBe(NEW_GROUP_PATH)
    expect(root!.textContent).toContain("No groups yet")
    expect(has("dialog")).toBe(false)

    await rerender(<GroupsScreen {...defaults} groups={[]} loading />)
    expect(has("[data-e2e=group-new-empty]")).toBe(false)
  })

  const failed = {
    ...defaults,
    groups: [],
    loadError: "We could not load your groups. Check your connection and try again.",
  }

  it("keeps focus on Try again during a retry and after another failure", async () => {
    const retries = spy<[]>()
    await mount(<GroupsScreen {...failed} onRetry={retries.fn} />)
    expect(find("[data-e2e=groups-load-error] [role=alert]").textContent)
      .toBe("We could not load your groups. Check your connection and try again.")
    expect(root!.textContent).not.toContain("No groups yet")
    expect(has("[data-e2e=group-new]")).toBe(false)
    expect(has("[data-e2e=group-new-empty]")).toBe(false)

    find("[data-e2e=groups-retry]").focus()
    await click("[data-e2e=groups-retry]")
    expect(retries.calls).toHaveLength(1)

    // While the retry runs the message and the button stay, so focus stays on the button.
    await rerender(<GroupsScreen {...failed} onRetry={retries.fn} loading />)
    expect(find("[data-e2e=groups-retry]").textContent).toContain("Loading groups…")
    expect(focused()).toBe("groups-retry")
    expect(root!.textContent).not.toContain("No groups yet")

    await rerender(<GroupsScreen {...failed} onRetry={retries.fn} />)
    expect(focused()).toBe("groups-retry")
    await rerender(<GroupsScreen {...defaults} />)
    expect(focused()).toBe("BODY")
  })

  it("moves retry focus to the first group once, even if rows arrive while loading", async () => {
    await mount(<GroupsScreen {...failed} />)
    find("[data-e2e=groups-retry]").focus()
    await click("[data-e2e=groups-retry]")
    await rerender(<GroupsScreen {...defaults} loading />)
    expect(has("[data-e2e=groups-load-error]")).toBe(false)
    expect(has("[data-e2e=group-new]")).toBe(true)
    expect(document.activeElement === find(`[data-e2e=group-${groupId}] [data-e2e=group-open]`))
      .toBe(true)
    find("[data-e2e=group-open]").blur()
    await rerender(<GroupsScreen {...defaults} />)
    expect(focused()).toBe("BODY")
  })

  it("moves retry focus to New group in the empty card after the loading placeholder", async () => {
    await mount(<GroupsScreen {...failed} />)
    find("[data-e2e=groups-retry]").focus()
    await click("[data-e2e=groups-retry]")
    await rerender(<GroupsScreen {...defaults} groups={[]} loading />)
    await rerender(<GroupsScreen {...defaults} groups={[]} />)
    expect(focused()).toBe("group-new-empty")
  })

  it("leaves focus on More actions when the person moves there during a retry", async () => {
    await mount(<GroupsScreen {...failed} />)
    find("[data-e2e=groups-retry]").focus()
    await click("[data-e2e=groups-retry]")
    await rerender(<GroupsScreen {...failed} loading />)
    find("[data-e2e=groups-menu]").focus()
    await rerender(<GroupsScreen {...defaults} />)
    expect(focused()).toBe("groups-menu")
  })

  it("leaves focus alone when Try again loses focus before removal", async () => {
    await mount(<GroupsScreen {...failed} />)
    const button = find("[data-e2e=groups-retry]")
    button.focus()
    await click("[data-e2e=groups-retry]")
    await rerender(<GroupsScreen {...failed} loading />)
    button.blur()
    await rerender(<GroupsScreen {...defaults} />)
    expect(focused()).toBe("BODY")
  })

  it("keeps focus on More actions when reached during the retry placeholder", async () => {
    await mount(<GroupsScreen {...failed} />)
    find("[data-e2e=groups-retry]").focus()
    await click("[data-e2e=groups-retry]")
    await rerender(<GroupsScreen {...defaults} groups={[]} loading />)
    find("[data-e2e=groups-menu]").focus()
    await rerender(<GroupsScreen {...defaults} groups={[]} />)
    expect(focused()).toBe("groups-menu")
  })

  it("marks only the current group, with Current as text and in its link's name", async () => {
    await mount(<GroupsScreen {...defaults} />)
    expect(texts("[data-e2e=group-current]")).toEqual(["Current"])
    expect(has(`[data-e2e=group-${groupId}] [data-e2e=group-current]`)).toBe(true)
    expect(find(`[data-e2e=group-${groupId}] [data-e2e=group-open]`).getAttribute("aria-label"))
      .toBe("Team, current group")
    expect(find("[data-e2e=group-g-2] [data-e2e=group-open]").getAttribute("aria-label"))
      .toBeNull()
  })

  it("has no refresh button", async () => {
    await mount(<GroupsScreen {...defaults} />)
    expect(has("[data-e2e=group-refresh]")).toBe(false)
  })

  it("keeps the deleted groups in a closed disclosure that counts them", async () => {
    const deleted = [{ id: "d-1", name: "Old", deletedAt: "2026-01-01T00:00:00.000Z" }]
    await mount(<GroupsScreen {...defaults} deleted={deleted} />)
    const disclosure = find<HTMLDetailsElement>("details[data-e2e=deleted-groups]")
    expect(disclosure.open).toBe(false)
    expect(find("details[data-e2e=deleted-groups] > summary").textContent)
      .toBe("Deleted groups (1)")
    expect(texts("[data-e2e=deleted-group-name]")).toEqual(["Old"])
    expect(find("[data-e2e=deleted-group-d-1]").textContent).toContain("2026-01-31")
  })

  it("restores a deleted group, and opens the disclosure on a refused restore's focused message", async () => {
    const restore = spy<[string]>()
    const deleted = [{ id: "d-1", name: "Old", deletedAt: "2026-01-01T00:00:00.000Z" }]
    await mount(<GroupsScreen {...defaults} deleted={deleted} onRestore={restore.fn} />)
    await click("[data-e2e=group-restore]")
    expect(restore.calls).toEqual([["d-1"]])
    await rerender(
      <GroupsScreen
        {...defaults}
        deleted={deleted}
        restoreError="Too late."
        onRestore={restore.fn}
      />,
    )
    expect(find<HTMLDetailsElement>("details[data-e2e=deleted-groups]").open).toBe(true)
    expect(focused()).toBe("group-restore-error")
  })

  it("moves focus to the next row's Restore button when a middle deleted group is restored", async () => {
    const deleted = ["d-1", "d-2", "d-3"].map((id) => ({
      id,
      name: id,
      deletedAt: "2026-01-01T00:00:00.000Z",
    }))
    const props = { ...defaults, onRestore: () => {} }
    await mount(<GroupsScreen {...props} deleted={deleted} />)
    find("[data-e2e=deleted-group-d-2] [data-e2e=group-restore]").focus()
    await rerender(<GroupsScreen {...props} deleted={deleted} restoringId="d-2" />)
    await rerender(
      <GroupsScreen {...props} deleted={[deleted[0], deleted[2]]} restoringId={null} />,
    )
    expect(
      document.activeElement === find("[data-e2e=deleted-group-d-3] [data-e2e=group-restore]"),
    ).toBe(true)
  })

  it("moves focus to the restored group's own row link when no deleted group is left", async () => {
    const deleted = [{ id: "d-1", name: "Old", deletedAt: "2026-01-01T00:00:00.000Z" }]
    const props = { ...defaults, onRestore: () => {} }
    await mount(<GroupsScreen {...props} deleted={deleted} />)
    find("[data-e2e=group-restore]").focus()
    await rerender(<GroupsScreen {...props} deleted={deleted} restoringId="d-1" />)
    const restored = { id: "d-1", name: "Old", role: GroupRole.OWNER }
    await rerender(
      <GroupsScreen {...props} groups={[restored, ...defaults.groups]} deleted={[]} />,
    )
    expect(has("[data-e2e=deleted-groups]")).toBe(false)
    expect(
      document.activeElement === find("[data-e2e=group-d-1] [data-e2e=group-open]"),
    ).toBe(true)
  })

  it("leaves the deleted groups out when there are none", async () => {
    await mount(<GroupsScreen {...defaults} />)
    expect(has("[data-e2e=deleted-groups]")).toBe(false)
    expect(root!.textContent).not.toContain("Deleted groups")
  })
})

const owner: GroupMemberRow = {
  userId: 1,
  name: "Olga Owner",
  email: "olga@example.com",
  role: GroupRole.OWNER,
  joinedAt: "2026-01-01T00:00:00.000Z",
  isYou: true,
}
const editor: GroupMemberRow = {
  userId: 2,
  name: "Eddie Editor",
  email: "eddie@example.com",
  role: GroupRole.EDITOR,
  joinedAt: "2026-01-02T00:00:00.000Z",
  isYou: false,
}
const viewer: GroupMemberRow = {
  userId: 3,
  name: "",
  email: "vic@example.com",
  role: GroupRole.VIEWER,
  joinedAt: "2026-01-03T00:00:00.000Z",
  isYou: false,
}

const teamDraft: GroupDraft = {
  name: "Team",
  description: "",
  color: null,
  emoji: "",
  timeZone: "UTC",
}

describe("GroupEditorScreen header", () => {
  const defaults: GroupEditorScreenProps = {
    group: team,
    current: true,
    loading: false,
    value: teamDraft,
    members: [owner, editor],
    transfer: () => <p data-e2e="transfer-body">transfer</p>,
  }

  it("shows the name, the role and that it is the current group", async () => {
    await mount(<GroupEditorScreen {...defaults} />)
    expect(find("[data-e2e=group-general-name]").textContent).toBe("Team")
    expect(find("[data-e2e=group-general-role]").textContent).toBe("Owner")
    expect(has("[data-e2e=group-current]")).toBe(true)
    await rerender(<GroupEditorScreen {...defaults} current={false} />)
    expect(has("[data-e2e=group-current]")).toBe(false)
  })

  it("offers Switch to this group in the menu only while the group is not the current one", async () => {
    const switched = spy<[]>()
    await mount(<GroupEditorScreen {...defaults} onSwitch={switched.fn} />)
    expect(has("[data-e2e=group-switch]")).toBe(false)
    await rerender(<GroupEditorScreen {...defaults} current={false} onSwitch={switched.fn} />)
    await click("[data-e2e=group-switch]")
    expect(switched.calls).toHaveLength(1)
  })

  it("orders the menu as switch, then transfer and move, then delete, a divider between each part", async () => {
    await mount(
      <GroupEditorScreen
        {...defaults}
        current={false}
        onSwitch={() => {}}
        moveTargets={[{ id: "g2", name: "Archive" }]}
        onMoveAll={() => {}}
      />,
    )
    const order = [
      ...root!.querySelectorAll(
        "[data-e2e=group-switch], [data-e2e=group-activity-open], [data-e2e=group-transfer-open], [data-e2e=group-move-all-open], [data-e2e=group-leave-open], [data-e2e=group-delete-open], [role=separator]",
      ),
    ].map((item) => item.getAttribute("data-e2e") ?? "divider")
    expect(order).toEqual([
      "group-switch",
      "divider",
      "group-transfer-open",
      "group-move-all-open",
      "divider",
      "group-delete-open",
    ])
  })

  it("draws no divider around a part of the menu that has nothing in it", async () => {
    // A viewer of the current group: no switch, no transfer, no move; only Leave.
    await mount(<GroupEditorScreen {...defaults} group={{ ...team, role: GroupRole.VIEWER }} />)
    expect(has("[role=separator]")).toBe(false)
    expect(has("[data-e2e=group-leave-open]")).toBe(true)
  })

  it("has no Open notes and no rename in place", async () => {
    await mount(<GroupEditorScreen {...defaults} current={false} />)
    expect(has("[data-e2e=group-open]")).toBe(false)
    expect(root!.textContent).not.toContain("Open notes")
    expect(has('button[aria-label="Rename Team"]')).toBe(false)
  })

  it("shows a viewer or an editor the details as text, with who may change them, and no form", async () => {
    const described = { ...team, description: "Our flat" }
    for (const role of [GroupRole.VIEWER, GroupRole.EDITOR]) {
      await mount(<GroupEditorScreen {...defaults} group={{ ...described, role }} dirty />)
      expect(has("[data-e2e=group-name]")).toBe(false)
      expect(has("[data-e2e=group-save]")).toBe(false)
      const description = find("[data-e2e=group-general-description]")
      expect(description.textContent).toBe("Our flat")
      expect(description.getAttribute(`dir`)).toBe(`auto`)
      expect(find("[data-e2e=group-read-only]").textContent).toBe(
        "Only admins and the owner can change this group's details.",
      )
      await act(() => render(null, root!))
    }
    await mount(<GroupEditorScreen {...defaults} group={{ ...team, role: GroupRole.ADMIN }} />)
    expect(has("[data-e2e=group-name]")).toBe(true)
    expect(has("[data-e2e=group-read-only]")).toBe(false)
  })

  it("shows a viewer or an editor the group's time zone as a fact, with what it decides", async () => {
    for (const role of [GroupRole.VIEWER, GroupRole.EDITOR]) {
      await mount(
        <GroupEditorScreen
          {...defaults}
          group={{ ...team, role, timeZone: "Europe/Berlin" }}
          now={WINTER}
        />,
      )
      const fact = find("[data-e2e=group-general-time-zone]").textContent
      expect(fact).toContain("Time zone")
      expect(fact).toContain("Berlin, Europe\u00a0· GMT+1")
      expect(fact).toContain("Days and months start at midnight here, for everyone in the group.")
      expect(has("#group-time-zone")).toBe(false)
      await act(() => render(null, root!))
    }
  })

  it("gives the owner Transfer ownership and Delete group in the menu, and no Leave", async () => {
    await mount(<GroupEditorScreen {...defaults} />)
    expect(has("[data-e2e=group-transfer-open]")).toBe(true)
    expect(has("[data-e2e=group-delete-open]")).toBe(true)
    expect(has("[data-e2e=group-leave-open]")).toBe(false)
  })

  it("gives any other member Leave group in the menu, and neither Transfer nor Delete", async () => {
    await mount(<GroupEditorScreen {...defaults} group={{ ...team, role: GroupRole.ADMIN }} />)
    expect(has("[data-e2e=group-leave-open]")).toBe(true)
    expect(has("[data-e2e=group-transfer-open]")).toBe(false)
    expect(has("[data-e2e=group-delete-open]")).toBe(false)
  })

  it("leaves Transfer ownership out while nobody else is in the group", async () => {
    await mount(<GroupEditorScreen {...defaults} members={[owner]} />)
    expect(has("[data-e2e=group-transfer-open]")).toBe(false)
  })

  it("disables Delete group with the reason when it is the person's only group or still has a subscription", async () => {
    await mount(<GroupEditorScreen {...defaults} isLastGroup />)
    expect(find<HTMLButtonElement>("[data-e2e=group-delete-open]").disabled).toBe(true)
    expect(find("[data-e2e=group-delete-why]").textContent).toBe("It's your only group")
    await rerender(<GroupEditorScreen {...defaults} hasSubscription />)
    expect(find<HTMLButtonElement>("[data-e2e=group-delete-open]").disabled).toBe(true)
    expect(find("[data-e2e=group-delete-why]").textContent).toBe("Cancel its subscription first")
    await rerender(<GroupEditorScreen {...defaults} />)
    expect(find<HTMLButtonElement>("[data-e2e=group-delete-open]").disabled).toBe(false)
    expect(has("[data-e2e=group-delete-why]")).toBe(false)
  })

  it("disables Leave group with the reason on the person's only group", async () => {
    const admin = { ...defaults, group: { ...team, role: GroupRole.ADMIN } }
    await mount(<GroupEditorScreen {...admin} isLastGroup />)
    expect(find<HTMLButtonElement>("[data-e2e=group-leave-open]").disabled).toBe(true)
    expect(find("[data-e2e=group-leave-why]").textContent).toBe("It's your only group")
  })

  it("opens Transfer ownership without a cancellation hint even with a subscription", async () => {
    await mount(<GroupEditorScreen {...defaults} hasSubscription />)
    expect(find<HTMLButtonElement>("[data-e2e=group-transfer-open]").disabled).toBe(false)
    expect(has("[data-e2e=group-transfer-why]")).toBe(false)
    await click("[data-e2e=group-transfer-open]")
    expect(has("[data-e2e=group-transfer-dialog] [data-e2e=transfer-body]")).toBe(true)
    await rerender(<GroupEditorScreen {...defaults} />)
    expect(find<HTMLButtonElement>("[data-e2e=group-transfer-open]").disabled).toBe(false)
    expect(has("[data-e2e=group-transfer-why]")).toBe(false)
  })

  it("asks before deleting, deletes on confirm, and keeps the dialog open with a refused delete's message focused", async () => {
    const remove = spy<[]>()
    await mount(<GroupEditorScreen {...defaults} onDelete={remove.fn} />)
    await click("[data-e2e=group-delete-open]")
    expect(remove.calls).toHaveLength(0)
    expect(find("[data-e2e=group-delete-confirmation]").textContent).toContain("30")
    await clickText("[data-e2e=group-delete-dialog]", "Delete group")
    expect(remove.calls).toHaveLength(1)
    await rerender(<GroupEditorScreen {...defaults} onDelete={remove.fn} deleting />)
    await rerender(
      <GroupEditorScreen {...defaults} onDelete={remove.fn} deleteError="It has a plan." />,
    )
    expect(find("[data-e2e=group-delete-dialog]").textContent).toContain("It has a plan.")
    expect(focused()).toBe("group-delete-error")
  })

  describe("move all data", () => {
    const targets = [{ id: "g2", name: "Archive" }, { id: "g3", name: "Home" }]
    const mover = { ...defaults, moveTargets: targets }

    it("offers the move to an editor with a group to move to, and to no one else", async () => {
      const move = spy<[string]>()
      const screen = (props: Partial<GroupEditorScreenProps>) => (
        <GroupEditorScreen {...mover} onMoveAll={move.fn} {...props} />
      )
      await mount(screen({ group: { ...team, role: GroupRole.EDITOR } }))
      expect(has("[data-e2e=group-move-all-open]")).toBe(true)
      await rerender(screen({ group: { ...team, role: GroupRole.VIEWER } }))
      expect(has("[data-e2e=group-move-all-open]")).toBe(false)
      await rerender(screen({ moveTargets: [] }))
      expect(has("[data-e2e=group-move-all-open]")).toBe(false)
      await rerender(<GroupEditorScreen {...mover} />)
      expect(has("[data-e2e=group-move-all-open]")).toBe(false)
    })

    it("moves to the group the person picks, and closes without moving on Cancel", async () => {
      const move = spy<[string]>()
      await mount(<GroupEditorScreen {...mover} onMoveAll={move.fn} />)
      await click("[data-e2e=group-move-all-open]")
      expect(texts("[data-e2e=group-move-all-to] option")).toEqual(["Archive", "Home"])
      await clickText("[data-e2e=group-move-all-dialog]", "Cancel")
      expect(has("[data-e2e=group-move-all-dialog]")).toBe(false)
      expect(move.calls).toHaveLength(0)

      await click("[data-e2e=group-move-all-open]")
      await choose("[data-e2e=group-move-all-to]", "g3")
      await submit("[data-e2e=group-move-all-dialog] form")
      expect(move.calls).toEqual([["g3"]])
    })

    it("refuses a second submit while the move runs and shows a refusal in the dialog", async () => {
      const move = spy<[string]>()
      const screen = (props: Partial<GroupEditorScreenProps>) => (
        <GroupEditorScreen {...mover} onMoveAll={move.fn} {...props} />
      )
      await mount(screen({}))
      await click("[data-e2e=group-move-all-open]")
      await rerender(screen({ movingAll: true }))
      await submit("[data-e2e=group-move-all-dialog] form")
      expect(move.calls).toHaveLength(0)
      await rerender(screen({ moveAllError: "Free groups hold 10 notes." }))
      expect(find("[data-e2e=group-move-all-dialog]").textContent).toContain(
        "Free groups hold 10 notes.",
      )
      expect(focused()).toBe("group-move-all-error")
    })

    it("shows the target's plan notice, with whose limit it is, and moves focus to it", async () => {
      const screen = (props: Partial<GroupEditorScreenProps>) => (
        <GroupEditorScreen {...mover} onMoveAll={() => {}} {...props} />
      )
      await mount(screen({}))
      await click("[data-e2e=group-move-all-open]")
      await submit("[data-e2e=group-move-all-dialog] form")
      await rerender(screen({
        moveAllError: "Free groups hold 10 notes.",
        moveAllRefusal: {
          code: "PLAN_LIMIT_REACHED",
          entitlement: "maxNotes",
          limit: 10,
          canUpgrade: true,
        },
      }))
      const dialog = find("[data-e2e=group-move-all-dialog]")
      expect(find("[data-e2e=plan-refusal]").textContent).toContain(
        "\u2068Archive\u2069 has reached its note limit",
      )
      expect(dialog.textContent).not.toContain("not this one's")
      expect(find("[data-e2e=plan-refusal] a").getAttribute("href")).toContain("g2")
      expect(has("[data-e2e=group-move-all-error]")).toBe(false)
      expect(focused()).toBe("plan-refusal")
    })

    it("hides a refusal once another target is picked, and tells the app", async () => {
      const changed = spy<[]>()
      const refusal = {
        code: "PLAN_LIMIT_REACHED",
        entitlement: "maxNotes",
        limit: 10,
        canUpgrade: true,
      } as const
      const screen = (props: Partial<GroupEditorScreenProps>) => (
        <GroupEditorScreen
          {...mover}
          onMoveAll={() => {}}
          onMoveAllTargetChange={changed.fn}
          {...props}
        />
      )
      await mount(screen({}))
      await click("[data-e2e=group-move-all-open]")
      await submit("[data-e2e=group-move-all-dialog] form")
      await rerender(
        screen({ moveAllError: "Free groups hold 10 notes.", moveAllRefusal: refusal }),
      )
      expect(changed.calls).toHaveLength(0)

      await choose("[data-e2e=group-move-all-to]", "g3")
      expect(changed.calls).toHaveLength(1)
      // The refusal is still passed in, but it was Archive's: no notice names or links Home.
      expect(has("[data-e2e=plan-refusal]")).toBe(false)
      expect(find("[data-e2e=group-move-all-dialog]").textContent).not.toContain("has reached")
      await choose("[data-e2e=group-move-all-to]", "g2")
      expect(find("[data-e2e=plan-refusal]").textContent).toContain(
        "\u2068Archive\u2069 has reached",
      )
      expect(find("[data-e2e=plan-refusal] a").getAttribute("href")).toContain("g2")
      await choose("[data-e2e=group-move-all-to]", "g3")
      // The app answers the callback by clearing the refusal.
      await rerender(screen({}))
      expect(has("[data-e2e=plan-refusal]")).toBe(false)
    })

    it("says how many notes moved and offers to delete the group or keep it", async () => {
      const closed = spy<[]>()
      const remove = spy<[]>()
      const screen = (props: Partial<GroupEditorScreenProps>) => (
        <GroupEditorScreen
          {...mover}
          onMoveAll={() => {}}
          onDelete={remove.fn}
          onMoveAllClose={closed.fn}
          {...props}
        />
      )
      await mount(screen({}))
      await click("[data-e2e=group-move-all-open]")
      await rerender(screen({ moveAllResult: { count: 3, toName: "Archive" } }))
      expect(find("[data-e2e=group-move-all-done]").textContent).toContain(
        `Moved 3 notes from "Team" to "Archive"`,
      )
      expect(focused()).toBe("group-move-all-keep")
      // The name keeps its own direction in a right-to-left sentence, and the button's name stays
      // plain: a `<bdi>`, not invisible marks.
      const deleteButton = find("[data-e2e=group-move-all-delete]")
      expect(deleteButton.innerHTML).toContain(`<bdi translate="no">Team</bdi>`)
      expect(deleteButton.textContent).toBe(`Delete "Team"…`)

      await click("[data-e2e=group-move-all-delete]")
      expect(closed.calls).toHaveLength(1)
      expect(has("[data-e2e=group-move-all-dialog]")).toBe(false)
      expect(find("[data-e2e=group-delete-dialog]").textContent).toContain(`Delete "Team"?`)
      expect(find("[data-e2e=group-delete-dialog] bdi").textContent).toBe(`Team`)
      expect(remove.calls).toHaveLength(0)
    })

    it("names the tags a move took along, in the singular for one", async () => {
      const screen = (props: Partial<GroupEditorScreenProps>) => (
        <GroupEditorScreen {...mover} onMoveAll={() => {}} {...props} />
      )
      await mount(screen({}))
      await click("[data-e2e=group-move-all-open]")
      await rerender(screen({ moveAllResult: { count: 3, tags: 2, toName: "Archive" } }))
      expect(find("[data-e2e=group-move-all-done]").textContent).toContain(
        `Moved 3 notes and 2 tags from "Team" to "Archive"`,
      )
      await rerender(screen({ moveAllResult: { count: 0, tags: 1, toName: "Archive" } }))
      expect(find("[data-e2e=group-move-all-done]").textContent).toContain(
        `Moved 0 notes and 1 tag from "Team"`,
      )
    })

    it("says the other group without quotes when the target group's name is unknown", async () => {
      const screen = (props: Partial<GroupEditorScreenProps>) => (
        <GroupEditorScreen {...mover} onMoveAll={() => {}} {...props} />
      )
      await mount(screen({}))
      await click("[data-e2e=group-move-all-open]")
      await rerender(screen({ moveAllResult: { count: 3, toName: null } }))
      const done = find("[data-e2e=group-move-all-done]")
      expect(done.textContent).toContain(`Moved 3 notes from "Team" to the other group.`)
      expect(done.textContent).not.toContain(`"the other group"`)
      expect([...done.querySelectorAll("bdi")].map((node) => node.textContent)).toEqual([`Team`])

      await rerender(screen({ moveAllResult: { count: 3, tags: 2, toName: null } }))
      expect(done.textContent).toContain(
        `Moved 3 notes and 2 tags from "Team" to the other group.`,
      )
      expect(done.textContent).not.toContain(`"the other group"`)
      expect([...done.querySelectorAll("bdi")].map((node) => node.textContent)).toEqual([`Team`])
    })

    it("offers no delete after the move when the group cannot be deleted, and keeping the group closes", async () => {
      const closed = spy<[]>()
      const result = { count: 1, toName: "Archive" }
      await mount(
        <GroupEditorScreen
          {...mover}
          onMoveAll={() => {}}
          onMoveAllClose={closed.fn}
          hasSubscription
        />,
      )
      await click("[data-e2e=group-move-all-open]")
      await rerender(
        <GroupEditorScreen
          {...mover}
          onMoveAll={() => {}}
          onMoveAllClose={closed.fn}
          hasSubscription
          moveAllResult={result}
        />,
      )
      expect(has("[data-e2e=group-move-all-delete]")).toBe(false)
      expect(find("[data-e2e=group-move-all-done]").textContent).toContain("Moved 1 note ")
      await click("[data-e2e=group-move-all-keep]")
      expect(closed.calls).toHaveLength(1)
      expect(has("[data-e2e=group-move-all-dialog]")).toBe(false)
    })
  })

  it("closes the delete dialog on Cancel without deleting", async () => {
    const remove = spy<[]>()
    await mount(<GroupEditorScreen {...defaults} onDelete={remove.fn} />)
    await click("[data-e2e=group-delete-open]")
    await clickText("[data-e2e=group-delete-dialog]", "Cancel")
    expect(has("[data-e2e=group-delete-dialog]")).toBe(false)
    expect(remove.calls).toHaveLength(0)
  })

  it("opens the delete dialog again without the message of an earlier refused delete", async () => {
    const screen = (props: Partial<GroupEditorScreenProps>) => (
      <GroupEditorScreen {...defaults} {...props} />
    )
    await mount(screen({}))
    await click("[data-e2e=group-delete-open]")
    await rerender(screen({ deleting: true }))
    await rerender(screen({ deleteError: "It has a plan." }))
    await clickText("[data-e2e=group-delete-dialog]", "Cancel")

    await click("[data-e2e=group-delete-open]")
    expect(has("[data-e2e=group-delete-error]")).toBe(false)
    await rerender(screen({ deleting: true, deleteError: "It has a plan." }))
    await rerender(screen({ deleteError: "It has a plan." }))
    expect(find("[data-e2e=group-delete-error]").textContent).toContain("It has a plan.")
  })

  it("asks before leaving and leaves on confirm", async () => {
    const leave = spy<[]>()
    const admin = { ...defaults, group: { ...team, role: GroupRole.ADMIN } }
    await mount(<GroupEditorScreen {...admin} onLeave={leave.fn} />)
    await click("[data-e2e=group-leave-open]")
    expect(leave.calls).toHaveLength(0)
    await clickText("[data-e2e=group-leave-dialog]", "Leave group")
    expect(leave.calls).toHaveLength(1)
    await rerender(<GroupEditorScreen {...admin} onLeave={leave.fn} leaving />)
    await rerender(<GroupEditorScreen {...admin} onLeave={leave.fn} leaveError="No." />)
    expect(focused()).toBe("group-leave-error")
  })

  it("closes the leave dialog once the leave worked", async () => {
    const admin = { ...defaults, group: { ...team, role: GroupRole.ADMIN } }
    await mount(<GroupEditorScreen {...admin} />)
    await click("[data-e2e=group-leave-open]")
    await rerender(<GroupEditorScreen {...admin} leaving />)
    expect(has("[data-e2e=group-leave-dialog]")).toBe(true)
    await rerender(<GroupEditorScreen {...admin} />)
    expect(has("[data-e2e=group-leave-dialog]")).toBe(false)
  })

  it("opens the leave dialog again without the message of an earlier refused leave", async () => {
    const admin = { ...defaults, group: { ...team, role: GroupRole.ADMIN } }
    const screen = (props: Partial<GroupEditorScreenProps>) => (
      <GroupEditorScreen {...admin} {...props} />
    )
    await mount(screen({}))
    await click("[data-e2e=group-leave-open]")
    await rerender(screen({ leaving: true }))
    await rerender(screen({ leaveError: "No." }))
    await clickText("[data-e2e=group-leave-dialog]", "Cancel")

    await click("[data-e2e=group-leave-open]")
    expect(has("[data-e2e=group-leave-error]")).toBe(false)
    await rerender(screen({ leaving: true, leaveError: "No." }))
    await rerender(screen({ leaveError: "No." }))
    expect(find("[data-e2e=group-leave-error]").textContent).toContain("No.")
  })

  it("draws the transfer form in a dialog that the form can close", async () => {
    let close: (() => void) | null = null
    await mount(
      <GroupEditorScreen
        {...defaults}
        transfer={(done) => {
          close = done
          return <p data-e2e="transfer-body">transfer</p>
        }}
      />,
    )
    expect(has("[data-e2e=transfer-body]")).toBe(false)
    await click("[data-e2e=group-transfer-open]")
    expect(has("[data-e2e=group-transfer-dialog] [data-e2e=transfer-body]")).toBe(true)
    await act(() => close!())
    expect(has("[data-e2e=group-transfer-dialog]")).toBe(false)
  })

  it("drops the transfer's typed password when its dialog is closed", async () => {
    const drafts = spy<[TransferDraft]>()
    const draft = { userId: 2, name: "", password: "secret" }
    await mount(
      <GroupEditorScreen
        {...defaults}
        transfer={(done) => (
          <GroupTransferForm
            groupName="Team"
            role={GroupRole.OWNER}
            members={[owner, editor]}
            draft={draft}
            onDraftChange={drafts.fn}
            onCancel={done}
          />
        )}
      />,
    )
    await click("[data-e2e=group-transfer-open]")
    await click("[data-e2e=group-transfer-dialog] button[aria-label=Close]")
    expect(has("[data-e2e=group-transfer-dialog]")).toBe(false)
    expect(drafts.calls).toEqual([[{ ...draft, password: "" }]])
  })

  it("moves focus to the More actions menu once a transfer went through and took the dialog away", async () => {
    const screen = (role: GroupRole) => (
      <GroupEditorScreen
        {...defaults}
        group={{ ...team, role }}
        transfer={() => <button type="button" data-e2e="transfer-body">transfer</button>}
      />
    )
    await mount(screen(GroupRole.OWNER))
    await click("[data-e2e=group-transfer-open]")
    find("[data-e2e=transfer-body]").focus()
    await rerender(screen(GroupRole.ADMIN))
    expect(has("[data-e2e=group-transfer-dialog]")).toBe(false)
    expect(focused()).toBe("group-menu")
  })

  it("opens each menu dialog the app asks for, acts only on confirm, and Cancel returns focus to More actions", async () => {
    const remove = spy<[]>()
    const leave = spy<[]>()
    const requested = spy<[]>()
    const owned = { ...defaults, onDelete: remove.fn, isLastGroup: false }
    const admin = { ...owned, group: { ...team, role: GroupRole.ADMIN }, onLeave: leave.fn }
    const ask = async (props: GroupEditorScreenProps, dialog: GroupDialog) => {
      await rerender(<GroupEditorScreen {...props} requestDialog={null} />)
      await rerender(
        <GroupEditorScreen {...props} requestDialog={dialog} onDialogRequested={requested.fn} />,
      )
    }
    await mount(<GroupEditorScreen {...owned} />)

    await ask(owned, `delete`)
    expect(find("[data-e2e=group-delete-dialog]").textContent).toContain(`Delete "Team"?`)
    await clickText("[data-e2e=group-delete-dialog]", "Cancel")
    expect(focused()).toBe("group-menu")

    await ask({ ...owned, hasSubscription: true }, `transfer`)
    expect(has("[data-e2e=group-transfer-dialog] [data-e2e=transfer-body]")).toBe(true)
    await click("[data-e2e=group-transfer-dialog] button[aria-label=Close]")
    expect(focused()).toBe("group-menu")

    await ask(admin, `leave`)
    expect(has("[data-e2e=group-leave-dialog]")).toBe(true)
    await clickText("[data-e2e=group-leave-dialog]", "Cancel")
    expect(focused()).toBe("group-menu")

    expect([remove.calls, leave.calls, requested.calls.length]).toEqual([[], [], 3])
  })

  it("opens no dialog the menu does not offer or has disabled, and still clears the request", async () => {
    const requested = spy<[]>()
    const asks: [string, Partial<GroupEditorScreenProps>, GroupDialog][] = [
      ["Delete for an admin", { group: { ...team, role: GroupRole.ADMIN } }, `delete`],
      ["Transfer for an admin", { group: { ...team, role: GroupRole.ADMIN } }, `transfer`],
      ["Leave for the owner", {}, `leave`],
      ["Delete of the last group", { isLastGroup: true }, `delete`],
      [
        "Leave of the last group",
        { group: { ...team, role: GroupRole.ADMIN }, isLastGroup: true },
        `leave`,
      ],
      ["Delete with a plan", { hasSubscription: true }, `delete`],
      ["Transfer with nobody to take it", { members: [owner] }, `transfer`],
    ]
    for (const [name, props, dialog] of asks) {
      await mount(<GroupEditorScreen {...defaults} {...props} />)
      await rerender(
        <GroupEditorScreen
          {...defaults}
          {...props}
          requestDialog={dialog}
          onDialogRequested={requested.fn}
        />,
      )
      const open = `[data-e2e=group-delete-dialog], [data-e2e=group-leave-dialog], ` +
        `[data-e2e=group-transfer-dialog]`
      expect(has(open), name).toBe(false)
    }
    expect(requested.calls).toHaveLength(asks.length)
  })

  it("offers Invite in the Members tab's header to the owner and admins only, as a link to the invitation page", async () => {
    const navigate = spy<[string]>()
    const members = { ...defaults, tab: GroupTab.MEMBERS }
    await mount(
      <GroupEditorScreen
        {...members}
        group={{ ...team, role: GroupRole.EDITOR }}
        navigate={navigate.fn}
      />,
    )
    expect(has("[data-e2e=invite-open]")).toBe(false)
    await rerender(<GroupEditorScreen {...defaults} navigate={navigate.fn} />)
    expect(has("[data-e2e=invite-open]")).toBe(false)
    await rerender(<GroupEditorScreen {...members} navigate={navigate.fn} />)
    expect(has("[data-e2e=page-header] [data-e2e=invite-open]")).toBe(true)
    expect(find("[data-e2e=invite-open]").getAttribute("href")).toBe(GROUP_PATHS.invite(team.id))
    await click("[data-e2e=invite-open]")
    expect(navigate.calls).toEqual([[GROUP_PATHS.invite(team.id)]])
    expect(has("dialog[open]")).toBe(false)
  })

  it("says a missing group may be deleted, with the way back to the groups", async () => {
    await mount(<GroupEditorScreen {...defaults} group={null} />)
    expect(root!.textContent).toContain("This group does not exist.")
    expect(find("[data-e2e=page-back]").getAttribute("href")).toBe(SCREEN_PATHS.groups)
    expect(has("[data-e2e=group-name]")).toBe(false)
  })

  it("draws a placeholder only after 300 ms while the group is read, says it is loading, and never says it is missing", async () => {
    await mount(<GroupEditorScreen {...defaults} group={null} loading />)
    expect(find("h1").textContent).toBe("Group")
    expect(has("[data-e2e=group-loading]")).toBe(false)
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
    expect(has("[data-e2e=group-loading]")).toBe(false)
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)))
    expect(find("[data-e2e=group-loading] [role=status]").textContent).toBe("Loading the group…")
    // The placeholder is the library's skeleton, which a screen reader skips.
    expect(
      root!.querySelectorAll("[data-e2e=group-loading] [aria-hidden=true] .animate-pulse").length,
    )
      .toBeGreaterThan(0)
    expect(root!.textContent).not.toContain("does not exist")
  })
})

describe("GroupEditorScreen tabs", () => {
  const defaults: GroupEditorScreenProps = {
    group: team,
    current: true,
    loading: false,
    value: teamDraft,
    members: [owner, editor],
    memberCount: 2,
    billing: <p data-e2e="billing-body">plan</p>,
    activity: <p data-e2e="activity-body">log</p>,
  }
  const tabs = () => [...root!.querySelectorAll("[role=tab]")].map((tab) => tab.textContent)
  const selected = () => root!.querySelector("[role=tab][aria-selected=true]")?.textContent

  it("draws each tab's focus ring inside the tab, where the sideways-scrolling row cannot cut it", async () => {
    await mount(<GroupEditorScreen {...defaults} />)
    expect(document.querySelector("[role=tablist]")?.className).toContain("overflow-x-auto")
    for (const tab of document.querySelectorAll("[role=tab]")) {
      expect(tab.className).toContain("focus-visible:ring-inset")
      expect(tab.className).toContain("focus-visible:ring-offset-0")
      expect(tab.className).not.toContain("focus-visible:ring-offset-2")
    }
  })

  it("draws General, Members, Billing and Activity, with the open tab's content only", async () => {
    await mount(<GroupEditorScreen {...defaults} />)
    expect(tabs()).toEqual(["General", "Members", "Billing", "Activity"])
    expect(selected()).toBe("General")
    expect(has("[data-e2e=group-name]")).toBe(true)
    expect(has("[data-e2e=group-section-members]")).toBe(false)
    for (
      const [tab, label, part] of [
        [GroupTab.MEMBERS, "Members", "group-section-members"],
        [GroupTab.BILLING, "Billing", "billing-body"],
        [GroupTab.ACTIVITY, "Activity", "activity-body"],
      ] as const
    ) {
      await rerender(<GroupEditorScreen {...defaults} tab={tab} />)
      expect(selected()).toBe(label)
      expect(has(`[role=tabpanel] [data-e2e=${part}]`)).toBe(true)
      expect(has("[data-e2e=group-name]")).toBe(false)
    }
  })

  it("draws a product's own settings under the General tab's details, for every role", async () => {
    const settings = <p data-e2e="product-settings">Main currency</p>
    for (const role of [GroupRole.OWNER, GroupRole.VIEWER]) {
      await mount(<GroupEditorScreen {...defaults} group={{ ...team, role }} settings={settings} />)
      expect(has("[role=tabpanel] [data-e2e=product-settings]")).toBe(true)
      // Seed sizes the slot to the form and keeps one section gap above it, so a product adds
      // no classes of its own.
      const slot = find("[data-e2e=group-product-settings]")
      expect(slot.classList.contains(FORM_WIDTH)).toBe(true)
      expect(slot.parentElement!.classList.contains("gap-8")).toBe(true)
      expect(slot.parentElement!.classList.contains("flex-col")).toBe(true)
      await rerender(<GroupEditorScreen {...defaults} group={{ ...team, role }} />)
      expect(has("[data-e2e=group-product-settings]")).toBe(false)
      if (role === GroupRole.OWNER) {
        // Offline, the notice stays right above the form: the section gap is the slot's alone.
        await rerender(
          <GroupEditorScreen {...defaults} group={{ ...team, role }} settings={settings} offline />,
        )
        const notice = find("[data-e2e=group-offline]")
        expect(notice.parentElement!.classList.contains("gap-8")).toBe(false)
      }
      await rerender(
        <GroupEditorScreen
          {...defaults}
          group={{ ...team, role }}
          tab={GroupTab.MEMBERS}
          settings={settings}
        />,
      )
      expect(has("[data-e2e=product-settings]")).toBe(false)
      await act(() => render(null, root!))
    }
  })

  it("follows a chosen tab to its own address", async () => {
    const navigate = spy<[string]>()
    await mount(<GroupEditorScreen {...defaults} navigate={navigate.fn} />)
    const [, members, billing, activity] = root!.querySelectorAll<HTMLElement>("[role=tab]")
    await act(() => members.click())
    await act(() => billing.click())
    await act(() => activity.click())
    expect(navigate.calls).toEqual([
      [GROUP_PATHS.members(team.id)],
      [GROUP_PATHS.billing(team.id)],
      [GROUP_PATHS.activity(team.id)],
    ])
  })

  it("leaves the Activity tab out for an editor or a viewer, unless its address is open", async () => {
    for (const role of [GroupRole.EDITOR, GroupRole.VIEWER]) {
      await mount(<GroupEditorScreen {...defaults} group={{ ...team, role }} />)
      expect(tabs()).toEqual(["General", "Members", "Billing"])
      await rerender(
        <GroupEditorScreen {...defaults} group={{ ...team, role }} tab={GroupTab.ACTIVITY} />,
      )
      expect(selected()).toBe("Activity")
      await act(() => render(null, root!))
    }
  })

  it("links the member count to the Billing tab, except on that tab", async () => {
    await mount(<GroupEditorScreen {...defaults} />)
    const count = find<HTMLAnchorElement>("a[data-e2e=group-member-count]")
    expect(count.textContent).toBe("2 members")
    expect(count.getAttribute("href")).toBe(GROUP_PATHS.billing(team.id))
    await rerender(<GroupEditorScreen {...defaults} tab={GroupTab.BILLING} />)
    expect(has("a[data-e2e=group-member-count]")).toBe(false)
    expect(find("[data-e2e=group-member-count]").textContent).toBe("2 members")
  })

  it("leaves the Billing tab and the member count's link out where the screens may not sell", async () => {
    const selling = (on: boolean) => (
      <SellingContext.Provider value={on}>
        <GroupEditorScreen {...defaults} />
      </SellingContext.Provider>
    )
    await mount(selling(true))
    expect(tabs()).toEqual(["General", "Members", "Billing", "Activity"])
    await rerender(selling(false))
    expect(tabs()).toEqual(["General", "Members", "Activity"])
    expect(has("a[data-e2e=group-member-count]")).toBe(false)
    expect(find("[data-e2e=group-member-count]").textContent).toBe("2 members")
  })
})

describe("groupMenuActions", () => {
  const facts = {
    role: GroupRole.OWNER,
    members: [owner, editor],
    hasTransfer: true,
    hasExport: true,
    isLastGroup: false,
    hasSubscription: false,
    offline: false,
    exporting: false,
  }

  it("offers the owner Transfer, both Exports and Delete, and no Leave", () => {
    expect(groupMenuActions(facts)).toEqual({
      transfer: null,
      export: null,
      exportSpreadsheets: null,
      delete: null,
    })
  })

  it("offers an admin, an editor and a viewer only Leave", () => {
    for (const role of [GroupRole.ADMIN, GroupRole.EDITOR, GroupRole.VIEWER]) {
      expect(groupMenuActions({ ...facts, role }), GroupRole[role]).toEqual({ leave: null })
    }
  })

  it("leaves out Transfer with nobody to take the group, and what the app does not wire", () => {
    const noTransfer = { export: null, exportSpreadsheets: null, delete: null }
    expect(groupMenuActions({ ...facts, members: [owner] })).toEqual(noTransfer)
    expect(groupMenuActions({ ...facts, members: null })).toEqual(noTransfer)
    expect(groupMenuActions({ ...facts, members: [] })).toEqual(noTransfer)
    expect(groupMenuActions({ ...facts, hasTransfer: false, hasExport: false }))
      .toEqual({ delete: null })
  })

  it("says why a shown item is disabled: the last group, a live plan, no network, an export running", () => {
    expect(groupMenuActions({ ...facts, hasSubscription: true })).toEqual({
      transfer: null,
      export: null,
      exportSpreadsheets: null,
      delete: "subscription",
    })
    expect(groupMenuActions({ ...facts, isLastGroup: true, hasSubscription: true }).delete)
      .toBe("lastGroup")
    expect(groupMenuActions({ ...facts, role: GroupRole.EDITOR, isLastGroup: true }))
      .toEqual({ leave: "lastGroup" })
    expect(groupMenuActions({ ...facts, offline: true }).export).toBe("offline")
    expect(groupMenuActions({ ...facts, offline: true }).exportSpreadsheets).toBe("offline")
    expect(groupMenuActions({ ...facts, exporting: true }).export).toBe("exporting")
    expect(groupMenuActions({ ...facts, exporting: true }).exportSpreadsheets).toBe("exporting")
  })
})

describe("groupTabOf", () => {
  it("reads the tab an address names, General for none, and nothing for any other part", () => {
    expect(groupTabOf(undefined)).toBe(GroupTab.GENERAL)
    expect(groupTabOf("members")).toBe(GroupTab.MEMBERS)
    expect(groupTabOf("billing")).toBe(GroupTab.BILLING)
    expect(groupTabOf("activity")).toBe(GroupTab.ACTIVITY)
    for (const part of ["general", "pricing", "Members", ""]) {
      expect(groupTabOf(part), part).toBe(null)
    }
  })
})

describe("GroupMembersSection", () => {
  const props = { groupId, actorRole: GroupRole.OWNER, members: [owner, editor, viewer] }

  it("lists every member with the role, and the address under a name", async () => {
    await mount(<GroupMembersSection {...props} />)
    expect(texts("[data-e2e=group-member-name]")).toEqual([
      "Olga Owner",
      "Eddie Editor",
      "vic@example.com",
    ])
    expect(texts("[data-e2e=group-member-role]")).toEqual(["Owner", "Editor", "Viewer"])
    expect(find('[data-user-id="2"]').textContent).toContain("eddie@example.com")
    expect(find('[data-user-id="1"]').textContent).toContain("you")
  })

  it("marks a guest member with a Guest badge and no one else", async () => {
    await mount(<GroupMembersSection {...props} members={[owner, { ...editor, guest: true }]} />)
    expect(texts("[data-e2e=group-member-guest]")).toEqual(["Guest"])
    expect(has('[data-user-id="2"] [data-e2e=group-member-guest]')).toBe(true)
  })

  it("counts every member in the heading and says when the list is cut off", async () => {
    await mount(<GroupMembersSection {...props} memberCount={1200} />)
    expect(find("#group-members").textContent).toBe("Members (1,200)")
    expect(find("[data-e2e=group-members-cut-off]").textContent)
      .toBe("Showing the first 3 of 1,200 members.")
  })

  it("gives the owner a menu on each other member's row to change the role", async () => {
    const roles = spy<[number, GroupRole]>()
    await mount(<GroupMembersSection {...props} onRoleChange={roles.fn} />)
    expect(has('[data-user-id="1"] [data-e2e=group-member-menu]')).toBe(false)
    expect(texts('[data-user-id="2"] [data-e2e=group-member-make]')).toEqual([
      "Make Viewer",
      "Make Admin",
    ])
    await click('[data-user-id="2"] [data-e2e=group-member-make]')
    expect(roles.calls).toEqual([[2, GroupRole.VIEWER]])
  })

  it("marks a member waiting to be deleted and lets the owner only remove them", async () => {
    const waiting = { ...editor, waitingForDeletion: true }
    await mount(<GroupMembersSection {...props} members={[owner, waiting, viewer]} />)
    expect(find('[data-user-id="2"]').textContent).toContain("Waiting to be deleted")
    expect(find('[data-user-id="3"]').textContent).not.toContain("Waiting to be deleted")
    expect(has('[data-user-id="2"] [data-e2e=group-member-make]')).toBe(false)
    expect(has('[data-user-id="2"] [data-e2e=group-member-remove-open]')).toBe(true)
  })

  it("gives an admin no menu on a member waiting to be deleted whom they may not remove", async () => {
    const waitingAdmin = { ...editor, role: GroupRole.ADMIN, waitingForDeletion: true }
    await mount(
      <GroupMembersSection
        {...props}
        actorRole={GroupRole.ADMIN}
        members={[owner, waitingAdmin]}
      />,
    )
    expect(has("[data-e2e=group-member-menu]")).toBe(false)
  })

  it("never offers a member waiting to be deleted as the new owner", () => {
    const waiting = { ...editor, waitingForDeletion: true }
    expect(transferCandidates(GroupRole.OWNER, [owner, waiting, viewer]).map((m) => m.userId))
      .toEqual([3])
  })

  it("gives a viewer no menu on any row", async () => {
    await mount(<GroupMembersSection {...props} actorRole={GroupRole.VIEWER} />)
    expect(has("[data-e2e=group-member-menu]")).toBe(false)
  })

  it("asks before removing a member and removes on confirm", async () => {
    const remove = spy<[number]>()
    await mount(<GroupMembersSection {...props} onRemove={remove.fn} />)
    await click('[data-user-id="3"] [data-e2e=group-member-remove-open]')
    expect(remove.calls).toHaveLength(0)
    expect(find("[data-e2e=group-member-remove-dialog]").textContent)
      .toContain("Remove vic@example.com?")
    await clickText("[data-e2e=group-member-remove-dialog]", "Remove member")
    expect(remove.calls).toEqual([[3]])
  })

  it("shows a refused removal's message in its dialog, and not again when the dialog reopens", async () => {
    const section = (over: Partial<GroupMembersSectionProps>) => (
      <GroupMembersSection {...props} {...over} />
    )
    await mount(section({}))
    await click('[data-user-id="3"] [data-e2e=group-member-remove-open]')
    await rerender(section({ pendingUserId: 3 }))
    await rerender(section({ memberError: { userId: 3, message: "Not allowed." } }))
    expect(
      find("[data-e2e=group-member-remove-dialog] [data-e2e=group-member-remove-error]")
        .textContent,
    ).toContain("Not allowed.")
    expect(focused()).toBe("group-member-remove-error")

    await clickText("[data-e2e=group-member-remove-dialog]", "Cancel")
    await click('[data-user-id="3"] [data-e2e=group-member-remove-open]')
    expect(has("[data-e2e=group-member-remove-error]")).toBe(false)
  })

  it("shows when a member was last seen, and nothing for a row without the field", async () => {
    const seen: GroupMemberRow = {
      ...editor,
      lastSeenAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    }
    await mount(<GroupMembersSection {...props} members={[owner, seen]} />)
    expect(find('[data-user-id="2"] [data-e2e=group-member-last-seen]').textContent)
      .toBe("Last seen 3 hours ago")
    expect(has('[data-user-id="1"] [data-e2e=group-member-last-seen]')).toBe(false)
  })

  it("moves focus to the next row's menu once a member is removed, else to the section's button", async () => {
    const kim: GroupMemberRow = { ...viewer, userId: 4, email: "kim@example.com" }
    const invite = <a href="/groups/g-1/invitations/new" data-e2e="invite-open">Invite people</a>
    const section = (over: Partial<GroupMembersSectionProps>) => (
      <GroupMembersSection
        {...props}
        members={[owner, editor, viewer, kim]}
        action={invite}
        {...over}
      />
    )
    await mount(section({}))
    await rerender(section({ pendingUserId: 3 }))
    await rerender(section({ members: [owner, editor, kim] }))
    expect(focused()).toBe("group-member-menu")
    expect(document.activeElement?.closest("li")?.getAttribute("data-user-id")).toBe("4")

    // The last row has no next one: focus skips the earlier rows for the section's button.
    await rerender(section({ members: [owner, editor, kim], pendingUserId: 4 }))
    await rerender(section({ members: [owner, editor] }))
    expect(focused()).toBe("invite-open")
  })

  it("leaves focus alone when a member whose role changed earlier leaves later", async () => {
    const page = (over: Partial<GroupMembersSectionProps>) => (
      <div>
        <GroupMembersSection {...props} {...over} />
        <input data-e2e="elsewhere" />
      </div>
    )
    await mount(page({}))
    await rerender(page({ pendingUserId: 3 }))
    await rerender(page({}))
    find<HTMLInputElement>("[data-e2e=elsewhere]").focus()
    await rerender(page({ members: [owner, editor] }))
    expect(focused()).toBe("elsewhere")
  })

  it("moves focus to a refused change's message under the member's row", async () => {
    await mount(<GroupMembersSection {...props} />)
    await rerender(
      <GroupMembersSection {...props} memberError={{ userId: 2, message: "Not allowed." }} />,
    )
    expect(find('[data-user-id="2"] [data-e2e=group-member-error]').textContent)
      .toContain("Not allowed.")
    expect(focused()).toBe("group-member-error")
  })

  it("draws no error box under a row while nothing was refused", async () => {
    await mount(<GroupMembersSection {...props} />)
    expect(has("[data-e2e=group-member-error]")).toBe(false)
  })

  it("shows a plan's refusal under the member's row in place of the message", async () => {
    const plan: PlanRefusal = {
      code: "PLAN_FEATURE_MISSING",
      entitlement: "memberRoles",
      limit: null,
      canUpgrade: true,
    }
    await mount(
      <GroupMembersSection {...props} memberError={{ userId: 2, message: "Upgrade.", plan }} />,
    )
    expect(has('[data-user-id="2"] [data-e2e=plan-refusal]')).toBe(true)
    expect(has('[data-user-id="2"] [data-e2e=group-member-error]')).toBe(false)
  })
})

describe("PlanRefusalNotice", () => {
  const refusal: PlanRefusal = {
    code: "PLAN_LIMIT_REACHED",
    entitlement: "maxMembers",
    limit: 3,
    canUpgrade: true,
  }

  it("gives the owner a link to the group's Billing tab", async () => {
    await mount(<PlanRefusalNotice groupId={groupId} refusal={refusal} />)
    const link = find<HTMLAnchorElement>("[data-e2e=plan-refusal] a")
    expect(link.textContent).toBe("Open the Billing tab")
    expect(link.getAttribute("href")).toBe(GROUP_PATHS.billing(groupId))
    expect(focused()).toBe("plan-refusal")
  })

  it("tells anyone else to ask the owner, with no link", async () => {
    await mount(<PlanRefusalNotice groupId={groupId} refusal={{ ...refusal, canUpgrade: false }} />)
    expect(has("[data-e2e=plan-refusal] a")).toBe(false)
    expect(find("[data-e2e=plan-refusal-ask-owner]").textContent)
      .toBe("Its plan allows up to 3 members. Ask the group's owner to upgrade the plan.")
  })

  it("asks the owner to change plans in Russian even for groups that already pay", () => {
    expect(appRu["PlanRefusalNotice.askOwner"]).toBe("Попросите владельца группы сменить тариф.")
  })

  it("gives no link and no ask where the screens may not sell, only what the plan allows", async () => {
    for (const canUpgrade of [true, false]) {
      await mount(
        <SellingContext.Provider value={false}>
          <PlanRefusalNotice groupId={groupId} refusal={{ ...refusal, canUpgrade }} />
        </SellingContext.Provider>,
      )
      expect(has("[data-e2e=plan-refusal] a")).toBe(false)
      expect(has("[data-e2e=plan-refusal-ask-owner]")).toBe(false)
      expect(root!.textContent).not.toContain("upgrade")
      expect(root!.textContent).toContain("Its plan allows up to 3 members.")
      await act(() => render(null, root!))
    }
  })

  it("says only the title of a plan that allows nothing where the screens may not sell", async () => {
    const none = { ...refusal, limit: 0 }
    const notice = (on: boolean) => (
      <SellingContext.Provider value={on}>
        <PlanRefusalNotice groupId={groupId} refusal={none} />
      </SellingContext.Provider>
    )
    await mount(notice(true))
    expect(root!.textContent).toContain(appEn["PlanRefusalNotice.noMembersText"])
    await rerender(notice(false))
    expect(root!.textContent).not.toContain(appEn["PlanRefusalNotice.noMembersText"])
    expect(root!.textContent).toBe(appEn["PlanRefusalNotice.noMembersTitleUnnamed"])
    expect(has("[data-e2e=plan-refusal] a")).toBe(false)
  })

  it("claims no missing plan when the free or a paid plan allows no notes", async () => {
    const catalog = TEST_PLANS.map((plan) => ({
      ...plan,
      entitlements: {
        ...plan.entitlements,
        limits: { ...plan.entitlements.limits, maxNotes: 0 },
      },
    }))
    for (const planId of [FREE_PLAN_ID, PRO_PLAN_ID]) {
      let caught: unknown
      try {
        const { limits } = entitlementsOf(planId, true, catalog)
        assertRoomFor("maxNotes", limits.maxNotes, 0, GroupRole.OWNER)
      } catch (error) {
        caught = error
      }
      const made = toPlanRefusal(caught as PlanError)
      await mount(<PlanRefusalNotice groupId={groupId} groupName="Home" refusal={made} />)
      expect(root!.textContent).toContain("\u2068Home\u2069's plan does not include notes")
      expect(root!.textContent).not.toContain("paid plan")
      await act(() => render(null, root!))
    }
  })

  it("says what the plan does not include for each limit at 0, named and unnamed", async () => {
    const files = [
      "files",
      "Choose a plan to start adding files.",
    ]
    const expected: Record<LimitKey, string[]> = {
      maxNotes: ["notes", "Choose a plan to start adding notes."],
      maxMembers: ["other members", "Choose a plan to start adding members."],
      maxAttachments: files,
      storageBytes: files,
    }
    for (const [entitlement, [thing, text]] of Object.entries(expected)) {
      for (const groupName of ["Home", undefined]) {
        const owner = groupName ? "\u2068Home\u2069's" : "This group's"
        const title = `${owner} plan does not include ${thing}`
        const none = { ...refusal, entitlement: entitlement as LimitKey, limit: 0 }
        await mount(<PlanRefusalNotice groupId={groupId} groupName={groupName} refusal={none} />)
        expect(root!.textContent).toBe(`${title}${text}Open the Billing tab`)
        await rerender(
          <PlanRefusalNotice
            groupId={groupId}
            groupName={groupName}
            refusal={{ ...none, canUpgrade: false }}
          />,
        )
        expect(root!.textContent).toBe(`${title}${appEn["PlanRefusalNotice.askOwner"]}`)
        expect(has("[data-e2e=plan-refusal] a")).toBe(false)
        await act(() => render(null, root!))
      }
    }
  })

  it("keeps the roles wording for a role refusal that arrives with a limit of 0", async () => {
    await mount(
      <PlanRefusalNotice
        groupId={groupId}
        refusal={{ ...refusal, entitlement: "memberRoles", limit: 0 }}
      />,
    )
    expect(root!.textContent).toContain(appEn["PlanRefusalNotice.rolesTitle"])
    expect(root!.textContent).toContain(appEn["PlanRefusalNotice.rolesText"])
  })
})

describe("InviteForm", () => {
  const defaults: InviteFormProps = {
    groupId,
    actorRole: GroupRole.ADMIN,
    draft: EMPTY_INVITATION_DRAFT,
  }
  const created: CreatedInvitation = {
    link: "http://app.localhost/invite/abc",
    mailAsked: false,
    mailSent: false,
  }

  it("offers roles up to the person's own", async () => {
    await mount(<InviteForm {...defaults} />)
    expect(texts("[data-e2e=invitation-role] option")).toEqual(["Viewer", "Editor"])
  })

  it("offers viewers only on a plan without member roles, and says why", async () => {
    const drafts = spy<[InvitationDraft]>()
    await mount(<InviteForm {...defaults} memberRoles={false} onDraftChange={drafts.fn} />)
    expect(texts("[data-e2e=invitation-role] option")).toEqual(["Viewer"])
    expect(root!.textContent).toContain(appEn["GroupInvitations.viewersOnly"])
    expect(drafts.calls).toEqual([[{ ...EMPTY_INVITATION_DRAFT, role: GroupRole.VIEWER }]])
  })

  it("offers viewers only without asking for a paid plan where the screens may not sell", async () => {
    await mount(
      <SellingContext.Provider value={false}>
        <InviteForm {...defaults} memberRoles={false} />
      </SellingContext.Provider>,
    )
    expect(texts("[data-e2e=invitation-role] option")).toEqual(["Viewer"])
    expect(root!.textContent).not.toContain(appEn["GroupInvitations.viewersOnly"])
  })

  it("moves the role to one the plan allows again when the app resets its draft to the default", async () => {
    const drafts = spy<[InvitationDraft]>()
    await mount(<InviteForm {...defaults} memberRoles={false} onDraftChange={drafts.fn} />)
    // The app ignored the move and drew its default draft again, as a page that clears the store
    // as it opens does.
    await rerender(<InviteForm {...defaults} memberRoles={false} onDraftChange={drafts.fn} />)
    expect(drafts.calls).toEqual([
      [{ ...EMPTY_INVITATION_DRAFT, role: GroupRole.VIEWER }],
      [{ ...EMPTY_INVITATION_DRAFT, role: GroupRole.VIEWER }],
    ])
  })

  it("reports what the person fills in and creates through the app's callback", async () => {
    const drafts = spy<[InvitationDraft]>()
    const create = spy<[]>()
    await mount(<InviteForm {...defaults} onDraftChange={drafts.fn} onCreate={create.fn} />)
    await choose("[data-e2e=invitation-role]", String(GroupRole.VIEWER))
    await type("[data-e2e=invitation-uses]", "2")
    await type("[data-e2e=invitation-days]", "3")
    await type("[data-e2e=invitation-email]", "kim@example.com")
    expect(drafts.calls.map(([draft]) => draft)).toEqual([
      { ...EMPTY_INVITATION_DRAFT, role: GroupRole.VIEWER },
      { ...EMPTY_INVITATION_DRAFT, maxUses: 2 },
      { ...EMPTY_INVITATION_DRAFT, expiresInDays: 3 },
      { ...EMPTY_INVITATION_DRAFT, email: "kim@example.com" },
    ])
    expect(await submit("[data-e2e=invitation-create]")).toBe(true)
    expect(create.calls).toHaveLength(1)
  })

  it("keeps a cleared number field empty rather than 0, and creates nothing until it is filled", async () => {
    const drafts = spy<[InvitationDraft]>()
    const create = spy<[]>()
    await mount(<InviteForm {...defaults} onDraftChange={drafts.fn} onCreate={create.fn} />)
    await type("[data-e2e=invitation-uses]", "")
    await type("[data-e2e=invitation-days]", "")
    expect(drafts.calls).toEqual([
      [{ ...EMPTY_INVITATION_DRAFT, maxUses: null }],
      [{ ...EMPTY_INVITATION_DRAFT, expiresInDays: null }],
    ])
    const cleared = { ...EMPTY_INVITATION_DRAFT, maxUses: null, expiresInDays: null }
    await rerender(<InviteForm {...defaults} draft={cleared} onCreate={create.fn} />)
    const uses = find<HTMLInputElement>("[data-e2e=invitation-uses]")
    const days = find<HTMLInputElement>("[data-e2e=invitation-days]")
    expect([uses.value, days.value]).toEqual(["", ""])
    expect([uses.validity.valueMissing, days.validity.valueMissing]).toEqual([true, true])
    await act(async () => {
      uses.closest("form")!.requestSubmit()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(create.calls).toEqual([])
  })

  it("offers to mail the link only once an address is typed", async () => {
    await mount(<InviteForm {...defaults} />)
    expect(has("[data-e2e=invitation-send-email]")).toBe(false)
    await rerender(
      <InviteForm {...defaults} draft={{ ...EMPTY_INVITATION_DRAFT, email: "a@b.c" }} />,
    )
    expect(has("[data-e2e=invitation-send-email]")).toBe(true)
  })

  it("drops the tick to mail the link when the address is cleared", async () => {
    const drafts = spy<[InvitationDraft]>()
    const draft = { ...EMPTY_INVITATION_DRAFT, email: "a@b.c", sendEmail: true }
    await mount(<InviteForm {...defaults} draft={draft} onDraftChange={drafts.fn} />)
    await type("[data-e2e=invitation-email]", "")
    expect(drafts.calls).toEqual([[{ ...draft, email: "", sendEmail: false }]])
  })

  it("moves focus to the address on a refused create, and shows a plan's refusal in its place", async () => {
    await mount(<InviteForm {...defaults} />)
    await rerender(<InviteForm {...defaults} createError="Not a valid address." />)
    expect(focused()).toBe("invitation-email")
    const plan: PlanRefusal = {
      code: "PLAN_LIMIT_REACHED",
      entitlement: "maxMembers",
      limit: 3,
      canUpgrade: false,
    }
    await rerender(<InviteForm {...defaults} createError="Full." createRefusal={plan} />)
    expect(has("[data-e2e=plan-refusal]")).toBe(true)
    expect(root!.textContent).not.toContain("Full.")
  })

  it("shows a refusal for the creator's unverified address as a focused notice that leads to the profile", async () => {
    const message = "Verify your e-mail address in your profile before you invite anyone."
    const went: string[] = []
    const props = { ...defaults, navigate: (to: string) => went.push(to) }
    await mount(<InviteForm {...props} />)
    find("[data-e2e=invitation-create]").focus()
    expect(focused()).toBe("invitation-create")
    expect(has("[data-e2e=invitation-error]")).toBe(false)
    await rerender(<InviteForm {...props} addressRefusal={message} />)
    expect(focused()).toBe("invitation-error")
    const notice = find("[data-e2e=invitation-error]")
    expect(notice.getAttribute("tabindex")).toBe("-1")
    expect(notice.textContent).toContain(message)
    expect(find("[data-e2e=invitation-verify-email]").textContent).toBe("Verify email")
    // A phone-sized touch target, as tall as the form's own controls.
    expect(find("[data-e2e=invitation-verify-email]").classList.contains("min-h-11")).toBe(true)
    // The address field is not blamed, and the form stays to send once the address is verified.
    expect(find("[data-e2e=invitation-email]").getAttribute("aria-invalid")).toBe(null)
    expect(has("[data-e2e=invitation-create]")).toBe(true)
    find("[data-e2e=invitation-verify-email]").focus()
    await rerender(<InviteForm {...props} addressRefusal={message} />)
    expect(focused()).toBe("invitation-verify-email")
    await click("[data-e2e=invitation-verify-email]")
    expect(went).toEqual([SCREEN_PATHS.email])
  })

  it("shows the created link in place of the form, its copy button focused, and calls onDone on Done", async () => {
    const done = spy<[]>()
    await mount(<InviteForm {...defaults} onDone={done.fn} />)
    await rerender(<InviteForm {...defaults} onDone={done.fn} created={created} />)
    expect(has("[data-e2e=invitation-form]")).toBe(false)
    expect(find("[data-e2e=invitation-created] code").textContent).toBe(created.link)
    expect(document.activeElement?.closest("[data-e2e=invitation-created]")).not.toBe(null)
    expect(document.activeElement?.tagName).toBe("BUTTON")
    await click("[data-e2e=invitation-done]")
    expect(done.calls).toHaveLength(1)
  })

  it("leaves through Cancel to the group's Members tab, and creates through Create invitation", async () => {
    const navigate = spy<[string]>()
    await mount(<InviteForm {...defaults} navigate={navigate.fn} />)
    expect(find("[data-e2e=invitation-create]").textContent).toBe("Create invitation")
    expect(find("[data-e2e=invitation-cancel]").getAttribute("href"))
      .toBe(GROUP_PATHS.members(groupId))
    await click("[data-e2e=invitation-cancel]")
    expect(navigate.calls).toEqual([[GROUP_PATHS.members(groupId)]])
  })

  it("gives Cancel, Create invitation and Done a 44 px tap target on a phone (class check: no layout here)", async () => {
    await mount(<InviteForm {...defaults} />)
    expect(tapTargets(["Cancel", "Create invitation"]))
      .toEqual({ "Cancel": true, "Create invitation": true })

    await rerender(<InviteForm {...defaults} created={created} />)
    expect(tapTargets(["Done"])).toEqual({ "Done": true })
  })

  it("shows why a create did not start above the buttons, and moves focus to it", async () => {
    await mount(<InviteForm {...defaults} />)
    await rerender(<InviteForm {...defaults} formError="No connection." />)
    expect(find("[data-e2e=invitation-error]").textContent).toContain("No connection.")
    expect(focused()).toBe("invitation-error")
  })
})

describe("InvitationNewScreen", () => {
  const page = {
    groupId,
    group: { name: "Team", role: GroupRole.ADMIN },
    loading: false,
    draft: EMPTY_INVITATION_DRAFT,
  }

  it("says it is offline above the form, and a refused submit's reason above the buttons", async () => {
    await mount(<InvitationNewScreen {...page} offline />)
    expect(find("[data-e2e=invitation-offline]").textContent).toContain("You're offline")
    expect(has("[data-e2e=invitation-error]")).toBe(false)
    await rerender(<InvitationNewScreen {...page} offline refusedOffline />)
    expect(find("[data-e2e=invitation-error]").textContent).toContain(
      appEn["InvitationNew.offline"],
    )
  })

  it("shows a refusal that is not about the address under the form, with the address not marked invalid", async () => {
    await mount(<InvitationNewScreen {...page} />)
    await rerender(<InvitationNewScreen {...page} formError="No connection to the server." />)
    expect(find("[data-e2e=invitation-error]").textContent).toContain(
      "No connection to the server.",
    )
    expect(find("[data-e2e=invitation-email]").getAttribute("aria-invalid")).toBe(null)
    expect(focused()).toBe("invitation-error")
  })

  it("draws a placeholder only after 300 ms while the group is read, and says it is loading", async () => {
    await mount(<InvitationNewScreen {...page} group={null} loading />)
    expect(has("[data-e2e=invitation-loading]")).toBe(false)
    expect(has("form")).toBe(false)
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)))
    expect(find("[data-e2e=invitation-loading] [role=status]").textContent)
      .toBe("Loading the group…")
  })
})

describe("PendingInvitations", () => {
  const rows: InvitationRow[] = [
    {
      id: "i-1",
      role: GroupRole.EDITOR,
      email: null,
      maxUses: 2,
      uses: 1,
      expiresAt: "2026-02-01T00:00:00.000Z",
      createdBy: { name: "Olga Owner" },
    },
    {
      id: "i-2",
      role: GroupRole.ADMIN,
      email: "kim@example.com",
      maxUses: 1,
      uses: 0,
      expiresAt: "2026-02-02T00:00:00.000Z",
      createdBy: { name: "" },
    },
  ]

  it("lists each pending invitation with its role, uses and expiry", async () => {
    await mount(<PendingInvitations actorRole={GroupRole.OWNER} invitations={rows} />)
    expect(texts("[data-e2e=invitation-who]")).toEqual(["Anyone with the link", "kim@example.com"])
    expect(texts("[data-e2e=invitation-role-text]")).toEqual(["Editor", "Admin"])
    expect(find('[data-invitation-id="i-1"]').textContent).toContain("used 1 of 2")
    expect(find('[data-invitation-id="i-1"]').textContent).toContain("2026-02-01")
  })

  it("draws nothing while there are none, or for a member who may not invite", async () => {
    await mount(<PendingInvitations actorRole={GroupRole.OWNER} invitations={[]} />)
    expect(root!.textContent).toBe("")
    expect(has("[data-e2e=group-section-invitations]")).toBe(false)
    await rerender(<PendingInvitations actorRole={GroupRole.EDITOR} invitations={rows} />)
    expect(root!.innerHTML).toBe("")
  })

  it("asks before revoking and revokes on confirm", async () => {
    const revoke = spy<[string]>()
    await mount(
      <PendingInvitations actorRole={GroupRole.OWNER} invitations={rows} onRevoke={revoke.fn} />,
    )
    await click('[data-invitation-id="i-1"] [data-e2e=invitation-revoke-open]')
    expect(revoke.calls).toHaveLength(0)
    await clickText("[data-e2e=invitation-revoke-dialog]", "Revoke")
    expect(revoke.calls).toEqual([["i-1"]])
  })

  it("shows a refused revoke's message in its dialog, and not again when the dialog reopens", async () => {
    const list = (props: Partial<PendingInvitationsProps>) => (
      <PendingInvitations actorRole={GroupRole.OWNER} invitations={rows} {...props} />
    )
    await mount(list({}))
    await click('[data-invitation-id="i-1"] [data-e2e=invitation-revoke-open]')
    await rerender(list({ revokingIds: new Set(["i-1"]) }))
    await rerender(list({ revokeErrors: new Map([["i-1", "Already used."]]) }))
    expect(find("[data-e2e=invitation-revoke-dialog] [data-e2e=invitation-error]").textContent)
      .toContain("Already used.")
    expect(focused()).toBe("invitation-error")

    await clickText("[data-e2e=invitation-revoke-dialog]", "Cancel")
    await click('[data-invitation-id="i-1"] [data-e2e=invitation-revoke-open]')
    expect(has("[data-e2e=invitation-error]")).toBe(false)
  })

  it("shows a refused revoke in its own row when the dialog was closed before the answer", async () => {
    const list = (props: Partial<PendingInvitationsProps>) => (
      <PendingInvitations actorRole={GroupRole.OWNER} invitations={rows} {...props} />
    )
    await mount(list({}))
    await click('[data-invitation-id="i-1"] [data-e2e=invitation-revoke-open]')
    await rerender(list({ revokingIds: new Set(["i-1"]) }))
    await clickText("[data-e2e=invitation-revoke-dialog]", "Cancel")
    await rerender(list({ revokeErrors: new Map([["i-1", "Already used."]]) }))
    expect(find('[data-invitation-id="i-1"] [data-e2e=invitation-row-error]').textContent)
      .toContain("Already used.")
    // Class check, as there is no layout here: the box and its text start where the row's text does.
    expect(find("[data-e2e=invitation-row-error]").className).not.toMatch(/mx-auto|text-center/)
    expect(has('[data-invitation-id="i-2"] [data-e2e=invitation-row-error]')).toBe(false)
  })

  it("moves focus to the next invitation's menu once one is revoked, else to the button of the section around it", async () => {
    const page = (props: Partial<PendingInvitationsProps>) => (
      <section>
        <a href="/groups/g-1/invitations/new" data-e2e="invite-open">Invite people</a>
        <PendingInvitations actorRole={GroupRole.OWNER} invitations={rows} {...props} />
      </section>
    )
    const menu = (id: string) =>
      find<HTMLElement>(`[data-invitation-id="${id}"] [data-e2e=invitation-menu]`)
    await mount(page({}))
    menu("i-1").focus()
    await rerender(page({ revokingIds: new Set(["i-1"]) }))
    await rerender(page({ invitations: [rows[1]] }))
    expect(focused()).toBe("invitation-menu")
    expect(document.activeElement?.closest("li")?.getAttribute("data-invitation-id")).toBe("i-2")

    await rerender(page({ invitations: [rows[1]], revokingIds: new Set(["i-2"]) }))
    await rerender(page({ invitations: [] }))
    expect(focused()).toBe("invite-open")
  })

  it("skips the invitations before a revoked last one and moves focus to the section's button", async () => {
    const page = (props: Partial<PendingInvitationsProps>) => (
      <section>
        <a href="/groups/g-1/invitations/new" data-e2e="invite-open">Invite people</a>
        <PendingInvitations actorRole={GroupRole.OWNER} invitations={rows} {...props} />
      </section>
    )
    await mount(page({}))
    find<HTMLElement>('[data-invitation-id="i-2"] [data-e2e=invitation-menu]').focus()
    await rerender(page({ revokingIds: new Set(["i-2"]) }))
    await rerender(page({ invitations: [rows[0]] }))
    expect(focused()).toBe("invite-open")
  })

  it("gives no revoke for an invitation with a role above the person's", async () => {
    await mount(<PendingInvitations actorRole={GroupRole.ADMIN} invitations={rows} />)
    expect(has('[data-invitation-id="i-1"] [data-e2e=invitation-menu]')).toBe(true)
    expect(has('[data-invitation-id="i-2"] [data-e2e=invitation-menu]')).toBe(false)
  })

  it("shows Load more while more pages exist and calls onLoadMore", async () => {
    const loadMore = spy<[]>()
    await mount(
      <PendingInvitations
        actorRole={GroupRole.OWNER}
        invitations={rows}
        hasMore
        onLoadMore={loadMore.fn}
      />,
    )
    const button = find<HTMLButtonElement>("[data-e2e=invitations-more]")
    expect(button.textContent).toBe("Load more")
    expect(button.disabled).toBe(false)
    await click("[data-e2e=invitations-more]")
    expect(loadMore.calls).toHaveLength(1)

    await rerender(
      <PendingInvitations
        actorRole={GroupRole.OWNER}
        invitations={rows}
        hasMore
        loadingMore
        onLoadMore={loadMore.fn}
      />,
    )
    const loadingButton = find<HTMLButtonElement>("[data-e2e=invitations-more]")
    expect(loadingButton.disabled).toBe(false)
    expect(loadingButton.getAttribute("aria-busy")).toBe("true")
    expect(loadingButton.getAttribute("aria-disabled")).toBe("true")
    expect(loadingButton.textContent).toBe("Loading…")
  })

  it("keeps the section with error and retry when invitations is empty but hasMore is true", async () => {
    const loadMore = spy<[]>()
    await mount(
      <PendingInvitations
        actorRole={GroupRole.OWNER}
        invitations={[]}
        hasMore
        loadMoreError={{ key: "GroupInvitations.loadMoreFailed" }}
        onLoadMore={loadMore.fn}
      />,
    )
    expect(has("[data-e2e=group-section-invitations]")).toBe(true)
    expect(has("ul")).toBe(false)
    expect(root!.textContent).toContain("Could not load more invitations")
    expect(has("[data-e2e=invitations-more]")).toBe(true)

    await rerender(
      <PendingInvitations
        actorRole={GroupRole.OWNER}
        invitations={[]}
        hasMore={false}
        onLoadMore={loadMore.fn}
      />,
    )
    expect(has("[data-e2e=group-section-invitations]")).toBe(false)
  })
})

describe("SeatPriceConfirm", () => {
  const seatPrice = { seats: 2, amount: 900, currency: "EUR", period: BillingPeriod.Monthly }

  it("hands the price tick to the app", async () => {
    const ticks = spy<[boolean]>()
    await mount(<SeatPriceConfirm seatPrice={seatPrice} checked={false} onChange={ticks.fn} />)
    await click("[data-e2e=seat-price-accept]")
    expect(ticks.calls).toEqual([[true]])
  })

  it("says what one more member adds a month, or a year for a group billed yearly", async () => {
    await mount(<SeatPriceConfirm seatPrice={seatPrice} checked={false} />)
    expect(find("[data-e2e=seat-price]").textContent).toContain(
      "Each new member adds €9 a month, so one more member takes the group from €18 to €27.",
    )
    const yearly = { ...seatPrice, amount: 4000, period: BillingPeriod.Yearly }
    await rerender(<SeatPriceConfirm seatPrice={yearly} checked={false} />)
    expect(find("[data-e2e=seat-price]").textContent).toContain(
      "Each new member adds €40 a year, so one more member takes the group from €80 to €120.",
    )
  })

  it("moves focus to the price box when a create is refused for the price", async () => {
    await mount(<SeatPriceConfirm seatPrice={seatPrice} checked={false} />)
    expect(focused()).not.toBe("seat-price-accept")
    await rerender(
      <SeatPriceConfirm seatPrice={seatPrice} checked={false} error="Confirm the price" />,
    )
    expect(focused()).toBe("seat-price-accept")
    expect(find("[data-e2e=seat-price-accept]").getAttribute("aria-describedby"))
      .toContain("invitation-seat-price-error")
  })
})

describe("GroupTransferForm", () => {
  const defaults: GroupTransferFormProps = {
    groupName: "Team",
    role: GroupRole.OWNER,
    members: [owner, editor, viewer],
    draft: EMPTY_TRANSFER_DRAFT,
  }

  it("offers every member but the owner and picks the first one", async () => {
    const drafts = spy<[TransferDraft]>()
    await mount(<GroupTransferForm {...defaults} onDraftChange={drafts.fn} />)
    expect(texts("[data-e2e=group-transfer-member] option")).toEqual([
      "Eddie Editor",
      "vic@example.com",
    ])
    expect(drafts.calls).toEqual([[{ ...EMPTY_TRANSFER_DRAFT, userId: 2 }]])
  })

  it("reports what the owner fills in and transfers through the app's callback", async () => {
    const drafts = spy<[TransferDraft]>()
    const transfer = spy<[]>()
    const draft = { ...EMPTY_TRANSFER_DRAFT, userId: 2 }
    await mount(
      <GroupTransferForm
        {...defaults}
        draft={draft}
        onDraftChange={drafts.fn}
        onTransfer={transfer.fn}
      />,
    )
    await choose("[data-e2e=group-transfer-member]", "3")
    await type("[data-e2e=group-transfer-name]", "Team")
    await type("[data-e2e=group-transfer-password]", "secret")
    expect(drafts.calls.map(([next]) => next)).toEqual([
      { ...draft, userId: 3 },
      { ...draft, name: "Team" },
      { ...draft, password: "secret" },
    ])
    expect(await submit("[data-e2e=group-transfer]")).toBe(true)
    expect(transfer.calls).toHaveLength(1)
  })

  it("moves focus to the field a refused transfer names, or to the message when it names none", async () => {
    const draft = { ...EMPTY_TRANSFER_DRAFT, userId: 2 }
    await mount(<GroupTransferForm {...defaults} draft={draft} />)
    await rerender(
      <GroupTransferForm
        {...defaults}
        draft={draft}
        error={{ field: "password", message: "Wrong." }}
      />,
    )
    expect(focused()).toBe("group-transfer-password")
    await rerender(
      <GroupTransferForm {...defaults} draft={draft} error={{ field: "name", message: "No." }} />,
    )
    expect(focused()).toBe("group-transfer-name")
    await rerender(
      <GroupTransferForm {...defaults} draft={draft} error={{ field: null, message: "Busy." }} />,
    )
    expect(focused()).toBe("group-transfer-error")
  })

  it("asks the app to drop the typed password when the form leaves the page", async () => {
    const drafts = spy<[TransferDraft]>()
    const draft = { userId: 2, name: "Team", password: "secret" }
    await mount(<GroupTransferForm {...defaults} draft={draft} onDraftChange={drafts.fn} />)
    await rerender(<p>closed</p>)
    expect(drafts.calls).toEqual([[{ userId: 2, name: "Team", password: "" }]])
  })

  // https://github.com/spy4x/seed/issues/1723
  it("asks an owner with no password for no password after a sign-in a moment ago", async () => {
    const transfer = spy<[]>()
    const draft = { ...EMPTY_TRANSFER_DRAFT, userId: 2, name: "Team" }
    await mount(
      <GroupTransferForm
        {...defaults}
        draft={draft}
        providerProof={{ providers: ["google"], fresh: true }}
        proofNext="/groups/g-1"
        onTransfer={transfer.fn}
      />,
    )
    expect(root!.querySelector("[data-e2e=group-transfer-password]") === null).toBe(true)
    expect(root!.querySelector("[data-e2e=provider-proof-fresh]") === null).toBe(false)
    expect(await submit("[data-e2e=group-transfer]")).toBe(true)
    expect(transfer.calls).toHaveLength(1)
  })

  it("sends an owner with no password to sign in again, with no Transfer button, when the sign-in is old", async () => {
    await mount(
      <GroupTransferForm
        {...defaults}
        providerProof={{ providers: ["google"], fresh: false }}
        proofNext="/groups/g-1"
      />,
    )
    expect(root!.querySelector("[data-e2e=group-transfer-password]") === null).toBe(true)
    expect(root!.querySelector("[data-e2e=group-transfer]") === null).toBe(true)
    expect(root!.querySelector("[data-e2e=provider-proof-google]")?.getAttribute("href"))
      .toBe("/api/auth/google/start?next=%2Fgroups%2Fg-1")
    expect(texts("[data-e2e=group-section-transfer] button")).toEqual(["Cancel"])
  })

  it("draws nothing while nobody else is in the group", async () => {
    await mount(<GroupTransferForm {...defaults} members={[owner]} />)
    expect(root!.innerHTML).toBe("")
  })
})

const preview: InvitationPreviewRow = {
  id: "i-1",
  groupId,
  groupName: "Team",
  inviterName: "Olga Owner",
  role: GroupRole.EDITOR,
  addressed: false,
  forYou: true,
  expiresAt: "2026-02-01T00:00:00.000Z",
}

describe("InvitationScreen", () => {
  it("shows the group, who invited and the role, and accepts or declines through the app's callbacks", async () => {
    const accept = spy<[]>()
    const decline = spy<[]>()
    await mount(
      <InvitationScreen
        invitation={preview}
        loading={false}
        onAccept={accept.fn}
        onDecline={decline.fn}
      />,
    )
    expect(find("h1[data-e2e=invitation-group]").textContent).toBe("Team")
    expect(find("[data-e2e=invitation-inviter]").textContent).toBe("Olga Owner")
    expect(find("[data-e2e=invitation-card]").textContent).toContain("Editor")
    await click("[data-e2e=invitation-accept]")
    await click("[data-e2e=invitation-decline]")
    expect([accept.calls.length, decline.calls.length]).toEqual([1, 1])
  })

  it("explains an invitation for another address in place of the buttons", async () => {
    await mount(<InvitationScreen invitation={{ ...preview, forYou: false }} loading={false} />)
    expect(has("[data-e2e=invitation-not-for-you]")).toBe(true)
    expect(has("[data-e2e=invitation-accept]")).toBe(false)
  })

  it("says why an invitation cannot be used, with the way to the groups", async () => {
    await mount(<InvitationScreen invitation={null} loading={false} error="It expired." />)
    expect(root!.textContent).toContain("It expired.")
    expect(find(`a[href="${SCREEN_PATHS.groups}"]`).textContent).toBe("Go to your groups")
  })

  it("gives Accept, Decline and Go to your groups a 44 px tap target on a phone (class check: no layout here)", async () => {
    await mount(<InvitationScreen invitation={preview} loading={false} />)
    expect(tapTargets(["Accept invitation", "Decline"]))
      .toEqual({ "Accept invitation": true, "Decline": true })

    await rerender(<InvitationScreen invitation={null} loading={false} error="It expired." />)
    expect(tapTargets(["Go to your groups"])).toEqual({ "Go to your groups": true })
  })

  it("moves focus to a refused answer's message", async () => {
    await mount(<InvitationScreen invitation={preview} loading={false} />)
    await rerender(<InvitationScreen invitation={preview} loading={false} answerError="Used up." />)
    expect(focused()).toBe("invitation-answer-error")
  })
})

describe("MyInvitationsSection", () => {
  it("lists the invitations for the person, each with Accept and Decline", async () => {
    const accept = spy<[string]>()
    const decline = spy<[string]>()
    await mount(
      <MyInvitationsSection invitations={[preview]} onAccept={accept.fn} onDecline={decline.fn} />,
    )
    expect(texts("[data-e2e=invitation-group]")).toEqual(["Team"])
    await click("[data-e2e=invitation-accept]")
    await click("[data-e2e=invitation-decline]")
    expect([accept.calls, decline.calls]).toEqual([[["i-1"]], [["i-1"]]])
  })

  it("moves focus to the next invitation when one was answered, and to the page's first link or button after the last", async () => {
    const second = { ...preview, id: "i-2", groupName: "Family" }
    const page = (invitations: InvitationPreviewRow[], answeringId: string | null = null) => (
      <div>
        <a href="/groups/new" data-e2e="page-action">New group</a>
        <MyInvitationsSection invitations={invitations} answeringId={answeringId} />
      </div>
    )
    await mount(page([preview, second]))
    await rerender(page([preview, second], "i-1"))
    await rerender(page([second]))
    expect(document.activeElement?.getAttribute("aria-label"))
      .toBe("Decline the invitation to Family")

    await rerender(page([second], "i-2"))
    await rerender(page([]))
    expect(focused()).toBe("page-action")
  })

  it("gives each invitation's Accept and Decline a 44 px tap target on a phone (class check: no layout here)", async () => {
    await mount(<MyInvitationsSection invitations={[preview]} />)
    expect(tapTargets(["Accept", "Decline"])).toEqual({ "Accept": true, "Decline": true })
  })

  it("draws nothing when there are none", async () => {
    await mount(<MyInvitationsSection invitations={[]} />)
    expect(root!.innerHTML).toBe("")
  })
})

describe("GroupEditorScreen form", () => {
  const owned = { ...team, description: "Our flat", color: "#15803d" as const, emoji: "🏠" }
  const saved: GroupDraft = {
    name: "Team",
    description: "Our flat",
    color: "#15803d",
    emoji: "🏠",
    timeZone: "UTC",
  }
  const settings: GroupEditorScreenProps = {
    group: owned,
    current: true,
    loading: false,
    value: saved,
    members: [],
    transfer: () => <p>transfer</p>,
  }
  const creating: GroupEditorScreenProps = {
    creating: true,
    group: null,
    current: false,
    loading: false,
    value: EMPTY_GROUP_DRAFT,
  }

  it("shows the group's emoji on its colour in the header, in a text colour that reads on it", async () => {
    await mount(<GroupEditorScreen {...settings} />)
    const mark = find<HTMLElement>("[data-e2e=page-header] [data-e2e=group-mark]")
    expect(mark.textContent).toBe("🏠")
    expect(mark.getAttribute("data-color")).toBe("#15803d")
    expect(mark.style.backgroundColor).toBe("#15803d")
    expect(mark.style.color).toBe("#ffffff")
  })

  it("updates the header's mark as the colour and emoji change, before they are saved", async () => {
    await mount(
      <GroupEditorScreen {...settings} value={{ ...saved, color: "#facc15", emoji: " 🏕️ " }} />,
    )
    const mark = find<HTMLElement>("[data-e2e=page-header] [data-e2e=group-mark]")
    expect(mark.getAttribute("data-color")).toBe("#facc15")
    expect(mark.textContent).toBe("🏕️")
    // Yellow is the one preset dark text reads on.
    expect(mark.style.color).toBe("#000000")
  })

  it("shows a viewer the group's saved mark, not the fields'", async () => {
    await mount(
      <GroupEditorScreen
        {...settings}
        group={{ ...owned, role: GroupRole.VIEWER }}
        value={{ ...saved, color: "#facc15" }}
      />,
    )
    expect(find("[data-e2e=page-header] [data-e2e=group-mark]").getAttribute("data-color"))
      .toBe("#15803d")
  })

  it("fills the fields with the group as saved and reports each change", async () => {
    const changes = spy<[GroupDraft]>()
    await mount(<GroupEditorScreen {...settings} onChange={changes.fn} />)
    expect(find<HTMLInputElement>("[data-e2e=group-name]").value).toBe("Team")
    const description = find<HTMLTextAreaElement>("[data-e2e=group-description]")
    expect(description.value).toBe("Our flat")
    expect(description.getAttribute(`dir`)).toBe(`auto`)
    expect(find<HTMLInputElement>("input[type=radio][value='#15803d']").checked).toBe(true)
    expect(find<HTMLInputElement>("[data-e2e=group-emoji]").value).toBe("🏠")

    await type("[data-e2e=group-name]", "Crew")
    await type("[data-e2e=group-description]", "Our new flat")
    await type("[data-e2e=group-emoji]", "🏕️")
    await click("input[type=radio][value='#1d4ed8']")
    await click("input[type=radio][value=none]")
    expect(changes.calls).toEqual([
      [{ ...saved, name: "Crew" }],
      [{ ...saved, description: "Our new flat" }],
      [{ ...saved, emoji: "🏕️" }],
      [{ ...saved, color: "#1d4ed8" }],
      [{ ...saved, color: null }],
    ])
  })

  it("offers No colour, the 16 presets and a custom colour, each named, in one radio group", async () => {
    await mount(<GroupEditorScreen {...settings} />)
    const fieldset = find("[data-e2e=group-color] fieldset")
    expect(fieldset.querySelector("legend")!.textContent).toContain("Colour")
    expect(fieldset.querySelector("legend")!.textContent).toContain("Optional")
    const radios = [...fieldset.querySelectorAll<HTMLInputElement>("input[type=radio]")]
    expect(radios).toHaveLength(18)
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1)
    const names = texts("[data-e2e=group-color] label")
    expect(names[0]).toBe("No colour")
    expect(names.slice(1, 3)).toEqual(["Grey", "Red"])
    expect(names.at(-1)).toBe("Pick a custom colour")
  })

  it("takes a custom hex colour typed into the colour field", async () => {
    const changes = spy<[GroupDraft]>()
    await mount(<GroupEditorScreen {...settings} onChange={changes.fn} />)
    await click("input[type=radio][value=custom]")
    await type("[data-e2e=group-color] input.font-mono", "#59168B")
    expect(changes.calls).toEqual([[{ ...saved, color: "#59168b" }]])
  })

  it("shows Discard and Save group only while a field differs from what is saved", async () => {
    const saves = spy<[]>()
    const discards = spy<[]>()
    const screen = (dirty: boolean) => (
      <GroupEditorScreen {...settings} dirty={dirty} onSave={saves.fn} onDiscard={discards.fn} />
    )
    await mount(screen(false))
    expect(has("[data-e2e=group-save]")).toBe(false)
    expect(has("[data-e2e=group-discard]")).toBe(false)

    await rerender(screen(true))
    expect(find("[data-e2e=group-save]").textContent).toBe("Save group")
    await click("[data-e2e=group-discard]")
    expect(discards.calls).toHaveLength(1)
    expect(await submit("[data-e2e=group-save]")).toBe(true)
    expect(saves.calls).toHaveLength(1)
  })

  it("keeps the fields and the footer in one narrow column, so they do not stretch across a wide page", async () => {
    await mount(<GroupEditorScreen {...settings} dirty />)
    const column = find("[data-e2e=group-name]").closest(".max-w-md")
    expect(column).not.toBe(null)
    expect(column!.contains(find("[data-e2e=group-save]"))).toBe(true)
  })

  it("lets the name field hold 200 UTF-16 units, so 100 emoji fit and the server counts the limit", async () => {
    await mount(<GroupEditorScreen {...settings} />)
    expect(find<HTMLInputElement>("[data-e2e=group-name]").maxLength).toBe(200)
  })

  it("shows no placeholder in the emoji field, which would look like a chosen value", async () => {
    await mount(<GroupEditorScreen {...creating} />)
    expect(find("[data-e2e=group-emoji]").hasAttribute("placeholder")).toBe(false)
  })

  // Sticking is layout, which happy-dom does not draw: checked by class, as in notes.test.tsx.
  it("sticks the footer above the phone tab bar below sm only, in one row (class check: no layout here)", async () => {
    await mount(<GroupEditorScreen {...creating} />)
    const footer = find("[data-e2e=group-create]").parentElement!
    const classes = footer.className.split(" ")
    expect(classes).toContain("max-sm:sticky")
    expect(classes).toContain("max-sm:bottom-[calc(var(--pc-tab-bar-room,2rem)-2rem)]")
    expect(classes).toContain("max-sm:bg-canvas")
    expect(classes).toContain("max-sm:border-t")
    expect(classes).not.toContain("sticky")
    // One row on a phone too, so it covers less of the screen.
    expect(classes).not.toContain("flex-col-reverse")
    expect(footer.contains(find("[data-e2e=group-cancel]"))).toBe(true)
  })

  it("scrolls a focused field clear of the sticky phone footer by the overlap, and leaves the footer's buttons and clear fields in place", async () => {
    await mount(<GroupEditorScreen {...creating} />)
    const at = (name: string, top: number, bottom: number) => {
      find(`[data-e2e=${name}]`).getBoundingClientRect = () => ({ top, bottom }) as DOMRect
    }
    at(`group-footer`, 500, 569)
    at(`group-emoji`, 472, 520)
    at(`group-description`, 300, 380)
    at(`group-create`, 512, 556)
    const scrolls: number[] = []
    const view = find(`[data-e2e=group-emoji]`).ownerDocument.defaultView!
    const scrollBy = view.scrollBy
    view.scrollBy = ((options: ScrollToOptions) => scrolls.push(options.top!)) as never
    try {
      find(`[data-e2e=group-emoji]`).focus()
      find(`[data-e2e=group-description]`).focus()
      find(`[data-e2e=group-create]`).focus()
    } finally {
      view.scrollBy = scrollBy
    }
    expect(scrolls).toEqual([28])
  })

  it("says writing a group needs a connection while offline, in the words of each mode", async () => {
    await mount(<GroupEditorScreen {...settings} />)
    expect(has("[data-e2e=group-offline]")).toBe(false)
    await rerender(<GroupEditorScreen {...settings} offline />)
    expect(find("[data-e2e=group-offline]").textContent).toContain("You're offline")
    expect(find("[data-e2e=group-offline]").textContent).toContain(
      "You're seeing the copy saved on this device. You need a connection to save changes.",
    )
    await rerender(<GroupEditorScreen {...creating} offline />)
    expect(find("[data-e2e=group-offline]").textContent).toContain(
      "You can fill this in now, but you need a connection to create the group.",
    )
  })

  it("says on the create page whether a trial comes with the new group, and nothing with billing off", async () => {
    await mount(
      <GroupEditorScreen
        {...creating}
        trial={{ enabled: true, used: false, groupId: null, groupName: null, days: 14 }}
      />,
    )
    expect(find("[data-e2e=group-trial]").textContent).toContain(
      "Your 14-day free trial goes to the first group you move to a paid plan.",
    )
    await rerender(
      <GroupEditorScreen
        {...creating}
        trial={{ enabled: true, used: true, groupId: "g-2", groupName: "Family", days: 14 }}
      />,
    )
    expect(find("[data-e2e=group-trial]").textContent).toContain(
      "You've already used your free trial, so a paid plan here is charged from day one.",
    )
    await rerender(
      <GroupEditorScreen
        {...creating}
        trial={{ enabled: false, used: true, groupId: "g-2", groupName: "Family", days: 14 }}
      />,
    )
    expect(has("[data-e2e=group-trial]")).toBe(false)
    await rerender(<GroupEditorScreen {...creating} />)
    expect(has("[data-e2e=group-trial]")).toBe(false)
  })

  it("says nothing about the trial on the create page where the screens may not sell", async () => {
    const trial = { enabled: true, used: false, groupId: null, groupName: null, days: 14 }
    const selling = (on: boolean) => (
      <SellingContext.Provider value={on}>
        <GroupEditorScreen {...creating} trial={trial} />
      </SellingContext.Provider>
    )
    await mount(selling(true))
    expect(has("[data-e2e=group-trial]")).toBe(true)
    await rerender(selling(false))
    expect(has("[data-e2e=group-trial]")).toBe(false)
  })

  it("moves focus to the name field when Discard takes the footer away", async () => {
    await mount(<GroupEditorScreen {...settings} value={{ ...saved, name: "Crew" }} dirty />)
    find("[data-e2e=group-discard]").focus()
    await rerender(<GroupEditorScreen {...settings} />)
    expect(has("[data-e2e=group-discard]")).toBe(false)
    expect(focused()).toBe("group-name")
  })

  it("moves focus to the name field once a save went through, not while it is still running", async () => {
    const changed = { ...saved, name: "Crew" }
    await mount(<GroupEditorScreen {...settings} value={changed} dirty />)
    find("[data-e2e=group-save]").focus()
    await rerender(<GroupEditorScreen {...settings} value={changed} saving />)
    expect(focused()).not.toBe("group-name")
    await rerender(<GroupEditorScreen {...settings} value={changed} />)
    expect(focused()).toBe("group-name")
  })

  it("keeps focus on More actions when a group save finishes", async () => {
    const changed = { ...saved, name: "Crew" }
    await mount(<GroupEditorScreen {...settings} value={changed} dirty />)
    find("[data-e2e=group-save]").focus()
    await rerender(<GroupEditorScreen {...settings} value={changed} saving />)
    find("[data-e2e=group-menu]").focus()
    expect(focused()).toBe("group-menu")
    await rerender(<GroupEditorScreen {...settings} value={changed} />)
    expect(focused()).toBe("group-menu")
  })

  it("leaves focus in the fields when typing puts the saved value back", async () => {
    await mount(<GroupEditorScreen {...settings} value={{ ...saved, name: "Crew" }} dirty />)
    find("[data-e2e=group-description]").focus()
    await rerender(<GroupEditorScreen {...settings} />)
    expect(focused()).toBe("group-description")
  })

  it("counts the description's characters as the server does, one per emoji", async () => {
    await mount(<GroupEditorScreen {...settings} />)
    expect(root!.textContent).toContain("8 of 500 characters")
    await rerender(<GroupEditorScreen {...settings} value={{ ...saved, description: "🏠🏠🏠" }} />)
    expect(root!.textContent).toContain("3 of 500 characters")
  })

  it("clears only the required name error when the saved name is restored", async () => {
    const errors = { name: { key: `GroupEditor.nameRequired` }, emoji: "Use a single emoji." }
    await mount(
      <GroupEditorScreen {...settings} dirty value={{ ...saved, name: "  " }} errors={errors} />,
    )
    const name = find("#group-name")
    const errorId = name.getAttribute("aria-describedby")
    expect(find(`#${errorId}`).textContent).toContain("Enter a name.")
    expect(name.getAttribute("aria-invalid")).toBe("true")

    await rerender(<GroupEditorScreen {...settings} errors={errors} />)
    expect(root!.textContent).not.toContain("Enter a name.")
    expect(name.hasAttribute("aria-describedby")).toBe(false)
    expect(name.getAttribute("aria-invalid")).not.toBe("true")
    expect(root!.textContent).toContain("Use a single emoji.")
    expect(focused()).toBe("group-name")
  })

  it("shows each refusal under its field and moves focus to the first one", async () => {
    await mount(<GroupEditorScreen {...settings} dirty />)
    await rerender(
      <GroupEditorScreen
        {...settings}
        dirty
        errors={{ description: "Use at most 500 characters.", emoji: "Use a single emoji." }}
      />,
    )
    expect(focused()).toBe("group-description")
    expect(find("[data-e2e=group-description]").getAttribute("aria-invalid")).toBe("true")
    expect(find("[data-e2e=group-emoji]").getAttribute("aria-invalid")).toBe("true")
    expect(root!.textContent).toContain("Use a single emoji.")
    expect(find("[data-e2e=group-name]").getAttribute("aria-invalid")).not.toBe("true")
  })

  it("puts the time zone after the colour, with its hint, and reports a picked zone", async () => {
    const changes = spy<[GroupDraft]>()
    await mount(
      <GroupEditorScreen
        {...settings}
        value={{ ...saved, timeZone: "Europe/Berlin" }}
        now={WINTER}
        onChange={changes.fn}
      />,
    )
    const zone = find<HTMLInputElement>("#group-time-zone")
    expect(zone.value).toBe("Berlin, Europe\u00a0· GMT+1")
    expect(
      find("[data-e2e=group-color]").compareDocumentPosition(zone) &
        window.Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    const hint = zone.getAttribute("aria-describedby")!.split(" ")
      .map((id) => document.getElementById(id)?.textContent)
    expect(hint).toContain("Days and months start at midnight here, for everyone in the group.")
    expect(zone.classList.contains("text-ellipsis")).toBe(true)

    await type("#group-time-zone", "tokyo")
    await click("[role=option]")

    expect(changes.calls).toEqual([[{ ...saved, timeZone: "Asia/Tokyo" }]])
  })

  it("shows a zone refusal under the picker, marks it invalid and moves focus to it", async () => {
    await mount(<GroupEditorScreen {...settings} dirty />)
    await rerender(
      <GroupEditorScreen
        {...settings}
        dirty
        errors={{ timeZone: "We don't know this time zone. Pick another from the list." }}
      />,
    )
    expect(document.activeElement?.id).toBe("group-time-zone")
    expect(find("#group-time-zone").getAttribute("aria-invalid")).toBe("true")
    expect(root!.textContent).toContain("We don't know this time zone.")
  })

  it("says so when someone else changed the zone while this person was editing", async () => {
    await mount(<GroupEditorScreen {...settings} dirty now={WINTER} />)
    expect(has("[data-e2e=group-time-zone-elsewhere]")).toBe(false)

    await rerender(
      <GroupEditorScreen {...settings} dirty now={WINTER} zoneChangedElsewhere="Asia/Bangkok" />,
    )

    expect(find("[data-e2e=group-time-zone-elsewhere]").textContent).toBe(
      // The zone is isolated, so a right-to-left sentence keeps it whole.
      "Someone else changed this to \u2068Bangkok, Asia\u00a0· GMT+7\u2069 while you were editing. Save to use yours, or Discard.",
    )
  })

  it("moves focus to a refusal's message that names no field, under the form", async () => {
    await mount(<GroupEditorScreen {...settings} dirty />)
    await rerender(<GroupEditorScreen {...settings} dirty errors={{ form: "Not allowed." }} />)
    expect(find("[data-e2e=group-form-error]").textContent).toContain("Not allowed.")
    expect(focused()).toBe("group-form-error")
  })

  it("has no Preview block: the header's mark is the preview, on the create page too", async () => {
    await mount(<GroupEditorScreen {...settings} />)
    expect(has("[data-e2e=group-preview]")).toBe(false)
    expect(root!.textContent).not.toContain("Preview")
    await mount(
      <GroupEditorScreen {...creating} value={{ ...EMPTY_GROUP_DRAFT, color: "#0f766e" }} />,
    )
    expect(root!.textContent).not.toContain("Preview")
    expect(find("[data-e2e=page-header] [data-e2e=group-mark]").getAttribute("data-color"))
      .toBe("#0f766e")
    await rerender(<GroupEditorScreen {...creating} />)
    expect(has("[data-e2e=page-header] [data-e2e=group-mark]")).toBe(false)
  })

  it("draws the create page as the same form, empty, with Cancel and Create group", async () => {
    await mount(<GroupEditorScreen {...creating} />)
    expect(find("h1").textContent).toBe("New group")
    expect(find<HTMLInputElement>("[data-e2e=group-name]").value).toBe("")
    for (const field of ["group-description", "group-emoji"]) {
      expect(has(`[data-e2e=${field}]`)).toBe(true)
    }
    expect(has("[data-e2e=group-color] fieldset")).toBe(true)
    expect(find("[data-e2e=group-create]").textContent).toBe("Create group")
    expect(find("[data-e2e=group-cancel]").getAttribute("href")).toBe(SCREEN_PATHS.groups)
    // Nothing of an existing group: no menu, no members, no discard.
    expect(has("[data-e2e=group-menu]")).toBe(false)
    expect(has("[data-e2e=group-discard]")).toBe(false)
    expect(root!.textContent).not.toContain("Members")
  })

  it("creates through the app's callback, and refuses a second submit while it runs", async () => {
    const saves = spy<[]>()
    await mount(<GroupEditorScreen {...creating} onSave={saves.fn} />)
    expect(await submit("[data-e2e=group-create]")).toBe(true)
    expect(saves.calls).toHaveLength(1)
    await rerender(<GroupEditorScreen {...creating} onSave={saves.fn} saving />)
    expect(find("[data-e2e=group-create]").textContent).toContain("Creating…")
    await submit("[data-e2e=group-create]")
    expect(saves.calls).toHaveLength(1)
  })

  it("shows each group's mark and description in the groups list", async () => {
    await mount(
      <GroupsScreen
        groups={[owned, { id: "g-2", name: "Family", role: GroupRole.VIEWER }]}
        selectedId={groupId}
        loading={false}
        error={null}
      />,
    )
    expect(texts(`[data-e2e=group-${groupId}] [data-e2e=group-mark]`)).toEqual(["🏠"])
    expect(texts(`[data-e2e=group-${groupId}] [data-e2e=group-item-description]`)[0])
      .toContain("Our flat")
    expect(has("[data-e2e=group-g-2] [data-e2e=group-mark]")).toBe(false)
    expect(has("[data-e2e=group-g-2] [data-e2e=group-item-description]")).toBe(false)
  })

  it("shows an initial tile in the groups list only for a group with neither colour nor emoji", async () => {
    const row = (id: string, name: string, look: { color?: "#15803d"; emoji?: string }) => ({
      id,
      name,
      role: GroupRole.VIEWER,
      ...look,
    })
    await mount(
      <GroupsScreen
        groups={[
          row("colour", "Colour", { color: "#15803d" }),
          row("emoji", "Emoji", { emoji: "🏠" }),
          row("both", "Both", { color: "#15803d", emoji: "🏠" }),
          row("neither", "  home", {}),
          row("rocket", "🚀 Rockets", {}),
          row("blank", "   ", {}),
        ]}
        selectedId="neither"
        loading={false}
        error={null}
      />,
    )
    const initials = (id: string) => texts(`[data-e2e=group-${id}] [data-e2e=group-initial]`)
    expect(["colour", "emoji", "both", "neither", "rocket", "blank"].map(initials))
      .toEqual([[], [], [], ["H"], ["🚀"], [""]])
    expect(has("[data-e2e=group-neither] [data-e2e=group-mark]")).toBe(false)
    const tile = find("[data-e2e=group-neither] [data-e2e=group-initial]")
    expect(tile.getAttribute("aria-hidden")).toBe("true")
  })

  it("draws a whole emoji as the initial on the switcher's tile and in its menu", async () => {
    await mount(
      <GroupPicker
        groups={[{ id: "g-2", name: " 🚀 Rockets", role: GroupRole.VIEWER }]}
        selectedId="g-2"
        onSelect={() => {}}
      />,
    )
    expect(find("[data-e2e=group-picker] > span").textContent).toBe("🚀")
    await click("[data-e2e=group-picker]")
    expect(texts("[data-e2e=group-picker-g-2] [data-e2e=group-initial]")).toEqual(["🚀"])
  })

  it("shows the group's emoji mark before its name on the switcher and in its menu", async () => {
    await mount(
      <GroupPicker
        groups={[owned, { id: "g-2", name: "Family", role: GroupRole.VIEWER }]}
        selectedId={groupId}
        onSelect={() => {}}
      />,
    )
    expect(texts("[data-e2e=group-picker] [data-e2e=group-mark]")).toEqual(["🏠"])
    await act(() => {
      find("[data-e2e=group-picker]").dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }) as unknown as Event,
      )
    })
    expect(texts(`[data-e2e=group-picker-${groupId}] [data-e2e=group-mark]`)).toEqual(["🏠"])
  })

  it("ends the switcher's menu with All groups, then New group, which links to the create page", async () => {
    await mount(
      <GroupPicker
        groups={[owned, { id: "g-2", name: "Family", role: GroupRole.VIEWER }]}
        selectedId={groupId}
        onSelect={() => {}}
      />,
    )
    await click("[data-e2e=group-picker]")
    const items = [...root!.querySelectorAll("[role^=menuitem]")]
    expect(items.map((item) => item.textContent!.trim()).slice(-2)).toEqual([
      "All groups",
      "New group",
    ])
    expect(find("[data-e2e=group-picker-new]").getAttribute("href")).toBe(NEW_GROUP_PATH)
    expect(NEW_GROUP_PATH).toBe("/groups/new")
  })

  it("draws no mark without a colour or an emoji, and a grey one for an emoji alone", async () => {
    await mount(<GroupMark />)
    expect(has("[data-e2e=group-mark]")).toBe(false)
    await rerender(<GroupMark emoji="🏠" />)
    expect(find("[data-e2e=group-mark]").hasAttribute("data-color")).toBe(false)
    expect(find<HTMLElement>("[data-e2e=group-mark]").getAttribute("style")).toBe(null)
    expect(find("[data-e2e=group-mark]").className).toContain("bg-track")
    await rerender(<GroupMark color="#b91c1c" />)
    expect(find("[data-e2e=group-mark]").getAttribute("data-color")).toBe("#b91c1c")
    expect(find<HTMLElement>("[data-e2e=group-mark]").style.backgroundColor).toBe("#b91c1c")
    expect(groupLabel({ name: "Team", emoji: "🏠" })).toBe("🏠 Team")
    expect(groupLabel({ name: "Team", emoji: null })).toBe("Team")
  })
})

describe("group editor, as the server draws it", () => {
  it("hides the mark and names each colour in one radio group", () => {
    const mark = renderToString(<GroupMark color="#15803d" emoji="🏠" />)
    expect(mark).toMatch(/<span [^>]*aria-hidden="true"[^>]*>🏠<\/span>/)

    const form = renderToString(
      <GroupEditorScreen
        creating
        group={null}
        current={false}
        loading={false}
        value={{ ...EMPTY_GROUP_DRAFT, color: "#1d4ed8" }}
      />,
    )
    const radios = form.match(/<input [^>]*type="radio"[^>]*>/g) ?? []
    // No colour, the 16 presets and Custom.
    expect(radios.length).toBe(18)
    expect(new Set(radios.map((radio) => / name="([^"]*)"/.exec(radio)?.[1])).size).toBe(1)
    // A plain post carries the chosen colour from a hidden input, never from a radio.
    expect(form).toMatch(/<input type="hidden" name="color" value="#1d4ed8"/)
    for (const name of ["No colour", "Grey", "Yellow", "Pink", "Pick a custom colour"]) {
      expect(form).toMatch(new RegExp(`>${name}</`))
    }
  })
})

/**
 * Every group screen in the `en-XA` pseudo-language, which wraps each catalog message in `⟦ ⟧`. A
 * word the screen shows outside those marks is English left in the code, past the catalog, unless
 * it is data: a group's or a person's name, an address, a date, a number.
 */
describe("the group screens in the en-XA pseudo-language", () => {
  /** What members typed and who they are: the screens show it as it is. */
  const DATA = [
    `Team`,
    `Family`,
    `Work`,
    `Plan`,
    `Olga Owner`,
    `Eddie Editor`,
    `olga@example.com`,
    `eddie@example.com`,
    `vic@example.com`,
    `Ada`,
    `https://invite.example/x`,
    `OO`,
    `EE`,
    `VE`,
    ZONE_LABEL,
  ]

  /** What a person reads that is English outside the pseudo-language's marks. */
  function english(): string[] {
    return englishLeft(document.body, DATA)
  }

  /** Mounts `node` in the pseudo-language and checks that every word is the catalog's. */
  async function expectTranslated(
    node: VNode,
    keys: (string | [string, MessageValues])[],
    /** How long to let the page run first, for a loading line that shows only after a delay. */
    waitMs = 0,
  ): Promise<void> {
    await mount(<I18nContext.Provider value={PSEUDO}>{node}</I18nContext.Provider>)
    if (waitMs) await act(() => new Promise((resolve) => setTimeout(resolve, waitMs)))
    expect(english()).toEqual([])
    // The render reached each part: its pseudo-text is on the page.
    const page = document.body.textContent ?? ``
    for (const key of keys) {
      expect(page).toContain(typeof key === `string` ? PSEUDO.t(key) : PSEUDO.t(...key))
    }
  }

  const groups = [
    { ...team, description: `Work`, memberCount: 3 },
    { id: `g-2`, name: `Family`, role: GroupRole.VIEWER, memberCount: 1 },
  ]

  it("the groups page, with deleted groups and a refused restore", async () => {
    await expectTranslated(
      <GroupsScreen
        groups={groups}
        selectedId={groupId}
        loading={false}
        error={null}
        deleted={[{ id: `g-3`, name: `Work`, deletedAt: `2026-01-01T00:00:00.000Z` }]}
        restoreError="⟦refused⟧"
      />,
      [`Groups.title`, `Groups.current`, `Groups.restore`, `Groups.roleOwner`, `Groups.onlyYou`],
    )
  })

  it("the groups page while it loads, and when it has none", async () => {
    await expectTranslated(
      <>
        <GroupsScreen groups={[]} selectedId={null} loading error={null} />
        <GroupsScreen groups={[]} selectedId={null} loading={false} error={null} />
        <GroupsScreen groups={[]} selectedId={null} loading={false} error={null} loadError="⟦x⟧" />
      </>,
      [`Groups.loading`, `Groups.empty`, `Groups.emptyHint`, `Groups.retry`],
      350,
    )
  })

  it("a group's General tab with its menu, offline, and the create page", async () => {
    const page = {
      group: team,
      current: true,
      loading: false,
      value: teamDraft,
      members: [owner, editor, viewer],
      transfer: () => <p>⟦transfer⟧</p>,
      onExport: () => {},
      exportFailed: `json` as const,
      moveTargets: [{ id: `g-2`, name: `Family` }],
      onMoveAll: () => {},
      onSwitch: () => {},
      hasSubscription: true,
      dirty: true,
      offline: true,
    }
    await expectTranslated(
      <>
        <GroupEditorScreen {...page} current={false} />
        <GroupEditorScreen
          creating
          group={null}
          current={false}
          loading={false}
          value={EMPTY_GROUP_DRAFT}
          offline
          trial={{ enabled: true, used: false, groupId: null, groupName: null, days: 14 }}
        />
        <GroupEditorScreen group={null} current={false} loading={false} value={EMPTY_GROUP_DRAFT} />
        <GroupEditorScreen
          group={{ ...team, role: GroupRole.VIEWER, description: `Work` }}
          current
          loading={false}
          value={teamDraft}
        />
      </>,
      [
        `GroupEditor.switch`,
        `GroupEditor.transfer`,
        `GroupEditor.export`,
        `GroupEditor.moveAll`,
        `GroupEditor.delete`,
        `GroupEditor.cancelSubscriptionFirst`,
        `GroupEditor.exportFailed`,
        `GroupEditor.offlineSave`,
        `GroupEditor.offlineCreate`,
        `GroupEditor.discard`,
        `GroupEditor.create`,
        `GroupEditor.missing`,
        `GroupEditor.readOnly`,
      ],
    )
  })

  it("the leave, delete and move dialogs, and a finished move", async () => {
    const page = {
      group: { ...team, role: GroupRole.ADMIN },
      current: true,
      loading: false,
      value: teamDraft,
      moveTargets: [{ id: `g-2`, name: `Family` }],
      onMoveAll: () => {},
    }
    await expectTranslated(<GroupEditorScreen {...page} />, [`GroupEditor.leave`])
    await click(`[data-e2e=group-leave-open]`)
    expect(english()).toEqual([])
    expect(document.body.textContent).toContain(PSEUDO.t(`GroupEditor.leaveConfirmation`))
    await act(() => render(null, root!))
    await expectTranslated(<GroupEditorScreen {...page} group={team} />, [])
    await click(`[data-e2e=group-delete-open]`)
    expect(english()).toEqual([])
    await act(() => render(null, root!))
    await expectTranslated(<GroupEditorScreen {...page} />, [])
    await click(`[data-e2e=group-move-all-open]`)
    expect(english()).toEqual([])
    expect(document.body.textContent).toContain(PSEUDO.t(`GroupMoveAll.submit`))
    await act(() => render(null, root!))
    await expectTranslated(
      <GroupMoveAllForm
        groupName="Team"
        targets={[{ id: `g-2`, name: `Family` }]}
        result={{ count: 3, tags: 1, toName: `Family` }}
        onDelete={() => {}}
      />,
      [`GroupMoveAll.keep`],
    )
    await expectTranslated(
      <GroupMoveAllForm
        groupName="Team"
        targets={[{ id: `g-2`, name: `Family` }]}
        result={{ count: 3, toName: null }}
        onDelete={() => {}}
      />,
      [`GroupMoveAll.keep`],
    )
  })

  it("the members, with an owner's menu, a cut-off list and the pending invitations", async () => {
    const invitations: InvitationRow[] = [
      {
        id: `i-1`,
        role: GroupRole.EDITOR,
        email: null,
        maxUses: 2,
        uses: 1,
        expiresAt: `2026-02-01T00:00:00.000Z`,
        createdBy: { name: `Olga Owner` },
      },
      {
        id: `i-2`,
        role: GroupRole.VIEWER,
        email: `vic@example.com`,
        maxUses: 1,
        uses: 0,
        expiresAt: `2026-02-01T00:00:00.000Z`,
        createdBy: { name: `` },
      },
    ]
    await expectTranslated(
      <>
        <GroupEditorScreen
          group={team}
          tab={GroupTab.MEMBERS}
          current
          loading={false}
          value={teamDraft}
          members={[owner, editor, viewer]}
          memberCount={1200}
          pendingInvitations={
            <PendingInvitations actorRole={GroupRole.OWNER} invitations={invitations} />
          }
        />
        <GroupMembersSection groupId={groupId} actorRole={GroupRole.OWNER} members={null} />
      </>,
      [
        `GroupEditor.invite`,
        `GroupMembers.you`,
        `GroupMembers.makeAdmin`,
        `GroupMembers.remove`,
        `GroupInvitations.pending`,
        `GroupInvitations.anyone`,
        `GroupInvitations.revoke`,
        `GroupMembers.loading`,
      ],
    )
    await click(`[data-e2e=group-member-remove-open]`)
    expect(english()).toEqual([])
    expect(document.body.textContent).toContain(PSEUDO.t(`GroupMembers.removeConfirmation`))
  })

  it("the transfer form and the invitation forms, before and after a create", async () => {
    await expectTranslated(
      <>
        <GroupTransferForm
          groupName="Team"
          role={GroupRole.OWNER}
          members={[owner, editor]}
          draft={EMPTY_TRANSFER_DRAFT}
        />
        <InvitationNewScreen
          groupId={groupId}
          group={{ name: `Team`, role: GroupRole.OWNER }}
          loading={false}
          memberRoles={false}
          draft={{ ...EMPTY_INVITATION_DRAFT, email: `vic@example.com` }}
          offline
          refusedOffline
          addressRefusal="⟦verify⟧"
        />
        <InviteForm
          groupId={groupId}
          actorRole={GroupRole.OWNER}
          draft={EMPTY_INVITATION_DRAFT}
          created={{ link: `https://invite.example/x`, mailAsked: true, mailSent: false }}
        />
        <InvitationNewScreen
          groupId={groupId}
          group={{ name: `Team`, role: GroupRole.VIEWER }}
          loading={false}
          draft={EMPTY_INVITATION_DRAFT}
        />
        <InvitationNewScreen
          groupId={groupId}
          group={null}
          loading={false}
          draft={EMPTY_INVITATION_DRAFT}
        />
      </>,
      [
        `GroupTransfer.explanation`,
        `GroupInvitations.viewersOnly`,
        `GroupInvitations.sendEmail`,
        `InvitationNew.offline`,
        `GroupInvitations.copyNowMailFailed`,
        `InvitationNew.notAllowed`,
        `InvitationNew.missing`,
        `GroupInvitations.verifyEmail`,
      ],
    )
  })

  it("an invitation as the person invited sees it", async () => {
    await expectTranslated(
      <>
        <InvitationScreen invitation={preview} loading={false} />
        <InvitationScreen
          invitation={{ ...preview, inviterName: ``, forYou: false }}
          loading={false}
        />
        <InvitationScreen invitation={null} loading={false} error="⟦gone⟧" />
        <MyInvitationsSection invitations={[preview, { ...preview, id: `i-2`, inviterName: `` }]} />
      </>,
      [
        `GroupInvitations.accept`,
        `GroupInvitations.notForYou`,
        `GroupInvitations.unusable`,
        `GroupInvitations.forYou`,
      ],
    )
  })

  it("the group switcher and the phone's group list", async () => {
    const picker = { groups, selectedId: groupId, onSelect: () => {} }
    await expectTranslated(
      <>
        <GroupPicker {...picker} />
        <GroupSheet {...picker} />
      </>,
      [`GroupPicker.all`, `GroupPicker.new`, `GroupPicker.sheetHeading`],
    )
  })

  it("the import page at each step", async () => {
    const steps: GroupImportState[] = [
      { step: `checking` },
      {
        step: `checked`,
        summary: {
          name: `Family`,
          parts: [{ kind: `notes`, count: 3, one: `note`, other: `notes` }],
          skipped: [],
        },
      },
      {
        step: `refused`,
        problems: [{ kind: `not_export` }, { kind: `newer_version` }, {
          kind: `invalid`,
          where: `Note 3`,
          problem: `the title is missing`,
          place: { part: `notes`, index: 3 },
          issue: { code: `required`, field: `title` },
        }, {
          kind: `invalid`,
          where: `The file`,
          problem: `it holds "invoices", which this app does not know`,
          place: { part: `file` },
          issue: { code: `unknownKey`, values: { key: `invoices` } },
        }],
        total: 6,
      },
      {
        step: `plan`,
        refusal: {
          code: `PLAN_LIMIT_REACHED`,
          entitlement: `maxNotes`,
          limit: 100,
          canUpgrade: true,
        },
        notes: 300,
      },
      { step: `unchecked` },
    ]
    await expectTranslated(
      <>
        {steps.map((state) => (
          <GroupImportScreen
            state={state}
            name="Family"
            maxBytes={5 * 1024 * 1024}
            offline
            importFailed
          />
        ))}
      </>,
      [
        `GroupImport.title`,
        `GroupImport.checking`,
        [`GroupImport.more`, { count: 2 }],
        [`ImportPlace.notesEntry`, { index: 3 }],
        `ImportIssue.required`,
        `GroupImport.planTitle`,
      ],
    )
  })

  it("the activity log, one sentence per kind of event", async () => {
    const at = `2026-01-01T00:00:00.000Z`
    const events: ActivityRow[] = [
      [`group.created`, {}],
      [`group.renamed`, { from: `Team`, to: `Work` }],
      [`group.member_role_changed`, { from: GroupRole.VIEWER, to: GroupRole.EDITOR }],
      [`group.member_removed`, {}],
      [`group.invitation_created`, { role: GroupRole.EDITOR }],
      [`group.data_moved_out`, { count: 3, groupName: `Family` }],
      [`group.imported`, {}],
      [`note.created`, { title: `Plan` }],
      [`note.moved_out`, { count: 1 }],
      [`note.attachment.added`, { name: `Plan`, title: `Work` }],
      [`tag.updated`, { name: `Work`, color: `red` }],
      [`tag.deleted`, { name: `Work`, notes: 2 }],
      [`something.new`, {}],
    ].map(([kind, details], index) => ({
      id: String(index),
      kind: kind as string,
      at,
      actor: index === 0 ? { userId: null, name: `` } : { userId: 1, name: `Ada` },
      target: index === 2 ? { userId: 2, name: `Olga Owner` } : null,
      entity: kind === `note.created` ? { type: `note`, id: `n-1`, exists: true } : null,
      details: details as ActivityRow["details"],
    }))
    await expectTranslated(
      <>
        <GroupActivityPanel
          events={events}
          loading={false}
          error={null}
          hasMore
          onLoadMore={() => {}}
        />
        <GroupActivityPanel events={[]} loading={false} error={null} />
        <GroupActivityPanel events={[]} loading={false} error={null} forbidden />
      </>,
      [
        `GroupActivity.deletedUser`,
        `GroupActivity.loadMore`,
        `GroupActivity.empty`,
        `GroupActivity.forbidden`,
        `GroupActivity.openNote`,
      ],
    )
  })
})

describe("GroupMoveAllForm with no group to move to", () => {
  it("moves nothing when submitted", async () => {
    const move = spy<[string]>()
    await mount(<GroupMoveAllForm groupName="Team" targets={[]} onMove={move.fn} />)

    await submit("[data-e2e=group-move-all-to]")

    expect(move.calls).toEqual([])
  })
})
