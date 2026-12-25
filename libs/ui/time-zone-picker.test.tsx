/** The time zone picker in a browser DOM (happy-dom): its labels carry the offset at `now`. */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { TimeZonePicker } from "./time-zone-picker.tsx"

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

const WINTER = new Date(`2026-01-15T12:00:00Z`)
const SUMMER = new Date(`2026-07-15T12:00:00Z`)

async function show(now: Date): Promise<void> {
  const picker = <TimeZonePicker id="zone" value="Europe/Berlin" now={now} onChange={() => {}} />
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(picker, root!))
}

describe(`TimeZonePicker`, () => {
  it(`shows the shown zone's offset at the new moment when now moves across daylight saving time`, async () => {
    await show(WINTER)
    const input = document.querySelector<HTMLInputElement>(`#zone`)!
    expect(input.value).toContain(`GMT+1`)

    await show(SUMMER)

    expect(input.value).toContain(`GMT+2`)
  })
})
