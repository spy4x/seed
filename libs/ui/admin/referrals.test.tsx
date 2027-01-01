/** The referral part of a group's billing page in the admin app, in a happy-dom page. */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { createFormatters } from "@spy4x/time/format"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import {
  type AdminReferrals,
  ReferralCreditState,
  ReferralSide,
  ReferralStatus,
} from "@domain/billing"
import { ADMIN_ENGLISH, ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"
import { AdminReferralsSection } from "./referrals.tsx"

const REFERRER = `0190a6f2-7c3e-7d1a-9b2c-000000000001`
const FIRST = `0190a6f2-7c3e-7d1a-9b2c-000000000002`
const SECOND = `0190a6f2-7c3e-7d1a-9b2c-000000000003`

const day = (at: string) => createFormatters().date(at)

const window = new Window({ url: `http://admin.localhost/` })
const own = { document: globalThis.document, location: globalThis.location }

let root: HTMLElement | null = null

async function mount(node: VNode, t = ADMIN_ENGLISH): Promise<HTMLElement> {
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() => render(<I18nContext.Provider value={t}>{node}</I18nContext.Provider>, root!))
  return root
}

function texts(selector: string): string[] {
  return [...root!.querySelectorAll(selector)].map((element) => element.textContent ?? ``)
}

const referred: AdminReferrals = {
  referredBy: {
    id: `0190a6f2-7c3e-7d1a-9b2c-000000000011`,
    groupId: REFERRER,
    name: `Acme`,
    status: ReferralStatus.Pending,
    reason: null,
    credits: [],
    createdAt: `2026-10-20T10:00:00.000Z`,
  },
  referrals: [
    {
      id: `0190a6f2-7c3e-7d1a-9b2c-000000000012`,
      groupId: FIRST,
      name: `Globex`,
      status: ReferralStatus.Pending,
      reason: null,
      credits: [],
      createdAt: `2026-11-01T10:00:00.000Z`,
    },
    {
      id: `0190a6f2-7c3e-7d1a-9b2c-000000000013`,
      groupId: SECOND,
      name: `Initech`,
      status: ReferralStatus.Rewarded,
      reason: null,
      credits: [],
      createdAt: `2026-11-20T10:00:00.000Z`,
    },
  ],
}

describe(`AdminReferralsSection`, () => {
  beforeAll(() => {
    // A link is routed only when it points at the page's own origin (`location`).
    Object.assign(globalThis, { document: window.document, location: window.location })
  })

  afterAll(async () => {
    Object.assign(globalThis, own)
    await window.happyDOM.close()
  })

  afterEach(async () => {
    if (root) await act(() => render(null, root!))
    document.body.innerHTML = ``
    root = null
  })

  it(`says the group referred nobody and names no referrer when there is none`, async () => {
    await mount(<AdminReferralsSection referrals={{ referredBy: null, referrals: [] }} />)

    expect(texts(`h2`)).toEqual([`Referrals`])
    expect(texts(`[data-e2e=admin-referrals-empty]`)).toEqual([`No referrals yet.`])
    expect(root!.querySelector(`[data-e2e=admin-referred-by]`)).toBeNull()
    expect(root!.querySelector(`a`)).toBeNull()
  })

  it(`links the referrer and shows the sign-up date and status`, async () => {
    await mount(<AdminReferralsSection referrals={referred} />)

    const by = root!.querySelector(`[data-e2e=admin-referred-by]`)!
    expect(by.textContent).toContain(`Referred by`)
    expect(by.textContent).toContain(day(`2026-10-20T10:00:00.000Z`))
    expect(by.textContent).toContain(`Pending`)
    expect(by.querySelector(`a`)?.getAttribute(`href`)).toBe(`/groups/${REFERRER}`)
    expect(by.querySelector(`a`)?.textContent).toBe(`Acme`)
  })

  it(`lists each referred group with its page, its sign-up day and its status, in the order given`, async () => {
    await mount(<AdminReferralsSection referrals={referred} />)

    const rows = [...root!.querySelectorAll(`[data-e2e=admin-referral]`)]
    expect(rows.map((row) => row.querySelector(`a`)?.getAttribute(`href`))).toEqual([
      `/groups/${FIRST}`,
      `/groups/${SECOND}`,
    ])
    expect(rows.map((row) => row.textContent)).toEqual([
      `Globex${day(`2026-11-01T10:00:00.000Z`)}Pending`,
      `Initech${day(`2026-11-20T10:00:00.000Z`)}Rewarded`,
    ])
  })

  it(`gives both directions a minimum target of 44 px on phones and 36 px on desktop`, async () => {
    await mount(<AdminReferralsSection referrals={referred} />)

    for (const row of [`admin-referred-by`, `admin-referral`]) {
      const link = root!.querySelector(`[data-e2e=${row}] a`)!
      for (const size of [`min-w-11`, `min-h-11`, `sm:min-w-9`, `sm:min-h-9`]) {
        expect([...link.classList]).toContain(size)
      }
    }
  })

  it(`follows a group's link through the navigate port`, async () => {
    const went: string[] = []
    await mount(<AdminReferralsSection referrals={referred} navigate={(href) => went.push(href)} />)

    await act(() => {
      root!.querySelector<HTMLAnchorElement>(`[data-e2e=admin-referral] a`)!.dispatchEvent(
        new window.MouseEvent(`click`, {
          bubbles: true,
          cancelable: true,
          button: 0,
        }) as unknown as Event,
      )
    })

    expect(went).toEqual([`/groups/${FIRST}`])
  })

  it(`shows a settled zero-amount credit cleanly`, async () => {
    await mount(
      <AdminReferralsSection
        referrals={{
          referredBy: null,
          referrals: [{
            ...referred.referrals[1],
            credits: [{
              side: ReferralSide.Friend,
              amount: 0,
              currency: `EUR`,
              state: ReferralCreditState.Granted,
            }],
          }],
        }}
      />,
    )

    expect(texts(`[data-e2e=admin-referral-credit]`)).toEqual([`\u2068€0.00\u2069 given`])
  })

  it(`translates every word`, async () => {
    await mount(<AdminReferralsSection referrals={referred} />, ADMIN_PSEUDO)

    expect(englishLeft(document.body, [`Acme`, `Globex`, `Initech`])).toEqual([])
  })
})
