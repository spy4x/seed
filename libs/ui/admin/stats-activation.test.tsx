/**
 * The Stats screen's "From sign-up to upgrade" card, driven in a browser DOM (happy-dom): where it
 * stands beside the website's numbers, and every state of each half.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import type {
  ActivationStatsResponse,
  AdminStatsResponse,
  WebsiteStatsReport,
  WebsiteStatsResponse,
} from "@domain/identity"
import { AdminStatsScreen, type AdminStatsScreenProps } from "./stats-screen.tsx"
import { ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"
import { I18nContext } from "@spy4x/preact-ui/i18n"

const window = new Window({ url: "http://admin.localhost/stats" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  location: globalThis.location,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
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

async function mount(node: VNode): Promise<HTMLElement> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(node, root!))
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

async function clickOn(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

const CARD = "[data-e2e=admin-stats-activation]"

const report: WebsiteStatsReport = {
  days: 30,
  visits: { current: 140, previous: 100 },
  orderClicks: { current: 7, previous: 7 },
  orderRate: { current: 5, previous: 7 },
  fewVisits: false,
  source: null,
  perDay: [],
  previousPerDay: [],
  sources: [],
  hasSources: false,
  items: { mostOrdered: [], viewedNotOrdered: [] },
  channels: [],
  minSourceVisits: 20,
  minItemViews: 10,
}

const website = (
  visits = 140,
  stale = false,
): WebsiteStatsResponse => ({
  state: "ready",
  umamiUrl: "https://umami.example.com/websites/w1",
  report: { ...report, visits: { current: visits, previous: 0 } },
  updatedAt: new Date(Date.now() - 3_600_000).toISOString(),
  stale,
})

const websiteOff: WebsiteStatsResponse = { state: "off", missing: ["MPA_UMAMI_WEBSITE_ID"] }

type Ready = Extract<ActivationStatsResponse, { state: "ready" }>

const funnel = (overrides: Partial<Ready> = {}): Ready => ({
  state: "ready",
  steps: [
    { step: "signed-up", count: 120, share: 100 },
    { step: "first-note", count: 54, share: 45 },
    { step: "invited-member", count: 18, share: 15 },
    { step: "trial-started", count: 12, share: 10 },
    { step: "upgraded", count: 6, share: 5 },
  ],
  updatedAt: new Date(Date.now() - 60_000).toISOString(),
  stale: false,
  sample: false,
  ...overrides,
})

const appOff: ActivationStatsResponse = { state: "off", missing: ["SPA_UMAMI_WEBSITE_ID"] }

function props(
  calls: unknown[][],
  half: WebsiteStatsResponse,
  activation: ActivationStatsResponse,
  overrides: Partial<AdminStatsScreenProps> = {},
): AdminStatsScreenProps {
  const response: AdminStatsResponse = { ...half, activation }
  return {
    days: 30,
    source: null,
    response,
    pending: false,
    error: null,
    onPeriod: (days) => calls.push(["period", days]),
    onSource: (source) => calls.push(["source", source]),
    onRefresh: (fresh) => calls.push(["refresh", fresh]),
    ...overrides,
  }
}

const screen = (
  half: WebsiteStatsResponse,
  activation: ActivationStatsResponse,
  calls: unknown[][] = [],
) => mount(<AdminStatsScreen {...props(calls, half, activation)} />)

/** The page's blocks in reading order, those of `selectors` that are on it. */
function order(selectors: Record<string, string>): string[] {
  const all = [...document.querySelectorAll(Object.values(selectors).join(","))]
  return all.map((element) =>
    Object.keys(selectors).find((name) => element.matches(selectors[name]))!
  )
}

const rows = () =>
  [...document.querySelectorAll(`${CARD} tbody tr`)].map((row) => [
    row.querySelector("th span")!.textContent,
    ...[...row.querySelectorAll("td")].map((cell) => cell.textContent),
  ])

describe("where the card stands", () => {
  const blocks = {
    sources: "[data-e2e=admin-stats-sources-list]",
    card: CARD,
    items: "[data-e2e=admin-stats-items]",
    empty: "[data-e2e=admin-stats-empty]",
    off: "[data-e2e=admin-stats-off]",
    problem: "[data-e2e=admin-stats-unreachable]",
  }
  const down: WebsiteStatsResponse = { state: "unreachable", umamiUrl: "https://u.example.com" }

  for (
    const [name, half, activation, expected] of [
      [
        "between the sources and the items of a visited website",
        website(),
        funnel(),
        ["sources", "card", "items"],
      ],
      [
        "in that place while it is off",
        website(),
        appOff,
        ["sources", "card", "items"],
      ],
      ["above a website nobody visited", website(0), funnel(), ["card", "empty"]],
      ["above a website that is off", websiteOff, funnel(), ["card", "off"]],
      ["above a website with a problem", down, funnel(), ["card", "problem"]],
      ["below a website nobody visited while it is off", website(0), appOff, ["empty", "card"]],
      ["below a website that is off while it is off", websiteOff, appOff, ["off", "card"]],
      [
        "below a website with a problem while it has one",
        down,
        { state: "unreachable" },
        ["problem", "card"],
      ],
    ] as const
  ) {
    it(`stands ${name}`, async () => {
      await screen(half, activation)
      expect(order(blocks)).toEqual([...expected])
    })
  }
})

describe("the card's numbers", () => {
  it("lists the five steps in order with counts and shares, under a labelled heading", async () => {
    await screen(websiteOff, funnel())
    const section = find(CARD)
    expect(section.tagName).toBe("SECTION")
    const heading = find(`#${section.getAttribute("aria-labelledby")}`)
    expect([heading.tagName, heading.textContent]).toEqual(["H2", "From sign-up to upgrade"])
    expect(section.querySelectorAll("h2, h3, h4").length).toBe(1)
    expect(rows()).toEqual([
      ["Signed up", "120", "100.0%"],
      ["Wrote a first note", "54", "45.0%"],
      ["Invited a member", "18", "15.0%"],
      ["Started a trial", "12", "10.0%"],
      ["Upgraded a group", "6", "5.0%"],
    ])
    expect(section.textContent).toContain("compared with sign-ups.")
    expect(section.textContent).toContain("Counts for the period")
    expect(section.textContent).toContain(
      "Trial starts and upgrades are separate browser events; each checkout counts once, and neither proves payment was collected.",
    )
    expect(section.textContent).not.toContain("Sample numbers")
    expect(section.textContent).not.toContain("Nothing counted")
  })

  it("keeps the five rows at zero, with no share, and says nothing was counted", async () => {
    const zero = funnel({
      steps: funnel().steps.map((step) => ({ ...step, count: 0, share: null })),
    })
    await screen(websiteOff, zero)
    expect(rows().map((row) => row.slice(1))).toEqual(Array(5).fill(["0", "–"]))
    expect(find(CARD).textContent).toContain("Nothing counted in this period yet.")
    expect(find(CARD).textContent).toContain("Counts for the period")
  })

  it("says the demo's numbers are sample ones and keeps the plain subtitle", async () => {
    await screen(websiteOff, funnel({ sample: true }))
    expect(find(CARD).textContent).toContain("Sample numbers. The demo doesn't count")
    expect(find("h1").parentElement!.parentElement!.textContent).not.toContain("updated")
  })

  it("dates the page by its own numbers while the website has none", async () => {
    await screen(websiteOff, funnel())
    expect(document.body.textContent).toContain("updated 1 minute ago")
  })

  it("leaves the website's time on a page where both have numbers", async () => {
    await screen(website(), funnel())
    expect(document.body.textContent).toContain("updated 1 hour ago")
    expect(document.body.textContent).not.toContain("updated 1 minute ago")
  })

  it("keeps the period picker, gives feedback and asks for another period in the demo", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminStatsScreen
        {...props(calls, websiteOff, funnel({ sample: true }), { pending: true })}
      />,
    )
    expect(find("[data-e2e=admin-stats-body]").getAttribute("aria-busy")).toBe("true")
    const ninety = [...find("[role=radiogroup]").querySelectorAll("[role=radio]")]
      .find((radio) => radio.textContent?.includes("90"))!
    await clickOn(ninety)
    expect(calls).toEqual([["period", 90]])
  })

  it("shows a failed read while the website's half is off", async () => {
    await mount(
      <AdminStatsScreen {...props([], websiteOff, funnel(), { error: "no network" })} />,
    )
    expect(find("[data-e2e=admin-stats-body]").textContent).toContain("Couldn't load the stats.")
  })

  it("hides the picker and the menu only when both halves are off", async () => {
    await screen(websiteOff, appOff)
    expect(has("[role=radiogroup]")).toBe(false)
    expect(has("button[aria-label='More actions']")).toBe(false)
    for (const [half, activation] of [[websiteOff, funnel()], [website(), appOff]] as const) {
      await screen(half, activation)
      expect(has("[role=radiogroup]")).toBe(true)
      expect(has("button[aria-label='More actions']")).toBe(true)
    }
  })
})

describe("the card's stale warning", () => {
  it("warns once, with its own retry, when only its numbers are old", async () => {
    const calls: unknown[][] = []
    await screen(website(), funnel({ stale: true }), calls)
    const warnings = document.querySelectorAll("[role=status]")
    expect(warnings.length).toBe(1)
    expect(find(CARD).contains(warnings[0] as unknown as Node)).toBe(true)
    expect(warnings[0].textContent).toContain("Umami isn't responding right now.")
    await clickOn(warnings[0].querySelector("button")!)
    expect(calls).toEqual([["refresh", true]])
  })

  it("leaves the warning to the page when the page has one", async () => {
    await screen(website(140, true), funnel({ stale: true }))
    expect(document.querySelectorAll("[role=status]").length).toBe(1)
    expect(find(CARD).querySelector("[role=status]")).toBe(null)
  })
})

describe("the card without numbers", () => {
  const paragraphs = () => [...find(CARD).querySelectorAll("p")].map((p) => p.textContent)
  const bare = () => {
    expect(paragraphs().length).toBe(1)
    expect(has(`${CARD} table`)).toBe(false)
    expect(find(CARD).textContent).not.toContain("compared with sign-ups")
    expect(find(CARD).querySelector("h2")!.textContent).toBe("From sign-up to upgrade")
  }

  it("names the missing settings and links to the app events setup while off", async () => {
    await screen(website(), {
      state: "off",
      missing: ["UMAMI_API_TOKEN", "SPA_UMAMI_WEBSITE_ID"],
    })
    bare()
    expect(paragraphs()[0]).toContain("UMAMI_API_TOKEN and SPA_UMAMI_WEBSITE_ID")
    const setup = find<HTMLAnchorElement>(`${CARD} a`)
    expect(setup.getAttribute("href")).toContain("docs/analytics.md#the-apps-events")
    expect(setup.textContent).toContain("Read the app events setup")
    expect(find(CARD).querySelectorAll("a, button").length).toBe(1)
  })

  it("offers one retry while Umami does not answer", async () => {
    const calls: unknown[][] = []
    await screen(website(), { state: "unreachable" }, calls)
    bare()
    expect(paragraphs()[0]).toContain("Umami isn't responding")
    await clickOn(find(`${CARD} button`))
    expect(calls).toEqual([["refresh", true]])
  })

  for (
    const [state, text] of [
      ["token-refused", "Umami rejected the token"],
      ["unknown-website", "the ID in SPA_UMAMI_WEBSITE_ID"],
    ] as const
  ) {
    it(`says what to do for ${state}`, async () => {
      await screen(website(), { state })
      bare()
      expect(paragraphs()[0]).toContain(text)
      expect(has(`${CARD} a, ${CARD} button`)).toBe(false)
    })
  }

  for (const state of ["token-refused", "unreachable"] as const) {
    it(`says only that the reason is the same when both halves are ${state}`, async () => {
      await screen({ state, umamiUrl: "https://u.example.com" }, { state })
      bare()
      expect(paragraphs()[0]).toBe("No numbers here either, for the same reason as above.")
      expect(has(`${CARD} a, ${CARD} button`)).toBe(false)
    })
  }

  it("names its own unknown website though the public one is unknown too", async () => {
    await screen(
      { state: "unknown-website", umamiUrl: "https://u.example.com" },
      { state: "unknown-website" },
    )
    expect(paragraphs()[0]).toContain("SPA_UMAMI_WEBSITE_ID")
  })
})

describe("the card in en-XA", () => {
  for (
    const [name, activation] of [
      ["numbers", funnel({ sample: true })],
      ["off state", appOff],
    ] as const
  ) {
    it(`shows no English outside the catalog in its ${name}`, async () => {
      await mount(
        <I18nContext.Provider value={ADMIN_PSEUDO}>
          <AdminStatsScreen {...props([], website(), activation)} />
        </I18nContext.Provider>,
      )
      expect(englishLeft(find(CARD), [`SPA_UMAMI_WEBSITE_ID`])).toEqual([])
    })
  }
})
