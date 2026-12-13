import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { formatBytes } from "@spy4x/platform/universal/format-number"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { type AttachmentItem, AttachmentList } from "@spy4x/preact-ui/attachment-list"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { useFormat } from "@spy4x/preact-ui/format"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Notice } from "@spy4x/preact-ui/notice"
import { Pagination } from "@spy4x/preact-ui/pagination"
import {
  ADMIN_GROUP_FILE_SEARCH_MAX_LENGTH,
  type AdminGroupDetail,
  type AdminGroupFile,
  type AdminGroupFileFilter,
  adminGroupFilePath,
  type AdminGroupFiles,
} from "@domain/groups"
import { adminGroupPersonName } from "./admin-groups-list.tsx"
import { ScreenForm } from "./progressive.tsx"
import { useAdminText } from "./i18n.ts"
import type { AdminGroupDialog } from "./admin-groups-detail.tsx"

/** "37 of 100 files · 41 MB of 200 MB", or without "of" for a cap the plan does not set. */
function filesUsage(
  t: Translator<string>,
  usage: AdminGroupFiles["usage"],
  locale: string,
): string {
  const files = usage.maxFiles === null
    ? t.t(`AdminGroup.usageFiles`, { count: usage.files })
    : t.t(`AdminGroup.usageFilesOf`, { files: usage.files, count: usage.maxFiles })
  const bytes = usage.maxBytes === null
    ? formatBytes(usage.bytes, locale)
    : t.t(`AdminGroup.usageBytesOf`, {
      used: formatBytes(usage.bytes, locale),
      max: formatBytes(usage.maxBytes, locale),
    })
  return `${files} · ${bytes}`
}

/** The images a browser may show on the admin host; the API serves any other file as a download. */
const SHOWN_TYPES = new Set([`image/jpeg`, `image/png`, `image/webp`, `image/gif`])

/** The longest file name or note title a sentence quotes before it is cut with "…". */
const QUOTE_MAX = 48

/** `text` cut to {@link QUOTE_MAX} characters, with "…" when it was longer. */
export function clipped(text: string): string {
  return text.length > QUOTE_MAX ? `${text.slice(0, QUOTE_MAX).trimEnd()}…` : text
}

/**
 * Where a file sits and who put it there, after its kind and size: "Ada Lovelace · 3 Oct 2026 ·
 * in “Trip receipts”", "(in trash)" after a note in the trash.
 */
export function fileDetail(t: Translator<string>, file: AdminGroupFile, date: string): string {
  const uploader = file.uploader
    ? adminGroupPersonName(t, file.uploader)
    : t.t(`AdminGroup.deletedAccount`)
  const title = clipped(file.recordTitle.trim())
  const key = title
    ? file.recordDeleted ? `AdminGroup.fileInNoteTrash` : `AdminGroup.fileInNote`
    : file.recordDeleted
    ? `AdminGroup.fileInUntitledTrash`
    : `AdminGroup.fileInUntitled`
  return t.t(key, { uploader, date, title })
}

/** "90 files", "3 files match “receipt”", "No files match “xyz”". */
export function filesCount(
  t: Translator<string>,
  files: Pick<AdminGroupFiles, "total" | "query">,
): string {
  const { total, query } = files
  if (!query) return t.t(`AdminGroup.filesTotal`, { count: total })
  if (total === 0) return t.t(`AdminGroup.noFilesMatchQuery`, { query })
  return t.t(`AdminGroup.filesMatch`, { count: total, query })
}

/** The id of the Files tab's search field, where focus goes when the last file of a page leaves. */
const FILE_SEARCH_ID = `admin-group-files-q`

/** Props for the group detail screen's Files tab. */
export interface AdminGroupFilesTabProps {
  detail: AdminGroupDetail
  deleted: boolean
  files: AdminGroupFiles | null
  filesError: string | null
  fileFilter: AdminGroupFileFilter
  onFileFilter: (filter: AdminGroupFileFilter) => void
  onRetryFiles: () => void
  onDownloadFile: (file: AdminGroupFile) => void
  fileNotice: string | null
  dialog: AdminGroupDialog | null
  pending: boolean
  onOpenDialog: (dialog: AdminGroupDialog) => void
}

/**
 * The group's files: a search by name, how many match, one page of rows with a thumbnail
 * or a file icon, the name and where the file sits, then the pages and the group's room. An image
 * opens in the lightbox and any other file downloads; each row's menu downloads or removes it. An
 * operator sees the names and the notes' titles so they can find the file a report names.
 */
export function AdminGroupFilesTab(props: AdminGroupFilesTabProps): JSX.Element {
  const { files, filesError, fileFilter, detail, deleted, dialog, pending } = props
  const format = useFormat()
  const t = useAdminText()
  const count = useRef<HTMLParagraphElement>(null)
  const search = useRef<HTMLDivElement>(null)

  // After a page change the rows are new: the reader starts again at the count above them.
  const page = files?.page
  const shown = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (page === undefined) return
    if (shown.current !== undefined && shown.current !== page) count.current?.focus()
    shown.current = page
  }, [page])

  // A group with no file has nothing to search: the search, the count and the pages stay away.
  const none = (files?.usage.files ?? detail.counts.files) === 0
  const groupId = detail.group.id
  const items: AttachmentItem[] = (files?.files ?? []).map((file) => {
    const image = SHOWN_TYPES.has(file.contentType.toLowerCase())
    return {
      id: file.id,
      name: file.name,
      size: file.size,
      type: file.contentType,
      status: `ready`,
      thumbnailSrc: image ? adminGroupFilePath(groupId, file.id, `thumbnail`) : undefined,
      src: image ? adminGroupFilePath(groupId, file.id, `open`) : undefined,
      detail: fileDetail(t, file, format.date(file.createdAt)),
    }
  })
  const byId = new Map((files?.files ?? []).map((file) => [file.id, file]))
  const removingId = dialog?.kind === `removeFile` && pending ? dialog.fileId : null

  // A removal that empties the list unmounts it, and with it the row focus would move to: focus
  // goes to the search field instead, or to the empty state once the group has no file at all.
  const removing = useRef(false)
  const empty = useRef<HTMLDivElement>(null)
  const emptied = files !== null && items.length === 0
  if (removingId !== null) removing.current = true
  useEffect(() => {
    if (!removing.current || removingId !== null) return
    removing.current = false
    if (!emptied) return
    const field = search.current?.querySelector<HTMLElement>(`#${FILE_SEARCH_ID}`)
    ;(field ?? empty.current)?.focus()
  }, [removingId, emptied])

  const body = (() => {
    if (!files) {
      return filesError
        ? (
          <Stack gap="sm" class="items-start" data-e2e="admin-group-files-error">
            <ErrorState message={t.t(`AdminGroup.filesError`)} />
            <Button variant="secondary" onClick={props.onRetryFiles}>
              {t.t(`AdminGroup.retry`)}
            </Button>
          </Stack>
        )
        : (
          <div role="status" aria-label={t.t(`AdminGroup.loadingFiles`)}>
            <LoadingSkeleton rows={3} />
          </div>
        )
    }
    if (none) {
      return (
        <div
          ref={empty}
          tabIndex={-1}
          class="rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Card data-e2e="admin-group-files">
            <EmptyState inset description={t.t(`AdminGroup.noFilesYet`)} />
          </Card>
        </div>
      )
    }
    if (items.length === 0) {
      return (
        <Card data-e2e="admin-group-files">
          <EmptyState
            inset
            title={t.t(`AdminGroup.noFilesMatch`)}
            description={t.t(`AdminGroup.noFilesMatchHint`)}
          />
        </Card>
      )
    }
    return (
      <div data-e2e="admin-group-files">
        <AttachmentList
          id="admin-group-files"
          items={items}
          labels={{ list: t.t(`AdminGroup.files`), removeItem: t.t(`AdminGroup.removeFile`) }}
          onDownload={(item) => {
            const file = byId.get(item.id)
            if (file) props.onDownloadFile(file)
          }}
          onRemove={deleted
            ? undefined
            : (item) => props.onOpenDialog({ kind: `removeFile`, fileId: item.id })}
          removingId={removingId}
          focusAfterLast={() => search.current?.querySelector<HTMLElement>(`#${FILE_SEARCH_ID}`)}
        />
      </div>
    )
  })()

  return (
    <Stack gap="sm">
      {!none && (
        <div ref={search}>
          <ScreenForm
            pending={files === null && !filesError}
            onSubmit={(data) =>
              props.onFileFilter({ query: String(data.get(`q`) ?? ``).trim(), page: 1 })}
          >
            {/* Keyed by the query, so going back in history shows the search that page had. */}
            <div
              key={fileFilter.query}
              class="flex flex-wrap items-end gap-3"
              role="search"
              aria-label={t.t(`AdminGroup.searchFiles`)}
            >
              <div class="min-w-0 flex-1 basis-48 sm:max-w-md">
                <Field id={FILE_SEARCH_ID} label={t.t(`AdminGroup.fileName`)}>
                  <Input
                    name="q"
                    type="search"
                    data-e2e="admin-group-files-search"
                    defaultValue={fileFilter.query}
                    maxLength={ADMIN_GROUP_FILE_SEARCH_MAX_LENGTH}
                    autocomplete="off"
                  />
                </Field>
              </div>
              <Button
                type="submit"
                data-e2e="admin-group-files-submit"
                busy={files === null && !filesError}
                busyLabel={t.t(`AdminGroup.searching`)}
              >
                {t.t(`AdminGroup.search`)}
              </Button>
            </div>
          </ScreenForm>
        </div>
      )}
      {!none && files && (
        <p
          ref={count}
          tabIndex={-1}
          role="status"
          class="text-sm text-muted focus:outline-none"
          data-e2e="admin-group-files-count"
        >
          {filesCount(t, files)}
        </p>
      )}
      {props.fileNotice && (
        <Notice tone="danger" data-e2e="admin-group-file-notice">{props.fileNotice}</Notice>
      )}
      {body}
      {files && files.total > files.pageSize && (
        <Pagination
          page={files.page}
          pageCount={Math.ceil(files.total / files.pageSize)}
          onChange={(next) => props.onFileFilter({ query: files.query, page: next })}
          label={t.t(`AdminGroup.filePages`)}
          class="self-center"
        />
      )}
      {files && (
        <p class="text-sm text-muted" data-e2e="admin-group-files-usage">
          {filesUsage(t, files.usage, format.locale)}
        </p>
      )}
    </Stack>
  )
}
