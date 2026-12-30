/**
 * The first-steps card wired to its store, in a browser DOM (happy-dom): when the card is on the
 * page, and where keyboard focus is after Dismiss removes it.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import type { ApiResult } from "@spy4x/platform/api"
import type { Plan } from "@domain/billing"
import type { OnboardingStatus } from "@domain/identity"
import {
  TEST_FREE_PLAN,
  TEST_PRO_PLAN,
  testLimits,
} from "../../../../libs/domain/billing/test-plans.ts"
import { createBillingStore } from "../state/billing.ts"
import { createOnboardingStore } from "../state/onboarding.ts"
import type { PlanRefusalSources } from "./plan-refusals.ts"
import { selectionStore } from "../state/selection.ts"
import { demoMode } from "../state/demo.ts"
import { UserMFAStatus, UserRole } from "@domain/identity"
import { sessionState, type SessionUser } from "../state/session.ts"
import { configureModules } from "../modules.ts"
import { OnboardingView } from "./OnboardingView.tsx"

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
  "MutationObserver",
  "innerWidth",
  "innerHeight",
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)

beforeAll(() => {
  // Preact draws into `document`, the router reads `location` and `history`, and the library's
  // tour needs the rest (see `libs/ui/overview/onboarding.test.tsx`).
  Object.assign(
    globalThis,
    Object.fromEntries(NAMES.map((name) => {
      const value = (window as unknown as Record<string, unknown>)[name]
      return [
        name,
        typeof value === "function" && !/^[A-Z]/.test(name) ? value.bind(window) : value,
      ]
    })),
  )
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
})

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

/** A store over a fake server that holds one person's onboarding and may refuse to save. */
function storeOver(start: OnboardingStatus, { refuse = false } = {}) {
  let server = start
  const commands: string[] = []
  const reads = { count: 0 }
  const store = createOnboardingStore({
    query: () => {
      reads.count++
      return Promise.resolve(server) as Promise<never>
    },
    command: (name) => {
      commands.push(name)
      if (refuse) return Promise.reject(new Error("offline"))
      server = name === "onboarding.dismiss"
        ? { ...server, dismissed: true }
        : { ...server, tourSeen: true }
      return Promise.resolve(server) as Promise<never>
    },
  })
  return { store, commands, reads }
}

/** The card above the home page's heading, as the app's frame draws it; waits for the first read. */
async function mount(
  store: ReturnType<typeof createOnboardingStore>,
  planSources?: PlanRefusalSources,
): Promise<void> {
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(async () => {
    render(
      <main>
        <OnboardingView store={store} planSources={planSources} />
        <h1 tabIndex={-1}>Profile</h1>
      </main>,
      root!,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** Focuses the button with this name and presses it, then lets the server's answer land. */
async function press(name: string): Promise<void> {
  const button = [...window.document.querySelectorAll("button")]
    .find((b) => b.textContent?.trim() === name) as unknown as HTMLButtonElement | undefined
  if (!button) throw new Error(`The page has no "${name}" button`)
  button.focus()
  await act(async () => {
    button.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const cardShown = () => root!.querySelector("[data-e2e=onboarding]") !== null
const offerShown = () => root!.querySelector("[data-e2e=onboarding-tour-offer]") !== null
const focused = () => window.document.activeElement as unknown as HTMLElement

describe("OnboardingView", () => {
  it("shows the checklist to a new account and nothing to a person who dismissed it", async () => {
    await mount(storeOver(fresh).store)
    expect(cardShown()).toBe(true)
    await act(() => render(null, root!))
    root?.remove()

    await mount(storeOver({ ...fresh, dismissed: true }).store)
    expect(cardShown()).toBe(false)
  })

  it("ticks the invitation step in the public demo and explains why", async () => {
    const invite = () =>
      [...root!.querySelectorAll("li")].find((item) =>
        item.textContent?.includes("Invite someone to your group")
      )?.textContent ?? ""
    await mount(storeOver(fresh).store)
    expect(invite()).toContain("To do")
    await act(() => render(null, root!))
    root?.remove()

    demoMode.value = true
    try {
      await mount(storeOver(fresh).store)
      expect(invite()).toContain("Done")
      expect(invite()).toContain("Your sample group already has members.")
    } finally {
      demoMode.value = false
    }
  })

  it("removes the card on Dismiss, saves it and moves focus to the page's heading", async () => {
    const { store, commands } = storeOver(fresh)
    await mount(store)

    await press("Dismiss")

    expect(cardShown()).toBe(false)
    expect(commands).toEqual(["onboarding.dismiss"])
    expect(focused().tagName).toBe("H1")
  })

  it("brings the card back with a message when the dismiss could not be saved", async () => {
    await mount(storeOver(fresh, { refuse: true }).store)

    await press("Dismiss")

    expect(cardShown()).toBe(true)
    expect(root!.querySelector("[data-e2e=onboarding-error]")?.textContent).toContain(
      "Could not save that. Try again.",
    )
  })

  it("stops offering the tour after Skip the tour and saves that", async () => {
    const { store, commands } = storeOver(fresh)
    await mount(store)
    expect(offerShown()).toBe(true)

    await press("Skip the tour")

    expect(offerShown()).toBe(false)
    expect(cardShown()).toBe(true)
    expect(commands).toEqual(["onboarding.tour-seen"])
    expect(focused().textContent).toBe("Get started")
  })

  it("opens the tour on Take the tour and stops offering it once it is finished", async () => {
    const { store, commands } = storeOver(fresh)
    await mount(store)

    await press("Take the tour")
    expect(store.tourOpen.value).toBe(true)
    expect(focused().textContent).toBe("Notes")
    await press("Skip tour")

    expect(store.tourOpen.value).toBe(false)
    expect(offerShown()).toBe(false)
    expect(commands).toEqual(["onboarding.tour-seen"])
    expect(focused().textContent).toBe("Get started")
  })

  it("moves the tour to the next step and back", async () => {
    const { store } = storeOver(fresh)
    await mount(store)
    await press("Take the tour")

    await press("Next")
    expect(store.tourIndex.value).toBe(1)
    expect(focused().textContent).toBe("Groups")

    await press("Back")
    expect(store.tourIndex.value).toBe(0)
  })

  it("reads again on a hint while the page is open, and neither reads nor keeps the tour open after it is left", async () => {
    const { store, reads } = storeOver(fresh)
    await mount(store)
    await press("Take the tour")
    await act(() => store.hint())
    expect(reads.count).toBe(2)

    await act(() => render(null, root!))
    await store.hint()

    expect(reads.count).toBe(2)
    expect(store.tourOpen.value).toBe(false)
    expect(store.tourOffered.value).toBe(true)
  })

  it("links the invitation step to the selected group's Members tab and opens a step through the router", async () => {
    selectionStore.groupId.value = "g-9"
    try {
      const steps = { ...fresh.steps, emailVerified: true, noteCreated: true }
      await mount(storeOver({ ...fresh, steps }).store)
      const link = root!.querySelector(`a[href="/groups/g-9/members"]`)
      expect(link).not.toBe(null)

      const click = new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
      await act(() => void link!.dispatchEvent(click as never))

      expect(click.defaultPrevented).toBe(true)
      expect(window.location.pathname).toBe("/groups/g-9/members")
    } finally {
      selectionStore.groupId.value = null
      window.history.replaceState(null, "", "/")
    }
  })
})

describe("OnboardingView for a guest", () => {
  const before = sessionState.value
  afterEach(() => {
    sessionState.value = before
    demoMode.value = false
  })

  const at = new Date("2026-10-01T00:00:00Z")
  const user: SessionUser = {
    id: 1,
    firstName: "Ada",
    lastName: "Lovelace",
    mfa: UserMFAStatus.NOT_CONFIGURED,
    role: UserRole.VIEWER,
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
    lastLoginAt: at,
  }
  const signIn = (guestSince: Date | null) =>
    sessionState.value = { ...before, user: { ...user, guestSince } }
  const details = () => root!.querySelector("details")

  it("starts collapsed in the public demo and never asks to keep the account", async () => {
    signIn(new Date())
    demoMode.value = true
    await mount(storeOver(fresh).store)

    expect(details()?.open).toBe(false)
    expect(details()?.querySelector("summary")?.textContent).toBe("First steps")
    expect(root!.textContent).not.toContain("Keep your account")
    expect(root!.textContent).not.toContain("sign-in method")
    expect(root!.textContent).toContain("Write your first note")
  })

  it("stays open and asks to keep the account outside the demo", async () => {
    signIn(new Date())
    await mount(storeOver(fresh).store)

    expect(details() === null).toBe(true)
    expect(root!.textContent).toContain("Keep your account")
  })

  it("stays open for a signed-up account in the public demo", async () => {
    signIn(null)
    demoMode.value = true
    await mount(storeOver(fresh).store)

    expect(cardShown()).toBe(true)
    expect(details() === null).toBe(true)
  })

  it("opens by itself to show why a Dismiss was not saved", async () => {
    signIn(new Date())
    demoMode.value = true
    await mount(storeOver(fresh, { refuse: true }).store)

    await press("Dismiss")

    expect(details()?.open).toBe(true)
  })

  it("keeps the row open through the tour taken after a refused Dismiss, and gives focus to its heading", async () => {
    signIn(new Date())
    demoMode.value = true
    await mount(storeOver(fresh, { refuse: true }).store)
    await press("Dismiss")

    await press("Take the tour")
    expect(details()?.open).toBe(true)
    expect(focused().textContent).toBe("Notes")

    await press("Skip tour")
    expect(details()?.open).toBe(true)
    expect(focused().textContent).toBe("Get started")
  })

  describe("with no steps left to draw (notes off)", () => {
    beforeAll(() => {
      configureModules({ notes: false })
      signIn(new Date())
    })
    afterAll(() => configureModules({}))

    const offer = () => root!.querySelector("[data-e2e=onboarding-tour-offer]")
    const start = async (store = storeOver(fresh).store) => {
      signIn(new Date())
      demoMode.value = true
      await mount(store)
      return store
    }
    /** Presses one of the offer's two buttons, which must be on the page. */
    const answer = async (name: string) => {
      expect(offer()?.textContent).toContain(name)
      await press(name)
    }

    it("draws the tour offer alone, with both buttons and no folded row", async () => {
      await start()

      expect(offer()?.textContent).toContain("Take the tour")
      expect(offer()?.textContent).toContain("Skip the tour")
      for (const name of ["start", "skip"]) {
        const button = root!.querySelector(`[data-e2e=onboarding-tour-${name}]`)!
        // A thumb-sized target on a phone, the small button's own height from there up.
        expect([...button.classList]).toContain("min-h-11")
        expect([...button.classList]).toContain("sm:min-h-8")
      }
      expect(details()).toBe(null)
    })

    it("draws no box once the tour is no longer offered", async () => {
      await start(storeOver({ ...fresh, tourSeen: true }).store)

      // The card's column, above the tour, holds nothing.
      const column = root!.querySelector("[data-e2e=onboarding]")!.firstElementChild!
      expect(column.childElementCount).toBe(0)
    })

    it("opens the tour on Take the tour", async () => {
      const store = await start()

      await answer("Take the tour")

      expect(store.tourOpen.value).toBe(true)
      expect(focused().textContent).toBe("Groups")
    })

    it("removes the offer on Skip the tour and moves focus to the page's heading", async () => {
      const store = await start()

      await answer("Skip the tour")

      expect(store.tourOffered.value).toBe(false)
      expect(offer()).toBe(null)
      expect(focused().tagName).toBe("H1")
    })

    for (const way of ["Done", "Close", "Escape"] as const) {
      it(`moves focus to the page's heading when the tour ends by ${way}`, async () => {
        const store = await start()
        await answer("Take the tour")

        if (way === "Done") {
          await act(() => void (store.tourIndex.value = 2))
          await press("Done")
        } else if (way === "Close") {
          const close = window.document.querySelector(`button[aria-label="Close"]`)!
          await act(() => void (close as unknown as HTMLButtonElement).click())
        } else {
          const key = new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })
          await act(() => void window.document.activeElement!.dispatchEvent(key))
        }

        expect(store.tourOpen.value).toBe(false)
        expect(offer()).toBe(null)
        expect(focused().tagName).toBe("H1")
      })
    }

    it("brings the offer back with the error when the end is not saved, with focus still shown", async () => {
      let refuse = (_: Error) => {}
      const store = createOnboardingStore({
        query: () => Promise.resolve(fresh) as Promise<never>,
        command: () => new Promise<never>((_, reject) => refuse = reject),
      })
      await start(store)
      await answer("Skip the tour")
      expect(offer()).toBe(null)

      await act(async () => {
        refuse(new Error("offline"))
        await new Promise((resolve) => setTimeout(resolve, 0))
      })

      expect(offer()).not.toBe(null)
      expect(root!.querySelector("[data-e2e=onboarding-error]")?.textContent).toContain(
        "Could not save that. Try again.",
      )
      expect(focused().tagName).toBe("H1")
    })
  })
})

describe("OnboardingView under a plan that refuses actions", () => {
  const GROUP = "0190a000-0000-7000-8000-0000000000a2"
  /** A catalog whose free plan has `limits`, and a group on it whose billing reads at once. */
  const onFree = (limits: Plan["entitlements"]["limits"]): PlanRefusalSources => ({
    plans: [
      { ...TEST_FREE_PLAN, entitlements: { ...TEST_FREE_PLAN.entitlements, limits } },
      TEST_PRO_PLAN,
    ],
    billing: createBillingStore(<T,>() =>
      Promise.resolve({
        ok: true,
        status: 200,
        data: {
          billing: {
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
          },
        },
      } as ApiResult<T>), () => {}),
  })
  /** Mounts the card for a group on that free plan, and waits for the page's read of its billing. */
  async function mountOn(
    store: ReturnType<typeof createOnboardingStore>,
    limits: Plan["entitlements"]["limits"],
  ) {
    const sources = onFree(limits)
    await mount(store, sources)
    // The read the page started is in flight: this shares it rather than reading again.
    await act(() => sources.billing!.load(GROUP))
  }
  const text = () => root!.querySelector("[data-e2e=onboarding]")!.textContent!

  beforeAll(() => void (selectionStore.groupId.value = GROUP))
  afterAll(() => void (selectionStore.groupId.value = null))

  it("leaves out the invitation step when the group's plan allows the owner alone", async () => {
    await mountOn(storeOver(fresh).store, testLimits(null, { maxMembers: 1 }))

    expect(text()).not.toContain("Invite someone to your group")
    expect(text()).toContain("Write your first note")
  })

  it("offers Finish once the steps left are done, when the group's plan allows nothing", async () => {
    const steps = { ...fresh.steps, emailVerified: true, notificationsOn: true, twoFactorOn: true }
    const { store, commands } = storeOver({ ...fresh, steps })
    await mountOn(store, testLimits(0, { maxMembers: 1 }))

    expect(text()).not.toContain("Write your first note")
    expect(text()).not.toContain("Invite someone to your group")
    await press("Finish")

    expect(cardShown()).toBe(false)
    expect(commands).toEqual(["onboarding.dismiss"])
  })
})
