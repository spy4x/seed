/**
 * "Language and region" and "Appearance": the person's profile sections and the operator's
 * read-only copy. What a person does in a browser DOM (happy-dom): pick a theme, pick a clock that
 * saves at once, see a refused save's notice, and switch to the device's zone.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { DEFAULT_PREFERENCES, type Preferences } from "@domain/identity"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import { localeFirstWeekday } from "@spy4x/time/locale"
import {
  AdminPreferencesGroup,
  AppearanceSection,
  LanguageLabel,
  type PreferencesProps,
  RegionSection,
} from "./preferences.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    location: window.location,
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

async function mount(node: VNode): Promise<void> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
}

async function rerender(node: VNode): Promise<void> {
  await act(() => render(node, root!))
}

const $ = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T & HTMLElement>(selector)

async function click(selector: string): Promise<void> {
  const element = $(selector)
  if (!element) throw new Error(`no ${selector}`)
  await act(() => element.click())
}

const NOW = new Date(Date.UTC(2026, 9, 17, 12, 5))
const BERLIN = { locale: `en-GB`, timeZone: `Europe/Berlin` }
const US = { locale: `en-US`, timeZone: `America/New_York` }

/** The section's props with every callback recorded, in the person's own format. */
function setup(overrides: Partial<PreferencesProps> = {}) {
  const calls: unknown[][] = []
  const props: PreferencesProps = {
    value: DEFAULT_PREFERENCES,
    device: BERLIN,
    systemTheme: `light`,
    otherZone: null,
    conflict: null,
    version: 0,
    pending: false,
    error: null,
    announcement: ``,
    now: NOW,
    onTheme: (theme) => calls.push([`theme`, theme]),
    onSave: (next, base) => calls.push([`save`, next, base]),
    onUseDeviceZone: () => calls.push([`use`]),
    onKeepZone: () => calls.push([`keep`]),
    ...overrides,
  }
  const format = createFormatters(props.value, { device: props.device })
  const wrap = (node: VNode) => (
    <FormatContext.Provider value={format}>{node}</FormatContext.Provider>
  )
  return {
    region: wrap(<RegionSection {...props} />),
    appearance: wrap(<AppearanceSection {...props} />),
    calls,
  }
}

const input = (selector: string) => $<HTMLInputElement>(selector)!

const firstDay = () => $<HTMLSelectElement>(`[data-e2e="preferences-first-day"]`)!

/** The first-day choice that is selected, as a person reads it. */
const chosenDay = () => firstDay().options[firstDay().selectedIndex].textContent

/** Picks the first-day choice whose stored value is `value`, as a person does. */
async function chooseDay(value: string): Promise<void> {
  const select = firstDay()
  await act(() => {
    select.value = value
    select.dispatchEvent(new window.Event(`change`, { bubbles: true }) as unknown as Event)
  })
}

describe(`RegionSection`, () => {
  it(`shows Automatic values from this device and a sample in the person's format`, async () => {
    await mount(setup().region)

    expect(input(`#preferences-formats`).value).toBe(`Automatic: English (United Kingdom)`)
    expect(input(`#preferences-time-zone`).value).toContain(`Automatic: Berlin`)
    expect(input(`[data-e2e="preferences-clock-format"]`).checked).toBe(true)
    expect($(`[data-e2e="preferences-example"]`)?.textContent).toContain(`14:05`)
  })

  it(`names an Automatic region with Latin digits by its region alone`, async () => {
    await mount(setup({ device: { ...BERLIN, locale: `ar-EG-u-nu-latn` } }).region)

    expect(input(`#preferences-formats`).value).toBe(`Automatic: Arabic (Egypt)`)
  })

  it(`names the saved format in the page language and lists it with both names`, async () => {
    await mount(setup({ value: { ...DEFAULT_PREFERENCES, locale: `it-IT` } }).region)

    expect(input(`#preferences-formats`).value).toBe(`Italian (Italy)`)

    await click(`#preferences-formats`)
    const options = [...document.querySelectorAll(`[role="option"]`)].map((o) => o.textContent)
    expect(options).toContain(`italiano (Italia), Italian (Italy)`)
  })

  it(`saves a picked clock at once, with no Save button`, async () => {
    const { region, calls } = setup()
    await mount(region)

    await click(`[data-e2e="preferences-clock-h12"]`)

    expect(calls).toEqual([[`save`, {
      locale: null,
      timeZone: null,
      hourCycle: `h12`,
      firstDay: null,
    }, 0]])
    expect($(`[data-e2e="preferences-save"]`)).toBeNull()
  })

  it(`keeps the saved region values when only the clock changes`, async () => {
    const { region, calls } = setup({
      value: { ...DEFAULT_PREFERENCES, locale: `it-IT`, timeZone: `Asia/Tokyo` },
      version: 3,
    })
    await mount(region)

    await click(`[data-e2e="preferences-clock-h23"]`)

    expect(calls).toEqual([[
      `save`,
      { locale: `it-IT`, timeZone: `Asia/Tokyo`, hourCycle: `h23`, firstDay: null },
      3,
    ]])
  })

  it(`shows the values that won and says why when another device saved first`, async () => {
    await mount(setup().region)

    const won: Preferences = { ...DEFAULT_PREFERENCES, hourCycle: `h23`, timeZone: `Asia/Tokyo` }
    await rerender(setup({ conflict: { version: 1, value: won } }).region)

    expect($(`[data-e2e="preferences-conflict"]`)?.textContent).toContain(
      `Another device just changed these.`,
    )
    expect(input(`[data-e2e="preferences-clock-h23"]`).checked).toBe(true)
    expect(input(`#preferences-time-zone`).value).toContain(`Tokyo`)
  })

  it(`after a refused save, saves the next change on the version and values that won`, async () => {
    const won: Preferences = { ...DEFAULT_PREFERENCES, timeZone: `Asia/Tokyo`, hourCycle: `h23` }
    const refused = setup({ conflict: { version: 4, value: won } })
    await mount(refused.region)

    await click(`[data-e2e="preferences-clock-h12"]`)

    expect(refused.calls).toEqual([
      [`save`, { locale: null, timeZone: `Asia/Tokyo`, hourCycle: `h12`, firstDay: null }, 4],
    ])
  })

  it(`reads the runtime's weeks as the first-day tests expect: Sunday in the US, Monday in the UK`, () => {
    // Every first-day test below names the region's day; a runtime without week data would read
    // Monday everywhere, so say so here instead of failing obscurely there.
    expect(localeFirstWeekday(`en-US`)).toBe(7)
    expect(localeFirstWeekday(`en-GB`)).toBe(1)
  })

  it(`offers the region format's first day first, named after the format chosen`, async () => {
    await mount(
      setup({ value: { ...DEFAULT_PREFERENCES, locale: `en-GB` }, device: US }).region,
    )

    expect(firstDay().value).toBe(`format`)
    expect(chosenDay()).toBe(`From format (Monday)`)
    expect([...firstDay().options].map((option) => option.textContent)).toEqual([
      `From format (Monday)`,
      `Monday`,
      `Tuesday`,
      `Wednesday`,
      `Thursday`,
      `Friday`,
      `Saturday`,
      `Sunday`,
    ])
    expect($(`label[for="preferences-first-day"]`)?.textContent).toBe(`First day of the week`)
  })

  it(`names the device's first day while the region format is automatic`, async () => {
    await mount(setup({ device: US }).region)

    expect(chosenDay()).toBe(`From format (Sunday)`)
  })

  it(`shows a chosen first day selected`, async () => {
    await mount(setup({ value: { ...DEFAULT_PREFERENCES, firstDay: 7 } }).region)

    expect(firstDay().value).toBe(`7`)
    expect(chosenDay()).toBe(`Sunday`)
  })

  it(`saves a chosen first day at once on the version shown, keeping the other values`, async () => {
    const { region, calls } = setup({
      value: { ...DEFAULT_PREFERENCES, locale: `it-IT`, hourCycle: `h23` },
      version: 3,
    })
    await mount(region)

    await chooseDay(`7`)

    expect(calls).toEqual([[
      `save`,
      { locale: `it-IT`, timeZone: null, hourCycle: `h23`, firstDay: 7 },
      3,
    ]])
  })

  it(`saves the region format's day as null when "From format" is chosen again`, async () => {
    const { region, calls } = setup({ value: { ...DEFAULT_PREFERENCES, firstDay: 7 }, version: 2 })
    await mount(region)

    await chooseDay(`format`)

    expect(calls).toEqual([[
      `save`,
      { locale: null, timeZone: null, hourCycle: null, firstDay: null },
      2,
    ]])
  })

  it(`shows the first day that won when another device saved first`, async () => {
    await mount(setup({ value: { ...DEFAULT_PREFERENCES, firstDay: 7 } }).region)

    const won: Preferences = { ...DEFAULT_PREFERENCES, firstDay: 1 }
    await rerender(
      setup({
        value: { ...DEFAULT_PREFERENCES, firstDay: 7 },
        conflict: { version: 5, value: won },
      })
        .region,
    )

    expect(firstDay().value).toBe(`1`)
    expect(chosenDay()).toBe(`Monday`)
  })

  it(`offers this device's zone when the person picked another, and reports either answer`, async () => {
    const { region, calls } = setup({
      value: { ...DEFAULT_PREFERENCES, timeZone: `Europe/Berlin` },
      device: { locale: `en-GB`, timeZone: `Asia/Tokyo` },
      otherZone: `Asia/Tokyo`,
    })
    await mount(region)

    expect($(`[data-e2e="preferences-other-zone"]`)?.textContent).toContain(
      `This device is on Tokyo time (GMT+9).`,
    )
    expect($(`[data-e2e="preferences-use-device-zone"]`)?.textContent).toBe(`Use Tokyo time`)
    expect($(`[data-e2e="preferences-keep-zone"]`)?.textContent).toBe(`Keep Berlin time`)
    await click(`[data-e2e="preferences-use-device-zone"]`)
    // Both buttons remove themselves; the focus goes on to the clock's choice, not the page.
    expect(document.activeElement?.getAttribute(`data-e2e`)).toBe(`preferences-clock-format`)
    await click(`[data-e2e="preferences-keep-zone"]`)
    expect(document.activeElement?.getAttribute(`data-e2e`)).toBe(`preferences-clock-format`)

    expect(calls).toEqual([[`use`], [`keep`]])
  })

  it(`offers nothing when the device is in the person's zone`, async () => {
    await mount(setup({ value: { ...DEFAULT_PREFERENCES, timeZone: `Europe/Berlin` } }).region)

    expect($(`[data-e2e="preferences-other-zone"]`)).toBeNull()
  })

  it(`says "Saved" in a polite status once a save goes through, until the next one starts`, async () => {
    const saved = () => $(`[data-e2e="preferences-saved"]`)!
    await mount(setup().region)
    expect(saved().getAttribute(`role`)).toBe(`status`)
    expect(saved().textContent).toBe(``)

    await rerender(setup({ pending: true }).region)
    expect(saved().textContent).toBe(``)
    await rerender(setup().region)
    expect(saved().textContent).toBe(`Saved`)

    await rerender(setup({ pending: true }).region)
    expect(saved().textContent).toBe(``)
  })

  it(`says nothing saved when the save failed or another device saved first`, async () => {
    const saved = () => $(`[data-e2e="preferences-saved"]`)!.textContent
    await mount(setup({ pending: true }).region)
    await rerender(setup({ error: `network` }).region)
    expect(saved()).toBe(``)

    const won: Preferences = { ...DEFAULT_PREFERENCES, hourCycle: `h23` }
    await rerender(setup({ pending: true }).region)
    await rerender(setup({ conflict: { version: 1, value: won } }).region)
    expect(saved()).toBe(``)
  })

  it(`says a change from another device to a screen reader`, async () => {
    await mount(setup({ announcement: `Preferences updated from another device.` }).region)

    const live = $(`[data-e2e="preferences-announcement"]`)!
    expect(live.getAttribute(`aria-live`)).toBe(`polite`)
    expect(live.textContent).toBe(`Preferences updated from another device.`)
  })
})

describe(`the Language row`, () => {
  /** The language setting's props, with each choice recorded. */
  function language(current: string | null, chosen: (string | null)[]) {
    return {
      languages: [`en`, `ru`, `de`, `ar`],
      current,
      automatic: `ru`,
      onSelect: (tag: string | null) => void chosen.push(tag),
    }
  }

  it(`names the language in use in that language, above Formats, and says when it is Automatic`, async () => {
    await mount(setup({ language: language(`ar`, []) }).region)
    const row = $(`[data-e2e="preferences-language"]`)!
    const name = row.querySelector(`[data-e2e="preferences-language-name"]`)!
    expect(name.textContent).toBe(`العربية`)
    expect([name.getAttribute(`lang`), name.getAttribute(`dir`)]).toEqual([`ar`, `rtl`])
    // The row comes before the Formats field.
    const formats = $(`#preferences-formats`)!
    expect(row.compareDocumentPosition(formats) & 4 /* FOLLOWING */).toBe(4)

    await rerender(setup({ language: language(null, []) }).region)
    expect($(`[data-e2e="preferences-language"] dd`)?.textContent).toBe(`Automatic: Русский`)
  })

  it(`opens the language dialog from its button, and a choice there is passed on at once`, async () => {
    const chosen: (string | null)[] = []
    await mount(setup({ language: language(null, chosen) }).region)
    expect($(`[data-e2e="language-dialog"]`)).toBeNull()

    await click(`[data-e2e="preferences-language-change"]`)
    const dialog = $(`[data-e2e="language-dialog"]`)!
    const german = [...dialog.querySelectorAll<HTMLElement>(`[role="option"]`)]
      .find((row) => row.textContent?.includes(`Deutsch`))!
    await act(() => german.click())
    expect(chosen).toEqual([`de`])
  })

  it(`is left out when the screen is given no language setting`, async () => {
    await mount(setup().region)
    expect($(`[data-e2e="preferences-language"]`)).toBeNull()
  })
})

describe(`AppearanceSection`, () => {
  it(`shows the saved theme checked and what System means on this device`, async () => {
    await mount(setup().appearance)

    expect(input(`[data-e2e="preferences-theme-system"]`).checked).toBe(true)
    expect(document.body.textContent).toContain(`System (light on this device)`)
  })

  it(`changes the theme at once when a choice is picked`, async () => {
    const { appearance, calls } = setup()
    await mount(appearance)

    await click(`[data-e2e="preferences-theme-dark"]`)

    expect(calls).toEqual([[`theme`, `dark`]])
  })
})

describe(`LanguageLabel`, () => {
  it(`names zh-CN by its script in English, as the website does`, async () => {
    await mount(<LanguageLabel language={`zh-CN`} inLanguage={`en`} />)
    expect(root!.textContent).toBe(`Simplified Chinese (简体中文)`)
  })
})

describe(`AdminPreferencesGroup`, () => {
  it(`shows a person's preferences read-only, with their local time now`, async () => {
    await mount(
      <FormatContext.Provider value={createFormatters({ locale: `en-GB`, timeZone: `UTC` })}>
        <AdminPreferencesGroup
          now={NOW}
          preferences={{
            value: {
              theme: `dark`,
              language: `de`,
              locale: `de-DE`,
              timeZone: `Asia/Tokyo`,
              hourCycle: `h12`,
              firstDay: 7,
              overview: [],
            },
            version: 3,
            updatedAt: `2026-10-12T09:00:00.000Z`,
            firstTimeZone: `Europe/Berlin`,
            firstLocale: `en-US`,
          }}
        />
      </FormatContext.Provider>,
    )

    expect($(`[data-e2e="admin-user-preferences-theme"]`)?.textContent).toContain(`Dark`)
    // Named for the operator, with the language's own name in that language.
    const language = $(`[data-e2e="admin-user-preferences-language"] dd`)
    expect(language?.textContent).toBe(`German (Deutsch)`)
    expect(language?.querySelector(`[lang="de"]`)?.textContent).toBe(`Deutsch`)
    expect($(`[data-e2e="admin-user-preferences-formats"]`)?.textContent).toContain(
      `German (Germany)`,
    )
    expect(document.body.textContent).toContain(`Tokyo, Asia\u00a0· GMT+9`)
    expect(document.body.textContent).toContain(`21:05 there now`)
    expect($(`[data-e2e="admin-user-preferences-first-day"] dd`)?.textContent).toBe(`Sunday`)
    expect(document.querySelector(`button`)).toBeNull()
  })

  it(`names the region format and zone a person signed up with while theirs are automatic`, async () => {
    await mount(
      <FormatContext.Provider value={createFormatters({ locale: `en-GB`, timeZone: `UTC` })}>
        <AdminPreferencesGroup
          now={NOW}
          preferences={{
            value: DEFAULT_PREFERENCES,
            version: 0,
            updatedAt: null,
            firstTimeZone: `Europe/Berlin`,
            firstLocale: `pt-BR`,
          }}
        />
      </FormatContext.Provider>,
    )

    expect($(`[data-e2e="admin-user-preferences-language"]`)?.textContent).toContain(
      `Automatic: same as their device`,
    )
    expect($(`[data-e2e="admin-user-preferences-formats"]`)?.textContent).toContain(
      `Automatic: same as their device (signed up with Portuguese (Brazil))`,
    )
    expect($(`[data-e2e="admin-user-preferences-first-day"] dd`)?.textContent).toBe(
      `As in their region format`,
    )
  })
})
