/**
 * The System screen, driven in a browser DOM (happy-dom): each card's state, and the queue
 * card's way to the Jobs module.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import { AdminHealth, type AdminSystemSnapshot } from "@domain/identity"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { AdminSystemScreen, type AdminSystemScreenProps } from "./system-screen.tsx"
import { ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"

const window = new Window({ url: "http://admin.localhost/system" })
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
    // A link hands a click to `navigate` only for an address of the page's own origin.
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

async function click(selector: string): Promise<void> {
  await act(() => {
    find(selector).dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

/** The word on a card's badge: `ok`, `warning` or `error`. */
function state(card: string): string | null | undefined {
  return document.querySelector(`[data-e2e=${card}] [data-health]`)?.getAttribute("data-health")
}

const snapshot: AdminSystemSnapshot = {
  health: AdminHealth.ERROR,
  checkedAt: "2026-10-16T09:00:00.000Z",
  database: {
    health: AdminHealth.OK,
    reachable: true,
    latencyMs: 3,
    sizeBytes: 9_437_184,
    version: "18.6",
    startedAt: "2026-10-10T00:00:00.000Z",
  },
  cache: { health: AdminHealth.ERROR, reachable: false, latencyMs: 2000 },
  fileStore: { health: AdminHealth.OK, reachable: true, latencyMs: 4 },
  queue: {
    health: AdminHealth.WARNING,
    due: 1,
    oldestDueAt: "2026-10-16T08:50:00.000Z",
    scheduled: 2,
    running: 0,
    retrying: 0,
    failed: 2,
  },
  backup: { health: AdminHealth.OK, succeededAt: "2026-10-16T03:00:00.000Z" },
  migrations: {
    health: AdminHealth.OK,
    applied: 60,
    latest: "2026_11_14_0001_backup_status",
    latestAt: "2026-10-15T00:00:00.000Z",
  },
  build: {
    version: "v1.2.3",
    commit: "abc1234def5678",
    runtime: "Deno/2.9.7",
    startedAt: "2026-10-16T08:00:00.000Z",
  },
  signUp: "open",
  botCheck: false,
  integrations: { billing: `stripe`, mail: `partialMail`, catalogAi: `catalogOff` },
}

function props(
  calls: unknown[][],
  overrides: Partial<AdminSystemScreenProps> = {},
): AdminSystemScreenProps {
  return {
    snapshot,
    error: null,
    pending: false,
    onRefresh: () => calls.push(["refresh"]),
    navigate: (href) => calls.push(["navigate", href]),
    ...overrides,
  }
}

describe("system screen", () => {
  it(`labels configured, incomplete, disabled and unreported integrations in words`, async () => {
    await mount(<AdminSystemScreen {...props([])} />)
    const card = find(`[data-e2e=admin-system-integrations]`)
    expect(card.textContent).toContain(`APIs and paid features`)
    const rows = [...card.querySelectorAll(`dl > div`)].map((row) =>
      [...row.children].map((cell) => cell.textContent)
    )
    expect(rows).toContainEqual([`Billing`, `On`, `Stripe is configured.`])
    expect(rows).toContainEqual([
      `Outgoing email`,
      `Incomplete`,
      `Some SMTP settings are missing or invalid.`,
    ])
    expect(rows).toContainEqual([`AI drafts for catalog posts`, `Off`, `The catalog is off.`])
    expect(rows).toContainEqual([
      `App reports`,
      `Unknown`,
      `The server didn’t report this setting.`,
    ])
  })

  it("badges each part of the stack OK, Warning or Error, in words", async () => {
    await mount(<AdminSystemScreen {...props([])} />)

    expect(state("admin-system-database")).toBe("ok")
    expect(state("admin-system-cache")).toBe("error")
    expect(state("admin-system-files")).toBe("ok")
    expect(find("[data-e2e=admin-system-files]").textContent).toContain("Yes, in 4 ms")
    expect(state("admin-system-queue")).toBe("warning")
    expect(state("admin-system-backup")).toBe("ok")
    expect(state("admin-system-migrations")).toBe("ok")
    expect(find("[data-e2e=admin-system-cache]").textContent).toContain("Error")
    expect(find("[data-e2e=admin-system-summary]").textContent).toContain("Something is broken")
  })

  it("shows the file store as off, with no badge and no reachability, while files are off", async () => {
    await mount(
      <AdminSystemScreen {...props([], { snapshot: { ...snapshot, fileStore: null } })} />,
    )

    const card = find("[data-e2e=admin-system-files]")
    expect(state("admin-system-files")).toBeUndefined()
    expect(card.textContent).toContain("Off: this server runs without files (FILES=false).")
    expect(card.textContent).not.toContain("Reachable")
  })

  it("writes the database's size in the operator's region format", async () => {
    const russian = createFormatters({ locale: `ru-RU`, timeZone: `UTC` })
    await mount(
      <FormatContext.Provider value={russian}>
        <AdminSystemScreen {...props([])} />
      </FormatContext.Provider>,
    )

    expect(find("[data-e2e=admin-system-database]").textContent).toContain("9 МБ")
  })

  it("shows the database's size, the newest migration and the build", async () => {
    await mount(<AdminSystemScreen {...props([])} />)

    expect(find("[data-e2e=admin-system-database]").textContent).toContain("9 MB")
    expect(find("[data-e2e=admin-system-migrations]").textContent).toContain(
      "2026_11_14_0001_backup_status",
    )
    const build = find("[data-e2e=admin-system-build]").textContent
    expect(build).toContain("v1.2.3")
    expect(build).toContain("abc1234def56")
    expect(build).not.toContain("abc1234def5678")
  })

  for (
    const [signUp, words] of [["open", "Open to anyone"], ["invite", "By invitation only"]] as const
  ) {
    it(`shows sign-up as "${words}" on a server whose sign-up is ${signUp}`, async () => {
      await mount(<AdminSystemScreen {...props([], { snapshot: { ...snapshot, signUp } })} />)

      const row = find("[data-e2e=admin-system-sign-up]")
      expect(row.getAttribute("data-sign-up")).toBe(signUp)
      expect(row.textContent).toBe(words)
      expect(find("[data-e2e=admin-system-build]").textContent).toContain("Sign-up")
    })
  }

  for (const [botCheck, words] of [[true, "On"], [false, "Off"]] as const) {
    it(`shows the bot check as "${words}" on a server whose Turnstile keys are ${botCheck ? "set" : "unset"}`, async () => {
      await mount(<AdminSystemScreen {...props([], { snapshot: { ...snapshot, botCheck } })} />)

      const row = find("[data-e2e=admin-system-bot-check]")
      expect(row.getAttribute("data-bot-check")).toBe(String(botCheck))
      expect(row.textContent).toBe(words)
      expect(find("[data-e2e=admin-system-build]").textContent).toContain("Bot check")
    })
  }

  it("gives the migrations card both columns, last, so a long migration name has room", async () => {
    await mount(<AdminSystemScreen {...props([])} />)

    const cards = [...document.querySelectorAll("[data-e2e=admin-system-cards] > [data-e2e]")]
    const wide = cards.filter((card) => card.getAttribute("class")?.includes("lg:col-span-2"))
    expect(wide.map((card) => card.getAttribute("data-e2e"))).toEqual(["admin-system-migrations"])
    expect(cards.at(-1)?.getAttribute("data-e2e")).toBe("admin-system-migrations")
  })

  it("caps the migrations card's fact list so each label sits beside its value", async () => {
    await mount(<AdminSystemScreen {...props([])} />)

    const list = find("[data-e2e=admin-system-migrations] [data-e2e=fact-list]")
    expect(list.getAttribute("class")).toContain("max-w-xl")
  })

  it("gives desktop fact labels room so labels stay on one line", async () => {
    await mount(<AdminSystemScreen {...props([])} />)

    const lists = [
      ...document.querySelectorAll("[data-e2e=admin-system-cards] [data-e2e=fact-list]"),
    ]
    expect(lists.length).toBeGreaterThan(0)
    for (const list of lists) {
      const classes = list.getAttribute("class") ?? ""
      expect(classes).toContain("sm:[&>div]:grid-cols-[minmax(10rem,auto)_minmax(0,1fr)]")
      expect(classes).toContain("sm:[&_dd]:col-start-2")
      expect(classes).toContain("sm:[&_dd]:col-end-3")
    }
  })

  it("breaks migration names at separators so narrow screens never split a word", async () => {
    await mount(<AdminSystemScreen {...props([])} />)

    const newest = find("[data-e2e=admin-system-newest-migration]")
    expect(newest.textContent).toBe("2026_11_14_0001_backup_status")
    expect(newest.innerHTML).toBe("2026_<wbr>11_<wbr>14_<wbr>0001_<wbr>backup_<wbr>status")

    const none = {
      ...snapshot,
      migrations: { ...snapshot.migrations, latest: null, latestAt: null },
    }
    await mount(<AdminSystemScreen {...props([], { snapshot: none })} />)
    expect(has("[data-e2e=admin-system-newest-migration]")).toBe(false)
    expect(find("[data-e2e=admin-system-migrations]").textContent).toContain("None")
  })

  it("aligns numeric facts to the end of their column with tabular digits", async () => {
    await mount(<AdminSystemScreen {...props([])} />)

    const queueValues = [
      ...document.querySelectorAll(
        "[data-e2e=admin-system-queue] dl > div > dd:first-of-type > span",
      ),
    ]
    expect(queueValues.map((el) => el.textContent)).toEqual(["1", "0", "0", "2", "2"])
    for (const el of queueValues) {
      const classes = el.getAttribute("class") ?? ""
      expect(classes).toContain("tabular-nums")
      expect(classes).toContain("sm:text-end")
      expect(classes).toContain("block")
    }
    const oldestHint = find(
      "[data-e2e=admin-system-queue] dl > div:first-child > dd:nth-of-type(2)",
    )
    expect(oldestHint.textContent).toContain("oldest")

    const applied = find("[data-e2e=admin-system-migrations] dl > div:first-child > dd > span")
    expect(applied.textContent).toBe("60")
    expect(applied.getAttribute("class")).toContain("tabular-nums")
    expect(applied.getAttribute("class")).toContain("sm:text-end")
  })

  it("gives Open Jobs a touch target and bottom space so it clears the phone tab bar", async () => {
    await mount(<AdminSystemScreen {...props([])} />)

    const link = find("[data-e2e=admin-system-open-jobs]")
    const classes = link.getAttribute("class") ?? ""
    expect(classes).toContain("min-h-11")
    expect(classes).toContain("mb-4")
    expect(classes).toContain("md:mb-0")
    expect(classes).toContain("scroll-mb-6")
  })

  it("opens Jobs at its failed runs from the queue card while any failed", async () => {
    const calls: unknown[][] = []
    await mount(<AdminSystemScreen {...props(calls)} />)
    expect(find("[data-e2e=admin-system-open-jobs]").getAttribute("href")).toBe(
      "/jobs?state=failed",
    )
    await click("[data-e2e=admin-system-open-jobs]")
    expect(calls).toEqual([["navigate", "/jobs?state=failed"]])

    const healthy = { ...snapshot, queue: { ...snapshot.queue, failed: 0 } }
    await mount(<AdminSystemScreen {...props([], { snapshot: healthy })} />)
    expect(find("[data-e2e=admin-system-open-jobs]").getAttribute("href")).toBe("/jobs")
  })

  it("shows queue counts that were not read as unknown, and links to all jobs", async () => {
    const unread = {
      ...snapshot,
      queue: {
        health: AdminHealth.WARNING,
        due: null,
        oldestDueAt: null,
        scheduled: null,
        running: null,
        retrying: null,
        failed: null,
      },
    }
    await mount(<AdminSystemScreen {...props([], { snapshot: unread })} />)

    const values = [
      ...document.querySelectorAll(
        "[data-e2e=admin-system-queue] dl > div > dd:first-of-type > span",
      ),
    ]
    expect(values.map((el) => el.textContent)).toEqual(Array(5).fill("Unknown"))
    for (const el of values) expect(el.getAttribute("class")).toContain("sm:text-end")
    expect(state("admin-system-queue")).toBe("warning")
    expect(find("[data-e2e=admin-system-open-jobs]").getAttribute("href")).toBe("/jobs")
  })

  it("lists no job cards: the jobs are the Jobs module's", async () => {
    await mount(<AdminSystemScreen {...props([])} />)

    expect(has("[data-e2e=admin-system-jobs]")).toBe(false)
    expect(has("[data-e2e=admin-system-failed]")).toBe(false)
  })

  it("reads the stack again on Check again", async () => {
    const calls: unknown[][] = []
    await mount(<AdminSystemScreen {...props(calls)} />)
    const button = find("[data-e2e=admin-system-refresh]")
    button.focus()
    await click("[data-e2e=admin-system-refresh]")
    await mount(<AdminSystemScreen {...props(calls, { pending: true })} />)
    expect(button.hasAttribute(`disabled`)).toBe(false)
    expect(button.getAttribute(`aria-disabled`)).toBe(`true`)
    await click("[data-e2e=admin-system-refresh]")
    await mount(<AdminSystemScreen {...props(calls)} />)
    expect(document.activeElement === button).toBe(true)

    expect(calls).toEqual([["refresh"]])
  })

  it("shows a loading state, then the error with a way to try again", async () => {
    const calls: unknown[][] = []
    await mount(<AdminSystemScreen {...props(calls, { snapshot: null })} />)
    expect(has("[data-e2e=admin-system-loading]")).toBe(true)

    await mount(<AdminSystemScreen {...props(calls, { snapshot: null, error: "Down." })} />)
    expect(has("[data-e2e=admin-system-loading]")).toBe(false)
    expect(find("[data-e2e=admin-system-error]").textContent).toContain("Down.")
  })

  it("keeps each part's hint after its list of facts, never inside it", async () => {
    await mount(<AdminSystemScreen {...props([])} />)

    expect(document.querySelectorAll("dl p")).toHaveLength(0)
    const hints = [...document.querySelectorAll("dl + p")].map((hint) => hint.textContent)
    expect(hints).toHaveLength(2)
  })
})

describe("system screen in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    const page = await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminSystemScreen {...props([])} />
      </I18nContext.Provider>,
    )
    expect(
      englishLeft(page, [
        `Postgres`,
        `Deno`,
        ...snapshot.migrations.latest!.split(/(?<=_)/),
        `abc1234def56`,
      ]),
    )
      .toEqual([])
    expect(page.textContent).toContain(ADMIN_PSEUDO.t(`AdminSystem.queueHint`, { count: 5 }))
  })
})
