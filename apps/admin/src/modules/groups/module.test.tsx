/**
 * One group's page in the admin app with the notes and files on, off and not known yet, driven in a
 * browser DOM (happy-dom): which API calls it makes and what it draws. With the notes off the page
 * must ask for no note widgets. With files off there is no store,
 * so the page shows no Files tab and asks for no files.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { signal } from "@preact/signals"
import { Route, Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { createToastStore } from "@spy4x/preact-signals/toast"
import { createLeaveGuard } from "@spy4x/preact-ui/unsaved-guard"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters, type Formatters } from "@spy4x/time/format"
import { type AdminGroupDetail, GroupRole } from "@domain/groups"
import { type User, UserRole } from "@domain/identity"
import { BillingStatus } from "@domain/billing"
import { planLabel } from "@ui/admin/groups-list.tsx"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { ADMIN_ENGLISH, ENGLISH } from "@ui/shell/i18n-testing.ts"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import type { AdminContext } from "../types.ts"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../../../../libs/domain/billing/test-plans.ts"
import { groupsModule } from "./module.tsx"
import { pageCommands } from "../../page-commands.ts"

const window = new Window({ url: `http://admin.localhost/` })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  Element: globalThis.Element,
  HTMLAnchorElement: globalThis.HTMLAnchorElement,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    Element: window.Element,
    HTMLAnchorElement: window.HTMLAnchorElement,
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

const GROUP_ID = `0199c3a0-0000-7000-8000-000000000001`
const ada = { id: 42, name: `Ada Lovelace`, email: `ada@example.com` }

const detail: AdminGroupDetail = {
  group: {
    id: GROUP_ID,
    name: `Family`,
    emoji: null,
    timeZone: `Europe/Berlin`,
    color: null,
    owner: ada,
    memberCount: 1,
    noteCount: 0,
    planId: `free`,
    planOwned: false,
    createdAt: `2026-10-01T10:00:00.000Z`,
    lastActivityAt: `2026-10-14T10:00:00.000Z`,
    deletedAt: null,
  },
  counts: { notes: 0, deletedNotes: 0, tags: 0, pendingInvitations: 0, files: 0, fileBytes: 0 },
  billing: null,
  purchases: [],
  referrals: { referredBy: null, referrals: [] },
  members: [{
    ...ada,
    role: GroupRole.OWNER,
    userRole: UserRole.VIEWER,
    blocked: false,
    guest: false,
    waiting: false,
    joinedAt: `2026-10-01T10:00:00.000Z`,
  }],
  invitations: [],
  activity: [],
  exports: [],
  exportsMore: false,
  imported: null,
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

/**
 * The group page on `/groups/:id?tab=files`, wired as `app.tsx` wires it, with `moduleIds` as the
 * API's module list (`null`: not read yet). Every path the page asks for lands in `paths`; the
 * group answers and other reads fail unless the test supplies their answers.
 */
async function openGroup(
  moduleIds: ReadonlySet<string> | null,
  { opened, groupFails = false, gift, calls, files, demoAdmin, answer = detail }: {
    /** The group's answer, {@link detail} unless a test needs other figures. */
    answer?: AdminGroupDetail
    demoAdmin?: AdminContext["demoAdmin"]
    opened?: AdminContext["opened"]
    groupFails?: boolean
    /** The answer to the gift's read; left out, it fails like any other path. */
    calls?: () => AdminApiResult<unknown>
    /** The answer to the files' read; left out, it fails like any other path. */
    files?: () => AdminApiResult<unknown> | Promise<AdminApiResult<unknown>>
    gift?: AdminApiResult<unknown>
  } = {},
) {
  const paths: string[] = []
  const request = ((path: string) => {
    paths.push(path)
    if (calls && path.includes(`/widgets/api.calls?`)) return Promise.resolve(calls())
    if (files && path.includes(`/files`)) return Promise.resolve(files())
    if (gift && path === `/api/admin/billing/${GROUP_ID}/gift`) return Promise.resolve(gift)
    return Promise.resolve(
      path === `/api/admin/groups/${GROUP_ID}` && !groupFails
        ? { ok: true, status: 200, data: answer }
        : { ok: false, status: 500, error: { message: `not in this test` } },
    ) as Promise<AdminApiResult<unknown>>
  }) as AdminFetch
  const memory = memoryLocation({ path: `/groups/${GROUP_ID}?tab=files` })
  const modules = signal(moduleIds)
  const context: AdminContext = {
    request,
    signedOut: () => {},
    toasts: createToastStore(),
    operator: { id: 7, role: UserRole.OPERATOR } as User,
    demoAdmin,
    navigate: memory.navigate,
    leaveGuard: createLeaveGuard(),
    personTabs: [],
    moduleIds: modules,
    format: () => ({}) as Formatters,
    opened,
  }
  const View = groupsModule.routes.find((route) => route.path === `/groups/:id`)!.View
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <FormatContext.Provider
        value={createFormatters({ locale: `en-GB`, timeZone: `UTC`, hourCycle: null })}
      >
        <I18nContext.Provider value={ADMIN_ENGLISH}>
          <Router hook={memory.hook}>
            <Route path="/groups/:id">
              {(params) => <View context={context} params={params as Record<string, string>} />}
            </Route>
          </Router>
        </I18nContext.Provider>
      </FormatContext.Provider>,
      root!,
    )
  )
  await settle()
  return { paths, modules }
}

const asked = (paths: string[], part: string) => paths.filter((path) => path.includes(part))
/** Every widget the page asked for, once each: it asks again once the group's zone is known. */
const widgetIds = (paths: string[]) =>
  [...new Set(asked(paths, `/widgets/`).map((path) => path.split(`/widgets/`)[1].split(`?`)[0]))]
    .sort()
const WIDGET_IDS = [`api.calls`, `notes.added`, `notes.over-time`, `notes.total`]
const tabNames = () => [...document.querySelectorAll(`[role=tab]`)].map((tab) => tab.textContent)
const hasFilesTab = () => tabNames().some((name) => name?.startsWith(`Files`))
const commandIds = () => pageCommands.value.map((command) => command.id)
const countTerms = () =>
  [...document.querySelectorAll(`[data-e2e=admin-group-counts] dt`)].map((term) => term.textContent)
const noWidgetsCard = () =>
  document.querySelector(`[data-e2e=admin-group-overview] [data-e2e=overview-no-widgets]`)

describe(`one group's page in the admin app`, () => {
  it(`shows only token calls with notes off, no Files tab, no note counts and the tag count`, async () => {
    const { paths } = await openGroup(new Set([`groups`, `files`]))

    expect(widgetIds(paths)).toEqual([`api.calls`])
    expect(asked(paths, `/files`)).toHaveLength(0)
    expect(noWidgetsCard()).toBe(null)
    expect(document.querySelectorAll(`[data-widget-status]`)).toHaveLength(1)
    expect(hasFilesTab()).toBe(false)
    expect(commandIds()).not.toContain(`group-tab-files`)
    expect(document.querySelector(`[role=tabpanel] [data-e2e=admin-group-members]`)).not.toBe(null)
    expect(countTerms()).toContain(`Members`)
    expect(countTerms().some((term) => /\b(notes?|files?)\b/i.test(term ?? ``))).toBe(false)
    expect(countTerms()).toContain(`Tags`)
  })

  it(`retries the UTC chart and shows the peak, zero days and previous counts`, async () => {
    let failed = true
    const days = [`2026-10-01`, `2026-10-02`, `2026-10-03`]
    await openGroup(new Set([`groups`]), {
      calls: () =>
        failed
          ? { ok: false, status: 500, error: { status: 500, message: `failure` } }
          : { ok: true, status: 200, data: { days, current: [0, 428, 0], previous: [3, 2, 1] } },
    })
    const card = document.querySelector(`[data-widget-status=error]`)!
    expect(card?.textContent).toContain(`Daily token API calls (UTC)`)
    failed = false
    await act(() => card.querySelector(`button`)!.click())
    await settle()
    const ready = document.querySelector(`[data-widget-status=ready]`)!
    expect(ready.textContent).toContain(`Peak on 2 Oct · 428`)
    expect(ready.querySelector(`[aria-label*="428"]`)).not.toBeNull()
    const rows = ready.querySelectorAll(`[data-chart-table] tbody tr`)
    expect(
      [...rows].map((row) =>
        [...row.querySelectorAll(`td`)].map((cell) => cell.textContent).slice(-2)
      ),
    )
      .toEqual([[`0`, `3`], [`428`, `2`], [`0`, `1`]])
  })

  it(`says when no token calls were made in the selected period`, async () => {
    await openGroup(new Set([`groups`, `notes`]), {
      calls: () => ({
        ok: true,
        status: 200,
        data: { days: [`2026-10-01`], current: [0], previous: [7] },
      }),
    })
    expect(document.querySelector(`[data-widget-status]`)?.textContent)
      .toContain(`No token API calls in this period.`)
  })

  it(`asks for every note widget and the files with the notes on, and counts notes, tags and files`, async () => {
    const { paths } = await openGroup(new Set([`groups`, `notes`, `attachments`, `files`]))

    expect(widgetIds(paths)).toEqual(WIDGET_IDS)
    expect(asked(paths, `/files`)).toHaveLength(1)
    expect(noWidgetsCard()).toBe(null)
    expect(hasFilesTab()).toBe(true)
    expect(countTerms()).toEqual(expect.arrayContaining([`Notes`, `Tags`, `Files`]))
  })

  it(`asks for the files and shows the Files tab and count but no note widget or count with the notes off and a kind served`, async () => {
    const { paths } = await openGroup(new Set([`groups`, `attachments`, `files`]))

    expect(widgetIds(paths)).toEqual([`api.calls`])
    expect(asked(paths, `/files`)).toHaveLength(1)
    expect(noWidgetsCard()).toBe(null)
    expect(hasFilesTab()).toBe(true)
    expect(commandIds()).toContain(`group-tab-files`)
    expect(countTerms()).toEqual(expect.arrayContaining([`Tags`, `Files`]))
    expect(countTerms()).not.toContain(`Notes`)
  })

  it(`asks for no files and shows no Files tab with files off, keeping the notes and their counts`, async () => {
    const { paths } = await openGroup(new Set([`groups`, `notes`, `attachments`]))

    expect(widgetIds(paths)).toEqual(WIDGET_IDS)
    expect(asked(paths, `/files`)).toHaveLength(0)
    expect(hasFilesTab()).toBe(false)
    expect(document.querySelector(`[role=tabpanel] [data-e2e=admin-group-members]`)).not.toBe(null)
    expect(countTerms()).toEqual(expect.arrayContaining([`Notes`, `Tags`]))
  })

  it(`asks for nothing of the notes until the module list is read, drawing them as loading`, async () => {
    const { paths, modules } = await openGroup(null)

    expect(paths).toEqual([`/api/admin/groups/${GROUP_ID}`])
    expect(document.querySelectorAll(`[data-widget-status=loading]`)).toHaveLength(4)
    expect(hasFilesTab()).toBe(true)
    expect(countTerms()).toEqual(expect.arrayContaining([`Notes`, `Tags`, `Files`]))

    await act(() => {
      modules.value = new Set([`groups`, `notes`, `attachments`, `files`])
    })
    await settle()

    expect(widgetIds(paths)).toEqual(WIDGET_IDS)
    expect(asked(paths, `/files`)).toHaveLength(1)
    expect(document.querySelectorAll(`[data-widget-status]`)).toHaveLength(4)
  })

  it(`still asks for nothing of the notes once the list arrives without them`, async () => {
    const { paths, modules } = await openGroup(null)

    await act(() => {
      modules.value = new Set([`groups`])
    })
    await settle()

    expect(widgetIds(paths)).toEqual([`api.calls`])
    expect(asked(paths, `/files`)).toHaveLength(0)
    expect(noWidgetsCard()).toBe(null)
    expect(hasFilesTab()).toBe(false)
  })

  it(`keeps the loaded group, by its id and name, for the palette's Recent`, async () => {
    const opened: unknown[] = []
    await openGroup(new Set([`groups`]), { opened: (record) => void opened.push(record) })

    expect(opened).toEqual([{ kind: `group`, id: GROUP_ID, name: `Family` }])
  })

  it(`keeps nothing for the palette when the group fails to load`, async () => {
    const opened: unknown[] = []
    await openGroup(new Set([`groups`]), {
      opened: (record) => void opened.push(record),
      groupFails: true,
    })

    expect(opened).toEqual([])
  })

  it(`calls the date a subscription's end when it is cancelled beside an owned plan`, async () => {
    const billing = {
      planId: `pro`,
      status: BillingStatus.Active,
      currentPeriodEnd: `2026-11-20T10:00:00.000Z`,
      cancelAtPeriodEnd: true,
      cancelAt: null,
    }
    await openGroup(new Set([`groups`, `billing`]), {
      answer: { ...detail, group: { ...detail.group, planId: `pro`, planOwned: true }, billing },
    })

    const terms = [...document.querySelectorAll(`[data-e2e=admin-group-counts] dt`)]
      .map((term) => term.textContent)
    expect(terms).toContain(`Subscription ends`)
    expect(terms).not.toContain(`Ends`)
  })

  it(`names a plan as the catalog does, not by its id`, () => {
    const team = { ...TEST_PRO_PLAN, id: `team_plus`, name: `Team Plus` }

    expect(planLabel(ENGLISH, `team_plus`, [...TEST_PLANS, team])).toBe(`Team Plus`)
  })

  it(`reads the gift with billing listed, shows it, and offers an operator its end`, async () => {
    const gift = {
      id: `0199c3a0-0000-7000-8000-000000000009`,
      planId: `pro`,
      planOwned: false,
      reason: `Family and friends`,
      givenBy: null,
      givenAt: `2026-10-20T10:00:00.000Z`,
      endsAt: null,
    }
    const demoAdmin = signal<boolean | undefined>(undefined)
    const { paths } = await openGroup(new Set([`groups`, `billing`]), {
      gift: { ok: true, status: 200, data: { gift } },
      demoAdmin,
    })

    expect(asked(paths, `/gift`)).toEqual([`/api/admin/billing/${GROUP_ID}/gift`])
    expect(document.querySelector(`[data-e2e=admin-group-gift]`)?.textContent)
      .toContain(`Family and friends`)
    const canEnd = () => document.querySelector(`[data-e2e=admin-group-end-gift-open]`) !== null
    expect(canEnd()).toBe(false)
    await act(() => {
      demoAdmin.value = true
    })
    expect(canEnd()).toBe(false)
    await act(() => {
      demoAdmin.value = false
    })
    expect(canEnd()).toBe(true)
  })

  it(`shows no gift and no gift action when billing is off or the read fails, and keeps the page`, async () => {
    for (const status of [404, 500]) {
      await openGroup(new Set([`groups`, `billing`]), {
        gift: { ok: false, status, error: { status, message: `Billing is not set up` } },
      })
      expect(document.querySelector(`[data-e2e=admin-group-title]`)?.textContent).toBe(`Family`)
      expect(document.querySelector(`[data-e2e=admin-group-gift]`)).toBe(null)
      expect(document.querySelector(`[data-e2e=admin-group-end-gift-open]`)).toBe(null)
      expect(document.querySelector(`[data-e2e=admin-group-gift-open]`)).toBe(null)
      expect(document.body.textContent).not.toContain(`Billing is not set up`)
      await act(() => render(null, root!))
      document.body.innerHTML = ``
      root = null
    }
  })

  it(`hides files without asking for them in the public demo`, async () => {
    for (const count of [3, 0]) {
      const { paths } = await openGroup(new Set([`groups`, `notes`, `attachments`, `files`]), {
        demoAdmin: signal(true),
        answer: { ...detail, counts: { ...detail.counts, files: count } },
      })

      expect(asked(paths, `/files`)).toHaveLength(0)
      expect(document.querySelector(`[role=search]`)).toBe(null)
      expect(document.querySelector(`[aria-label="Loading the files"]`)).toBe(null)
      expect(document.querySelector(`[data-e2e=admin-group-files-count]`)).toBe(null)
      expect(document.querySelector(`[aria-label="Pages of files"]`)).toBe(null)
      expect(document.querySelector(`[data-e2e=admin-group-files-usage]`)).toBe(null)
      expect(document.querySelector(`[data-e2e=admin-group-file-notice]`)).toBe(null)
      const refused = document.querySelector(`[data-e2e=admin-group-files-refused]`)
      expect(refused).not.toBe(null)
      const status = refused?.querySelector(`[role=status]`)
      expect(status?.textContent).toBe(`Files are hidden in the public demo.`)
      expect(document.querySelector(`[role=status] [role=status]`)).toBe(null)
      expect(document.body.textContent).not.toContain(`No files yet.`)
      await act(() => render(null, root!))
      document.body.innerHTML = ``
      root = null
    }
  })

  it(`shows the demo files message when the API refuses them with DEMO_REFUSED`, async () => {
    const generic = `The public demo's admin account can't do this.`
    await openGroup(new Set([`groups`, `notes`, `attachments`, `files`]), {
      answer: { ...detail, counts: { ...detail.counts, files: 3 } },
      files: () => ({
        ok: false,
        status: 403,
        error: { status: 403, message: generic, reason: `DEMO_REFUSED` },
      }),
    })

    const refused = document.querySelector(`[data-e2e=admin-group-files-refused]`)
    expect(refused).not.toBe(null)
    expect(refused?.querySelector(`[role=status]`)?.textContent)
      .toBe(`Files are hidden in the public demo.`)
    expect(document.querySelector(`[role=status] [role=status]`)).toBe(null)
    expect(document.body.textContent).not.toContain(generic)
    expect(document.querySelector(`[role=search]`)).toBe(null)
    expect(document.querySelector(`[data-e2e=admin-group-files-error]`)).toBe(null)
  })

  it(`replaces pending files with the demo message once demoAdmin turns true`, async () => {
    const demoAdmin = signal<boolean | undefined>(undefined)
    await openGroup(new Set([`groups`, `notes`, `attachments`, `files`]), {
      demoAdmin,
      answer: { ...detail, counts: { ...detail.counts, files: 3 } },
      files: () => new Promise(() => {}),
    })

    expect(document.querySelector(`[aria-label="Loading the files"]`) !== null).toBe(true)
    expect(document.querySelector(`[role=search]`) !== null).toBe(true)

    await act(() => {
      demoAdmin.value = true
    })

    expect(document.querySelector(`[aria-label="Loading the files"]`) !== null).toBe(false)
    expect(document.querySelector(`[role=search]`) !== null).toBe(false)
    expect(
      document.querySelector(`[data-e2e=admin-group-files-refused] [role=status]`)?.textContent,
    )
      .toBe(`Files are hidden in the public demo.`)
  })

  it(`does not fetch files a second time when demoAdmin turns false`, async () => {
    const demoAdmin = signal<boolean | undefined>(undefined)
    const { paths } = await openGroup(new Set([`groups`, `notes`, `attachments`, `files`]), {
      demoAdmin,
      answer: { ...detail, counts: { ...detail.counts, files: 3 } },
      files: () => new Promise(() => {}),
    })

    expect(asked(paths, `/files`)).toHaveLength(1)

    await act(() => {
      demoAdmin.value = false
    })
    await settle()

    expect(asked(paths, `/files`)).toHaveLength(1)
  })
})
