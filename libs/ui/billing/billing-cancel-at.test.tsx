/**
 * The Billing tab of a subscription Stripe ends on a date, with its period-end flag off
 * (https://github.com/spy4x/seed/issues/2641). Kept apart from `billing-screen.test.tsx`, which
 * holds the tab's other states, so neither file grows past the size limit.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import type { GroupBilling } from "@domain/billing"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import { TEST_PLANS } from "../../domain/billing/test-plans.ts"
import { GroupBillingPanel } from "./billing-screen.tsx"
import { NOW, PRO_OWNER, TRIAL_OWNER } from "./billing-fixtures.ts"

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }
let root: HTMLElement | null = null

const FORMAT = createFormatters({ locale: `en-GB`, timeZone: `UTC`, hourCycle: null })

/** The tab's status and its sentence about the plan's end, for `billing`. */
async function ending(billing: GroupBilling): Promise<(string | null | undefined)[]> {
  root ??= document.body.appendChild(document.createElement("div"))
  await act(() =>
    render(
      <FormatContext.Provider value={FORMAT}>
        <GroupBillingPanel
          groupId="019a0000-0000-7000-8000-00000000000a"
          groupName="Team"
          billing={billing}
          memberCount={6}
          ownerName="Maya Chen"
          trial={{ enabled: true, used: false, groupId: null, groupName: null, days: 14 }}
          now={NOW}
          plans={TEST_PLANS}
        />
      </FormatContext.Provider>,
      root!,
    )
  )
  return ["billing-status", "billing-ending"].map((name) =>
    root!.querySelector(`[data-e2e=${name}]`)?.textContent
  )
}

describe("GroupBillingPanel, ending on a date", () => {
  beforeAll(() => {
    Object.assign(globalThis, { document: window.document })
  })

  afterAll(async () => {
    Object.assign(globalThis, own)
    await window.happyDOM.close()
  })

  afterEach(async () => {
    await act(() => render(null, root!))
  })

  it("tells the owner the date the plan ends, not the period's end", async () => {
    const cancelAt = new Date("2026-12-24T00:00:00Z")

    expect(await ending({ ...PRO_OWNER, cancelAt })).toEqual([
      "· Ends on 24 December 2026",
      "Pro ends on 24 December 2026. Then the group moves to the free plan.",
    ])
    expect(await ending({ ...TRIAL_OWNER, cancelAt })).toEqual([
      "· Ends on 31 October 2026",
      "Pro ends on 31 October 2026. Then the group moves to the free plan.",
    ])
    expect(await ending({ ...TRIAL_OWNER, cancelAt: new Date("2026-10-25T00:00:00Z") })).toEqual([
      "· Ends on 25 October 2026",
      "Pro ends on 25 October 2026. Then the group moves to the free plan.",
    ])
  })

  it("tells the owner the period's end when it comes before the date", async () => {
    const billing = {
      ...PRO_OWNER,
      cancelAtPeriodEnd: true,
      cancelAt: new Date("2026-12-24T00:00:00Z"),
    }

    expect((await ending(billing))[0]).toBe("· Ends on 4 November 2026")
  })

  it("keeps cancel plan available only while cancel_at is after the current period", async () => {
    await ending({ ...PRO_OWNER, cancelAt: new Date("2026-12-24T00:00:00Z") })
    expect(root!.querySelector("[data-e2e=billing-row-cancel]") !== null).toBe(true)

    await act(() => render(null, root!))
    await ending({ ...PRO_OWNER, cancelAt: new Date("2026-11-04T00:00:00Z") })
    expect(root!.querySelector("[data-e2e=billing-row-cancel]") === null).toBe(true)
  })
})
