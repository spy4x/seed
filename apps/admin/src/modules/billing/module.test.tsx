/**
 * One customer's billing page in the admin app, driven in a browser DOM (happy-dom): leaving the
 * customer, for another one or for the list, leaves the dialog, even while its action is on its way.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { signal } from "@preact/signals"
import { Route, Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { createToastStore } from "@spy4x/preact-signals/toast"
import { createLeaveGuard } from "@spy4x/preact-ui/unsaved-guard"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import { type AdminBillingDetail, BillingPeriod, BillingStatus, PRO_PLAN_ID } from "@domain/billing"
import { type User, UserRole } from "@domain/identity"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import type { AdminContext } from "../types.ts"
import { billingModule } from "./module.tsx"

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
const OTHER_ID = `0199c3a0-0000-7000-8000-000000000002`

function detail(groupId: string, groupName: string): AdminBillingDetail {
  return {
    customer: {
      groupId,
      groupName,
      groupDeletedAt: null,
      owner: { id: 7, name: `Ada`, email: `ada@example.com` },
      planId: PRO_PLAN_ID,
      status: BillingStatus.Active,
      quantity: 4,
      currentPeriodEnd: `2026-11-12T12:00:00.000Z`,
      cancelAtPeriodEnd: false,
      cancelAt: null,
      trialEnd: null,
      pastDueSince: null,
      everActive: true,
      hasPaid: true,
      handedOver: false,
      founding: false,
      previousOwner: null,
      period: BillingPeriod.Monthly,
      updatedAt: `2026-10-17T10:00:00.000Z`,
    },
    customerSince: null,
    providerUrl: null,
    history: [],
    operatorIsMember: false,
    graceDays: 7,
    gift: null,
    purchases: [],
    referrals: { referredBy: null, referrals: [] },
  }
}

const answers: Record<string, unknown> = {
  [`/api/admin/billing/${GROUP_ID}`]: detail(GROUP_ID, `Acme`),
  [`/api/admin/billing/${GROUP_ID}/payment`]: { payment: null },
  [`/api/admin/billing/${OTHER_ID}`]: detail(OTHER_ID, `Globex`),
  [`/api/admin/billing/${OTHER_ID}/payment`]: { payment: null },
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

const DIALOG = `[data-e2e="admin-billing-dialog"]`
/** A boolean, because a failed match on the element itself prints the whole DOM. */
const dialogOpen = () => document.querySelector(DIALOG) !== null

interface Post {
  path: string
  key: string
  answer: (value: AdminApiResult<unknown>) => void
}

/** The first customer's page, with every POST held until the test answers it. */
async function openCustomer() {
  const posts: Post[] = []
  const request = ((path: string, init?: RequestInit) => {
    if (init?.method === `POST`) {
      return new Promise<AdminApiResult<unknown>>((answer) => {
        posts.push({ path, key: JSON.parse(String(init.body)).idempotencyKey, answer })
      })
    }
    return Promise.resolve({ ok: true, status: 200, data: answers[path] })
  }) as AdminFetch
  const memory = memoryLocation({ path: `/billing/${GROUP_ID}` })
  const context: AdminContext = {
    request,
    signedOut: () => {},
    toasts: createToastStore(),
    operator: { id: 7, role: UserRole.OPERATOR } as User,
    navigate: memory.navigate,
    leaveGuard: createLeaveGuard(),
    personTabs: [],
    moduleIds: signal(new Set([`billing`])),
    format: () => createFormatters(),
  }
  const View = billingModule.routes.find((route) => route.path === `/billing/:groupId`)!.View
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <FormatContext.Provider
        value={createFormatters({ locale: `en-GB`, timeZone: `UTC`, hourCycle: null })}
      >
        <Router hook={memory.hook}>
          <Route path="/billing/:groupId">
            {(params) => <View context={context} params={params as Record<string, string>} />}
          </Route>
        </Router>
      </FormatContext.Provider>,
      root!,
    )
  )
  await settle()
  const goTo = async (path: string) => {
    await act(() => memory.navigate(path))
    await settle()
  }
  return { posts, goTo }
}

/** Opens a dialog with its button and confirms it. */
async function send(dialog: `cancel` | `time`) {
  await act(() => {
    document.querySelector<HTMLElement>(`[data-e2e="admin-billing-open-${dialog}"]`)!.click()
  })
  await act(() => {
    document.querySelector(`${DIALOG} form`)!.dispatchEvent(
      new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

it(`closes the dialog when the operator moves to another customer while its action is on its way`, async () => {
  const { posts, goTo } = await openCustomer()
  await send(`cancel`)
  expect(posts.map((post) => post.path)).toEqual([`/api/admin/billing/${GROUP_ID}/cancel`])
  expect(dialogOpen()).toBe(true)

  await goTo(`/billing/${OTHER_ID}`)

  expect(document.querySelector(`[data-e2e="admin-billing-group"]`)?.textContent)
    .toContain(`Globex`)
  expect(dialogOpen()).toBe(false)
})

it(`repeats the key of free time whose answer was lost while the operator was on the list`, async () => {
  const { posts, goTo } = await openCustomer()
  await send(`time`)
  expect(posts.length).toBe(1)

  await goTo(`/billing`)
  await act(() => posts[0].answer({ ok: false, status: 0, error: { status: 0, message: `Lost` } }))
  await goTo(`/billing/${GROUP_ID}`)
  expect(dialogOpen()).toBe(false)
  await send(`time`)

  expect(posts.length).toBe(2)
  expect(posts[1].path).toBe(posts[0].path)
  expect(posts[1].key).toBe(posts[0].key)
})
