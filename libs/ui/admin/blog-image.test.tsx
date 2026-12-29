/**
 * The editor's "Insert image" control and dialog, driven in a browser DOM (happy-dom): where the
 * Markdown lands, what is refused before an upload, the pending and failed states, and where focus
 * goes after an insert.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { useRef, useState } from "preact/hooks"
import { act } from "preact/test-utils"
import {
  AdminBlogImage,
  type AdminBlogImageProps,
  type BlogImageDialogState,
  blogImageMarkdown,
  type BlogImageSelection,
  insertBlogImage,
  NO_BLOG_IMAGE_DIALOG,
} from "./blog-image.tsx"
import { ScreenForm } from "../shell/progressive.tsx"

const window = new Window({ url: `http://admin.localhost/blog/posts/1` })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  DataTransfer: globalThis.DataTransfer,
  getComputedStyle: globalThis.getComputedStyle,
}
const { createObjectURL, revokeObjectURL } = URL

beforeAll(() => {
  // The file field previews an image through an object URL, which Deno makes only from its own
  // Blob, not from the page's File.
  URL.createObjectURL = () => `blob:http://admin.localhost/preview`
  URL.revokeObjectURL = () => {}
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    // The file field writes the file it keeps back onto its input through a DataTransfer.
    DataTransfer: window.DataTransfer,
    getComputedStyle: window.getComputedStyle.bind(window),
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  Object.assign(URL, { createObjectURL, revokeObjectURL })
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ``
  root = null
})

const ADDRESS = `/blog/images/019a2f6c-0c00-7000-8000-00000000b001/widest.webp`
const BODY = `First.\n\nLast.`

/** What the fake upload answers: inserted, refused with a reason, or still under way. */
type Answer = { error: string } | `ok` | Promise<void>

/** A body textarea with the control beside it, and an app that uploads as `answer` says. */
async function mount(answer: () => Answer = () => `ok`, available = true) {
  const calls: [string, string, BlogImageSelection | null][] = []
  function Harness({ available }: { available: boolean }) {
    const [image, setImage] = useState<BlogImageDialogState>(NO_BLOG_IMAGE_DIALOG)
    const [body, setBody] = useState(BODY)
    const area = useRef<HTMLTextAreaElement>(null)
    const control: AdminBlogImageProps = {
      image,
      onOpen: () => setImage({ open: true, pending: false, error: null }),
      onClose: () => setImage(NO_BLOG_IMAGE_DIALOG),
      onInsert: async (file, alt, selection) => {
        calls.push([file.name, alt, selection])
        setImage({ open: true, pending: true, error: null })
        const said = answer()
        if (said instanceof Promise) await said
        else if (said !== `ok`) {
          setImage({ open: true, pending: false, error: said.error })
          return null
        }
        const inserted = insertBlogImage(body, selection, blogImageMarkdown(alt, ADDRESS))
        setBody(inserted.body)
        setImage(NO_BLOG_IMAGE_DIALOG)
        return inserted.caret
      },
    }
    return (
      <ScreenForm onSubmit={() => postSaves++}>
        <textarea ref={area} data-e2e="body" value={body} />
        <AdminBlogImage control={available ? control : undefined} textarea={() => area.current} />
      </ScreenForm>
    )
  }
  let postSaves = 0
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() => render(<Harness available={available} />, root!))
  const enable = () => act(() => render(<Harness available />, root!))
  return { calls, postSaves: () => postSaves, enable }
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function open(): Promise<void> {
  await act(() => find(`[data-e2e=admin-blog-insert-image]`).click())
}

async function chooseFile(file: File): Promise<void> {
  const input = find<HTMLInputElement>(`input#blog-image-file`)
  Object.defineProperty(input, `files`, { configurable: true, writable: true, value: [file] })
  await act(() => {
    input.dispatchEvent(new window.Event(`change`, { bubbles: true }) as unknown as Event)
  })
  await settle()
}

async function describeAs(alt: string): Promise<void> {
  const field = find<HTMLInputElement>(`[data-e2e=admin-blog-image-alt]`)
  field.value = alt
  await act(() => {
    field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
  })
}

async function submit(): Promise<void> {
  const form = find(`[data-e2e=admin-blog-image-submit]`).closest(`form`)!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  await settle()
}

/** A file of the page's own DOM, which its DataTransfer takes. */
const file = (name: string, type: string) =>
  new window.File([`x`], name, { type }) as unknown as File
const png = () => file(`shot.png`, `image/png`)
const textarea = () => find<HTMLTextAreaElement>(`[data-e2e=body]`)
const dialogOpen = () => document.querySelector(`[data-e2e=admin-blog-image]`) !== null

describe(`insertBlogImage`, () => {
  const image = `![A](/a.webp)`

  it(`puts the image in a paragraph of its own at a cursor inside a sentence`, () => {
    expect(insertBlogImage(`One two.`, { start: 3, end: 3 }, image)).toEqual({
      body: `One\n\n${image}\n\ntwo.`,
      caret: `One\n\n${image}`.length,
    })
  })

  it(`replaces the selected text`, () => {
    expect(insertBlogImage(`A\n\nold\n\nB`, { start: 3, end: 6 }, image).body).toBe(
      `A\n\n${image}\n\nB`,
    )
  })

  it(`adds the image at the end when the body never had focus`, () => {
    expect(insertBlogImage(BODY, null, image)).toEqual({
      body: `${BODY}\n\n${image}`,
      caret: `${BODY}\n\n${image}`.length,
    })
    expect(insertBlogImage(``, null, image)).toEqual({ body: image, caret: image.length })
  })

  it(`adds only the blank line that is missing around an empty line`, () => {
    expect(insertBlogImage(BODY, { start: 7, end: 7 }, image).body).toBe(
      `First.\n\n${image}\n\nLast.`,
    )
  })

  it(`escapes the description's brackets and backslashes, so it cannot end the Markdown early`, () => {
    expect(blogImageMarkdown(` a ] b \\ [ `, `/x.webp`)).toBe(`![a \\] b \\\\ \\[](/x.webp)`)
  })
})

describe(`the Insert image dialog`, () => {
  it(`replaces text selected before Insert image becomes available, even after blur`, async () => {
    const { enable } = await mount(undefined, false)
    textarea().focus()
    textarea().setSelectionRange(0, 6)
    textarea().blur()
    await enable()
    await open()
    await chooseFile(png())
    await describeAs(`A`)
    await submit()

    expect(textarea().value).toBe(`![A](${ADDRESS})\n\nLast.`)
  })

  it(`inserts at the start when the body gets focus immediately after render`, async () => {
    await act(async () => {
      await mount()
      textarea().focus()
      textarea().setSelectionRange(0, 0)
    })
    await open()
    await chooseFile(png())
    await describeAs(`A`)
    await submit()

    expect(textarea().value).toBe(`![A](${ADDRESS})\n\n${BODY}`)
  })

  it(`inserts at the cursor, closes, and puts focus back in the body just after the image`, async () => {
    const { calls, postSaves } = await mount()
    await act(() => {
      textarea().focus()
      textarea().setSelectionRange(3, 3)
    })
    await open()
    await chooseFile(png())
    await describeAs(`The pricing page`)
    await submit()

    expect(postSaves()).toBe(0)
    expect(calls).toEqual([[`shot.png`, `The pricing page`, { start: 3, end: 3 }]])
    const head = `Fir\n\n![The pricing page](${ADDRESS})`
    expect(textarea().value).toBe(`${head}\n\nst.\n\nLast.`)
    expect(dialogOpen()).toBe(false)
    expect(document.activeElement).toBe(textarea())
    expect([textarea().selectionStart, textarea().selectionEnd]).toEqual([head.length, head.length])
  })

  it(`inserts at the end when the body never had focus`, async () => {
    const { calls } = await mount()
    await open()
    await chooseFile(png())
    await describeAs(`A`)
    await submit()

    expect(calls[0][2]).toBe(null)
    expect(textarea().value).toBe(`${BODY}\n\n![A](${ADDRESS})`)
  })

  it(`refuses a GIF in words when it is chosen and uploads nothing`, async () => {
    const { calls, postSaves } = await mount()
    await open()
    await chooseFile(file(`cat.gif`, `image/gif`))
    // The file's name is set apart from the sentence by Unicode isolates, for right-to-left text.
    expect(find(`dialog`).textContent).toContain(
      `⁨cat.gif⁩ is not a JPEG, PNG, WebP or HEIC image.`,
    )
    await describeAs(`A cat`)
    await submit()

    expect(postSaves()).toBe(0)
    expect(calls).toEqual([])
    expect(find(`dialog`).textContent).toContain(`Choose the image to insert.`)
  })

  it(`asks for a description before it uploads, with focus on that field`, async () => {
    const { calls, postSaves } = await mount()
    await open()
    await chooseFile(png())
    await describeAs(`   `)
    await submit()

    expect(postSaves()).toBe(0)
    expect(calls).toEqual([])
    const alt = find(`[data-e2e=admin-blog-image-alt]`)
    expect(document.activeElement).toBe(alt)
    expect(alt.getAttribute(`aria-invalid`)).toBe(`true`)
    expect(find(`dialog`).textContent).toContain(`Say what the image shows.`)
  })

  it(`disables the form while uploading, and keeps the dialog open with the API's reason`, async () => {
    let finish = () => {}
    let attempt = 0
    await mount(() =>
      attempt++ === 0
        ? new Promise<void>((resolve) => finish = resolve)
        : { error: `Files are off.` }
    )
    await open()
    await chooseFile(png())
    await describeAs(`A`)
    await submit()
    expect(find<HTMLFieldSetElement>(`dialog fieldset`).disabled).toBe(true)
    await act(() => finish())
    await settle()
    expect(dialogOpen()).toBe(false)

    await open()
    await chooseFile(png())
    await describeAs(`B`)
    await submit()
    expect(dialogOpen()).toBe(true)
    expect(find(`dialog`).textContent).toContain(`Files are off.`)
    expect(find<HTMLFieldSetElement>(`dialog fieldset`).disabled).toBe(false)
    expect(textarea().value).toBe(`${BODY}\n\n![A](${ADDRESS})`)
  })
})
