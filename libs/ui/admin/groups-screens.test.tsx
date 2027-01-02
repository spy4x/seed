/**
 * The admin app's group screens, driven in a browser DOM (happy-dom): what the search and
 * the sort send, what the group's page offers to whom, what each confirmed action sends, and that
 * the person page links to their groups.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import { seedAutomaticLocale } from "@platform/automatic-locale.ts"
import { cancellationEndsAt, ReferralStatus } from "@domain/billing"
import {
  ADMIN_GROUP_NO_FILTER,
  ADMIN_GROUP_SEARCH_MAX_LENGTH,
  type AdminGroupDetail,
  type AdminGroupExport,
  type AdminGroupFiles,
  type AdminGroupMember,
  type AdminGroupRow,
  GroupRole,
} from "@domain/groups"
import { type AdminUserDetail, DEFAULT_PREFERENCES, UserRole } from "@domain/identity"
import { AdminGroupsListScreen, type AdminGroupsListScreenProps } from "./groups-list.tsx"
import {
  activityTone,
  adminGroupPageCommands,
  AdminGroupScreen,
  type AdminGroupScreenProps,
  transferCandidates,
} from "./groups-detail.tsx"
import { AdminUserScreen, type AdminUserScreenProps } from "./user-screen.tsx"
import { ADMIN_SEARCH_DELAY } from "./frame.tsx"
import { subscriptionDates } from "./subscription-dates.testing.ts"

import { I18nContext } from "@spy4x/preact-ui/i18n"
import { ADMIN_ENGLISH, ADMIN_PSEUDO, englishLeft, ZONE_LABEL } from "../shell/i18n-testing.ts"

const window = new Window({ url: `http://admin.localhost/` })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ``
  root = null
})

/** Renders `node`, into the same root when one is mounted already, as a prop change would. */
/** The operator's format, pinned, so dates read the same whatever the machine's locale. */
const FORMAT = createFormatters({ locale: `en-GB`, timeZone: `UTC`, hourCycle: null })

async function mount(node: VNode, format = FORMAT): Promise<HTMLElement> {
  if (!root) {
    root = document.createElement(`div`)
    document.body.append(root)
  }
  await act(() =>
    render(<FormatContext.Provider value={format}>{node}</FormatContext.Provider>, root!)
  )
  return root
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

function has(selector: string): boolean {
  return document.querySelector(selector) !== null
}

async function click(selector: string): Promise<void> {
  await act(() => {
    find(selector).dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

/** Presses the button whose text is `text` inside `scope`. */
async function press(scope: string, text: string): Promise<void> {
  const button = [...find(scope).querySelectorAll(`button`)]
    .find((candidate) => candidate.textContent?.trim() === text)
  if (!button) throw new Error(`no button "${text}" in ${scope}`)
  await act(() => {
    button.dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

async function submit(selector: string): Promise<void> {
  const form = find(selector).closest(`form`)!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** The filter bar's search field. */
const SEARCH = `[data-e2e=filter-search]`

/** Sets the field `selector` to `value`, as typing does. */
async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
  })
}

/** Presses Enter in the field `selector`. */
async function enter(selector: string): Promise<void> {
  await act(() => {
    find(selector).dispatchEvent(
      new window.KeyboardEvent(`keydown`, { key: `Enter`, bubbles: true }) as unknown as Event,
    )
  })
}

/** Opens the filter bar's menu `id` and chooses the item whose text is `label`. */
async function choose(id: string, label: string): Promise<void> {
  await click(`[data-e2e=filter-${id}]`)
  const item = [...document.querySelectorAll<HTMLElement>(`[role=menuitemradio]`)]
    .find((candidate) => candidate.textContent?.trim() === label)
  if (!item) throw new Error(`the ${id} menu has no ${label}`)
  await act(() => {
    item.dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

function focused(): string | null | undefined {
  const element = document.activeElement
  return element?.getAttribute(`data-e2e`) ?? element?.tagName
}

const GROUP_ID = `0199c3a0-0000-7000-8000-000000000001`
const INVITATION_ID = `0199c3a0-0000-7000-8000-000000000002`

const family: AdminGroupRow = {
  id: GROUP_ID,
  name: `Family`,
  emoji: null,
  timeZone: `Europe/Berlin`,
  color: null,
  owner: { id: 42, name: `Ada Lovelace`, email: `ada@example.com` },
  memberCount: 3,
  noteCount: 12,
  planId: `free`,
  planOwned: false,
  createdAt: `2026-10-01T10:00:00.000Z`,
  lastActivityAt: `2026-10-14T10:00:00.000Z`,
  deletedAt: null,
}

function listProps(calls: unknown[][], props: Partial<AdminGroupsListScreenProps> = {}) {
  return {
    filter: ADMIN_GROUP_NO_FILTER,
    list: { groups: [family], total: 30, page: 1, pageSize: 25 },
    pending: false,
    error: null,
    onSearch: (filter, replace) =>
      void calls.push(replace ? [`search`, filter, replace] : [`search`, filter]),
    onPage: (page) => void calls.push([`page`, page]),
    ...props,
  } satisfies AdminGroupsListScreenProps
}

describe(`the admin group list`, () => {
  it(`leaves announcing the count to the filter bar, not to the table as well`, async () => {
    await mount(<AdminGroupsListScreen {...listProps([])} />)
    expect(document.querySelector(`table`) !== null).toBe(true)
    expect(document.querySelector(`[data-e2e=data-table-status]`) === null).toBe(true)
  })

  it(`takes no longer a search than the server reads`, async () => {
    await mount(<AdminGroupsListScreen {...listProps([])} />)
    expect(find(SEARCH).getAttribute(`maxlength`)).toBe(String(ADMIN_GROUP_SEARCH_MAX_LENGTH))
  })

  it(`sends the typed words once the typing pauses, on page 1, keeping the status and sort`, async () => {
    using time = new FakeTime()
    const calls: unknown[][] = []
    const filter = {
      ...ADMIN_GROUP_NO_FILTER,
      status: `active` as const,
      sort: [{ key: `name` as const, direction: `asc` as const }],
      page: 3,
    }
    await mount(<AdminGroupsListScreen {...listProps(calls, { filter })} />)

    await type(SEARCH, `  a`)
    await type(SEARCH, `  ada  `)
    await act(() => time.tick(ADMIN_SEARCH_DELAY - 1))
    expect(calls).toEqual([])
    await act(() => time.tick(1))

    // Typing replaces the address instead of adding a history entry per pause.
    expect(calls).toEqual([[`search`, { ...filter, query: `ada`, page: 1 }, true]])
  })

  it(`groups the member and note counts in the operator's region format`, async () => {
    const big = { ...family, memberCount: 1234, noteCount: 5678 }
    const list = { groups: [big], total: 1, page: 1, pageSize: 25 }
    const region = (locale: string) =>
      createFormatters({ locale, timeZone: `UTC`, hourCycle: null })
    const table = () => find(`[data-e2e=admin-groups-list]`).textContent

    await mount(
      <FormatContext.Provider value={region(`de-DE`)}>
        <AdminGroupsListScreen {...listProps([], { list })} />
      </FormatContext.Provider>,
    )
    expect(table()).toContain(`1.234`)
    expect(table()).toContain(`5.678`)

    await mount(
      <FormatContext.Provider value={region(`en-US`)}>
        <AdminGroupsListScreen {...listProps([], { list })} />
      </FormatContext.Provider>,
    )
    expect(table()).toContain(`1,234`)
    expect(table()).toContain(`5,678`)
  })

  it(`shows the Notes column with the notes on or left out`, async () => {
    for (const notes of [true, undefined]) {
      await mount(<AdminGroupsListScreen {...listProps([], { notes })} />)
      const headers = [...document.querySelectorAll(`[data-e2e=admin-groups-list] th`)]
        .map((header) => header.textContent)
      expect(headers).toContain(`Notes`)
    }
  })

  it(`leaves the Notes column out with the notes off, and no header names notes`, async () => {
    await mount(<AdminGroupsListScreen {...listProps([], { notes: false })} />)
    const headers = [...document.querySelectorAll(`[data-e2e=admin-groups-list] th`)]
      .map((header) => header.textContent ?? ``)
    expect(headers.length).toBeGreaterThan(0)
    expect(headers.some((header) => /\b(notes?|tags?|files?)\b/i.test(header))).toBe(false)
    expect(document.querySelectorAll(`[data-e2e=admin-groups-list] tbody tr:first-child td`).length)
      .toBe(headers.length)
  })

  it(`hides the plan and creation date below 1280px by their place, with or without notes`, async () => {
    // The Notes column is 4th; without it the plan is 4th and the creation date 6th.
    const hidden = (place: number) => `max-xl:[&_:is(th,td):nth-child(${place})]:hidden`
    const tableClass = () =>
      find(`[data-e2e=admin-groups-list]`).querySelector(`[class*="min-h-0"]`)?.className ?? ``
    await mount(<AdminGroupsListScreen {...listProps([], { notes: true })} />)
    for (const place of [4, 5, 7]) expect(tableClass()).toContain(hidden(place))
    expect(tableClass()).not.toContain(hidden(6))
    await mount(<AdminGroupsListScreen {...listProps([], { notes: false })} />)
    for (const place of [4, 6]) expect(tableClass()).toContain(hidden(place))
    for (const place of [5, 7]) expect(tableClass()).not.toContain(hidden(place))
  })

  it(`filters by a chosen status at once and drops it with its chip's remove button`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupsListScreen {...listProps(calls)} />)
    await choose(`status`, `In trash`)
    await mount(
      <AdminGroupsListScreen
        {...listProps(calls, { filter: { ...ADMIN_GROUP_NO_FILTER, status: `deleted` } })}
      />,
    )
    await click(`[aria-label='Remove the In trash filter']`)
    expect(calls).toEqual([
      [`search`, { ...ADMIN_GROUP_NO_FILTER, status: `deleted`, page: 1 }],
      [`search`, { ...ADMIN_GROUP_NO_FILTER, status: `any`, page: 1 }],
    ])
  })

  it(`starts the status menu with Any status, which drops the filter as its chip's remove does`, async () => {
    const calls: unknown[][] = []
    const filter = { ...ADMIN_GROUP_NO_FILTER, status: `deleted` as const, page: 2 }
    await mount(<AdminGroupsListScreen {...listProps(calls, { filter })} />)
    await choose(`status`, `Any status`)
    expect(calls).toEqual([[`search`, { ...filter, status: `any`, page: 1 }]])
  })

  it(`clears the status from the empty state as the bar does, keeping the search, and only while one is set`, async () => {
    const calls: unknown[][] = []
    const none = { groups: [], total: 0, page: 1, pageSize: 25 }
    const query = { ...ADMIN_GROUP_NO_FILTER, query: `zed` }
    await mount(<AdminGroupsListScreen {...listProps(calls, { list: none, filter: query })} />)
    expect(has(`[data-e2e=admin-groups-clear]`)).toBe(false)

    const filter = { ...query, status: `active` as const, page: 2 }
    await mount(<AdminGroupsListScreen {...listProps(calls, { list: none, filter })} />)
    await click(`[data-e2e=admin-groups-clear]`)
    await click(`[data-e2e=filter-clear]`)
    expect(calls).toEqual([
      [`search`, { ...query, page: 1 }],
      [`search`, { ...query, page: 1 }],
    ])
  })

  it(`sorts by a pressed column alone while the list is in its default order`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupsListScreen {...listProps(calls)} />)
    await press(`[data-e2e=admin-groups-list] thead`, `Members`)
    expect(calls).toEqual([[`search`, {
      ...ADMIN_GROUP_NO_FILTER,
      sort: [{ key: `memberCount`, direction: `asc` }],
      page: 1,
    }]])
  })

  it(`links each group to its page, with its owner and counts, and marks one in the trash`, async () => {
    const trashed = { ...family, id: INVITATION_ID, deletedAt: `2026-10-15T10:00:00.000Z` }
    await mount(
      <AdminGroupsListScreen
        {...listProps([], { list: { groups: [family, trashed], total: 2, page: 1, pageSize: 25 } })}
      />,
    )
    expect(find(`[data-e2e=admin-group-${GROUP_ID}]`).getAttribute(`href`)).toBe(
      `/groups/${GROUP_ID}`,
    )
    const rows = document.querySelectorAll(`[data-e2e=admin-groups-list] tbody tr`)
    expect(rows[0].textContent).toContain(`Ada Lovelace`)
    expect(rows[0].textContent).toContain(`12`)
    expect(rows[0].querySelector(`[data-e2e=admin-group-deleted]`) === null).toBe(true)
    expect(rows[1].querySelector(`[data-e2e=admin-group-deleted]`) !== null).toBe(true)
  })

  it(`shows an initial tile for a group with neither colour nor emoji`, async () => {
    const styled = { ...family, id: INVITATION_ID, emoji: `🏠` }
    await mount(
      <AdminGroupsListScreen
        {...listProps([], { list: { groups: [family, styled], total: 2, page: 1, pageSize: 25 } })}
      />,
    )
    const rows = document.querySelectorAll(`[data-e2e=admin-groups-list] tbody tr`)
    expect(rows[0].querySelector(`[data-e2e=group-initial]`)?.textContent).toBe(`F`)
    expect(rows[0].querySelector(`[data-e2e=group-mark]`) === null).toBe(true)
    expect(rows[1].querySelector(`[data-e2e=group-initial]`) === null).toBe(true)
    expect(rows[1].querySelector(`[data-e2e=group-mark]`) !== null).toBe(true)
  })

  it(`keeps a long owner name on one line, with the full name in its tooltip`, async () => {
    const long = `${`a`.repeat(60)}@example.com`
    const nameless = { ...family, owner: { id: 7, name: ``, email: long } }
    await mount(
      <AdminGroupsListScreen
        {...listProps([], { list: { groups: [nameless], total: 1, page: 1, pageSize: 25 } })}
      />,
    )
    const owner = find(`[data-e2e=admin-groups-owner]`)
    expect(owner.textContent).toBe(long)
    expect(owner.getAttribute(`title`)).toBe(long)
    expect(owner.classList.contains(`truncate`)).toBe(true)
  })

  it(`names each owner in full as text in the group's cell for a phone, with no tooltip`, async () => {
    const long = `${`a`.repeat(60)}@example.com`
    const nameless = { ...family, id: INVITATION_ID, owner: { id: 7, name: ``, email: long } }
    await mount(
      <AdminGroupsListScreen
        {...listProps([], {
          list: { groups: [family, nameless], total: 2, page: 1, pageSize: 25 },
        })}
      />,
    )
    const cells = [...document.querySelectorAll(`[data-e2e=admin-groups-list] tbody tr`)]
      .map((row) => row.querySelector(`td`)!.querySelector(`[data-e2e=admin-groups-owner-phone]`)!)
    // Shown only below 640px, where the owner column is hidden.
    expect(cells.map((cell) => cell.classList.contains(`sm:hidden`))).toEqual([true, true])
    expect(cells.map((cell) => [...cell.children].map((line) => line.textContent))).toEqual([
      [`Owner: Ada Lovelace`, `ada@example.com`],
      // An owner with no name is named by their address, once.
      [`Owner: ${long}`],
    ])
    expect(cells.some((cell) => cell.querySelector(`[title]`) !== null)).toBe(false)
    expect(cells.some((cell) => cell.querySelector(`.truncate`) !== null)).toBe(false)
  })

  it(`moves focus to the list after a page change, not on the first page`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupsListScreen {...listProps(calls)} />)
    expect(focused()).not.toBe(`admin-groups-list`)
    await press(`nav`, `2`)
    expect(calls).toEqual([[`page`, 2]])
    await mount(
      <AdminGroupsListScreen
        {...listProps(calls, { list: { groups: [family], total: 30, page: 2, pageSize: 25 } })}
      />,
    )
    expect(focused()).toBe(`admin-groups-list`)
  })

  it(`keeps focus in the search field when a search from page 2 brings back page 1`, async () => {
    const calls: unknown[][] = []
    const onPage2 = { list: { groups: [family], total: 30, page: 2, pageSize: 25 } }
    await mount(<AdminGroupsListScreen {...listProps(calls, onPage2)} />)
    find(SEARCH).focus()
    await type(SEARCH, `ada`)
    await enter(SEARCH)
    await mount(
      <AdminGroupsListScreen
        {...listProps(calls, { filter: { ...ADMIN_GROUP_NO_FILTER, query: `ada` } })}
      />,
    )
    expect(calls[0]?.[0]).toBe(`search`)
    expect(focused()).toBe(`filter-search`)
  })

  it(`shows the address's search in the field when history goes back to it`, async () => {
    await mount(
      <AdminGroupsListScreen
        {...listProps([], { filter: { ...ADMIN_GROUP_NO_FILTER, query: `ada` } })}
      />,
    )
    using _time = new FakeTime()
    await type(SEARCH, `half-typed`)
    await mount(
      <AdminGroupsListScreen
        {...listProps([], { filter: { ...ADMIN_GROUP_NO_FILTER, query: `family` } })}
      />,
    )
    expect(find<HTMLInputElement>(SEARCH).value).toBe(`family`)
  })

  it(`keeps the search field usable while a search is pending, so focus stays in it`, async () => {
    await mount(<AdminGroupsListScreen {...listProps([], { pending: true })} />)
    const field = find<HTMLInputElement>(SEARCH)
    expect(field.closest(`fieldset`)?.disabled ?? false).toBe(false)
    expect(field.matches(`:disabled`)).toBe(false)
  })

  it(`gives the list the house focus ring, and shows the count in the filter bar`, async () => {
    await mount(<AdminGroupsListScreen {...listProps([])} />)
    expect(find(`[data-e2e=admin-groups-list]`).className.split(` `)).toEqual(
      expect.arrayContaining([
        `focus-visible:outline-hidden`,
        `focus-visible:ring-2`,
        `focus-visible:ring-focus`,
      ]),
    )
    expect(find(`[data-e2e=admin-groups-filters] [data-e2e=admin-groups-count]`).textContent)
      .toBe(`30 groups`)
  })

  it(`shows a loading state, the API's message when it fails, and an empty one under an h2`, async () => {
    await mount(<AdminGroupsListScreen {...listProps([], { list: null })} />)
    expect(has(`[role=status][aria-label='Loading groups']`)).toBe(true)

    await mount(<AdminGroupsListScreen {...listProps([], { list: null, error: `It is down` })} />)
    expect(has(`[role=status][aria-label='Loading groups']`)).toBe(false)
    expect(document.body.textContent).toContain(`It is down`)

    await mount(
      <AdminGroupsListScreen
        {...listProps([], { list: { groups: [], total: 0, page: 1, pageSize: 25 } })}
      />,
    )
    // The page's h1 is the only heading above it, so the empty state is an h2.
    expect(find(`h2`).textContent).toBe(`No group matches`)
  })
})

const owner: AdminGroupMember = {
  id: 42,
  name: `Ada Lovelace`,
  email: `ada@example.com`,
  role: GroupRole.OWNER,
  userRole: UserRole.VIEWER,
  blocked: false,
  guest: false,
  waiting: false,
  joinedAt: `2026-10-01T10:00:00.000Z`,
}
const editor: AdminGroupMember = {
  ...owner,
  id: 43,
  name: `Grace Hopper`,
  email: `grace@example.com`,
  role: GroupRole.EDITOR,
}
const colleague: AdminGroupMember = {
  ...owner,
  id: 44,
  name: `Alan Turing`,
  email: `alan@example.com`,
  role: GroupRole.ADMIN,
  userRole: UserRole.OPERATOR,
}

const detail: AdminGroupDetail = {
  group: family,
  counts: {
    notes: 12,
    deletedNotes: 2,
    tags: 4,
    pendingInvitations: 1,
    files: 2,
    fileBytes: 2_500_000,
  },
  billing: null,
  purchases: [],
  referrals: { referredBy: null, referrals: [] },
  members: [owner, colleague, editor],
  invitations: [
    {
      id: INVITATION_ID,
      role: GroupRole.EDITOR,
      email: `bob@example.com`,
      uses: 0,
      maxUses: 1,
      state: `pending`,
      createdBy: { id: 42, name: `Ada Lovelace`, email: `ada@example.com` },
      createdAt: `2026-10-10T10:00:00.000Z`,
      expiresAt: `2026-10-20T10:00:00.000Z`,
    },
    {
      id: `0199c3a0-0000-7000-8000-000000000003`,
      role: GroupRole.VIEWER,
      email: null,
      uses: 1,
      maxUses: 1,
      state: `used`,
      createdBy: null,
      createdAt: `2026-10-09T10:00:00.000Z`,
      expiresAt: `2026-10-19T10:00:00.000Z`,
    },
  ],
  activity: [{
    id: `0199c3a0-0000-7000-8000-000000000004`,
    kind: `group.member_removed`,
    at: `2026-10-14T10:00:00.000Z`,
    actor: { userId: 7, name: `Olga Operator` },
    target: { userId: 45, name: `Bob Builder` },
    details: { role: GroupRole.EDITOR },
    byOperator: true,
  }],
  exports: [],
  exportsMore: false,
  imported: null,
}

const operator = { id: 7, role: UserRole.OPERATOR }
const supervisor = { id: 7, role: UserRole.SUPERVISOR }

const FILE_ID = `0199c3a0-0000-7000-8000-000000000005`
const IMAGE_ID = `0199c3a0-0000-7000-8000-000000000006`
const LONG_TITLE = `Receipts from the whole summer trip to Lisbon and Porto, scanned`
const files: AdminGroupFiles = {
  files: [
    {
      id: FILE_ID,
      name: `receipt.pdf`,
      contentType: `application/pdf`,
      size: 1_500_000,
      uploader: { id: 43, name: `Grace Hopper`, email: `grace@example.com` },
      createdAt: `2026-10-12T10:00:00.000Z`,
      kind: `note`,
      recordTitle: LONG_TITLE,
      recordDeleted: false,
    },
    {
      id: IMAGE_ID,
      name: `IMG_0001.png`,
      contentType: `image/png`,
      size: 1_000_000,
      uploader: null,
      createdAt: `2026-10-11T10:00:00.000Z`,
      kind: `note`,
      recordTitle: ``,
      recordDeleted: true,
    },
  ],
  total: 2,
  page: 1,
  pageSize: 25,
  query: ``,
  usage: { files: 2, bytes: 2_500_000, maxFiles: 100, maxBytes: 200 * 1024 * 1024 },
}

function groupProps(calls: unknown[][], props: Partial<AdminGroupScreenProps> = {}) {
  return {
    detail,
    error: null,
    files,
    filesError: null,
    filesRefused: false,
    fileFilter: { query: ``, page: 1 },
    onFileFilter: (filter) => void calls.push([`filter`, filter]),
    onRetryFiles: () => void calls.push([`retry`]),
    onDownloadFile: (file) => void calls.push([`download`, file.id]),
    fileNotice: null,
    operator,
    tab: `members`,
    onTab: (tab) => void calls.push([`tab`, tab]),
    dialog: null,
    onOpenDialog: (dialog) => void calls.push([`open`, dialog]),
    onCloseDialog: () => void calls.push([`close`]),
    actionError: null,
    pending: false,
    onAction: (action) => void calls.push([`action`, action]),
    ...props,
  } satisfies AdminGroupScreenProps
}

describe(`one group in the admin app`, () => {
  it(`shows the group, its owner and its counts in a header card, and no content`, async () => {
    await mount(<AdminGroupScreen {...groupProps([])} />)

    expect(find(`[data-e2e=admin-group-title]`).textContent).toBe(`Family`)
    expect(find(`[data-e2e=admin-group-owner]`).getAttribute(`href`)).toBe(`/users/42`)
    const counts = find(`[data-e2e=admin-group-counts]`).textContent
    expect(counts).toContain(`12`)
    expect(counts).toContain(`2 in trash`)
    expect(find(`[data-e2e=admin-group-status]`).textContent).toBe(`Active`)
  })

  it(`counts notes, tags and files with the notes on or left out`, async () => {
    for (const notes of [true, undefined]) {
      await mount(<AdminGroupScreen {...groupProps([], { notes })} />)
      const terms = [...find(`[data-e2e=admin-group-counts]`).querySelectorAll(`dt`)]
        .map((term) => term.textContent?.trim())
      expect(terms).toEqual(expect.arrayContaining([`Notes`, `Tags`, `Files`]))
    }
  })

  it(`leaves the notes and files counts out with the notes and attachments off, and keeps the tags count`, async () => {
    await mount(<AdminGroupScreen {...groupProps([], { notes: false, attachments: false })} />)
    const counts = find(`[data-e2e=admin-group-counts]`)
    // Each element on its own: the list's whole text runs a count into the next label.
    const texts = [...counts.querySelectorAll(`*`)].filter((element) =>
      element.children.length === 0
    )
      .map((element) => element.textContent ?? ``)
    expect(texts.filter((text) => /\b(notes?|files?|in trash)\b/i.test(text))).toEqual([])
    const terms = [...counts.querySelectorAll(`dt`)].map((term) => term.textContent?.trim())
    expect(terms).toEqual(expect.arrayContaining([`Members`, `Open invitations`, `Tags`]))
    const tags = [...counts.querySelectorAll(`dt`)].find((term) => term.textContent === `Tags`)
    expect(tags?.nextElementSibling?.textContent).toBe(`4`)
  })

  it(`shows the group's time zone as a fact after Created`, async () => {
    await mount(<AdminGroupScreen {...groupProps([])} />)

    const zone = find(`[data-e2e=admin-group-time-zone]`)
    expect(zone.textContent).toMatch(/^Berlin, Europe\u00a0· GMT\+[12]$/)
    const facts = [...root!.querySelectorAll(`dt`)].map((term) => term.textContent?.trim())
    expect(facts.indexOf(`Time zone`)).toBe(facts.indexOf(`Created`) + 1)
    // A zone name runs past a phone's column; cut short, its offset would be lost.
    expect(zone.closest(`dd`)!.classList.contains(`truncate`)).toBe(false)
  })

  it(`says when a group was made from an export file and who imported it, and nothing for one created empty`, async () => {
    await mount(<AdminGroupScreen {...groupProps([])} />)
    expect(has(`[data-e2e=admin-group-imported]`)).toBe(false)
    await act(() => render(null, root!))
    const imported = {
      ...detail,
      imported: {
        at: `2026-10-21T09:00:00.000Z`,
        by: { id: 45, name: `Bob Builder`, email: `bob@example.com` },
      },
    }
    await mount(<AdminGroupScreen {...groupProps([], { detail: imported })} />)
    const fact = find(`[data-e2e=admin-group-imported]`)
    expect(fact.closest(`[data-e2e=admin-group-counts]`)).not.toBe(null)
    expect(fact.textContent).toContain(`by Bob Builder`)
    expect(fact.querySelector(`a`)?.getAttribute(`href`)).toBe(`/users/45`)
  })

  it(`shows both ends of a free referral without a billing link`, async () => {
    const createdAt = `2026-10-20T10:00:00.000Z`
    const pending = {
      id: INVITATION_ID,
      createdAt,
      reason: null,
      credits: [],
      status: ReferralStatus.Pending,
    }
    const other = { ...family, id: INVITATION_ID, name: `Acme` }
    const referredBy = { ...pending, groupId: family.id, name: family.name }
    const referrals = [{ ...pending, groupId: other.id, name: other.name }]
    const from = { ...detail, referrals: { referredBy: null, referrals } }
    const to = { ...detail, group: other, referrals: { referredBy, referrals: [] } }
    const pages = [
      [from, other, `admin-referral`],
      [to, family, `admin-referred-by`],
    ] as const
    for (const [current, target, row] of pages) {
      await mount(<AdminGroupScreen {...groupProps([], { detail: current })} />)
      const entry = find(`[data-e2e=${row}]`)
      expect(entry.querySelector(`a`)?.getAttribute(`href`)).toBe(`/groups/${target.id}`)
      expect(entry.textContent).toContain(target.name)
      expect(entry.textContent).toContain(FORMAT.date(createdAt))
      expect(entry.textContent).toContain(`Pending`)
      expect(has(`[data-e2e=admin-group-billing]`)).toBe(false)
    }
  })

  it(`shows a group's purchases here only while it has no billing page to show them`, async () => {
    const purchases = [{
      id: INVITATION_ID,
      productId: `credits`,
      quantity: 1,
      amount: 500,
      currency: `eur`,
      purchasedAt: `2026-12-24T10:00:00.000Z`,
      refundedAt: null,
    }]
    await mount(<AdminGroupScreen {...groupProps([], { detail: { ...detail, purchases } })} />)
    expect(find(`[data-e2e=purchase]`).textContent).toContain(`€5.00`)
    await act(() => render(null, root!))

    await mount(
      <AdminGroupScreen {...groupProps([], { detail: { ...detail, purchases: null } })} />,
    )
    expect(has(`[data-e2e=admin-purchases]`)).toBe(false)
  })

  it(`links only a group with a subscription to its customer in Billing`, async () => {
    await mount(<AdminGroupScreen {...groupProps([])} />)
    expect(has(`[data-e2e=admin-group-billing]`)).toBe(false)
    expect(find(`[data-e2e=admin-group-counts]`).textContent).toContain(`RenewsNo subscription`)
    await act(() => render(null, root!))
    const paying = {
      ...detail,
      referrals: null,
      billing: {
        planId: `pro`,
        status: 2,
        currentPeriodEnd: `2026-11-04T00:00:00.000Z`,
        cancelAtPeriodEnd: false,
        cancelAt: null,
      },
    }
    await mount(<AdminGroupScreen {...groupProps([], { detail: paying })} />)
    expect(has(`[data-e2e=admin-referrals]`)).toBe(false)
    expect(find(`[data-e2e=admin-group-billing]`).getAttribute(`href`))
      .toBe(`/billing/${family.id}`)
  })

  for (const { name, billing, groupLabel, planOwned = false } of subscriptionDates) {
    it(`shows the group period for ${name}`, async () => {
      const group = { ...family, planOwned }
      const data = { ...detail, group, billing: { planId: `pro`, ...billing } }
      await mount(<AdminGroupScreen {...groupProps([], { detail: data })} />)
      const term = [...find(`[data-e2e=admin-group-counts]`).querySelectorAll(`dt`)]
        .find((each) => /^(Renews|Ends|Subscription ends)$/.test(each.textContent ?? ``))
      expect(term?.textContent ?? null).toBe(groupLabel)
      if (groupLabel) {
        const end = groupLabel === `Renews`
          ? billing.currentPeriodEnd
          : cancellationEndsAt(billing) ?? billing.currentPeriodEnd
        const value = end ? FORMAT.date(end) : `No subscription`
        expect(term?.nextElementSibling?.textContent).toBe(value)
      }
    })
  }

  it(`draws the counts as plain facts, with no bordered box but badges inside the header card`, async () => {
    await mount(<AdminGroupScreen {...groupProps([])} />)
    const card = find(`[data-e2e=admin-group-card]`)
    const boxed = [...card.querySelectorAll(`*`)].map((element) => element.className).filter((
      name,
    ) =>
      /(^| )border( |$)/.test(name) && /rounded-(?!full)/.test(name) && !/inline-flex/.test(name)
    )

    expect(boxed).toEqual([])
    expect(find(`[data-e2e=admin-group-counts] [data-e2e=fact-list]`).tagName).toBe(`DL`)
  })

  it(`marks a guest member with a Guest badge and no one else`, async () => {
    const guest = { ...editor, guest: true }
    const members = [owner, guest]
    await mount(
      <AdminGroupScreen {...groupProps([], { detail: { ...detail, members } })} />,
    )
    const row = (id: number) => find(`[data-e2e=admin-group-member-${id}]`).textContent
    expect(row(guest.id)).toContain(`Guest`)
    expect(row(owner.id)).not.toContain(`Guest`)
  })

  it(`shows members with their roles, invitations with their states, and the activity`, async () => {
    const shown = async (tab: string, selector: string) => {
      await mount(<AdminGroupScreen {...groupProps([], { tab })} />)
      return find(`[role=tabpanel] ${selector}`)
    }
    const members = await shown(`members`, `[data-e2e=admin-group-members]`)
    expect(members.querySelector(`[data-e2e=admin-group-member-42]`)!.textContent).toContain(
      `Owner`,
    )
    expect(members.querySelector(`[data-e2e=admin-group-member-43]`)!.textContent).toContain(
      `Editor`,
    )
    expect(members.querySelector(`a[href='/users/43']`) !== null).toBe(true)

    const invitations = await shown(`invitations`, `[data-e2e=admin-group-invitations]`)
    const states = [...invitations.querySelectorAll(`[data-e2e=admin-group-invitation-state]`)]
      .map((state) => state.textContent)
    expect(states).toEqual([`Pending`, `Used`])
    expect(invitations.textContent).toContain(`Link anyone can use`)

    const activity = await shown(`activity`, `[data-e2e=admin-group-activity]`)
    expect(activity.textContent).toContain(`Bob Builder`)
    expect(activity.textContent).toContain(`By an operator`)
  })

  it(`draws each tab's focus ring inside the tab, where the sideways-scrolling row cannot cut it`, async () => {
    await mount(<AdminGroupScreen {...groupProps([])} />)
    expect(document.querySelector(`[role=tablist]`)?.className).toContain(`overflow-x-auto`)
    for (const tab of document.querySelectorAll(`[role=tab]`)) {
      expect(tab.className).toContain(`focus-visible:ring-inset`)
      expect(tab.className).toContain(`focus-visible:ring-offset-0`)
      expect(tab.className).not.toContain(`focus-visible:ring-offset-2`)
    }
  })

  it(`leaves the Files tab out with attachments off, and shows Members for a files address`, async () => {
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files`, attachments: false })} />)

    const tabs = [...document.querySelectorAll(`[role=tab]`)].map((tab) => tab.textContent)
    expect(tabs.some((name) => name?.startsWith(`Files`))).toBe(false)
    expect(tabs.some((name) => name?.startsWith(`Members`))).toBe(true)
    expect(has(`[role=tabpanel] [data-e2e=admin-group-members]`)).toBe(true)
    expect(has(`[data-e2e=admin-group-files]`)).toBe(false)
  })

  it(`shows the Files tab with attachments on or left out, the notes off or on`, async () => {
    for (
      const props of [{ attachments: true }, {}, { notes: false, attachments: true }]
    ) {
      await mount(<AdminGroupScreen {...groupProps([], { tab: `files`, ...props })} />)
      const tabs = [...document.querySelectorAll(`[role=tab]`)].map((tab) => tab.textContent)
      expect(tabs.some((name) => name?.startsWith(`Files`))).toBe(true)
      expect(has(`[role=tabpanel] [data-e2e=admin-group-files]`)).toBe(true)
    }
  })

  it(`names each file with its kind, size, uploader, date and note, and a thumbnail for an image`, async () => {
    // happy-dom loads no image, so every `<img>` reads as broken (`naturalWidth` 0) and the list
    // swaps it for the file icon. A loaded thumbnail has a width.
    const naturalWidth = Object.getOwnPropertyDescriptor(
      window.HTMLImageElement.prototype,
      `naturalWidth`,
    )!
    Object.defineProperty(window.HTMLImageElement.prototype, `naturalWidth`, {
      get: () => 1,
      configurable: true,
    })
    try {
      await mount(<AdminGroupScreen {...groupProps([], { tab: `files` })} />)
    } finally {
      Object.defineProperty(window.HTMLImageElement.prototype, `naturalWidth`, naturalWidth)
    }
    const list = find(`[role=tabpanel] [data-e2e=admin-group-files] ul[aria-label=Files]`)
    const [pdf, image] = [...list.querySelectorAll(`li`)]
    const pdfButton = pdf.querySelector(`button`)!
    expect(pdfButton.getAttribute(`aria-label`)).toBe(`Download receipt.pdf`)
    expect(pdf.textContent).toContain(
      `PDF · 1.4 MB · Grace Hopper · 12 Oct 2026 · ` +
        `in “Receipts from the whole summer trip to Lisbon an…”`,
    )
    expect(pdf.querySelector(`img`)).toBe(null)
    expect(image.querySelector(`button`)!.getAttribute(`aria-label`)).toBe(`Open IMG_0001.png`)
    expect(image.textContent).toContain(`A deleted account`)
    expect(image.textContent).toContain(`in an untitled note (in trash)`)
    expect(image.querySelector(`img`)!.getAttribute(`src`)).toBe(
      `/api/admin/groups/${GROUP_ID}/files/${IMAGE_ID}/thumbnail`,
    )
    expect(find(`[data-e2e=admin-group-files-count]`).textContent).toBe(`2 files`)
    expect(find(`[data-e2e=admin-group-files-usage]`).textContent).toBe(
      `2 of 100 files · 2.4 MB of 200 MB`,
    )
    expect(find(`[data-e2e=admin-group-counts]`).textContent).toContain(`Files2 · 2.4 MB`)
  })

  it(`writes the group's file sizes in the operator's region format`, async () => {
    const russian = createFormatters({ locale: `ru-RU`, timeZone: `UTC`, hourCycle: null })
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files` })} />, russian)
    expect(find(`[data-e2e=admin-group-files-usage]`).textContent).toBe(
      `2 of 100 files · 2,4 МБ of 200 МБ`,
    )
    expect(find(`[data-e2e=admin-group-counts]`).textContent).toContain(`Files2 · 2,4 МБ`)
  })

  it(`writes one kind of digit in the group's counts for Automatic Arabic`, async () => {
    const locale = seedAutomaticLocale(`ar`, [`en-US`])
    const arabic = createFormatters({ locale, timeZone: `UTC`, hourCycle: null })
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files` })} />, arabic)
    const counts = find(`[data-e2e=admin-group-counts]`).textContent ?? ``
    expect(counts).toContain(`2 · 2.4`)
    expect(counts).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]/)
  })

  it(`searches by the typed name, trimmed, on page 1`, async () => {
    const calls: unknown[][] = []
    const filter = { query: `old`, page: 3 }
    await mount(<AdminGroupScreen {...groupProps(calls, { tab: `files`, fileFilter: filter })} />)
    const field = find<HTMLInputElement>(`[role=search] input[type=search]`)
    expect(find(`label[for=${field.id}]`).textContent).toBe(`File name`)
    expect(field.value).toBe(`old`)
    field.value = `  receipt `
    await submit(`[data-e2e=admin-group-files-submit]`)
    expect(calls).toEqual([[`filter`, { query: `receipt`, page: 1 }]])
  })

  it(`says how many files match a search, and that none do with a way out`, async () => {
    const one = { ...files, files: [files.files[0]], total: 1, query: `receipt` }
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files`, files: one })} />)
    expect(find(`[role=status][data-e2e=admin-group-files-count]`).textContent).toBe(
      `1 file matches “receipt”`,
    )
    const none = { ...files, files: [], total: 0, query: `xyz` }
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files`, files: none })} />)
    expect(find(`[data-e2e=admin-group-files-count]`).textContent).toBe(`No files match “xyz”`)
    const empty = find(`[data-e2e=admin-group-files]`).textContent
    expect(empty).toContain(`No files match`)
    expect(empty).toContain(`Try part of the name, or clear the search.`)
    expect(has(`[role=search]`)).toBe(true)
  })

  it(`pages the files, keeping the search, and moves focus to the count after a page change`, async () => {
    const calls: unknown[][] = []
    const many = { ...files, total: 60, query: `img` }
    await mount(<AdminGroupScreen {...groupProps(calls, { tab: `files`, files: many })} />)
    expect(focused()).not.toBe(`admin-group-files-count`)
    find(`nav[aria-label='Pages of files']`)
    await press(`nav[aria-label='Pages of files']`, `Next`)
    expect(calls).toEqual([[`filter`, { query: `img`, page: 2 }]])
    await mount(
      <AdminGroupScreen {...groupProps(calls, { tab: `files`, files: { ...many, page: 2 } })} />,
    )
    expect(focused()).toBe(`admin-group-files-count`)
  })

  it(`draws no pages when one page holds every file`, async () => {
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files` })} />)
    expect(has(`nav[aria-label='Pages of files']`)).toBe(false)
  })

  it(`shows only "No files yet." and the room in a group with no file: nothing to search`, async () => {
    const empty = {
      ...files,
      files: [],
      total: 0,
      usage: { files: 0, bytes: 0, maxFiles: null, maxBytes: null },
    }
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files`, files: empty })} />)
    expect(find(`[data-e2e=admin-group-files]`).textContent).toContain(`No files yet.`)
    expect(has(`[role=search]`)).toBe(false)
    expect(has(`[data-e2e=admin-group-files-count]`)).toBe(false)
    expect(find(`[data-e2e=admin-group-files-usage]`).textContent).toBe(`0 files · 0 B`)
  })

  it(`opens the uploader's account from the file menu`, async () => {
    const visits: string[] = []
    const props = groupProps([], { tab: `files`, navigate: (href) => visits.push(href) })
    await mount(<AdminGroupScreen {...props} />)
    await click(`button[aria-label='Actions for receipt.pdf']`)
    const link = `[data-e2e=admin-group-files] a[role=menuitem]`
    expect(find(link).textContent).toContain(`Open uploader`)
    expect(find(link).getAttribute(`href`)).toBe(`/users/43`)
    await click(link)
    expect(visits).toEqual([`/users/43`])
  })

  it(`omits the uploader link when the account was deleted`, async () => {
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files` })} />)
    await click(`button[aria-label='Actions for IMG_0001.png']`)
    const menu = find(`[data-e2e=admin-group-files] li:nth-child(2) [role=menu]`)
    expect(menu.textContent).toContain(`Download`)
    expect(menu.querySelector(`a`) === null).toBe(true)
  })

  it(`downloads a file from its row and from its menu`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...groupProps(calls, { tab: `files` })} />)
    await click(`button[aria-label='Download receipt.pdf']`)
    await click(`button[aria-label='Actions for IMG_0001.png']`)
    await press(`[data-e2e=admin-group-files] li:nth-child(2)`, `Download`)
    expect(calls).toEqual([[`download`, FILE_ID], [`download`, IMAGE_ID]])
  })

  it(`removes a file from its menu, names it in the dialog, and offers no removal in the trash`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...groupProps(calls, { tab: `files` })} />)
    await click(`button[aria-label='Actions for receipt.pdf']`)
    await press(`[data-e2e=admin-group-files] li:nth-child(1)`, `Remove file`)
    await mount(
      <AdminGroupScreen
        {...groupProps(calls, { tab: `files`, dialog: { kind: `removeFile`, fileId: FILE_ID } })}
      />,
    )
    const dialog = find(`[data-e2e=admin-group-dialog]`).textContent
    expect(dialog).toContain(`Remove “receipt.pdf”?`)
    expect(dialog).toContain(`Members of Family won't see it anymore.`)
    await submit(`[data-e2e=admin-group-action-submit]`)
    expect(calls).toEqual([
      [`open`, { kind: `removeFile`, fileId: FILE_ID }],
      [`action`, { kind: `removeFile`, fileId: FILE_ID }],
    ])

    await act(() => render(null, root!))
    const trashed = { ...detail, group: { ...family, deletedAt: `2026-10-15T10:00:00.000Z` } }
    await mount(<AdminGroupScreen {...groupProps([], { detail: trashed, tab: `files` })} />)
    await click(`button[aria-label='Actions for receipt.pdf']`)
    const menu = find(`[data-e2e=admin-group-files] li:nth-child(1)`).textContent
    expect(menu).toContain(`Download`)
    expect(menu).not.toContain(`Remove file`)
  })

  it(`moves focus to the next file's menu once a removed file leaves the list`, async () => {
    const removing = { dialog: { kind: `removeFile`, fileId: FILE_ID } as const, pending: true }
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files`, ...removing })} />)
    const rest = { ...files, files: [files.files[1]], total: 1 }
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files`, files: rest })} />)
    expect(document.activeElement?.getAttribute(`aria-label`)).toBe(`Actions for IMG_0001.png`)
  })

  it(`moves focus to the search field when a removal leaves no file that matches`, async () => {
    const removing = { dialog: { kind: `removeFile`, fileId: FILE_ID } as const, pending: true }
    const filter = { query: `receipt`, page: 1 }
    const found = { ...files, files: [files.files[0]], total: 1, query: `receipt` }
    await mount(
      <AdminGroupScreen
        {...groupProps([], { tab: `files`, files: found, fileFilter: filter, ...removing })}
      />,
    )
    const none = { ...found, files: [], total: 0 }
    await mount(
      <AdminGroupScreen {...groupProps([], { tab: `files`, files: none, fileFilter: filter })} />,
    )
    expect(document.activeElement?.id).toBe(`admin-group-files-q`)
  })

  it(`moves focus to the empty state when a removal takes the group's last file`, async () => {
    const removing = { dialog: { kind: `removeFile`, fileId: FILE_ID } as const, pending: true }
    const last = { ...files, files: [files.files[0]], total: 1 }
    await mount(
      <AdminGroupScreen {...groupProps([], { tab: `files`, files: last, ...removing })} />,
    )
    const gone = { ...last, files: [], total: 0, usage: { ...last.usage, files: 0 } }
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files`, files: gone })} />)
    const focused = document.activeElement
    expect(focused?.getAttribute(`tabindex`)).toBe(`-1`)
    expect(focused?.querySelector(`[data-e2e=admin-group-files]`)?.textContent).toContain(
      `No files yet.`,
    )
    // The house ring, so the browser's default outline never shows.
    expect(focused?.className.split(` `)).toEqual(
      expect.arrayContaining([
        `focus-visible:outline-hidden`,
        `focus-visible:ring-2`,
        `focus-visible:ring-focus`,
      ]),
    )
  })

  it(`keeps the search while the files load, and offers a retry when they fail`, async () => {
    const calls: unknown[][] = []
    const filter = { query: `receipt`, page: 1 }
    await mount(
      <AdminGroupScreen
        {...groupProps(calls, { tab: `files`, files: null, fileFilter: filter })}
      />,
    )
    expect(has(`[role=status][aria-label='Loading the files']`)).toBe(true)
    expect(find<HTMLInputElement>(`[role=search] input`).value).toBe(`receipt`)
    expect(find(`[data-e2e=admin-group-files-submit]`).textContent).toContain(`Searching…`)
    await mount(
      <AdminGroupScreen
        {...groupProps(calls, { tab: `files`, files: null, filesError: `Network down` })}
      />,
    )
    expect(find(`[data-e2e=admin-group-files-error]`).textContent).toContain(
      `Couldn't load the files. Check your connection, then try again.`,
    )
    expect(has(`[role=search]`)).toBe(true)
    await press(`[data-e2e=admin-group-files-error]`, `Try again`)
    expect(calls).toEqual([[`retry`]])
  })

  it(`says files are hidden in the public demo, with nothing to retry or search`, async () => {
    for (const count of [detail.counts.files, 0]) {
      await mount(
        <AdminGroupScreen
          {...groupProps([], {
            tab: `files`,
            detail: { ...detail, counts: { ...detail.counts, files: count } },
            files: null,
            filesError: null,
            filesRefused: true,
          })}
        />,
      )
      const refused = find(`[data-e2e=admin-group-files-refused]`)
      expect(refused.querySelector(`[role=status]`)?.textContent)
        .toBe(`Files are hidden in the public demo.`)
      expect(has(`[role=status] [role=status]`)).toBe(false)
      expect(has(`[data-e2e=admin-group-files-error]`)).toBe(false)
      expect(has(`[role=search]`)).toBe(false)
      expect(has(`[aria-label='Loading the files']`)).toBe(false)
      expect(has(`[data-e2e=admin-group-files-count]`)).toBe(false)
      expect(has(`[data-e2e=admin-group-files-usage]`)).toBe(false)
      expect(document.body.textContent).not.toContain(`No files yet.`)
    }
  })

  it(`shows why a download failed above the list`, async () => {
    const notice = `This file is gone. Someone may have removed it already.`
    await mount(<AdminGroupScreen {...groupProps([], { tab: `files`, fileNotice: notice })} />)
    expect(find(`[data-e2e=admin-group-file-notice]`).textContent).toContain(notice)
  })

  describe(`the Activity tab's exports`, () => {
    const entry = (id: number, format: AdminGroupExport[`format`]): AdminGroupExport => ({
      id: String(id),
      at: `2026-10-14T10:00:00.000Z`,
      actor: { userId: 42, name: `Ada Lovelace` },
      format,
    })
    const open = (exports: AdminGroupExport[], exportsMore = false) =>
      mount(
        <AdminGroupScreen
          {...groupProps([], { tab: `activity`, detail: { ...detail, exports, exportsMore } })}
        />,
      )
    const rows = () => [...document.querySelectorAll(`[data-e2e=admin-group-export-row]`)]
    const more = `[data-e2e=admin-group-exports-more]`

    it(`says so when the group was never exported, above the recent activity`, async () => {
      await open([])
      expect(find(`[data-e2e=admin-group-exports]`).textContent).toContain(`No exports yet.`)
      expect(rows()).toHaveLength(0)
      expect([...document.querySelectorAll(`[role=tabpanel] h2`)].map((h) => h.textContent))
        .toEqual([`Exports`, `Recent activity`])
      expect(find(`[data-e2e=admin-group-activity]`).textContent).toContain(`Bob Builder`)
    })

    it(`lists ten exports without saying older ones exist`, async () => {
      await open(Array.from({ length: 10 }, (_, id) => entry(id, `json`)))
      expect(rows()).toHaveLength(10)
      expect(document.querySelector(more)).toBe(null)
    })

    it(`says only the newest are shown when the group has more`, async () => {
      await open(Array.from({ length: 10 }, (_, id) => entry(id, `json`)), true)
      expect(rows()).toHaveLength(10)
      expect(find(more).textContent).toBe(`Showing the newest 10 exports.`)
    })

    it(`names each format, and marks a missing one as not recorded`, async () => {
      await open([entry(1, `json`), entry(2, `csv`), entry(3, null)])
      const formats = rows().map((row) => row.querySelector(`span`)!)
      expect(formats.map((format) => format.textContent)).toEqual([
        `JSON`,
        `Spreadsheets`,
        `Format not recorded`,
      ])
      expect(formats.map((format) => format.className)).toEqual([
        `font-medium`,
        `font-medium`,
        `text-muted`,
      ])
      expect(rows()[0].querySelector(`bdi`)!.textContent).toBe(`Ada Lovelace`)
    })

    it(`names an export whose account is gone as a deleted user`, async () => {
      await open([{ ...entry(1, `csv`), actor: { userId: null, name: `` } }])
      expect(rows()[0].textContent).toContain(`Deleted user`)
    })
  })

  it(`colours what removes access as a warning and what adds it as good news`, () => {
    expect(activityTone(`group.member_removed`)).toBe(`warning`)
    expect(activityTone(`group.invitation_revoked`)).toBe(`warning`)
    expect(activityTone(`group.invitation_accepted`)).toBe(`success`)
    expect(activityTone(`group.renamed`)).toBe(`neutral`)
  })

  it(`asks the app to open a tab when it is pressed`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...groupProps(calls)} />)
    await press(`[role=tablist]`, `Activity`)
    expect(calls).toEqual([[`tab`, `activity`]])
  })

  it(`offers removal only for a lower-ranked member who is not the owner`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...groupProps(calls)} />)

    const menu = (id: number) =>
      find(`[data-e2e=admin-group-member-${id}]`).querySelector(
        `[data-e2e=admin-group-member-menu]`,
      )
    expect(menu(42) === null).toBe(true)
    expect(menu(44) === null).toBe(true)
    expect(menu(43) !== null).toBe(true)
    await click(`[data-e2e=admin-group-member-43] [data-e2e=admin-group-remove-open]`)
    expect(calls).toEqual([[`open`, { kind: `remove`, userId: 43 }]])
  })

  it(`offers revoking a pending invitation only, and opens its dialog`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...groupProps(calls, { tab: `invitations` })} />)

    expect(document.querySelectorAll(`[data-e2e=admin-group-revoke-open]`).length).toBe(1)
    await click(`[data-e2e=admin-group-revoke-open]`)
    expect(calls).toEqual([[`open`, { kind: `revoke`, invitationId: INVITATION_ID }]])
  })

  it(`offers no action on a group in the trash`, async () => {
    const trashed = { ...detail, group: { ...family, deletedAt: `2026-10-15T10:00:00.000Z` } }
    await mount(<AdminGroupScreen {...groupProps([], { detail: trashed, operator: supervisor })} />)
    expect(has(`[data-e2e=admin-group-remove-open]`)).toBe(false)
    expect(has(`[data-e2e=admin-group-transfer-open]`)).toBe(false)
    expect(has(`[data-e2e=admin-group-deleted-notice]`)).toBe(true)

    await mount(
      <AdminGroupScreen
        {...groupProps([], { detail: trashed, operator: supervisor, tab: `invitations` })}
      />,
    )
    expect(has(`[data-e2e=admin-group-revoke-open]`)).toBe(false)
  })

  it(`offers the transfer to a supervisor, not to an operator`, async () => {
    const calls: unknown[][] = []
    await mount(<AdminGroupScreen {...groupProps(calls)} />)
    expect(has(`[data-e2e=admin-group-transfer-open]`)).toBe(false)

    await mount(<AdminGroupScreen {...groupProps(calls, { operator: supervisor })} />)
    await click(`[data-e2e=admin-group-transfer-open]`)
    expect(calls).toEqual([[`open`, { kind: `transfer` }]])
  })

  it(`marks a member waiting to be deleted in the members tab`, async () => {
    const members = [owner, { ...editor, waiting: true }]
    await mount(<AdminGroupScreen {...groupProps([], { detail: { ...detail, members } })} />)
    expect(find(`[data-e2e=admin-group-member-43]`).textContent).toContain(`Waiting to be deleted`)
    expect(find(`[data-e2e=admin-group-member-42]`).textContent).not.toContain(
      `Waiting to be deleted`,
    )
  })

  it(`hands the group only to a member the operator outranks, never to the owner or to themselves`, () => {
    const self = { ...editor, id: 7, userRole: UserRole.SUPERVISOR }
    expect(transferCandidates(supervisor, [owner, colleague, editor, self]).map((m) => m.id))
      .toEqual([44, 43])
    expect(
      transferCandidates(supervisor, [owner, { ...editor, waiting: true }, colleague]).map((
        m,
      ) => m.id),
    ).toEqual([44])
    expect(transferCandidates(operator, [owner, colleague, editor]).map((m) => m.id))
      .toEqual([43])
  })

  it(`confirms a removal and a revocation without asking for a password`, async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminGroupScreen {...groupProps(calls, { dialog: { kind: `remove`, userId: 43 } })} />,
    )
    expect(find(`[data-e2e=admin-group-dialog]`).textContent).toContain(`Remove Grace Hopper?`)
    expect(has(`[data-e2e=admin-group-dialog] input`)).toBe(false)
    await submit(`[data-e2e=admin-group-action-submit]`)

    await mount(
      <AdminGroupScreen
        {...groupProps(calls, { dialog: { kind: `revoke`, invitationId: INVITATION_ID } })}
      />,
    )
    await submit(`[data-e2e=admin-group-action-submit]`)
    expect(calls).toEqual([
      [`action`, { kind: `remove`, userId: 43 }],
      [`action`, { kind: `revoke`, invitationId: INVITATION_ID }],
    ])
  })

  it(`sends the picked member as the new owner, and nothing before one is picked`, async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminGroupScreen
        {...groupProps(calls, { operator: supervisor, dialog: { kind: `transfer` } })}
      />,
    )
    await submit(`[data-e2e=admin-group-action-submit]`)
    expect(calls).toEqual([])

    const choice = find<HTMLInputElement>(`[data-e2e=admin-group-dialog] input[value='44']`)
    choice.checked = true
    await submit(`[data-e2e=admin-group-action-submit]`)
    expect(calls).toEqual([[`action`, { kind: `transfer`, userId: 44 }]])
  })

  it(`shows why the API refused the action inside its dialog`, async () => {
    const message = `This is the only group of that person`
    await mount(
      <AdminGroupScreen
        {...groupProps([], { dialog: { kind: `remove`, userId: 43 }, actionError: message })}
      />,
    )
    expect(find(`[data-e2e=admin-group-dialog]`).textContent).toContain(message)
  })

  it(`shows a loading state until the group comes, and the API's message when it fails`, async () => {
    await mount(<AdminGroupScreen {...groupProps([], { detail: null })} />)
    expect(has(`[role=status][aria-label='Loading the group']`)).toBe(true)

    await mount(<AdminGroupScreen {...groupProps([], { detail: null, error: `No such group` })} />)
    expect(find(`[data-e2e=admin-group-error]`).textContent).toContain(`No such group`)
  })
})

describe(`the group page's palette commands`, () => {
  it(`offers a command per tab, each opening its tab as clicking it does`, () => {
    const opened: string[] = []
    const commands = adminGroupPageCommands(
      ADMIN_ENGLISH,
      { shown: true, attachments: true },
      (tab) => void opened.push(tab),
    )
    for (const command of commands) command.run()
    expect(commands.map((command) => command.label)).toEqual([
      `Members`,
      `Invitations`,
      `Files`,
      `Activity`,
    ])
    expect(opened).toEqual([`members`, `invitations`, `files`, `activity`])
  })

  it(`offers Files with the notes off while a kind is served`, () => {
    const ids = adminGroupPageCommands(ADMIN_ENGLISH, { shown: true, attachments: true }, () => {})
      .map((command) => command.id)
    expect(ids).toContain(`group-tab-files`)
  })

  it(`offers no Files with no kind served, and nothing while the group is not shown`, () => {
    const ids = (page: { shown: boolean; attachments: boolean }) =>
      adminGroupPageCommands(ADMIN_ENGLISH, page, () => {}).map((command) => command.id)
    expect(ids({ shown: true, attachments: false })).not.toContain(`group-tab-files`)
    expect(ids({ shown: false, attachments: true })).toEqual([])
  })

  it(`offers no Files with files off, and offers it when the page leaves files out`, () => {
    const ids = (files?: boolean) =>
      adminGroupPageCommands(ADMIN_ENGLISH, { shown: true, attachments: true, files }, () => {})
        .map((command) => command.id)
    expect(ids(false)).not.toContain(`group-tab-files`)
    expect(ids(false)).toContain(`group-tab-members`)
    expect(ids()).toContain(`group-tab-files`)
  })
})

describe(`the person page's groups`, () => {
  it(`links each of the person's groups to its page in the admin app`, async () => {
    const person: AdminUserDetail = {
      user: {
        id: 42,
        firstName: `Ada`,
        lastName: `Lovelace`,
        email: `ada@example.com`,
        role: UserRole.VIEWER,
        blockedAt: null,
        createdAt: `2026-10-01T10:00:00.000Z`,
        lastSeenAt: null,
      },
      methods: [],
      sessions: [],
      groups: [{ id: GROUP_ID, name: `Family`, role: GroupRole.OWNER }],
      audits: [],
      trialUsedAt: null,
      twoFactorOn: false,
      preferences: {
        value: DEFAULT_PREFERENCES,
        version: 0,
        updatedAt: null,
        firstTimeZone: null,
        firstLocale: null,
      },
    }
    const props: AdminUserScreenProps = {
      detail: person,
      error: null,
      operator,
      tab: `groups`,
      onTab: () => {},
      dialog: null,
      onOpenDialog: () => {},
      onCloseDialog: () => {},
      actionError: null,
      pending: false,
      onAction: () => {},
    }
    await mount(<AdminUserScreen {...props} />)
    expect(find(`[data-e2e=admin-user-group-${GROUP_ID}]`).getAttribute(`href`)).toBe(
      `/groups/${GROUP_ID}`,
    )
  })
})

describe("the group screens in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminGroupsListScreen {...listProps([])} />
        <AdminGroupScreen {...groupProps([], { tab: `overview` })} />
        <AdminGroupScreen {...groupProps([], { tab: `members` })} />
        <AdminGroupScreen {...groupProps([], { tab: `invitations` })} />
        <AdminGroupScreen
          {...groupProps([], { tab: `files`, dialog: { kind: `removeFile`, fileId: FILE_ID } })}
        />
      </I18nContext.Provider>,
    )
    expect(englishLeft(document.body, [
      `Family`,
      ...[`Ada Lovelace`, `AL`, `Alan Turing`, `AT`, `Grace Hopper`, `GH`],
      /[a-z]+@example\.com/g,
      `receipt.pdf`,
      `IMG_0001.png`,
      ZONE_LABEL,
    ])).toEqual([])
  })

  it("tells the activity in the operator's language, each name isolated", async () => {
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminGroupScreen {...groupProps([], { tab: `activity` })} />
      </I18nContext.Provider>,
    )
    const activity = find(`[data-e2e=admin-group-activity]`)
    expect(englishLeft(activity, [`Olga Operator`, `Bob Builder`])).toEqual([])
    expect([...activity.querySelectorAll(`bdi`)].map((name) => name.textContent)).toEqual([
      `Olga Operator`,
      `Bob Builder`,
    ])
  })
})
