/**
 * The SPA with the notes example off (`SPA_NOTES=false`, docs/start-a-product.md): every piece that
 * could lead a person to the notes is checked here, so one coming back fails this file.
 * The tags and the API tokens stay, so each piece that leads to them is checked to stay too.
 * The screens' own tests check what each draws with `notes={false}` (`libs/ui`).
 */
import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import { renderToString } from "preact-render-to-string"
import { Router } from "wouter-preact"
import type { User } from "@domain/identity"
import { GroupRole } from "@domain/groups"
import { NOTE_WIDGET_IDS } from "@domain/notes"
import { OVERVIEW_WIDGETS, overviewWidgets } from "@ui/overview/overview-widgets.ts"
import {
  homePath,
  isProfileSection,
  NOTE_PATHS,
  OVERVIEW_PATHS,
  readNext,
  TAG_PATHS,
} from "@ui/shell/progressive.tsx"
import { configureModules, notesOn, offlineNotes, offlineTags } from "./modules.ts"
import { loadRuntimeConfig } from "./runtime-config.ts"
import { AppShell } from "./views/AppShell.tsx"
import { type Landing, landingPath } from "./views/HomeView.tsx"
import { spaShortcutRows } from "./views/shortcuts.ts"
import { isMembersOnlyPath, SPA_ROUTE_PATHS, spaRoutePaths } from "./views/spa-paths.ts"
import { groupsStore } from "./state/groups.ts"
import { selectionStore } from "./state/selection.ts"
import { newNoteStore } from "./state/new-note.ts"
import type { NotesDependencies } from "./state/notes.ts"
import type { TagsDependencies } from "./state/tags.ts"
import { createOnboardingStore } from "./state/onboarding.ts"
import { onboardingSteps, tourSteps } from "@ui/overview/onboarding-card.tsx"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { paletteCommands, quickCreateRows } from "@ui/shell/palette-commands.ts"
import { GroupBillingPanel } from "@ui/billing/billing-screen.tsx"
import {
  BillingPeriod,
  BillingStatus,
  FREE_PLAN_ID,
  type GroupBilling,
  PLANS,
  PRO_PLAN_ID,
} from "@domain/billing"
import { OverviewView } from "./views/OverviewView.tsx"

/** An address of the notes example: the notes, or a group's old notes links. */
const NOTES_ADDRESS = /^\/notes(\/|$)|^\/groups\/[^/]+\/notes/
/** An address of the tags, which stay with the notes off. */
const TAGS_ADDRESS = /^\/tags(\/|$)/

afterEach(() => {
  configureModules({})
  groupsStore.reset()
})

/** `/config.json` answering `body`. */
function serving(body: string): typeof fetch {
  return (() => Promise.resolve(new Response(body))) as unknown as typeof fetch
}

describe("the notes switch", () => {
  it("is on unless the configuration says false or 0", async () => {
    const read = async (body: string) => {
      configureModules(await loadRuntimeConfig(serving(body)))
      return notesOn()
    }

    expect([await read(`{}`), await read(`{"notes":"true"}`)]).toEqual([true, true])
    expect([await read(`{"notes":"false"}`), await read(`{"notes":"0"}`)]).toEqual([false, false])
  })

  it("gives the notes store no device copy or queue while it is off, and the tags store keeps its own", async () => {
    let asked = 0
    let online = 0
    const current = () => {
      asked++
      return null
    }
    const notesServer = {
      fetchPage: () => {
        online++
        return Promise.resolve({ notes: [], nextCursor: null })
      },
    } as unknown as NotesDependencies
    const tagsServer = {
      fetchList: () => {
        online++
        return Promise.resolve([])
      },
    } as unknown as TagsDependencies
    const read = async () => {
      await offlineNotes(notesServer, current).fetchPage(`g-1`, null)
      await offlineTags(tagsServer, current).fetchList(`g-1`)
    }
    await read()
    const askedOn = asked
    configureModules({ notes: false })

    await read()

    // Off, only the tags ask for the layer; both fall back to the server, as no layer is open.
    expect([askedOn, asked, online]).toEqual([2, 3, 4])
  })
})

describe("the SPA with the notes off", () => {
  it("routes no notes or group notes address but every tags address, and every address with the notes on", () => {
    const tags = SPA_ROUTE_PATHS.filter((path) => TAGS_ADDRESS.test(path))

    expect(spaRoutePaths(true, true)).toEqual(SPA_ROUTE_PATHS)
    expect(SPA_ROUTE_PATHS.filter((path) => NOTES_ADDRESS.test(path)).length).toBe(5)
    expect(spaRoutePaths(false).filter((path) => NOTES_ADDRESS.test(path))).toEqual([])
    expect(tags).toEqual([`/tags`, `/tags/new`, `/tags/:tagId`])
    expect(spaRoutePaths(false).filter((path) => TAGS_ADDRESS.test(path))).toEqual(tags)
    expect(spaRoutePaths(false)).toContain(`/overview`)
  })

  it("offers Tags and New tag in the palette, but no Notes, New note or Import notes", () => {
    const ids = (notes?: boolean) =>
      paletteCommands({
        t: ENGLISH,
        locale: `en`,
        currentGroup: { id: `g`, name: `Home`, canWrite: true },
        online: true,
        theme: () => `system`,
        shortcuts: [],
        activityGroupId: null,
        pageCommands: [],
        guest: false,
        benchmark: false,
        canInstall: false,
        notes,
      }, () => {}).map((option) => option.id)
    const quick = (notes?: boolean) =>
      quickCreateRows({
        t: ENGLISH,
        locale: `en`,
        currentGroup: { id: `g`, name: `Home`, canWrite: true },
        online: true,
        theme: () => `system`,
        shortcuts: [],
        activityGroupId: null,
        pageCommands: [],
        guest: false,
        benchmark: false,
        canInstall: false,
        notes,
      }, `Groceries`).map((option) => option.id)
    const notesIds = [`action-notes`, `action-new-note`, `action-import-notes`]
    const tagIds = [`action-tags`, `action-new-tag`]

    expect([...notesIds, ...tagIds].filter((id) => ids().includes(id))).toEqual([
      ...notesIds,
      ...tagIds,
    ])
    expect(notesIds.filter((id) => ids(false).includes(id))).toEqual([])
    expect(tagIds.filter((id) => ids(false).includes(id))).toEqual(tagIds)
    expect(quick()).toEqual([`quick-create-note`, `quick-create-tag`, `quick-create-group`])
    expect(quick(false)).toEqual([`quick-create-tag`, `quick-create-group`])
  })

  it("offers the token and app pages, profile section and commands, as with the notes on", () => {
    const settings = (notes?: boolean) =>
      paletteCommands({
        t: ENGLISH,
        locale: `en`,
        currentGroup: null,
        online: true,
        theme: () => `system`,
        shortcuts: [],
        activityGroupId: null,
        pageCommands: [],
        guest: false,
        benchmark: false,
        canInstall: false,
        notes,
      }, () => {}).map((option) => option.id).filter((id) => /api-tokens|connect-app/.test(id))
    const offers = (notes: boolean) => ({
      routes: spaRoutePaths(notes).filter((path) => /^\/(tokens|apps)\/new$/.test(path)).length,
      signIn: isMembersOnlyPath(`/tokens/new`, notes) && isMembersOnlyPath(`/apps/new`, notes),
      section: isProfileSection(`api-tokens`),
      palette: settings(notes ? undefined : false).length,
    })

    // The token API stays on with the notes off: a product serves its own routes there.
    expect(offers(true)).toEqual({ routes: 2, signIn: true, section: true, palette: 2 })
    expect(offers(false)).toEqual(offers(true))
  })

  it("lands every signed-in person on the overview, never the notes", () => {
    const owner = { id: `g`, role: GroupRole.OWNER }
    const member = { id: `g`, role: GroupRole.VIEWER }
    const landings: Landing[] = [
      { signedIn: true, guest: false, groups: [owner], selectedGroupId: `g`, billing: null },
      { signedIn: true, guest: true, groups: null, selectedGroupId: null, billing: undefined },
      { signedIn: true, guest: false, groups: [member], selectedGroupId: `g`, billing: undefined },
      { signedIn: true, guest: false, groups: [], selectedGroupId: null, billing: undefined },
    ]

    const off = landings.map((landing) => landingPath({ ...landing, notes: false }))
    const on = landings.map((landing) => landingPath(landing))

    expect(off).toEqual(landings.map(() => OVERVIEW_PATHS.root))
    expect(on).toEqual(landings.map(() => NOTE_PATHS.list))
    expect(homePath(false)).toBe(OVERVIEW_PATHS.root)
  })

  it("sends a refused next to the overview, not the notes", () => {
    const next = new URLSearchParams(`next=%2F%2Fevil.example`)

    expect(readNext(next, homePath(false))).toBe(OVERVIEW_PATHS.root)
    expect(readNext(next)).toBe(NOTE_PATHS.list)
  })

  it("binds no note shortcut: no n, Undo, g n or New note dialog keys, but keeps g t", () => {
    const ports = {
      navigate: () => {},
      openShortcuts: () => {},
      openNewNote: () => {},
      openFeedback: () => {},
    }
    const keys = (notes?: boolean) =>
      spaShortcutRows({ ...ports, activityGroupId: `g`, notes }).map((row) => row.keys)

    const gone = [`n`, `mod+z`, `g n`, `enter`, `mod+enter`]
    expect(gone.filter((key) => keys().includes(key))).toEqual(gone)
    expect(gone.filter((key) => keys(false).includes(key))).toEqual([])
    expect(keys(false)).toContain(`g o`)
    expect([keys(), keys(false)].map((rows) => rows.includes(`g t`))).toEqual([true, true])
  })

  it("never registers token API calls for a member overview", () => {
    for (const notes of [true, false]) {
      expect(overviewWidgets(notes).map(({ id }) => id)).not.toContain(`api.calls`)
    }
  })

  it("registers no note widget on the overview", () => {
    const notes = new Set<string>(Object.values(NOTE_WIDGET_IDS))

    expect(overviewWidgets().map((widget) => widget.id)).toEqual(
      OVERVIEW_WIDGETS.map((widget) => widget.id),
    )
    expect(overviewWidgets(false).filter((widget) => notes.has(widget.id))).toEqual([])
  })

  it("draws a shell with no notes link, no Notes keys and no New note dialog", () => {
    const draw = () =>
      renderToString(
        <Router ssrPath={OVERVIEW_PATHS.root}>
          <AppShell user={{ id: 7, firstName: `Ada`, lastName: `L` } as User} wsStatus="open">
            <p>page</p>
          </AppShell>
        </Router>,
      )
    groupsStore.groups.value = [
      { id: `g`, name: `Home`, role: GroupRole.OWNER } as typeof groupsStore.groups.value[number],
    ]
    selectionStore.groupId.value = `g`
    // Open, as after `n`: a closed dialog draws nothing to find.
    newNoteStore.open.value = true

    const on = draw()
    configureModules({ notes: false })
    const off = draw()
    const hrefs = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1])

    expect(hrefs(on).filter((href) => NOTES_ADDRESS.test(href)).length).toBeGreaterThan(0)
    expect(on).toContain(`data-e2e="new-note-dialog"`)
    // The rail names each destination's `g` keys, from the same rows that bind them.
    expect(on).toContain(`>Notes (G then N)<`)
    expect(hrefs(off).filter((href) => NOTES_ADDRESS.test(href))).toEqual([])
    expect(off).not.toContain(`data-e2e="new-note-dialog"`)
    expect(hrefs(off)).toContain(OVERVIEW_PATHS.root)
    expect(off).not.toContain(`(G then N)`)
    expect(off).toContain(`>Overview (G then O)<`)
    // Tags is in the account menu with the notes on, and in the rail, with its keys, when off.
    expect(on).not.toContain(`>Tags (G then T)<`)
    expect(off).toContain(`>Tags (G then T)<`)
    expect(hrefs(on)).toContain(TAG_PATHS.list)
    // The rail's link and its phone tab, and no menu item.
    expect(hrefs(off).filter((href) => href === TAG_PATHS.list)).toHaveLength(2)
    newNoteStore.open.value = false
  })

  it("marks Tags in the rail on the tags pages, and nothing on an address the router refuses", () => {
    configureModules({ notes: false })
    // The rail and the phone tab bar each draw the entry: the set counts it once.
    const current = (path: string) => {
      const html = renderToString(
        <Router ssrPath={path}>
          <AppShell user={{ id: 7, firstName: `Ada`, lastName: `L` } as User} wsStatus="open">
            <p>page</p>
          </AppShell>
        </Router>,
      )
      const marks = [...html.matchAll(/<a[^>]*href="([^"]*)"[^>]*aria-current="(page|true)"/g)]
      return [...new Set(marks.map((match) => `${match[1]} ${match[2]}`))]
    }

    expect(current(TAG_PATHS.list)).toEqual([`/tags page`])
    expect(current(TAG_PATHS.new)).toEqual([`/tags true`])
    expect(current(TAG_PATHS.tag(`abc`))).toEqual([`/tags true`])
    expect(current(`/tagsx`)).toEqual([])
  })
})

describe("the first steps with the notes off", () => {
  /** A new person's steps: none done. */
  const NONE = {
    emailVerified: false,
    noteCreated: false,
    memberInvited: false,
    notificationsOn: false,
    twoFactorOn: false,
  }

  /** A store whose fake server says the person is new: nothing done, nothing dismissed. */
  async function newPerson() {
    const fresh = { steps: NONE, dismissed: false, tourSeen: false }
    const store = createOnboardingStore({
      query: () => Promise.resolve(fresh) as Promise<never>,
      command: () => Promise.resolve(fresh) as Promise<never>,
    })
    await store.open()
    return store
  }

  /** The overview of group `g`, owned by the person, with the first steps from `onboarding`. */
  function overview(onboarding: ReturnType<typeof createOnboardingStore>): string {
    groupsStore.groups.value = [
      { id: `g`, name: `Home`, role: GroupRole.OWNER } as typeof groupsStore.groups.value[number],
    ]
    selectionStore.groupId.value = `g`
    return renderToString(
      <Router ssrPath={OVERVIEW_PATHS.group(`g`)}>
        <OverviewView groupId="g" onboarding={onboarding} />
      </Router>,
    )
  }

  it("draws them on the overview, with no note step, and leaves the overview alone with the notes on", async () => {
    const onboarding = await newPerson()

    const on = overview(onboarding)
    configureModules({ notes: false })
    const off = overview(onboarding)

    expect(on).not.toContain(`data-e2e="onboarding"`)
    // Under the page header and above the page's content, as above the notes list.
    const at = (e2e: string) => off.indexOf(`data-e2e="${e2e}"`)
    expect(at(`page-header`)).toBeLessThan(at(`onboarding`))
    expect(at(`onboarding`)).toBeLessThan(at(`overview-no-widgets`))
    expect(off).not.toContain(ENGLISH.t(`OnboardingCard.noteTitle`))
    expect(off).not.toContain(ENGLISH.t(`OnboardingCard.inviteText`))
    expect(off).toContain(ENGLISH.t(`OnboardingCard.inviteTextPlain`))
  })

  it("offers no step or tour stop that leads to the notes", () => {
    const steps = onboardingSteps(ENGLISH, NONE, `g`, undefined, false, false)
    const guest = onboardingSteps(ENGLISH, NONE, `g`, undefined, true, false)
    const hrefs = [...steps, ...guest].map((step) => step.action?.href ?? ``)
    const targets = tourSteps(ENGLISH, false).map((step) => String(step.target))

    expect(steps.map((step) => step.id)).not.toContain(`note`)
    expect(guest.map((step) => step.id)).toEqual([`keep`])
    expect(hrefs.filter((href) => NOTES_ADDRESS.test(href))).toEqual([])
    expect(targets.filter((target) => target.includes(`"${NOTE_PATHS.list}"`))).toEqual([])
    expect(tourSteps(ENGLISH).map((step) => step.target)).toContain(
      `[data-e2e="rail-shell-rail"] a[href="${NOTE_PATHS.list}"]`,
    )
  })
})

describe("the data export with the notes off", () => {
  it("says in the search palette that the file holds the profile and groups, not notes", () => {
    const detail = (notes?: boolean) =>
      paletteCommands({
        t: ENGLISH,
        locale: `en`,
        currentGroup: null,
        online: true,
        theme: () => `system`,
        shortcuts: [],
        activityGroupId: null,
        pageCommands: [],
        guest: false,
        benchmark: false,
        canInstall: false,
        notes,
      }, () => {}).find((option) => option.id === `action-download-data`)?.detail

    expect(detail()).toBe(`A ZIP of your account data, including profile, groups and notes`)
    expect(detail(false)).toBe(`A ZIP of your account data, including profile and groups`)
  })
})

describe("the billing screen with the notes off", () => {
  it("shows no plan line about notes, tags, files or attachments, though the plans list them", () => {
    const free: GroupBilling = {
      enabled: true,
      planId: FREE_PLAN_ID,
      ownerPlanId: null,
      status: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      cancelAt: null,
      trialEnd: null,
      notice: null,
      owned: false,
      canManage: true,
      subscribed: false,
      hasCustomer: false,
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
    const pro: GroupBilling = {
      ...free,
      planId: PRO_PLAN_ID,
      status: BillingStatus.Active,
      currentPeriodEnd: new Date(`2026-11-04T00:00:00Z`),
      subscribed: true,
      hasCustomer: true,
      seatPrice: { seats: 2, amount: 900, currency: `EUR`, period: BillingPeriod.Monthly },
      period: BillingPeriod.Monthly,
    }
    const names = /\bnotes?\b|\btags?\b|\bfiles?\b|\battachments?\b/i
    const text = (billing: GroupBilling) =>
      renderToString(
        <GroupBillingPanel
          groupId="g"
          groupName="Home"
          billing={billing}
          memberCount={2}
          ownerName="Ada"
          trial={{ enabled: true, used: false, groupId: null, groupName: null, days: 14 }}
          now={new Date(`2026-10-21T12:00:00Z`)}
        />,
      ).replace(/<[^>]*>/g, ` `)
    configureModules({ notes: false })

    // The catalog's own lines name them, so a screen that showed them would fail here.
    expect(PLANS.flatMap((plan) => plan.features).some((line) => names.test(line))).toBe(true)
    for (
      const billing of [free, pro, { ...free, canManage: false }, { ...pro, canManage: false }]
    ) {
      expect(text(billing)).toContain(`Home`)
      expect(text(billing)).not.toMatch(names)
    }
  })
})
