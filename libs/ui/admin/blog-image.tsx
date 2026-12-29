// The editor's "Insert image" control and dialog (docs/blog.md, "Images in a post"): the operator
// picks an image and says what it shows; the app uploads it and the body gets its Markdown.
import type { JSX } from "preact"
import { createPortal } from "preact/compat"
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import { BLOG_IMAGE_MAX_BYTES, BLOG_IMAGE_TYPES } from "@domain/blog"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { FileInput } from "@spy4x/preact-ui/file-input"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Modal } from "@spy4x/preact-ui/modal"
import { ScreenForm } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"

/** The image dialog as the app keeps it. */
export interface BlogImageDialogState {
  open: boolean
  /** The image is uploading; the form is disabled. */
  pending: boolean
  /** Why the upload failed, shown under the form, or `null`. */
  error: string | null
}

export const NO_BLOG_IMAGE_DIALOG: BlogImageDialogState = {
  open: false,
  pending: false,
  error: null,
}

/** Where the operator's cursor or selection was in the body. */
export interface BlogImageSelection {
  start: number
  end: number
}

/** The Markdown of an image: `![alt](address)`, with the alt's brackets and backslashes escaped. */
export function blogImageMarkdown(alt: string, address: string): string {
  return `![${alt.trim().replace(/[\\[\]]/g, `\\$&`)}](${address})`
}

/**
 * `body` with `markdown` in a paragraph of its own: over `selection`, or at the end when there is
 * none (the body never had focus). A blank line separates it from the text around it, so the
 * image is no part of a sentence. `caret` is the position just after the inserted Markdown.
 */
export function insertBlogImage(
  body: string,
  selection: BlogImageSelection | null,
  markdown: string,
): { body: string; caret: number } {
  const start = Math.min(selection?.start ?? body.length, body.length)
  const end = Math.max(start, Math.min(selection?.end ?? body.length, body.length))
  const before = body.slice(0, start).replace(/[ \t]*$/, ``)
  const after = body.slice(end).replace(/^[ \t]*/, ``)
  const lead = before === ``
    ? ``
    : before.endsWith(`\n\n`)
    ? ``
    : before.endsWith(`\n`)
    ? `\n`
    : `\n\n`
  const trail = after === ``
    ? ``
    : after.startsWith(`\n\n`)
    ? ``
    : after.startsWith(`\n`)
    ? `\n`
    : `\n\n`
  const head = `${before}${lead}${markdown}`
  return { body: `${head}${trail}${after}`, caret: head.length }
}

export interface AdminBlogImageProps {
  image: BlogImageDialogState
  onOpen: () => void
  onClose: () => void
  /**
   * Uploads `file` and puts its Markdown in the body over `selection`; answers the caret's new
   * position, or `null` when the upload failed (the dialog then says why and stays open).
   */
  onInsert: (file: File, alt: string, selection: BlogImageSelection | null) => Promise<
    number | null
  >
}

const ACCEPT = [...BLOG_IMAGE_TYPES, `.heic`, `.heif`].join(`,`)
const MAX_MB = BLOG_IMAGE_MAX_BYTES / 1024 / 1024

/**
 * The secondary "Insert image" button beside the body, and its dialog: a file and a required
 * description. A file of another type or over 20 MB is refused in words before any upload. Once
 * inserted, the dialog closes and focus goes back to the body, just after the image.
 */
export function AdminBlogImage({ control, textarea }: {
  control?: AdminBlogImageProps
  textarea: () => HTMLTextAreaElement | null
}): JSX.Element | null {
  const t = useAdminText()
  // The body can gain and lose focus before the demo check makes the button available.
  const focused = useRef(false)
  const portal = useRef<HTMLElement>(null)
  const selection = useRef<BlogImageSelection | null>(null)
  const [caret, setCaret] = useState<number | null>(null)
  useLayoutEffect(() => {
    const body = textarea()
    const mark = () => focused.current = true
    body?.addEventListener(`focus`, mark)
    return () => body?.removeEventListener(`focus`, mark)
  }, [])
  // Runs after the dialog's own focus restore, which hands focus back to this button.
  useEffect(() => {
    if (caret === null || control?.image.open) return
    const body = textarea()
    body?.focus()
    body?.setSelectionRange(caret, caret)
    setCaret(null)
  }, [caret, control?.image.open])

  if (!control) return null
  const open = (event: JSX.TargetedMouseEvent<HTMLButtonElement>) => {
    // Keep the dialog's form outside the post form so submitting an image never saves the post.
    portal.current = event.currentTarget.ownerDocument.body
    const body = textarea()
    selection.current = focused.current && body
      ? { start: body.selectionStart, end: body.selectionEnd }
      : null
    control.onOpen()
  }
  return (
    <div class="flex justify-end">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        class="min-h-11 sm:min-h-9"
        data-e2e="admin-blog-insert-image"
        onClick={open}
      >
        {t.t(`AdminBlogImage.insert`)}
      </Button>
      {control.image.open && portal.current && createPortal(
        <ImageDialog
          {...control}
          onInsert={async (file, alt) => {
            const at = await control.onInsert(file, alt, selection.current)
            if (at !== null) setCaret(at)
            return at
          }}
        />,
        portal.current,
      )}
    </div>
  )
}

/** The dialog: its own fields, checked on submit; the upload's refusal under the form. */
function ImageDialog(
  { image, onClose, onInsert }: Pick<AdminBlogImageProps, `image` | `onClose`> & {
    onInsert: (file: File, alt: string) => Promise<number | null>
  },
): JSX.Element {
  const t = useAdminText()
  const [file, setFile] = useState<File | null>(null)
  const [alt, setAlt] = useState(``)
  const [errors, setErrors] = useState<{ file?: string; alt?: string }>({})
  const form = useRef<HTMLDivElement>(null)
  const submit = () => {
    const found = {
      file: file ? undefined : t.t(`AdminBlogImage.chooseFile`),
      alt: alt.trim() ? undefined : t.t(`AdminBlogImage.addAlt`),
    }
    setErrors(found)
    if (!file || !alt.trim()) {
      const first = found.file ? `#blog-image-file` : `#blog-image-alt`
      queueMicrotask(() => form.current?.querySelector<HTMLElement>(first)?.focus())
      return
    }
    void onInsert(file, alt)
  }
  return (
    <Modal
      open
      title={t.t(`AdminBlogImage.title`)}
      // An upload under way finishes in the body, so the dialog stays until it does.
      onClose={() => image.pending ? false : onClose()}
      dataE2E="admin-blog-image"
    >
      <div ref={form}>
        <ScreenForm pending={image.pending} onSubmit={submit}>
          <Stack>
            <Field
              id="blog-image-file"
              label={t.t(`AdminBlogImage.file`)}
              hint={t.t(`AdminBlogImage.fileHint`, { size: MAX_MB })}
              error={errors.file}
              required
            >
              <FileInput
                id="blog-image-file"
                accept={ACCEPT}
                maxSize={BLOG_IMAGE_MAX_BYTES}
                labels={{
                  browse: t.t(`AdminBlogImage.browse`),
                  dropHint: t.t(`AdminBlogImage.dropHint`),
                  removeFile: (name) => t.t(`AdminBlogImage.remove`, { file: name }),
                  wrongType: (name) => t.t(`AdminBlogImage.wrongType`, { file: name }),
                  tooLarge: (name) => t.t(`AdminBlogImage.tooLarge`, { file: name, size: MAX_MB }),
                  tooMany: (name) => t.t(`AdminBlogImage.tooMany`, { file: name }),
                }}
                onFiles={(files) => setFile(files[0] ?? null)}
              />
            </Field>
            <Field
              id="blog-image-alt"
              label={t.t(`AdminBlogImage.alt`)}
              hint={t.t(`AdminBlogImage.altHint`)}
              error={errors.alt}
              required
            >
              <Input
                data-e2e="admin-blog-image-alt"
                autocomplete="off"
                value={alt}
                onInput={(event) => setAlt(event.currentTarget.value)}
              />
            </Field>
            <ErrorState message={image.error} />
            <DialogActions>
              <Button type="button" variant="ghost" class="min-h-11 sm:min-h-9" onClick={onClose}>
                {t.t(`AdminBlogImage.cancel`)}
              </Button>
              <Button
                type="submit"
                class="min-h-11 sm:min-h-9"
                data-e2e="admin-blog-image-submit"
                busy={image.pending}
                busyLabel={t.t(`AdminBlogImage.uploading`)}
              >
                {t.t(`AdminBlogImage.submit`)}
              </Button>
            </DialogActions>
          </Stack>
        </ScreenForm>
      </div>
    </Modal>
  )
}
