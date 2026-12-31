/**
 * The attachments section on a product's own record kind, end to end in a browser DOM (happy-dom):
 * the store built from a second kind's calls and `RecordAttachments` with that kind's labels and
 * hook. The server is a fake calls port that answers each of the kind's operations, so the test
 * also shows which operation each step sends.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import type { Attachment } from "@domain/attachments"
import { attachButtonId, RecordAttachments } from "@ui/shell/record-attachments.tsx"
import {
  type AttachmentCallPort,
  attachmentCalls,
  createAttachmentsStore,
} from "./state/attachments.ts"

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  getComputedStyle: globalThis.getComputedStyle,
  location: globalThis.location,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    getComputedStyle: window.getComputedStyle.bind(window),
    location: window.location,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

const GROUP = `0199c3a0-0000-7000-8000-000000000001`
const TASK = `0199c3a0-0000-7000-8000-000000000002`
const UPLOAD = `0199c3a0-0000-7000-8000-000000000101`
const MB = 1024 * 1024
const usage = {
  files: 3,
  bytes: 5 * MB,
  maxFiles: 100,
  maxBytes: 200 * MB,
  maxFileBytes: 2 * MB,
  maxPerRecord: 10,
}

/** A fake server for the `taskFile` kind: it records each operation and answers it. */
function taskFileServer() {
  const sent: string[] = []
  const stored: Attachment = {
    id: UPLOAD,
    recordId: TASK,
    name: `receipt.pdf`,
    contentType: `application/pdf`,
    size: 1000,
    createdByUserId: 1,
    createdAt: new Date(0),
  }
  const answers: Record<string, unknown> = {
    "taskFile.list": { attachments: [], usage },
    "taskFile.sign": { id: UPLOAD, url: `https://files.test/${UPLOAD}`, headers: {} },
    "taskFile.confirm": { attachment: stored },
    "taskFile.remove": { id: UPLOAD },
  }
  const answer = <T,>(name: string, payload: unknown): Promise<T> => {
    const { taskId } = payload as { taskId?: string }
    sent.push(taskId ? `${name} ${taskId}` : name)
    return name in answers
      ? Promise.resolve(answers[name] as T)
      : Promise.reject(new Error(`no answer for ${name}`))
  }
  const port: AttachmentCallPort = { query: answer, command: answer }
  return { sent, port }
}

async function clickOn(target: Element): Promise<void> {
  await act(async () => {
    target.dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function clickText(label: string): Promise<void> {
  const target = [...document.querySelectorAll(`button, [role=menuitem]`)]
    .find((candidate) => candidate.textContent?.trim() === label)
  if (!target) throw new Error(`no control reads ${label}`)
  await clickOn(target as unknown as Element)
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

describe(`attachments on a second record kind`, () => {
  it(`uploads, lists and removes a receipt through the kind's own operations`, async () => {
    const { sent, port } = taskFileServer()
    // The PUT waits, as over a network, so the list is drawn with the file still uploading.
    const put = Promise.withResolvers<void>()
    const store = createAttachmentsStore({
      ...attachmentCalls({ prefix: `taskFile`, recordField: `taskId` }, port),
      put: (_upload, _file, onProgress) => (onProgress(100), put.promise),
      canCall: () => true,
      locale: () => `en`,
    })
    /** The product's view: the store's state in, its actions out. */
    const Receipts = () => (
      <RecordAttachments
        groupId={GROUP}
        groupName={`Family`}
        hook={`receipt`}
        labels={{ title: `Receipts`, attach: `Add receipts`, removeConfirm: `Remove receipt` }}
        items={store.rows.value.map((row) => ({ ...row, error: undefined }))}
        usage={store.usage.value}
        refusals={store.refusals.value}
        plan={store.plan.value}
        onAdd={store.add}
        onCancel={store.cancel}
        onRemove={store.remove}
      />
    )
    const root = document.createElement(`div`)
    document.body.append(root)
    await store.open(GROUP, TASK)
    await act(() => render(<Receipts />, root))

    const input = root.querySelector(`#${attachButtonId(`receipt`)}-input`)!
    const receipt = new File([new Uint8Array(1000)], `receipt.pdf`, { type: `application/pdf` })
    Object.defineProperty(input, `files`, { configurable: true, value: [receipt] })
    await act(() => {
      input.dispatchEvent(new window.Event(`change`, { bubbles: true }) as unknown as Event)
    })
    await settle()
    put.resolve()
    await settle()

    expect([...root.querySelectorAll(`[role=status]`)].map((region) => region.textContent))
      .toEqual([``, `receipt.pdf uploaded.`])
    expect(root.querySelector(`[data-e2e=receipts-count]`)?.textContent).toBe(`1 of 10`)
    expect(root.querySelector(`[aria-label="Actions for receipt.pdf"]`)).not.toBeNull()

    await clickOn(root.querySelector(`[aria-label="Actions for receipt.pdf"]`)!)
    await clickText(`Remove`)
    expect(root.querySelector(`[data-e2e=receipt-remove-dialog]`)).not.toBeNull()
    await clickText(`Remove receipt`)
    await settle()

    expect(root.querySelector(`[aria-label="Actions for receipt.pdf"]`)).toBeNull()
    expect(document.activeElement?.id).toBe(attachButtonId(`receipt`))
    expect(sent).toEqual([
      `taskFile.list ${TASK}`,
      `taskFile.sign ${TASK}`,
      `taskFile.confirm`,
      `taskFile.remove`,
    ])
    await act(() => render(null, root))
  })
})
