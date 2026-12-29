/**
 * The props of the preferences sections when the dialog saves twice before the first answer: the
 * screen keeps `pending` until the last answer, and shows only the newest save's failure.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { AppearanceSection, type PreferencesProps } from "@ui/profile/preferences.tsx"
import { preferencesState } from "../state/preferences.ts"
import type { DraftSaveOutcome } from "../state/preferences.ts"
import { pageLanguage } from "../state/page-language.ts"
import { sessionState } from "../state/session.ts"
import { themeStore } from "../state/theme.ts"
import { toasts } from "../state/toasts.ts"
import { usePreferencesProps } from "./preferences-props.ts"

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }
const realSaveDraft = preferencesState.saveDraft

let props: PreferencesProps
function Probe() {
  props = usePreferencesProps()
  return null
}

function Appearance() {
  return <AppearanceSection {...usePreferencesProps()} />
}

let root: HTMLElement | null = null
const answers: ((outcome: DraftSaveOutcome) => void)[] = []
const REGION = { locale: null, timeZone: null, hourCycle: null, firstDay: null }

beforeAll(() => {
  Object.assign(globalThis, { document: window.document })
  preferencesState.saveDraft = () => new Promise((resolve) => answers.push(resolve))
})

afterAll(async () => {
  Object.assign(globalThis, own)
  preferencesState.saveDraft = realSaveDraft
  await window.happyDOM.close()
})

afterEach(async () => {
  await act(() => render(null, root!))
  root!.remove()
  root = null
  answers.length = 0
})

async function open() {
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() => render(<Probe />, root!))
}

/** Starts a save from the dialog; its answer comes when the test says. */
async function save(): Promise<void> {
  await act(() => void props.onSave(REGION, 0))
}

/** Answers the `nth` save started. */
async function answer(nth: number, outcome: DraftSaveOutcome): Promise<void> {
  await act(() => answers[nth](outcome))
}

describe("the preferences props with overlapping saves", () => {
  it("shows no error from an earlier save that fails after a later one succeeded", async () => {
    await open()
    await save()
    await save()

    await answer(1, { ok: true })
    await answer(0, { ok: false, reason: "failed" })

    expect(props.error).toBe(null)
    expect(props.pending).toBe(false)
  })

  it("shows no error from an earlier save that fails while a later one is on its way", async () => {
    await open()
    await save()
    await save()

    await answer(0, { ok: false, reason: "failed" })

    expect(props.error).toBe(null)
    expect(props.pending).toBe(true)
  })

  it("shows the newest save's failure once every save has answered", async () => {
    await open()
    await save()
    await save()

    await answer(1, { ok: false, reason: "failed" })
    expect(props.pending).toBe(true)
    await answer(0, { ok: true })

    expect(props.error).toBe("network")
    expect(props.pending).toBe(false)
  })
})

describe("the preferences props in a support view", () => {
  const session = sessionState.peek()
  const { choose } = pageLanguage
  const { useDeviceZone, keepZone } = preferencesState
  const theme = themeStore.preference.peek()
  let sent: string[] = []

  const choices: Record<string, () => void> = {
    theme: () => props.onTheme("dark"),
    language: () => props.language!.onSelect!("de"),
    zone: () => props.onUseDeviceZone(),
    "kept zone": () => props.onKeepZone(),
  }

  beforeEach(() => {
    sent = []
    pageLanguage.choose = () => Promise.resolve(sent.push("language") > 0)
    preferencesState.useDeviceZone = () => {
      sent.push("zone")
      return Promise.resolve({ ok: false, reason: "failed", error: null })
    }
    preferencesState.keepZone = () => void sent.push("kept zone")
  })

  afterEach(() => {
    sessionState.value = session
    pageLanguage.choose = choose
    Object.assign(preferencesState, { useDeviceZone, keepZone })
    themeStore.preference.value = theme
    toasts.clear()
  })

  for (const [name, choice] of Object.entries(choices)) {
    it(`says the view is read-only and leaves the ${name} alone`, async () => {
      sessionState.value = { ...session, viewAs: { operatorId: 2, operatorName: null } }
      await open()
      await act(choice)
      expect(toasts.list.value.map((toast) => toast.body)).toEqual([
        "You are viewing this account as its owner, so you cannot change it.",
      ])
      expect(sent).toEqual([])
      expect(themeStore.preference.value).toBe(theme)
    })
  }

  it("puts the theme back on screen, and closes a dialog that would cover the message", async () => {
    sessionState.value = { ...session, viewAs: { operatorId: 2, operatorName: null } }
    root = window.document.createElement("div") as unknown as HTMLElement
    window.document.body.appendChild(root as never)
    await act(() => render(<Appearance />, root!))
    const dialog = window.document.createElement("dialog")
    window.document.body.appendChild(dialog)
    dialog.showModal()

    const radio = (name: string) =>
      root!.querySelector<HTMLInputElement>(`[data-e2e=preferences-theme-${name}]`)!
    await act(() => radio("dark").click())

    expect(toasts.list.value.length).toBe(1)
    expect(radio("dark").checked).toBe(false)
    expect(radio("system").checked).toBe(true)
    expect(dialog.open).toBe(false)
    dialog.remove()
  })

  it("applies every choice in an ordinary session, with no message", async () => {
    await open()
    for (const choice of Object.values(choices)) await act(choice)
    expect(sent).toEqual(["language", "zone", "kept zone"])
    expect(themeStore.preference.value).toBe("dark")
    expect(toasts.list.value).toEqual([])
  })
})
