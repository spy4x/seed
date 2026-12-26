/**
 * The props of the preferences sections when the dialog saves twice before the first answer: the
 * screen keeps `pending` until the last answer, and shows only the newest save's failure.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import type { PreferencesProps } from "@ui/profile/preferences.tsx"
import { preferencesState } from "../state/preferences.ts"
import type { DraftSaveOutcome } from "../state/preferences.ts"
import { usePreferencesProps } from "./preferences-props.ts"

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }
const realSaveDraft = preferencesState.saveDraft

let props: PreferencesProps
function Probe() {
  props = usePreferencesProps()
  return null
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
