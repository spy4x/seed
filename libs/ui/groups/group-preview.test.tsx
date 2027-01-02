// deno-lint-ignore-file ui-text/no-literal
/**
 * The hover preview and row overflow menu of `GroupsScreen`, driven in happy-dom with
 * `showPopover` defined so `HoverCard` emits its panel markup. Real popover positioning, pointer
 * timing, and keyboard focus traps are verified in Playwright (`e2e/groups-pages.e2e.ts`).
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { GroupRole } from "@domain/groups"
import { GROUP_PATHS } from "../shell/+lib.ts"
import { type GroupRow, GroupsScreen, type GroupsScreenProps } from "./groups-screen.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  HTMLElement: globalThis.HTMLElement,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

const CARD = `[data-e2e=group-hover-card]`
const MENU = `[role=menu]`
const TEAM: GroupRow = {
  id: `019a0000-0000-7000-8000-000000000001`,
  name: `Team`,
  description: `Shared notes for the release`,
  role: GroupRole.OWNER,
  memberCount: 2,
  members: [{ name: `Ann Lee` }, { name: `Bo Kim` }],
}
const FAMILY: GroupRow = {
  id: `019a0000-0000-7000-8000-000000000002`,
  name: `عائلة 2026`,
  description: `Weekly errands and groceries`,
  role: GroupRole.EDITOR,
  memberCount: 3,
  members: [{ name: `Ada` }, { name: `Ben` }, { name: `Cora` }],
}

beforeAll(() => {
  // Enable HoverCard markup in happy-dom. Playwright checks native top-layer popover behaviour.
  Object.defineProperty(window.HTMLElement.prototype, `showPopover`, { value: undefined })
  Object.assign(globalThis, {
    document: window.document,
    HTMLElement: window.HTMLElement,
    location: window.location,
    getComputedStyle: window.getComputedStyle.bind(window),
  })
})

afterEach(async () => {
  await act(() => render(null, document.body))
  document.body.innerHTML = ``
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

async function show(props: Partial<GroupsScreenProps> = {}): Promise<void> {
  await act(() =>
    render(
      <GroupsScreen
        groups={[TEAM, FAMILY]}
        selectedId={TEAM.id}
        loading={false}
        error={null}
        {...props}
      />,
      document.body,
    )
  )
}

function row(id: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-e2e="group-${id}"]`)
  if (!element) throw new Error(`missing row for ${id}`)
  return element
}

function findIn(scope: ParentNode, selector: string): HTMLElement {
  const element = scope.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element
}

async function click(element: HTMLElement): Promise<void> {
  const event = new window.MouseEvent(`click`, { bubbles: true, cancelable: true, button: 0 })
  await act(async () => {
    element.dispatchEvent(event as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

describe(`GroupsScreen preview and row menu`, () => {
  it(`shows full name, members, description, previewDetails and both actions for a non-current group`, async () => {
    const onSelect = () => {}
    await show({
      onSelect,
      previewDetails: (group) => <p data-e2e="custom-detail">{`Zone: ${group.name}`}</p>,
    })
    const card = findIn(row(FAMILY.id), CARD)
    expect(findIn(card, `bdi`).textContent).toBe(FAMILY.name)
    expect(card.textContent).toContain(`3 members`)
    expect(card.textContent).toContain(`Ada, Ben, and Cora`)
    expect(card.textContent).toContain(`Weekly errands and groceries`)
    expect(findIn(card, `[data-e2e=custom-detail]`).textContent).toBe(`Zone: ${FAMILY.name}`)
    expect(findIn(card, `[data-e2e=group-preview-switch]`).textContent?.trim()).toBe(
      `Switch to this group`,
    )
    expect(findIn(card, `[data-e2e=group-preview-settings]`).getAttribute(`href`)).toBe(
      GROUP_PATHS.settings(FAMILY.id),
    )

    const menu = findIn(row(FAMILY.id), MENU)
    expect(findIn(menu, `[data-e2e=group-item-switch]`).textContent?.trim()).toBe(
      `Switch to this group`,
    )
    expect(findIn(menu, `[data-e2e=group-item-settings]`).getAttribute(`href`)).toBe(
      GROUP_PATHS.settings(FAMILY.id),
    )

    // No destructive actions in either surface.
    for (const surface of [card, menu]) {
      expect(surface.textContent).not.toMatch(/Delete|Leave|Remove/i)
    }
  })

  it(`hides Switch to this group on the current group and keeps Current on the meta line`, async () => {
    await show({ onSelect: () => {} })
    const currentRow = row(TEAM.id)
    expect(findIn(currentRow, `[data-e2e=group-current]`).textContent).toBe(`Current`)
    expect(currentRow.querySelector(`[data-e2e=group-preview-switch]`) === null).toBe(true)
    expect(currentRow.querySelector(`[data-e2e=group-item-switch]`) === null).toBe(true)
    expect(findIn(currentRow, `[data-e2e=group-preview-settings]`).getAttribute(`href`)).toBe(
      GROUP_PATHS.settings(TEAM.id),
    )
    expect(findIn(currentRow, `[data-e2e=group-item-settings]`).getAttribute(`href`)).toBe(
      GROUP_PATHS.settings(TEAM.id),
    )
  })

  it(`hides Switch to this group in both surfaces when onSelect is not passed`, async () => {
    await show()
    const familyRow = row(FAMILY.id)
    expect(familyRow.querySelector(`[data-e2e=group-preview-switch]`) === null).toBe(true)
    expect(familyRow.querySelector(`[data-e2e=group-item-switch]`) === null).toBe(true)
    expect(findIn(familyRow, `[data-e2e=group-preview-settings]`).getAttribute(`href`)).toBe(
      GROUP_PATHS.settings(FAMILY.id),
    )
    expect(findIn(familyRow, `[data-e2e=group-item-settings]`).getAttribute(`href`)).toBe(
      GROUP_PATHS.settings(FAMILY.id),
    )
  })

  it(`shows Only you for a solo group without repeating the member name`, async () => {
    const solo: GroupRow = {
      id: `019a0000-0000-7000-8000-000000000003`,
      name: `Solo`,
      role: GroupRole.OWNER,
      memberCount: 1,
      members: [{ name: `Ada` }],
    }
    await show({ groups: [solo], selectedId: null })
    const card = findIn(row(solo.id), CARD)
    expect(card.textContent).toContain(`Only you`)
    expect(card.textContent).not.toContain(`Ada`)
  })

  it(`formats truncated and unnamed members with Intl.ListFormat and a remaining count`, async () => {
    const large: GroupRow = {
      id: `019a0000-0000-7000-8000-000000000004`,
      name: `Large`,
      role: GroupRole.OWNER,
      memberCount: 8,
      members: [
        { name: `Ann Lee` },
        { name: `Bo Kim` },
        { name: `Cy Park` },
        { name: `Di Rao` },
        { name: `   ` },
      ],
    }
    await show({ groups: [large], selectedId: null })
    const card = findIn(row(large.id), CARD)
    expect(card.textContent).toContain(`8 members`)
    expect(card.textContent).toContain(`Ann Lee, Bo Kim, Cy Park, Di Rao, and 4 more`)
    const bdis = [...card.querySelectorAll(`p bdi`)].map((el) => el.textContent)
    // Title bdi + four actual names; "4 more" is translated text, not a bdi.
    expect(bdis).toEqual([`Large`, `Ann Lee`, `Bo Kim`, `Cy Park`, `Di Rao`])
  })

  it(`shows member count without an empty list line when all member names are blank`, async () => {
    const unnamed: GroupRow = {
      id: `019a0000-0000-7000-8000-000000000005`,
      name: `Unnamed`,
      role: GroupRole.OWNER,
      memberCount: 3,
      members: [{ name: `` }],
    }
    await show({ groups: [unnamed], selectedId: null })
    const card = findIn(row(unnamed.id), CARD)
    expect(card.textContent).toContain(`3 members`)
    expect(card.querySelectorAll(`p`)).toHaveLength(2)
  })

  it(`omits the count line when memberCount is unknown, showing names only if present`, async () => {
    const withNames: GroupRow = {
      id: `019a0000-0000-7000-8000-000000000006`,
      name: `KnownNames`,
      role: GroupRole.EDITOR,
      members: [{ name: `Ada` }, { name: `Ben` }],
    }
    const noNames: GroupRow = {
      id: `019a0000-0000-7000-8000-000000000007`,
      name: `NoNames`,
      role: GroupRole.VIEWER,
    }
    await show({ groups: [withNames, noNames], selectedId: null })
    const cardWith = findIn(row(withNames.id), CARD)
    expect(cardWith.textContent).not.toMatch(/members|Only you/)
    expect(cardWith.textContent).toContain(`Ada and Ben`)
    const cardWithout = findIn(row(noNames.id), CARD)
    expect(cardWithout.textContent).not.toMatch(/members|Only you/)
    expect(cardWithout.querySelectorAll(`p`)).toHaveLength(1)
  })

  it(`calls onSelect with the right id for duplicate names and returns focus to the row link`, async () => {
    const dupA: GroupRow = {
      id: `019a0000-0000-7000-8000-000000000008`,
      name: `Shared`,
      role: GroupRole.OWNER,
    }
    const dupB: GroupRow = {
      id: `019a0000-0000-7000-8000-000000000009`,
      name: `Shared`,
      role: GroupRole.EDITOR,
    }
    const selected: string[] = []
    const onSelect = (id: string) => selected.push(id)
    await show({ groups: [dupA, dupB], selectedId: dupA.id, onSelect })

    const previewSwitch = findIn(row(dupB.id), `[data-e2e=group-preview-switch]`)
    previewSwitch.focus()
    await click(previewSwitch)
    expect(selected).toEqual([dupB.id])
    expect(document.activeElement === findIn(row(dupB.id), `[data-e2e=group-open]`)).toBe(true)

    const menuSwitch = findIn(row(dupB.id), `[data-e2e=group-item-switch]`)
    menuSwitch.focus()
    await click(menuSwitch)
    expect(selected).toEqual([dupB.id, dupB.id])
    expect(document.activeElement === findIn(row(dupB.id), `[data-e2e=group-open]`)).toBe(true)

    // Also verify focus returns when selectedId flips and HoverCard remounts.
    await show({ groups: [dupA, dupB], selectedId: dupB.id, onSelect })
    expect(document.activeElement === findIn(row(dupB.id), `[data-e2e=group-open]`)).toBe(true)
  })

  it(`navigates to Settings from both HoverCard and MoreMenu`, async () => {
    const navigated: string[] = []
    await show({ navigate: (href) => navigated.push(href) })
    await click(findIn(row(FAMILY.id), `[data-e2e=group-preview-settings]`))
    await click(findIn(row(FAMILY.id), `[data-e2e=group-item-settings]`))
    expect(navigated).toEqual([
      GROUP_PATHS.settings(FAMILY.id),
      GROUP_PATHS.settings(FAMILY.id),
    ])
  })

  it(`renders mixed-direction and long unbroken names inside bdi elements`, async () => {
    const longName = `W`.repeat(80)
    const longGroup: GroupRow = {
      id: `019a0000-0000-7000-8000-000000000010`,
      name: longName,
      role: GroupRole.OWNER,
    }
    await show({ groups: [FAMILY, longGroup], selectedId: null })
    expect(findIn(row(FAMILY.id), `[data-e2e=group-item-name] bdi`).textContent).toBe(FAMILY.name)
    expect(findIn(row(FAMILY.id), `${CARD} bdi`).textContent).toBe(FAMILY.name)
    expect(findIn(row(longGroup.id), `[data-e2e=group-item-name] bdi`).textContent).toBe(longName)
    expect(findIn(row(longGroup.id), `${CARD} bdi`).textContent).toBe(longName)
  })

  it(`keeps deleted groups plain with title and without HoverCard or MoreMenu`, async () => {
    const deleted = [{
      id: `019a0000-0000-7000-8000-000000000011`,
      name: `Old Group`,
      deletedAt: `2026-01-01T00:00:00.000Z`,
    }]
    await show({ deleted })
    const deletedRow = document.querySelector<HTMLElement>(
      `[data-e2e="deleted-group-${deleted[0].id}"]`,
    )
    if (!deletedRow) throw new Error(`missing deleted row`)
    const name = findIn(deletedRow, `[data-e2e=deleted-group-name]`)
    expect(name.textContent).toBe(`Old Group`)
    expect(name.getAttribute(`title`)).toBe(`Old Group`)
    expect(deletedRow.querySelector(CARD) === null).toBe(true)
    expect(deletedRow.querySelector(`[data-e2e=group-item-menu]`) === null).toBe(true)
  })
})
