/**
 * The group page's Activity tab: what it renders (server-rendered HTML) and what "Load more" does in a
 * browser DOM (happy-dom).
 */
import { expect } from "@std/expect"
import { afterAll, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { renderToString } from "preact-render-to-string"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import { GroupRole, type ProductActivityKind } from "@domain/groups"
import app from "@i18n/app/en.ts"
import {
  type ActivityRow,
  ActivitySentence,
  GroupActivityPanel,
  type GroupActivityPanelProps,
} from "./group-activity-panel.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }

beforeAll(() => {
  Object.assign(globalThis, { document: window.document })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

const noteId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001"

function row(id: number, parts: Partial<ActivityRow> = {}): ActivityRow {
  return {
    id: String(id),
    kind: "group.renamed",
    at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    actor: { userId: 1, name: "Ada" },
    target: null,
    entity: null,
    details: { from: "Home", to: "Family" },
    ...parts,
  }
}

function html(props: Partial<GroupActivityPanelProps>): string {
  return renderToString(
    <GroupActivityPanel events={[]} loading={false} error={null} {...props} />,
  )
}

describe("group activity panel", () => {
  it("describes both moves with counts when the destination is private", () => {
    const page = html({
      events: [
        row(2, { kind: "note.moved_out", details: { count: 3 } }),
        row(1, { kind: "group.data_moved_out", details: { count: 2, notes: 2 } }),
      ],
    })
    const text = page.replaceAll(/<\/?bdi[^>]*>/g, "").replaceAll("&#39;", "'")
    expect(text).toContain("Ada moved 3 notes to another group")
    expect(text).toContain("Ada moved all the group's data (2 items) to another group")
  })

  it("writes each event as a sentence with when it happened", () => {
    const page = html({
      events: [
        row(2, {
          kind: "note.moved_out",
          details: { count: 3, groupName: "Work" },
        }),
        row(1),
      ],
    })
    // Names and what members typed sit in `<bdi>`: the sentence is the text around them.
    const text = page.replaceAll(/<\/?bdi[^>]*>/g, "")
    expect(text).toContain("Ada moved 3 notes to Work")
    expect(text).toContain("Ada renamed the group from “Home” to “Family”")
    expect(page).toContain("3 hours ago")
    expect(page).toContain(`data-e2e="activity-2"`)
  })

  it("names both zones of a time zone change by city and offset, as they were that day", () => {
    const page = html({
      events: [
        row(1, {
          kind: "group.time_zone_changed",
          at: "2026-01-15T12:00:00.000Z",
          details: { from: "UTC", to: "Europe/Berlin" },
        }),
      ],
    })
    const text = page.replaceAll(/<\/?bdi[^>]*>/g, "")
    expect(text).toContain(
      "Ada changed the time zone from UTC\u00a0· GMT+0 to Berlin, Europe\u00a0· GMT+1",
    )
  })

  it("shows roles in order and keeps member names out of page translation", async () => {
    const events = [
      row(2, {
        kind: "group.member_role_changed",
        target: { userId: 2, name: "Olga" },
        details: { from: GroupRole.VIEWER, to: GroupRole.ADMIN },
      }),
      row(1, { actor: { userId: 1, name: "" } }),
    ]
    const root = document.createElement("div")
    // Preact sets the browser's translate property, which happy-dom lacks.
    const prototype = window.HTMLElement.prototype
    const missing = !("translate" in prototype)
    if (missing) {
      Object.defineProperty(prototype, "translate", {
        configurable: true,
        writable: true,
        value: true,
      })
    }
    try {
      await act(() =>
        render(<GroupActivityPanel events={events} loading={false} error={null} />, root)
      )
      expect(root.textContent).toContain("Ada changed the role of Olga from Viewer to Admin")
      expect([...root.querySelectorAll("bdi")].map((part) => [part.textContent, part.translate]))
        .toEqual([
          ["Ada", false],
          ["Olga", false],
          ["Someone", true],
          ["Home", false],
          ["Family", false],
        ])
    } finally {
      if (missing) Reflect.deleteProperty(prototype, "translate")
      await act(() => render(null, root))
    }
  })

  it("links a note that is still in the group and leaves a gone one as text", () => {
    const page = html({
      events: [
        row(2, {
          kind: "note.created",
          entity: { type: "note", id: noteId, exists: true },
          details: { title: "Plan" },
        }),
        row(1, {
          kind: "note.deleted",
          entity: { type: "note", id: "other", exists: false },
          details: { title: "Old" },
        }),
      ],
    })
    expect(page).toContain(`href="/notes/${noteId}"`)
    expect(page).not.toContain(`/notes/other`)
    expect(page.match(/activity-note-link/g)?.length).toBe(1)
    expect(page).toContain(`aria-label="Open the note “Plan”"`)
  })

  it("says so when nothing happened yet, and while it loads", () => {
    expect(html({})).toContain("Nothing has happened yet.")
    const loading = html({ loading: true })
    expect(loading).toContain(`data-e2e="list-loading"><p role="status" class="sr-only"></p>`)
    expect(loading).not.toMatch(/<h2[^>]*>Loading/)
    expect(html({})).not.toContain(`list-loading`)
    expect(html({})).not.toContain(`data-e2e="activity-more"`)
  })

  it("refuses an editor or a viewer in words, without the list", () => {
    const page = html({ forbidden: true, events: [row(1)] })
    expect(page).toContain("Only admins and the owner can see the activity.")
    expect(page).not.toContain(`data-e2e="activity-list"`)
  })

  it("names the notes in the empty hint with the notes on or left out", () => {
    for (const notes of [true, undefined]) {
      expect(html({ notes })).toContain(
        "Changes to the group, its notes and its tags show up here.",
      )
    }
  })

  it("does not name notes in the empty hint with the notes off", () => {
    const page = html({ notes: false })
    expect(page).toContain("Changes to the group show up here.")
    expect(page).not.toMatch(/\b(notes?|tags?|files?)\b/i)
  })

  it("shows a read error in place of the empty list", () => {
    const page = html({ error: "The server is out of reach." })
    expect(page).toContain("The server is out of reach.")
    expect(page).not.toContain("Nothing has happened yet.")
  })

  it("draws 'Open the note' as an underlined link with a phone-sized touch target", () => {
    const page = html({
      events: [
        row(1, {
          kind: "note.created",
          entity: { type: "note", id: noteId, exists: true },
          details: { title: "Plan" },
        }),
      ],
    })
    const link = page.match(/<a [^>]*data-e2e="activity-note-link"[^>]*>/)?.[0] ?? ""
    expect(link).toMatch(/class="[^"]*\bpc-link\b/)
    expect(link).toMatch(/class="[^"]*\bmin-h-11\b/)
  })

  it("keeps Load more focused and ignores repeat presses until the next page settles", async () => {
    let asked = 0
    const root = document.createElement("div")
    document.body.append(root)
    const props = {
      events: [row(1)],
      loading: false,
      error: null,
      hasMore: true,
      onLoadMore: () => asked++,
    }
    await act(() => render(<GroupActivityPanel {...props} />, root))
    const more = root.querySelector<HTMLButtonElement>(`[data-e2e="activity-more"]`)!
    more.focus()
    await act(() => more.click())
    expect(asked).toBe(1)

    for (const error of ["Offline.", null]) {
      const requests = asked
      await act(() => render(<GroupActivityPanel {...props} loadingMore />, root))
      expect(more.disabled).toBe(false)
      expect(more.getAttribute("aria-busy")).toBe("true")
      expect(document.activeElement).toBe(more)
      await act(() => more.click())
      expect(asked).toBe(requests)

      await act(() => render(<GroupActivityPanel {...props} error={error} />, root))
      expect(document.activeElement).toBe(more)
      await act(() => more.click())
      expect(asked).toBe(requests + 1)
    }

    await act(() => render(<GroupActivityPanel {...props} hasMore={false} />, root))
    expect(root.querySelector(`[data-e2e="activity-more"]`)).toBeNull()
    await act(() => render(null, root))
    root.remove()
  })
})

describe("a product's own activity kind", () => {
  const currencyChanged: ProductActivityKind = {
    kind: `household.base_currency_changed`,
    label: `AdminAuditEvent.baseCurrencyChanged`,
    message: (details) => ({
      key: `GroupActivity.baseCurrencyChanged`,
      values: { from: details.from, to: details.to },
    }),
  }
  // The product's key sits in its own copy of the `app` catalog; this translator stands in for it.
  const t = createTranslator({
    language: `en`,
    catalogs: [{
      source: {
        ...app,
        "GroupActivity.baseCurrencyChanged":
          `<who>{who}</who> changed the main currency from <value>{from}</value> to <value>{to}</value>`,
      },
    }],
  })
  const sentence = (kind: string) =>
    renderToString(
      <I18nContext.Provider value={t}>
        <ActivitySentence
          event={row(1, { kind, details: { from: `EUR`, to: `USD` } })}
          productKinds={[currencyChanged]}
        />
      </I18nContext.Provider>,
    )

  it("reads as the product's translated sentence, with what members typed isolated", () => {
    const page = sentence(currencyChanged.kind)
    expect(page.replaceAll(/<\/?bdi[^>]*>/g, ``)).toBe(
      `Ada changed the main currency from EUR to USD`,
    )
    expect(page).toContain(`<bdi>EUR</bdi>`)
  })

  it("shows a money value in its currency and the person's region format", () => {
    const valueChanged: ProductActivityKind = {
      kind: `asset.value_changed`,
      label: `AdminAuditEvent.assetValueChanged`,
      message: (details) => ({
        key: `GroupActivity.assetValueChanged`,
        values: {
          from: { money: { amount: Number(details.from), currency: `EUR` } },
          to: { money: { amount: Number(details.to), currency: `EUR` } },
        },
      }),
    }
    const t = createTranslator({
      language: `en`,
      catalogs: [{
        source: {
          ...app,
          "GroupActivity.assetValueChanged":
            `<who>{who}</who> updated the value from <value>{from}</value> to <value>{to}</value>`,
        },
      }],
    })
    const page = renderToString(
      <FormatContext.Provider value={createFormatters({ locale: `de-DE`, timeZone: `UTC` })}>
        <I18nContext.Provider value={t}>
          <ActivitySentence
            event={row(1, { kind: valueChanged.kind, details: { from: 600000, to: 430050 } })}
            productKinds={[valueChanged]}
          />
        </I18nContext.Provider>
      </FormatContext.Provider>,
    )
    expect(page.replaceAll(/<\/?bdi[^>]*>/g, ``).replaceAll(` `, ` `)).toBe(
      `Ada updated the value from 6.000,00 € to 4.300,50 €`,
    )
  })

  it("shows a coin's money value with the coin's own decimals, and a bad amount as it is", () => {
    const coinChanged: ProductActivityKind = {
      kind: `coin.value_changed`,
      label: `AdminAuditEvent.assetValueChanged`,
      message: (details) => ({
        key: `GroupActivity.assetValueChanged`,
        values: {
          from: { money: { amount: Number(details.from), currency: `BTC`, decimals: 8 } },
          to: { money: { amount: Number(details.to), currency: `BTC`, decimals: 8 } },
        },
      }),
    }
    const t = createTranslator({
      language: `en`,
      catalogs: [{
        source: {
          ...app,
          "GroupActivity.assetValueChanged":
            `<who>{who}</who> updated the value from <value>{from}</value> to <value>{to}</value>`,
        },
      }],
    })
    const page = renderToString(
      <FormatContext.Provider value={createFormatters({ locale: `en`, timeZone: `UTC` })}>
        <I18nContext.Provider value={t}>
          <ActivitySentence
            event={row(1, { kind: coinChanged.kind, details: { from: 150000000 } })}
            productKinds={[coinChanged]}
          />
        </I18nContext.Provider>
      </FormatContext.Provider>,
    )
    const text = page.replaceAll(/<\/?bdi[^>]*>/g, ``)
    expect(text).toContain(`1.5`)
    expect(text).not.toContain(`1,500,000`)
    expect(text).toContain(`NaN BTC`)
  })

  it("leaves a kind neither Seed nor the product knows as the generic sentence", () => {
    expect(sentence(`household.renamed`).replaceAll(/<\/?bdi[^>]*>/g, ``)).toBe(
      `Ada changed something in the group`,
    )
  })
})
