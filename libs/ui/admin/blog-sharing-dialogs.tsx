import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Modal } from "@spy4x/preact-ui/modal"
import {
  type AdminBlogShareRow,
  BLOG_RESULT_FIELDS,
  BLOG_SHARE_SKIP_REASON_MAX_LENGTH,
  BLOG_SHARE_URL_MAX_LENGTH,
  type BlogShareResultField,
  type BlogShareResultsRequest,
} from "@domain/blog"
import { ScreenForm } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"

/** The dialog open on the sharing checklist, if any. */
export type SharingDialog =
  | { kind: `skip`; row: AdminBlogShareRow }
  | { kind: `results`; row: AdminBlogShareRow }
  | { kind: `link`; row: AdminBlogShareRow }

/** Catalog keys for each channel result field, shared by the row summary and results dialog. */
export const RESULT_WORDS: Record<BlogShareResultField, string> = {
  views: `AdminBlogSharing.views`,
  reactions: `AdminBlogSharing.reactions`,
  comments: `AdminBlogSharing.comments`,
  score: `AdminBlogSharing.score`,
}

/** Asks for an optional reason before a channel is skipped for the post. */
export function SkipDialog(
  { row, onCancel, onSkip }: {
    row: AdminBlogShareRow
    onCancel: () => void
    onSkip: (reason: string | null) => void
  },
): JSX.Element {
  const t = useAdminText()
  const [reason, setReason] = useState(``)
  const presets = [
    `AdminBlogSharing.presetNotFit`,
    `AdminBlogSharing.presetLanguage`,
    `AdminBlogSharing.presetLater`,
  ].map((key) => t.t(key))
  return (
    <Modal
      open
      onClose={onCancel}
      title={t.t(`AdminBlogSharing.skipTitle`, { channel: row.channel.name })}
      cancelLabel={t.t(`AdminBlogSharing.cancel`)}
      dataE2E="blog-share-skip-dialog"
    >
      <ScreenForm onSubmit={() => onSkip(reason.trim() || null)}>
        <Stack>
          <Field
            id="blog-share-skip-reason"
            label={t.t(`AdminBlogSharing.reason`)}
            hint={t.t(`AdminBlogSharing.reasonHint`)}
          >
            <Input
              name="reason"
              autocomplete="off"
              maxLength={BLOG_SHARE_SKIP_REASON_MAX_LENGTH}
              autofocus
              value={reason}
              data-e2e="blog-share-skip-reason"
              onInput={(event) => setReason(event.currentTarget.value)}
            />
          </Field>
          <div class="flex flex-wrap gap-2">
            {presets.map((preset) => (
              <Button
                key={preset}
                type="button"
                variant="outline"
                class="min-h-11 sm:min-h-9"
                onClick={() => setReason(preset)}
              >
                {preset}
              </Button>
            ))}
          </div>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onCancel}>
              {t.t(`AdminBlogSharing.cancel`)}
            </Button>
            <Button type="submit" data-e2e="blog-share-skip-confirm">
              {t.t(`AdminBlogSharing.skipConfirm`)}
            </Button>
          </DialogActions>
        </Stack>
      </ScreenForm>
    </Modal>
  )
}

/** Marks a row posted with its copy's link, or changes the link of a posted row. */
export function LinkDialog(
  { row, onCancel, onSave }: {
    row: AdminBlogShareRow
    onCancel: () => void
    onSave: (url: string | null) => void
  },
): JSX.Element {
  const t = useAdminText()
  const [url, setUrl] = useState(row.share?.url ?? ``)
  return (
    <Modal
      open
      onClose={onCancel}
      title={row.channel.name}
      cancelLabel={t.t(`AdminBlogSharing.cancel`)}
      dataE2E="blog-share-link-dialog"
    >
      <ScreenForm onSubmit={() => onSave(url.trim() || null)}>
        <Stack>
          <Field
            id="blog-share-link-edit"
            label={t.t(`AdminBlogSharing.link`)}
            hint={t.t(`AdminBlogSharing.linkHint`, { channel: row.channel.name })}
          >
            <Input
              name="url"
              type="url"
              inputMode="url"
              autocomplete="off"
              class="font-mono"
              maxLength={BLOG_SHARE_URL_MAX_LENGTH}
              autofocus
              value={url}
              data-e2e="blog-share-link-edit"
              onInput={(event) => setUrl(event.currentTarget.value)}
            />
          </Field>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onCancel}>
              {t.t(`AdminBlogSharing.cancel`)}
            </Button>
            <Button type="submit" data-e2e="blog-share-link-save">
              {t.t(`AdminBlogSharing.markPosted`)}
            </Button>
          </DialogActions>
        </Stack>
      </ScreenForm>
    </Modal>
  )
}

/** Asks for the numbers a channel shows today, only the ones its type has. */
export function ResultsDialog(
  { row, pending, error, onCancel, onSave, onSaved }: {
    row: AdminBlogShareRow
    pending: boolean
    error: string | null
    onCancel: () => void
    onSave: (counts: BlogShareResultsRequest) => void
    onSaved: () => void
  },
): JSX.Element {
  const t = useAdminText()
  const fields = BLOG_RESULT_FIELDS[row.channel.kind]
  const [problem, setProblem] = useState<string | null>(null)
  const sent = useRef(false)
  useEffect(() => {
    if (sent.current && !pending && error === null) onSaved()
  }, [pending, error])
  return (
    <Modal
      open
      onClose={onCancel}
      title={t.t(`AdminBlogSharing.resultsTitle`, { channel: row.channel.name })}
      cancelLabel={t.t(`AdminBlogSharing.cancel`)}
      dataE2E="blog-share-results-dialog"
    >
      <ScreenForm
        pending={pending}
        onSubmit={(data) => {
          const counts: BlogShareResultsRequest = {
            views: null,
            reactions: null,
            comments: null,
            score: null,
          }
          for (const field of fields) {
            const text = String(data.get(field) ?? ``).trim()
            if (text === ``) continue
            const value = Number(text)
            if (!Number.isInteger(value) || value < 0) {
              setProblem(t.t(`AdminBlogSharing.resultsWhole`))
              return
            }
            counts[field] = value
          }
          if (Object.values(counts).every((value) => value === null)) {
            setProblem(t.t(`AdminBlogSharing.resultsOne`))
            return
          }
          setProblem(null)
          sent.current = true
          onSave(counts)
        }}
      >
        <Stack>
          <p class="text-sm text-muted">
            {t.t(`AdminBlogSharing.resultsText`, { channel: row.channel.name })}
          </p>
          <div class="grid grid-cols-2 gap-3">
            {fields.map((field, index) => (
              <Field key={field} id={`blog-share-result-${field}`} label={t.t(RESULT_WORDS[field])}>
                <Input
                  name={field}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  autofocus={index === 0}
                  defaultValue={row.result?.[field]?.toString() ?? ``}
                  data-e2e={`blog-share-result-${field}`}
                />
              </Field>
            ))}
          </div>
          <ErrorState message={problem ?? error} />
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onCancel}>
              {t.t(`AdminBlogSharing.cancel`)}
            </Button>
            <Button type="submit" busy={pending} data-e2e="blog-share-results-save">
              {t.t(`AdminBlogSharing.resultsSave`)}
            </Button>
          </DialogActions>
        </Stack>
      </ScreenForm>
    </Modal>
  )
}
