/**
 * An import whose read waits for the person's answer, driven in a browser DOM (happy-dom): the
 * question, the kind's form, when the file is read again, and the wait while the answer is sent.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { ImportStatus, type ImportSummary } from "@domain/imports"
import { type ImportKindView, importKindView } from "./import-kinds.ts"
import { ImportScreen, type ImportScreenProps } from "./import-screen.tsx"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  location: globalThis.location,
  DataTransfer: globalThis.DataTransfer,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    location: window.location,
    DataTransfer: window.DataTransfer,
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
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
  return root
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

function has(selector: string): boolean {
  return document.querySelector(selector) != null
}

async function submit(selector: string): Promise<void> {
  const form = find(selector).closest("form")
  if (!form) throw new Error(`no form around ${selector}`)
  const event = new window.SubmitEvent("submit", { bubbles: true, cancelable: true })
  await act(async () => {
    form.dispatchEvent(event as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function click(selector: string): Promise<void> {
  const event = new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
  await act(async () => {
    find(selector).dispatchEvent(event as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const NOTES = importKindView(`notes`, { notes: true })!

const WORDS = { account: `Account` }
const ACCOUNTS = [[``, `Choose`], [`a1`, `Main`]]

/** Sets a native select or checkbox the way a person does: the value, then `change`. */
async function change(selector: string, set: (element: HTMLInputElement) => void): Promise<void> {
  const element = find<HTMLInputElement>(selector)
  set(element)
  await act(async () => {
    element.dispatchEvent(new window.Event(`change`, { bubbles: true }) as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** A note import whose read stopped to ask which account the file belongs to. */
const ASKED: ImportSummary = {
  id: `0190a000-0000-7000-8000-000000000001`,
  groupId: `0190a000-0000-7000-8000-0000000000aa`,
  kind: `notes`,
  status: ImportStatus.NEEDS_INPUT,
  userId: 1,
  fileName: `notes.csv`,
  fileSize: 120,
  fields: [
    { key: `title`, label: `Title`, required: true },
    { key: `body`, label: `Body` },
  ],
  preview: null,
  rowCount: null,
  savedCount: null,
  errorCount: null,
  skippedCount: null,
  options: null,
  input: { reason: `pick-account`, payload: { number: `DE89` } },
  failure: null,
  refusal: null,
  keptUntil: null,
  createdAt: new Date(`2026-11-15T10:00:00Z`),
  readAt: new Date(`2026-11-15T10:00:01Z`),
  failedAt: null,
  commitRequestedAt: null,
  committedAt: null,
  undoneAt: null,
}

function screen(overrides: Partial<ImportScreenProps> = {}): VNode {
  return (
    <ImportScreen
      kind={NOTES}
      groupName="Family"
      summary={ASKED}
      mapping={{}}
      check={null}
      {...overrides}
    />
  )
}

/** A kind whose read asks which account the file belongs to, offering the accounts it found. */
const ASKING: ImportKindView = {
  ...NOTES,
  input: {
    // The test kind's own words come from a variable: the product's kind takes its catalog's.
    describe: (_t, _reason, payload) =>
      `${WORDS.account}: ${(payload as { number: string }).number}`,
    initial: () => ({ accountId: `` }),
    render: ({ value, onChange, disabled }) => (
      <select
        id="asked-account"
        aria-label={WORDS.account}
        value={value.accountId}
        disabled={disabled}
        onChange={(event) => onChange({ accountId: event.currentTarget.value })}
      >
        {ACCOUNTS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    ),
    ready: (value) => value.accountId !== ``,
  },
}

describe("one import that needs an answer", () => {
  it("says in plain words that the file can't be read here, never the raw reason code, when the kind draws no form", async () => {
    await mount(screen())
    expect(find(`[data-e2e="import-heading"]`).textContent).toBe(`This file needs more from you`)
    const reason = find(`[data-e2e="import-input-reason"]`)
    expect(reason.textContent).toBe(`This file can't be read here. Choose another file.`)
    expect(reason.textContent).not.toContain(`pick-account`)
    expect(reason.getAttribute(`data-reason`)).toBe(`pick-account`)
    expect(has(`[data-e2e="import-input"]`)).toBe(false)
    expect(find(`[data-e2e="import-another"]`).textContent).toBe(`Choose another file`)
  })

  it("draws the kind's form and reads again only once its answer is ready", async () => {
    const answers: unknown[] = []
    await mount(screen({ kind: ASKING, onAnswer: (value) => answers.push(value) }))
    expect(find(`[data-e2e="import-input-reason"]`).textContent).toBe(`Account: DE89`)
    expect(find<HTMLButtonElement>(`[data-e2e="import-read-again"]`).disabled).toBe(true)
    await change(`#asked-account`, (select) => select.value = `a1`)
    await submit(`[data-e2e="import-read-again"]`)
    expect(answers).toEqual([{ accountId: `a1` }])
  })

  it("spaces the kind's form, the error and the button apart inside the form's fieldset (class check: no layout here)", async () => {
    await mount(screen({ kind: ASKING }))
    const button = find(`[data-e2e="import-read-again"]`)
    const stack = button.closest(`fieldset`)?.firstElementChild
    expect(stack?.classList.contains(`gap-4`)).toBe(true)
    expect(stack?.contains(find(`#asked-account`))).toBe(true)
  })

  it("holds the answer while it is sent", async () => {
    await mount(screen({ kind: ASKING, answering: true }))
    expect(find(`[data-e2e="import-read-again"]`).textContent).toBe(`Reading again…`)
    expect(find<HTMLSelectElement>(`#asked-account`).disabled).toBe(true)
  })

  it("cancels the import under the kind's question only after the person confirms it", async () => {
    let cancels = 0
    await mount(screen({ kind: ASKING, onCancel: () => cancels++ }))
    const cancel = find(`[data-e2e="import-cancel"]`)
    expect(cancel.textContent).toBe(`Cancel import`)
    expect(cancel.closest(`form`)).toBe(null)
    await click(`[data-e2e="import-cancel"]`)
    await click(`[data-e2e="confirm-dialog-cancel"]`)
    expect(cancels).toBe(0)
    expect(has(`[data-e2e="import-cancel-dialog"]`)).toBe(false)
    await click(`[data-e2e="import-cancel"]`)
    expect(find(`[data-e2e="import-cancel-dialog"]`).textContent).toContain(`Cancel this import?`)
    await click(`[data-e2e="confirm-dialog-confirm"]`)
    expect(cancels).toBe(1)
  })
})
