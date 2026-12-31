/**
 * A record's attachments section, `RecordAttachments`, driven in a browser DOM (happy-dom), with the
 * note's wording unless a test says otherwise: choosing and dropping files, removing one (asked
 * first for a stored file), where focus goes, the quota line, the viewer's read-only list, and a
 * second kind's own labels and hooks.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import type { AttachmentItem } from "@spy4x/preact-ui/attachment-list"
import {
  ATTACH_BUTTON_ID,
  attachButtonId,
  quotaLine,
  RecordAttachments,
  type RecordAttachmentsProps,
} from "./record-attachments.tsx"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import app from "@i18n/app/en.ts"
import appRu from "@i18n/app/ru.ts"
import appAr from "@i18n/app/ar.ts"
import { seedAutomaticLocale } from "@platform/automatic-locale.ts"

/** The `app` catalog's English, as a screen without a provider reads it. */
const EN = createTranslator({ language: `en`, catalogs: [{ source: app }] })
/** The `app` catalog in Russian, as the SPA reads it for a person who chose Russian. */
const RU = createTranslator({ language: `ru`, catalogs: [{ source: app, translation: appRu }] })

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
  // A browser's elements have `ondrop` and the other drag handlers; happy-dom's lack them, and
  // Preact then listens for `Drop` instead of `drop`. Giving them the properties makes Preact
  // listen for the events a browser fires.
  for (const name of [`ondrop`, `ondragover`, `ondragleave`]) {
    if (!(name in window.HTMLElement.prototype)) {
      Object.defineProperty(window.HTMLElement.prototype, name, { value: null, writable: true })
    }
  }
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

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = root?.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

const has = (selector: string) => root?.querySelector(selector) != null

/** Lets queued microtasks and timers run inside `act`. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

async function clickOn(target: Element): Promise<void> {
  await act(async () => {
    target.dispatchEvent(
      new window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: 0,
      }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const click = (selector: string) => clickOn(find(selector))

async function clickText(label: string): Promise<void> {
  const target = [...document.querySelectorAll("button, a, [role=menuitem]")]
    .find((candidate) => candidate.textContent?.trim() === label)
  if (!target) throw new Error(`no control reads ${label}`)
  await clickOn(target as unknown as Element)
}

/** Records the calls a callback gets. */
function spy<A extends unknown[], R = void>(result?: R) {
  const calls: A[] = []
  return { calls, fn: (...args: A) => (calls.push(args), result as R) }
}

const MB = 1024 * 1024
const pdf: AttachmentItem = {
  id: `0199c3a0-0000-7000-8000-000000000101`,
  name: `scan.pdf`,
  size: MB,
  type: `application/pdf`,
  status: `ready`,
}
const png: AttachmentItem = {
  id: `0199c3a0-0000-7000-8000-000000000102`,
  name: `tickets.png`,
  size: 820 * 1024,
  type: `image/png`,
  status: `ready`,
}

const base: RecordAttachmentsProps = {
  groupId: `0199c3a0-0000-7000-8000-000000000001`,
  groupName: `Family`,
  items: [],
  usage: {
    files: 37,
    bytes: 41 * MB,
    maxFiles: 100,
    maxBytes: 200 * MB,
    maxFileBytes: 2 * MB,
    maxPerRecord: 10,
  },
  refusals: [],
  plan: null,
}

describe(`note attachments section`, () => {
  it(`lets viewers retry an unknown list and focus the recovered files`, async () => {
    const retry = spy<[]>()
    const props = { ...base, readOnly: true, listError: "Unavailable", onRetryList: retry.fn }
    await mount(<RecordAttachments {...props} />)
    expect(root!.textContent).toContain("Unavailable")
    expect(has(`#${ATTACH_BUTTON_ID}`)).toBe(false)
    find("button").focus()
    await clickText("Try again")
    expect(retry.calls).toHaveLength(1)
    await act(() => render(<RecordAttachments {...base} readOnly items={[pdf]} />, root!))
    expect(document.activeElement?.id).toBe("note-attachments-heading")
  })

  it(`shows the count and drop prompt only after a successful empty read`, async () => {
    const props = { ...base, loading: true }
    await mount(<RecordAttachments {...props} />)
    const empty = "[data-e2e=note-attachments-empty]"
    const count = "[data-e2e=note-attachments-count]"
    expect(has(empty)).toBe(false)
    expect(has(count)).toBe(false)
    const failed = { ...base, listError: "Unavailable", onRetryList: () => {} }
    await act(() => render(<RecordAttachments {...failed} />, root!))
    expect(has(empty)).toBe(false)
    expect(has(count)).toBe(false)
    expect(has(`#${ATTACH_BUTTON_ID}`)).toBe(true)
    await act(() => render(<RecordAttachments {...base} />, root!))
    expect(has(empty)).toBe(true)
    expect(has(count)).toBe(true)
  })

  it(`hands a choice's accepted and refused files to onAdd as one batch`, async () => {
    const add = spy<[File[]]>()
    await mount(<RecordAttachments {...base} onAdd={add.fn} />)
    const input = find<HTMLInputElement>(`#${ATTACH_BUTTON_ID}-input`)
    const scan = new File([`x`], `scan.pdf`, { type: `application/pdf` })
    const heic = new File([`x`], `photo.heic`, { type: `image/heic` })
    Object.defineProperty(input, `files`, { configurable: true, value: [scan, heic] })
    await act(() => {
      input.dispatchEvent(new window.Event(`change`, { bubbles: true }) as unknown as Event)
    })
    await settle()
    expect(add.calls.map(([files]) => files.map((file) => file.name))).toEqual([
      [`scan.pdf`, `photo.heic`],
    ])
  })

  it(`attaches files dropped anywhere on the section`, async () => {
    const add = spy<[File[]]>()
    await mount(<RecordAttachments {...base} items={[pdf]} onAdd={add.fn} />)
    const scan = new File([`x`], `map.jpg`, { type: `image/jpeg` })
    const event = new window.Event(`drop`, { bubbles: true, cancelable: true })
    Object.defineProperty(event, `dataTransfer`, {
      value: { files: [scan], types: [`Files`] },
    })
    await act(() => {
      find(`[data-e2e=note-attachments]`).dispatchEvent(event as unknown as Event)
    })
    await settle()
    expect(add.calls.map(([files]) => files.map((file) => file.name))).toEqual([[`map.jpg`]])
  })

  it(`asks before removing a stored file, names the group, then moves focus to Attach files`, async () => {
    const remove = spy<[string], Promise<string | null>>(Promise.resolve(null))
    const props = { ...base, items: [pdf], onRemove: remove.fn }
    await mount(<RecordAttachments {...props} />)

    await click(`[aria-label="Actions for scan.pdf"]`)
    await clickText(`Remove`)
    expect(remove.calls).toEqual([])
    const dialog = find(`[data-e2e=note-attachment-remove-dialog]`)
    expect(dialog.textContent).toContain(`Remove this file?`)
    expect(dialog.textContent).toContain(
      `"scan.pdf" will be removed from this note for everyone in Family.`,
    )

    await clickText(`Remove file`)
    expect(remove.calls).toEqual([[pdf.id]])
    // The app drops the row once the server removed it.
    await act(() => render(<RecordAttachments {...props} items={[]} />, root!))
    await settle()
    expect(document.activeElement?.id).toBe(ATTACH_BUTTON_ID)
  })

  it(`shows why a removal failed`, async () => {
    const sentence = `Could not remove scan.pdf. Check your connection and try again.`
    const remove = spy<[string], Promise<string | null>>(Promise.resolve(sentence))
    await mount(<RecordAttachments {...base} items={[pdf]} onRemove={remove.fn} />)
    await click(`[aria-label="Actions for scan.pdf"]`)
    await clickText(`Remove`)
    await clickText(`Remove file`)
    expect(find(`[data-e2e=note-attachments]`).textContent).toContain(sentence)
    expect(has(`[aria-label="Actions for scan.pdf"]`)).toBe(true)
  })

  it(`forgets a waiting file at once, with no question, as nothing of it is stored`, async () => {
    const cancel = spy<[string]>()
    const waiting = { ...pdf, status: `waiting` as const }
    await mount(<RecordAttachments {...base} items={[waiting]} onCancel={cancel.fn} />)
    await click(`[aria-label="Remove scan.pdf"]`)
    expect(cancel.calls).toEqual([[pdf.id]])
    expect(has(`[data-e2e=note-attachment-remove-dialog]`)).toBe(false)
  })

  it(`says a file chosen on a new note uploads when the note is created`, async () => {
    const waiting = { ...pdf, status: `waiting` as const }
    await mount(<RecordAttachments {...base} creating items={[waiting]} />)
    expect(find(`[data-e2e=note-attachments]`).textContent).toContain(
      `Uploads when you create the note`,
    )
  })

  it(`counts the note's files without the failed ones, against the plan's per-note limit`, async () => {
    const failed = { ...png, status: `failed` as const }
    await mount(<RecordAttachments {...base} items={[pdf, failed]} />)
    expect(find(`[data-e2e=note-attachments-count]`).textContent).toBe(`1 of 10`)
  })

  it(`shows the drop zone with the rules when the note has no files`, async () => {
    await mount(<RecordAttachments {...base} />)
    const empty = find(`[data-e2e=note-attachments-empty]`).textContent
    expect(empty).toContain(`Drop images or PDFs here, or choose files.`)
    expect(empty).toContain(`JPEG, PNG, WebP, GIF or PDF, up to 2 MB each.`)
  })

  it(`gives a viewer the list only, and nothing when the note has no files`, async () => {
    await mount(
      <RecordAttachments
        {...base}
        readOnly
        items={[pdf]}
        onDownload={() => Promise.resolve(null)}
      />,
    )
    expect(has(`#${ATTACH_BUTTON_ID}`)).toBe(false)
    expect(has(`[data-e2e=note-attachments-quota]`)).toBe(false)
    expect(has(`[aria-label="Download scan.pdf"]`)).toBe(true)
    await click(`[aria-label="Actions for scan.pdf"]`)
    await expect(clickText(`Remove`)).rejects.toThrow(`no control reads Remove`)

    await act(() => render(<RecordAttachments {...base} readOnly />, root!))
    expect(has(`[data-e2e=note-attachments]`)).toBe(false)
  })

  it(`offers no Attach files when the plan's file cap is 0, and keeps Remove on files already there`, async () => {
    const remove = spy<[string], Promise<string | null>>(Promise.resolve(null))
    await mount(
      <RecordAttachments {...base} canAttach={false} items={[pdf]} onRemove={remove.fn} />,
    )
    expect(has(`#${ATTACH_BUTTON_ID}`)).toBe(false)
    expect(has(`[data-e2e=note-attachments-quota]`)).toBe(false)
    await click(`[aria-label="Actions for scan.pdf"]`)
    await clickText(`Remove`)
    await clickText(`Remove file`)
    expect(remove.calls).toEqual([[pdf.id]])

    await act(() => render(<RecordAttachments {...base} canAttach={false} />, root!))
    expect(has(`[data-e2e=note-attachments]`)).toBe(false)
  })

  describe(`when the last file goes at a file cap of 0, and the section with it`, () => {
    const [title, save] = [`Trip to Hue`, `Save`]
    /** A note's page whose plan allows no file, with `items` attached. */
    const page = (items: AttachmentItem[], props: Partial<RecordAttachmentsProps> = {}) => (
      <main>
        <h1>{title}</h1>
        <button type="button">{save}</button>
        <RecordAttachments {...base} canAttach={false} items={items} {...props} />
      </main>
    )

    it(`moves focus to the page's heading after a confirmed removal`, async () => {
      const onRemove = () => Promise.resolve(null)
      await mount(page([pdf], { onRemove }))
      await click(`[aria-label="Actions for scan.pdf"]`)
      await clickText(`Remove`)
      await clickText(`Remove file`)
      await act(() => render(page([], { onRemove }), root!))
      await settle()
      expect(document.activeElement?.textContent).toBe(title)
    })

    it(`moves focus to the page's heading after a failed file is removed at once`, async () => {
      const failed = { ...png, status: `failed` as const }
      const onCancel = () => render(page([]), root!)
      await mount(page([failed], { onCancel }))
      find(`[aria-label="Remove tickets.png"]`).focus()
      await click(`[aria-label="Remove tickets.png"]`)
      expect(document.activeElement?.textContent).toBe(title)
    })

    it(`leaves focus on a control outside the section`, async () => {
      await mount(page([pdf]))
      find(`main > button`).focus()
      await act(() => render(page([]), root!))
      await settle()
      expect(document.activeElement?.textContent).toBe(save)
    })
  })

  it(`offers Retry on a failed upload, but not when the plan's file cap is 0`, async () => {
    const failed = { ...png, status: `failed` as const }
    await mount(<RecordAttachments {...base} items={[failed]} />)
    expect(has(`[aria-label="Retry tickets.png"]`)).toBe(true)

    await act(() =>
      render(<RecordAttachments {...base} canAttach={false} items={[failed]} />, root!)
    )
    expect(root!.textContent).toContain(`tickets.png`)
    expect(has(`[aria-label="Retry tickets.png"]`)).toBe(false)
  })

  for (
    const [files, bytes, entitlement] of [
      [100, 180, `maxAttachments`],
      [101, 201, `maxAttachments`],
      [90, 200, `storageBytes`],
      [37, 201, `storageBytes`],
    ] as const
  ) {
    it(`warns before picking at ${files} files and ${bytes} MB without moving focus (#2969)`, async () => {
      await mount(<RecordAttachments {...base} usage={null} />)
      const picker = find(`#${ATTACH_BUTTON_ID}`)
      picker.focus()
      const region = find(`[role=status]`)
      expect(region.textContent).toBe(``)
      const usage = { ...base.usage!, files, bytes: bytes * MB }
      await act(() => render(<RecordAttachments {...base} usage={usage} />, root!))
      expect(region.querySelector(`[data-entitlement=${entitlement}]`) !== null).toBe(true)
      expect(document.activeElement === picker).toBe(true)
      expect(find(`[data-e2e=note-attachments-quota]`).textContent).toBe(
        `Family uses ${files} of 100 files and ${bytes} MB of 200 MB.`,
      )
      await act(() => render(<RecordAttachments {...base} />, root!))
      expect(region.textContent).toBe(``)
    })
  }

  it(`replaces the advance warning with the focused server refusal`, async () => {
    const props = { ...base, usage: { ...base.usage!, files: 100 } }
    await mount(<RecordAttachments {...props} />)
    expect(find(`[data-e2e=plan-refusal]`).textContent).toContain(`100 files`)
    const plan = {
      code: `PLAN_LIMIT_REACHED`,
      entitlement: `storageBytes`,
      limit: MB,
      canUpgrade: false,
    } as const
    await act(() => render(<RecordAttachments {...props} plan={plan} />, root!))
    expect(root!.querySelectorAll(`[data-e2e=plan-refusal]`).length).toBe(1)
    expect(document.activeElement === find(`[data-entitlement=storageBytes]`)).toBe(true)
  })

  it(`leaves out advance warnings for viewers, disabled uploads and uncapped plans`, async () => {
    const usage = { ...base.usage!, files: 100 }
    await mount(<RecordAttachments {...base} usage={usage} items={[pdf]} />)
    expect(has(`[data-e2e=plan-refusal]`)).toBe(true)
    for (
      const props of [
        { usage, readOnly: true },
        { usage, canAttach: false },
        { usage: { ...usage, maxFiles: null, maxBytes: null } },
        { usage: { ...usage, maxFiles: 0, maxBytes: 0 } },
      ]
    ) {
      await act(() => render(<RecordAttachments {...base} {...props} items={[pdf]} />, root!))
      expect(has(`[data-e2e=plan-refusal]`)).toBe(false)
    }
  })

  it(`says in words, not only in colour, that the group's room is almost full`, async () => {
    await mount(<RecordAttachments {...base} usage={{ ...base.usage!, files: 90 }} />)
    expect(find(`[data-e2e=note-attachments-quota]`).textContent).toBe(
      `Almost full. Family uses 90 of 100 files and 41 MB of 200 MB.`,
    )
    await act(() => render(<RecordAttachments {...base} />, root!))
    expect(find(`[data-e2e=note-attachments-quota]`).textContent?.trim()).toBe(
      `Family uses 37 of 100 files and 41 MB of 200 MB.`,
    )
  })

  it(`writes the storage line's sizes in the person's language, as the file rows do`, async () => {
    await mount(
      <I18nContext.Provider value={RU}>
        <RecordAttachments {...base} items={[pdf]} />
      </I18nContext.Provider>,
    )
    const line = find(`[data-e2e=note-attachments-quota]`).textContent ?? ``
    expect(line).toContain(`41 МБ`)
    expect(line).toContain(`200 МБ`)
    expect(line).not.toContain(` MB`)
    expect(find(`[data-e2e=note-attachments]`).textContent).toContain(`1 МБ`)
  })

  it(`names each refused file`, async () => {
    await mount(
      <RecordAttachments {...base} items={[pdf]} refusals={[`photo.heic cannot be attached.`]} />,
    )
    expect(find(`[data-e2e=note-attachments-refusals]`).textContent).toContain(`photo.heic`)
  })

  /** What each status region of the section holds: one entry per region a screen reader hears. */
  const statuses = () =>
    [...root!.querySelectorAll(`[role=status]`)].map((region) => region.textContent)
  /** Draws the section with each list of files in turn, as the store's changes would. */
  async function uploads(...steps: AttachmentItem[][]): Promise<void> {
    await mount(<RecordAttachments {...base} items={steps[0]} />)
    for (const items of steps.slice(1)) {
      await act(() => render(<RecordAttachments {...base} items={items} />, root!))
      await settle()
    }
  }
  const uploading: AttachmentItem = { ...pdf, status: `uploading`, progress: 40 }

  it(`announces a finished upload once, in one status region`, async () => {
    await uploads([uploading], [pdf])
    expect(statuses()).toEqual([``, `scan.pdf uploaded.`])
  })

  it(`announces the first file attached to an empty note`, async () => {
    await uploads([], [uploading], [pdf])
    expect(statuses()).toEqual([``, `scan.pdf uploaded.`])
  })

  it(`announces a failed upload, then its retry's success`, async () => {
    await uploads([uploading], [{ ...pdf, status: `failed` }])
    expect(statuses()).toEqual([``, `scan.pdf: Upload failed.`])
    for (const items of [[uploading], [pdf]]) {
      await act(() => render(<RecordAttachments {...base} items={items} />, root!))
      await settle()
    }
    expect(statuses()).toEqual([``, `scan.pdf uploaded.`])
  })
})

/** Every element id and `data-e2e` hook the section draws, in document order. */
function hooks(): string[] {
  return [...document.querySelectorAll(`[id], [data-e2e], [aria-labelledby]`)].flatMap((node) =>
    [`id`, `data-e2e`, `aria-labelledby`].flatMap((name) => {
      const value = node.getAttribute(name)
      return value ? [`${name}=${value}`] : []
    })
  )
}

describe(`record attachments for another kind`, () => {
  /** The labels a product with receipts on a transaction would pass. */
  const receipts = {
    title: `Receipts`,
    attach: `Add receipts`,
    empty: `Drop receipts here, or choose them.`,
    waitingCreate: `Uploads when you save the transaction`,
    removeTitle: `Remove this receipt?`,
    removeMessage: (name: string, group: string) =>
      `"${name}" will be removed from this transaction for everyone in ${group}.`,
    removeConfirm: `Remove receipt`,
  }

  it(`draws the note's wording and hooks when no labels or hook are given`, async () => {
    await mount(<RecordAttachments {...base} />)
    expect(find(`h2`).textContent).toBe(`Attachments 0 of 10`)
    expect(find(`#${ATTACH_BUTTON_ID}`).textContent).toContain(`Attach files`)
    const seen = new Set(hooks())
    await act(() => render(<RecordAttachments {...base} items={[pdf]} />, root!))
    await click(`[aria-label="Actions for scan.pdf"]`)
    await clickText(`Remove`)
    for (const hook of hooks()) seen.add(hook)
    // The hooks the e2e page objects and the palette read, as the note section drew them before it
    // took a kind's hook: none may change.
    expect([...seen].filter((hook) => hook.includes(`note-attachment`)).sort()).toEqual([
      `aria-labelledby=note-attachments-heading`,
      `data-e2e=note-attachment-remove-dialog`,
      `data-e2e=note-attachments`,
      `data-e2e=note-attachments-count`,
      `data-e2e=note-attachments-empty`,
      `data-e2e=note-attachments-quota`,
      `id=note-attachments-0199c3a0-0000-7000-8000-000000000101-meta`,
      `id=note-attachments-attach`,
      `id=note-attachments-attach-input`,
      `id=note-attachments-heading`,
    ])
  })

  it(`draws the given labels and hooks instead of the note's`, async () => {
    const remove = spy<[string], Promise<string | null>>(Promise.resolve(null))
    const waiting = { ...png, status: `waiting` as const }
    await mount(
      <RecordAttachments
        {...base}
        hook={`receipt`}
        labels={receipts}
        creating
        items={[pdf, waiting]}
        onRemove={remove.fn}
      />,
    )
    const section = find(`[data-e2e=receipts]`)
    expect(section.getAttribute(`aria-labelledby`)).toBe(`receipts-heading`)
    expect(find(`#receipts-heading`).textContent).toBe(`Receipts 2 of 10`)
    expect(find(`#${attachButtonId(`receipt`)}`).textContent).toContain(`Add receipts`)
    expect(section.textContent).toContain(`Uploads when you save the transaction`)
    expect(section.textContent).not.toContain(`note`)
    expect(hooks().some((hook) => hook.includes(`note-attachment`))).toBe(false)

    await click(`[aria-label="Actions for scan.pdf"]`)
    await clickText(`Remove`)
    const dialog = find(`[data-e2e=receipt-remove-dialog]`)
    expect(dialog.textContent).toContain(`Remove this receipt?`)
    expect(dialog.textContent).toContain(
      `"scan.pdf" will be removed from this transaction for everyone in Family.`,
    )
    await clickText(`Remove receipt`)
    expect(remove.calls).toEqual([[pdf.id]])
  })

  it(`words the empty drop zone with the given label`, async () => {
    await mount(<RecordAttachments {...base} hook={`receipt`} labels={receipts} />)
    expect(find(`[data-e2e=receipts-empty]`).textContent).toContain(
      `Drop receipts here, or choose them.`,
    )
  })
})

describe(`quota line`, () => {
  it(`names the group, its files and its bytes against the plan's caps`, () => {
    const { message, warn } = quotaLine(`Family`, base.usage!, `en`)
    expect(EN.t(message.key, message.values)).toBe(
      `Family uses 37 of 100 files and 41 MB of 200 MB.`,
    )
    expect(warn).toBe(false)
  })

  it(`writes one kind of digit in Arabic with an Automatic region format`, () => {
    const arabic = createTranslator({
      language: `ar`,
      catalogs: [{ source: app, translation: appAr }],
      numberLocale: seedAutomaticLocale(`ar`, [`en-US`]),
    })
    const { message } = quotaLine(`Family`, base.usage!, arabic.language)
    const line = arabic.t(message.key, message.values)
    expect(line).toContain(`37`)
    expect(line).toContain(`41`)
    expect(line).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]/)
  })

  it(`turns to the warning tone from 90 % of either cap`, () => {
    expect(quotaLine(`Family`, { ...base.usage!, files: 90 }, `en`).warn).toBe(true)
    expect(quotaLine(`Family`, { ...base.usage!, bytes: 180 * MB }, `en`).warn).toBe(true)
    expect(quotaLine(`Family`, { ...base.usage!, files: 89, bytes: 179 * MB }, `en`).warn).toBe(
      false,
    )
  })

  it(`leaves out a cap the plan does not set`, () => {
    const { message } = quotaLine(
      `Family`,
      { ...base.usage!, maxFiles: null, maxBytes: null },
      `en`,
    )
    expect(EN.t(message.key, message.values)).toBe(`Family uses 37 files and 41 MB.`)
  })
})
