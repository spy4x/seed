/**
 * The audit log screen, driven in a browser DOM (happy-dom): where each person links, what each
 * view shows and how older entries are asked for. The filters are in `audit-filters.test.tsx`.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import {
  accountAuditEvent,
  activityAuditEvent,
  ADMIN_AUDIT_NO_FILTER,
  ADMIN_FILE_DOWNLOADED_KIND,
  ADMIN_JOB_RETRIED_KIND,
  type AdminAuditEntry,
  AuthAuditEventType,
  parseAuditEvent,
} from "@domain/identity"
import { BILLING_AUDIT_EVENTS, billingAuditIdentifier } from "@domain/billing"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import {
  AdminAuditScreen,
  type AdminAuditScreenProps,
  auditEventLabel,
  eventOptions,
} from "./audit-screen.tsx"
import { ADMIN_ENGLISH as T, ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"

import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { ACTIVITY_KINDS, type ProductActivityKind } from "@domain/groups"
import admin from "@i18n/admin/en.ts"
const window = new Window({ url: "http://admin.localhost/audit" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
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

const ada = { id: 11, name: "Ada Lovelace", email: "ada@example.com" }
const grace = { id: 7, name: "Grace Hopper", email: "grace@example.com" }

const signedIn: AdminAuditEntry = {
  key: "account-3",
  source: "account",
  event: accountAuditEvent(AuthAuditEventType.SIGNED_IN),
  at: "2026-10-15T08:00:00.000Z",
  person: ada,
  actor: ada,
  byOperator: false,
  group: null,
  identifier: "ada@example.com",
  ip: "192.0.2.10",
  userAgent: "Firefox on Linux",
  jobKind: null,
  fileName: null,
}

const blocked: AdminAuditEntry = {
  ...signedIn,
  key: "account-4",
  event: accountAuditEvent(AuthAuditEventType.USER_BLOCKED),
  at: "2026-10-15T09:00:00.000Z",
  actor: grace,
  byOperator: true,
  identifier: null,
  ip: "203.0.113.5",
}

const retried: AdminAuditEntry = {
  ...signedIn,
  key: "activity-9",
  source: "activity",
  event: activityAuditEvent(ADMIN_JOB_RETRIED_KIND),
  at: "2026-10-15T10:00:00.000Z",
  person: null,
  actor: grace,
  byOperator: true,
  identifier: null,
  ip: null,
  userAgent: null,
  jobKind: "mail.password_reset",
  fileName: null,
}

function props(
  calls: unknown[][],
  overrides: Partial<AdminAuditScreenProps> = {},
): AdminAuditScreenProps {
  return {
    filter: ADMIN_AUDIT_NO_FILTER,
    operators: [grace],
    view: "table",
    entries: [retried, blocked, signedIn],
    hasMore: false,
    pending: false,
    loadingMore: false,
    error: null,
    exportHref: "/api/admin/audit/export.csv",
    onFilter: (filter) => calls.push(["filter", filter]),
    onView: (view) => calls.push(["view", view]),
    onMore: () => calls.push(["more"]),
    ...overrides,
  }
}

describe("audit log screen", () => {
  it("links each person to their page and names who did an operator's action", async () => {
    await mount(<AdminAuditScreen {...props([])} />)
    const rows = [...find("[data-e2e=admin-audit-table]").querySelectorAll("tbody tr")]

    expect(rows.map((row) => row.querySelector("[data-e2e=admin-audit-event-label]")?.textContent))
      .toEqual([
        "Job run again by an operator",
        "Blocked by an operator",
        "Signed in",
      ])
    expect(rows[1].querySelector("[data-e2e=admin-audit-person-11]")?.getAttribute("href")).toBe(
      "/users/11",
    )
    expect(rows[1].querySelector("[data-e2e=admin-audit-person-7]")?.getAttribute("href")).toBe(
      "/users/7",
    )
    expect(rows[1].textContent).toContain("Operator")
    expect(rows[2].textContent).toContain("Themselves")
    expect(rows[2].textContent).toContain("192.0.2.10")
    expect(rows[0].textContent).toContain("Job mail.password_reset")
  })

  it("writes each entry's exact moment in UTC, in the operator's region format", async () => {
    // An operator in Berlin with German formats: 08:00 UTC is 10:00 there, yet the log says UTC.
    await mount(
      <FormatContext.Provider
        value={createFormatters({ locale: "de-DE", timeZone: "Europe/Berlin" })}
      >
        <AdminAuditScreen {...props([])} />
      </FormatContext.Provider>,
    )
    const rows = [...find("[data-e2e=admin-audit-table]").querySelectorAll("tbody tr")]

    expect(rows[2].textContent).toContain("15.10.2026, 08:00:00 UTC")
  })

  it("calls a missing person deleted only on a person's own trail", async () => {
    const gone = { ...signedIn, key: "account-5", person: null, actor: null }
    await mount(<AdminAuditScreen {...props([], { entries: [retried, gone] })} />)
    const rows = [...find("[data-e2e=admin-audit-table]").querySelectorAll("tbody tr")]

    expect(rows[0].textContent).not.toContain("Deleted account")
    expect(rows[1].textContent).toContain("Deleted account")
  })

  const group = { id: "0199c3a0-0000-7000-8000-000000000001", name: "Northwind".repeat(10) }
  const refunded: AdminAuditEntry = {
    ...blocked,
    event: accountAuditEvent(BILLING_AUDIT_EVENTS.paymentRefunded),
    person: null,
    group,
    identifier: billingAuditIdentifier({
      groupId: group.id,
      objectId: "re_123",
      amount: { amount: 2500, currency: "USD", decimals: 2 },
      note: "Duplicate charge",
    }),
  }
  for (const view of ["table", "timeline"] as const) {
    const row = view === "table" ? "tbody tr" : "[data-e2e=admin-audit-timeline] li"
    const about = view === "table" ? `${row} td:nth-child(3)` : row
    const detail = view === "table" ? `${row} td:nth-child(5)` : row

    it(`shows the refund amount and note without stored ids in the ${view}`, async () => {
      await mount(<AdminAuditScreen {...props([], { view, entries: [refunded] })} />)
      expect(find(detail).textContent).toContain("$25.00")
      expect(find(detail).textContent).toContain("Duplicate charge")
      expect(find(row).textContent).not.toContain(group.id)
      expect(find(row).textContent).not.toContain("re_123")
      expect(find(row).textContent).toContain("Grace Hopper")
    })

    it(`lets the refund group link receive focus in the ${view}`, async () => {
      await mount(<AdminAuditScreen {...props([], { view, entries: [refunded] })} />)
      const link = find(`${about} a`)
      expect(link.getAttribute("href")).toBe(`/groups/${group.id}`)
      expect(link.textContent).toBe(group.name)
      link.focus()
      expect(document.activeElement === link).toBe(true)
    })

    it(`names a deleted billing group and keeps the refund in the ${view}`, async () => {
      const entries = [{ ...refunded, group: null }]
      await mount(<AdminAuditScreen {...props([], { view, entries })} />)
      expect(find(about).textContent).toContain("Deleted group")
      expect(find(row).textContent).not.toContain("Deleted account")
      expect(find(detail).textContent).toContain("$25.00")
      expect(has(`${row} a[href^="/groups/"]`)).toBe(false)
    })

    it(`omits unreadable billing facts but keeps the event and actor in the ${view}`, async () => {
      const entries = [
        "bad identifier",
        "group:g obj:r amount:1 USD 21 until:bad note:Keep this",
        "group:g obj:r amount:9007199254740992 USD 2 note:Still here",
      ].map((identifier, i) => ({ ...refunded, key: `account-${i}`, identifier }))
      await mount(<AdminAuditScreen {...props([], { view, entries })} />)
      const rows = [...document.querySelectorAll(row)]
      expect(rows).toHaveLength(3)
      for (const item of rows) {
        expect(item.textContent).not.toMatch(/bad identifier|obj:r|Invalid Date|\$/)
        expect(item.textContent).toContain("Payment refunded")
        expect(item.textContent).toContain("Grace Hopper")
        expect(item.textContent).toContain(group.name)
      }
      expect(rows[1].textContent).toContain("Keep this")
      expect(rows[2].textContent).toContain("Still here")
    })

    it(`keeps the owner and end date of an expired gift in the ${view}`, async () => {
      const entries = [{
        ...signedIn,
        group,
        event: accountAuditEvent(BILLING_AUDIT_EVENTS.giftExpired),
        identifier: billingAuditIdentifier({
          groupId: group.id,
          objectId: "gift_1",
          until: "2026-11-20T12:00:00.000Z",
          note: "",
        }),
      }]
      await mount(<AdminAuditScreen {...props([], { view, entries })} />)
      expect(find(detail).textContent).toContain("2026")
      expect(find(detail).textContent).not.toContain("until:")
      expect(find(row).textContent).not.toContain("by Ada Lovelace")
      expect(find(about).textContent).toContain("Ada Lovelace")
      if (view === "table") {
        expect(find("tbody tr td:nth-child(4)").textContent).toBe("—")
        expect(find("[data-e2e=admin-audit-people-phone]").textContent).toBe(
          `About ${group.name} · Ada Lovelace · by —`,
        )
      }
      expect(has(`${row} a[href="/groups/${group.id}"]`)).toBe(true)
    })
  }

  it("links the group and shows the refund under Event on a phone", async () => {
    await mount(<AdminAuditScreen {...props([], { entries: [refunded] })} />)
    const phone = find("[data-e2e=admin-audit-people-phone]")
    expect(phone.textContent).toBe(`About ${group.name} · by Grace Hopper`)
    expect(phone.querySelector("a")?.getAttribute("href")).toBe(`/groups/${group.id}`)
    const event = find("tbody tr td:nth-child(2)")
    expect(event.textContent).toContain("$25.00")
    expect(event.textContent).toContain("Duplicate charge")
  })

  it("names a person's address once when they set no name", async () => {
    const plain = { id: 12, name: "lin@example.com", email: "lin@example.com" }
    const entry = { ...signedIn, key: "account-6", person: plain, actor: plain }
    await mount(<AdminAuditScreen {...props([], { entries: [entry] })} />)
    const about = find("[data-e2e=admin-audit-table] tbody tr td:nth-child(3)").textContent ?? ""

    expect(about.split("lin@example.com")).toHaveLength(2)
  })

  it("lets a phone line break an address after its @, never a plain name", async () => {
    const plain = { id: 12, name: "lin@example.com", email: "lin@example.com" }
    const entry = { ...blocked, key: "account-6", person: plain }
    const handle = { ...blocked, key: "account-7", person: { ...plain, id: 13, name: "@lin" } }
    await mount(<AdminAuditScreen {...props([], { entries: [entry, blocked, handle] })} />)
    const lines = [...document.querySelectorAll("[data-e2e=admin-audit-people-phone]")]
    const [address, named, leading] = lines.map((line) => [...line.querySelectorAll("bdi")])

    expect(address[0].innerHTML).toBe("lin@<wbr>example.com")
    expect(lines[0].className).toContain("wrap-break-word")
    expect(named.map((bdi) => bdi.innerHTML)).toEqual(["Ada Lovelace", "Grace Hopper"])
    expect(leading[0].innerHTML).toBe("@lin")
  })

  it("shows the same entries on a timeline, people still linked", async () => {
    await mount(<AdminAuditScreen {...props([], { view: "timeline" })} />)
    const timeline = find("[data-e2e=admin-audit-timeline]")

    expect(has("[data-e2e=admin-audit-table]")).toBe(false)
    expect(timeline.querySelectorAll("li")).toHaveLength(3)
    expect(find("[data-e2e=admin-audit-entry-account-4]").textContent).toContain(
      "Blocked by an operator",
    )
    expect(
      find("[data-e2e=admin-audit-entry-account-4] [data-e2e=admin-audit-person-7]").getAttribute(
        "href",
      ),
    ).toBe("/users/7")
  })

  it("asks for the other view when its chip is pressed", async () => {
    const calls: unknown[][] = []
    await mount(<AdminAuditScreen {...props(calls)} />)
    const chip = [...find("[data-e2e=admin-audit-view]").querySelectorAll("button")]
      .find((button) => button.textContent?.trim() === "Timeline")!
    await act(() => {
      chip.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
      )
    })

    expect(calls).toEqual([["view", "timeline"]])
  })

  it("leaves announcing the count to its heading, not to the table as well", async () => {
    await mount(<AdminAuditScreen {...props([])} />)
    expect(has("table")).toBe(true)
    expect(has("[data-e2e=data-table-status]")).toBe(false)
  })

  it("asks for older entries only while there are more", async () => {
    const calls: unknown[][] = []
    await mount(<AdminAuditScreen {...props(calls)} />)
    expect(has("[data-e2e=admin-audit-more]")).toBe(false)

    await mount(<AdminAuditScreen {...props(calls, { hasMore: true })} />)
    expect(find("[data-e2e=admin-audit-count]").textContent).toBe("3+ entries")
    await click("[data-e2e=admin-audit-more]")
    expect(calls).toEqual([["more"]])
  })

  it("downloads the CSV of the filter the page shows", async () => {
    const href = "/api/admin/audit/export.csv?person=ada"
    await mount(<AdminAuditScreen {...props([], { exportHref: href })} />)

    expect(find("[data-e2e=admin-audit-export]").getAttribute("href")).toBe(href)
  })

  it("names the people inside the event cell for a phone, and hides their columns there", async () => {
    await mount(<AdminAuditScreen {...props([])} />)
    const rows = [...find("[data-e2e=admin-audit-table]").querySelectorAll("tbody tr")]
    const phone = (row: Element) =>
      row.querySelector("td:nth-child(2) [data-e2e=admin-audit-people-phone]")

    expect(phone(rows[1])?.textContent).toBe("About Ada Lovelace · by Grace Hopper")
    expect(phone(rows[1])?.className).toContain("sm:hidden")
    expect(phone(rows[2])?.textContent).toBe("About Ada Lovelace")
    const table = find("[data-e2e=admin-audit-table]").querySelector(`[class*="hidden"]`)!
    expect(table.className).toContain("max-sm:[&_:is(th,td):nth-child(n+3)]:hidden")
  })

  it("keeps a long address on one line, with the whole address in its tooltip", async () => {
    await mount(<AdminAuditScreen {...props([])} />)
    const address = [...find("[data-e2e=admin-audit-table]").querySelectorAll("td span")]
      .find((span) => span.textContent === "ada@example.com")!

    expect(address.className).toContain("truncate")
    expect(address.className).not.toContain("wrap-anywhere")
    expect(address.getAttribute("title")).toBe("ada@example.com")
  })

  it("marks a missing system actor with the same dash on a phone and desktop", async () => {
    const system = { ...retried, actor: null, byOperator: false, group }
    await mount(<AdminAuditScreen {...props([], { entries: [system] })} />)
    expect(find("tbody td:nth-child(4)").textContent).toBe("—")
    expect(find("tbody td:nth-child(2)").textContent).toContain(`About ${group.name} · by —`)
  })

  it("puts the full detail and browser after the people in Event on a phone", async () => {
    await mount(<AdminAuditScreen {...props([], { entries: [signedIn] })} />)
    const event = find("tbody td:nth-child(2)")
    expect(event.textContent).toContain("ada@example.com")
    expect(event.textContent).toContain("Firefox on Linux")
  })

  it("shows the complete detail and browser without hover tooltips on desktop", async () => {
    const token = "01a1486e-38d4-74c2-a049-94b2bdd90d1d group=01a1486e-35ed access=write name=CI"
    const created = { ...signedIn, key: "account-5", identifier: token }
    await mount(<AdminAuditScreen {...props([], { entries: [created] })} />)
    const detail = find("tbody td:nth-child(5)")
    expect(detail.textContent).toBe(token + "Firefox on Linux")
    expect(has("tbody td:nth-child(5) [title]")).toBe(false)
  })

  it("reads a passkey rename as from the old name to the new one, in the table and the timeline", async () => {
    const renamed = {
      ...signedIn,
      key: "account-6",
      event: accountAuditEvent(AuthAuditEventType.SIGN_IN_METHOD_RENAMED),
      identifier: "passkey name=MacBook Air from=Work laptop",
    }
    const passkeySignIn = { ...signedIn, key: "account-7", identifier: "passkey name=MacBook Air" }
    const entries = [renamed, passkeySignIn, signedIn]
    const mounted = await mount(<AdminAuditScreen {...props([], { entries })} />)
    const details = () =>
      [...document.querySelectorAll("td:nth-child(5) [data-e2e=admin-audit-detail]")].map((cell) =>
        cell.firstElementChild!.textContent
      )

    expect(details()).toEqual([
      'From "\u2068Work laptop\u2069" to "\u2068MacBook Air\u2069"',
      'Passkey "\u2068MacBook Air\u2069"',
      "ada@example.com",
    ])

    await act(() =>
      render(<AdminAuditScreen {...props([], { entries, view: "timeline" })} />, mounted)
    )
    expect(find("[data-e2e=admin-audit-entry-account-6]").textContent)
      .toContain('From "\u2068Work laptop\u2069" to "\u2068MacBook Air\u2069"')
  })

  it("titles a person's picture change or removal without repeating the identifier in the detail", async () => {
    const changed: AdminAuditEntry = {
      ...signedIn,
      key: "account-10",
      event: accountAuditEvent(AuthAuditEventType.PROFILE_UPDATED),
      identifier: "picture",
    }
    const removed: AdminAuditEntry = {
      ...signedIn,
      key: "account-11",
      event: accountAuditEvent(AuthAuditEventType.PROFILE_UPDATED),
      identifier: "picture-removed",
    }
    const entries = [changed, removed]
    const mounted = await mount(<AdminAuditScreen {...props([], { entries })} />)
    const rows = [...find("[data-e2e=admin-audit-table]").querySelectorAll("tbody tr")]

    expect(rows.map((row) => row.querySelector("[data-e2e=admin-audit-event-label]")?.textContent))
      .toEqual([
        "Profile picture changed",
        "Profile picture removed",
      ])
    expect(
      rows.map((row) =>
        row.querySelector("[data-e2e=admin-audit-detail]")?.firstElementChild?.textContent
      ),
    ).toEqual(["—", "—"])

    await act(() =>
      render(<AdminAuditScreen {...props([], { entries, view: "timeline" })} />, mounted)
    )
    const changedItem = find("[data-e2e=admin-audit-entry-account-10]").textContent ?? ""
    const removedItem = find("[data-e2e=admin-audit-entry-account-11]").textContent ?? ""
    expect(changedItem).toContain("Profile picture changed")
    expect(changedItem).not.toContain("· picture")
    expect(removedItem).toContain("Profile picture removed")
    expect(removedItem).not.toContain("picture-removed")
  })

  it("shows the isolated file name in the detail of a file audit entry, in the table and the timeline", async () => {
    const downloaded: AdminAuditEntry = {
      ...retried,
      key: "activity-12",
      event: activityAuditEvent(ADMIN_FILE_DOWNLOADED_KIND),
      jobKind: null,
      fileName: "contract.pdf",
    }
    const mounted = await mount(<AdminAuditScreen {...props([], { entries: [downloaded] })} />)

    expect(find("[data-e2e=admin-audit-event-label]").textContent).toBe(
      "File downloaded by an operator",
    )
    expect(find("[data-e2e=admin-audit-detail]").firstElementChild?.textContent).toBe(
      "File “\u2068contract.pdf\u2069”",
    )

    await act(() =>
      render(
        <AdminAuditScreen {...props([], { entries: [downloaded], view: "timeline" })} />,
        mounted,
      )
    )
    expect(find("[data-e2e=admin-audit-entry-activity-12]").textContent).toContain(
      "File “\u2068contract.pdf\u2069”",
    )
  })

  it("tells an empty log from a filter that matches nothing, without a dashed box", async () => {
    await mount(<AdminAuditScreen {...props([], { entries: [] })} />)
    expect(find("[data-e2e=admin-audit-empty]").textContent).toContain("Nothing recorded yet")

    await mount(
      <AdminAuditScreen
        {...props([], { entries: [], filter: { ...ADMIN_AUDIT_NO_FILTER, ip: "10." } })}
      />,
    )
    expect(find("[data-e2e=admin-audit-empty]").textContent).toContain("Nothing matches")
    expect(document.querySelector(".border-dashed") === null).toBe(true)
  })

  it("shows a loading state, then the error when the log could not be read", async () => {
    await mount(<AdminAuditScreen {...props([], { entries: null })} />)
    expect(has("[data-e2e=admin-audit-loading]")).toBe(true)

    await mount(<AdminAuditScreen {...props([], { entries: null, error: "The log is down." })} />)
    expect(has("[data-e2e=admin-audit-loading]")).toBe(false)
    expect(find("[data-e2e=admin-audit-error]").textContent).toContain("The log is down.")
  })

  it("names testimonial decisions in audit rows and operator filters", () => {
    const options = eventOptions(T)
    for (
      const [kind, label] of [
        ["feedback.testimonial_approved", "Testimonial approved"],
        ["feedback.testimonial_withdrawn", "Testimonial approval withdrawn"],
      ]
    ) {
      const event = activityAuditEvent(kind)
      expect(options.find((option) => option.value === event)?.label).toBe(`Operator: ${label}`)
      expect(auditEventLabel(T, event)).toBe(label)
    }
  })

  it("names each event, and shows the code of one it does not know", () => {
    expect(auditEventLabel(T, accountAuditEvent(AuthAuditEventType.SIGNED_UP))).toBe("Signed up")
    expect(auditEventLabel(T, accountAuditEvent(AuthAuditEventType.SIGN_IN_METHODS_KEPT)))
      .toBe("Kept all sign-in methods after password reset")
    expect(auditEventLabel(T, accountAuditEvent(AuthAuditEventType.EMAIL_CHANGED)))
      .toBe("Sign-in email changed")
    expect(auditEventLabel(T, accountAuditEvent(AuthAuditEventType.SIGNED_IN), "email-link")).toBe(
      "Signed in with an email link",
    )
    expect(auditEventLabel(T, activityAuditEvent("note.created"))).toBe("Note added")
    expect(auditEventLabel(T, activityAuditEvent("billing.paid"))).toBe("billing.paid")
    expect(auditEventLabel(T, accountAuditEvent(999))).toBe("Account event 999")
  })

  it("names an operator's billing action, and offers it as a filter", async () => {
    expect(auditEventLabel(T, accountAuditEvent(BILLING_AUDIT_EVENTS.paymentRefunded))).toBe(
      "Payment refunded by an operator",
    )
    await mount(<AdminAuditScreen {...props([])} />)
    await click("[data-e2e=filter-event]")
    const options = [...document.querySelectorAll("[role=menuitemradio]")]
    expect(options.map((option) => option.textContent?.trim())).toContain(
      "Operator: Cancellation undone by an operator",
    )
  })
})

describe("the audit log in en-XA", () => {
  it("shows no English outside the catalog: every word is pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <AdminAuditScreen {...props([])} />
        <AdminAuditScreen {...props([], { view: "timeline" })} />
      </I18nContext.Provider>,
    )
    expect(
      englishLeft(document.body, [
        `Ada Lovelace`,
        `Grace Hopper`,
        `ada@example.com`,
        `Firefox on Linux`,
      ]),
    ).toEqual([])
  })
})

describe("a product's own activity kind in the audit log", () => {
  const currencyChanged: ProductActivityKind = {
    kind: `household.base_currency_changed`,
    label: `AdminAuditEvent.baseCurrencyChanged`,
    message: () => ({ key: `GroupActivity.baseCurrencyChanged`, values: {} }),
  }
  // The product's key sits in its own copy of the `admin` catalog; this translator stands in for it.
  const t = createTranslator({
    language: `en`,
    catalogs: [{
      source: { ...admin, "AdminAuditEvent.baseCurrencyChanged": `Main currency changed` },
    }],
  })
  const event = activityAuditEvent(currencyChanged.kind)

  it("titles the product's entry with the product's label", () => {
    expect(auditEventLabel(t, event, null, [currencyChanged])).toBe(`Main currency changed`)
  })

  it("offers the product's kind in the event filter, after Seed's group kinds", () => {
    const options = eventOptions(t, [currencyChanged])
    const index = options.findIndex((option) => option.value === event)
    expect(options[index]?.label).toBe(`Group: Main currency changed`)
    expect(options[index - 1]?.value).toBe(activityAuditEvent(ACTIVITY_KINDS.at(-1)!))
  })

  it("accepts the product's kind as a filter value", () => {
    expect(parseAuditEvent(event)).toEqual({ source: `activity`, kind: currencyChanged.kind })
  })
})
