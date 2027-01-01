import { signal } from "@preact/signals"
import type { AdminBlogOriginalsResponse } from "@domain/blog"
import type { Language } from "@domain/identity"
import type { BlogOriginal } from "@ui/admin/blog-editor.tsx"
import type { AdminFetch } from "../../state.ts"

const ORIGINALS_API = `/api/admin/blog/originals`

/**
 * State for the translation picker's API-backed searchable combobox: current result page,
 * selected original (kept stable across searches), query, pending flag, error message, and
 * sequence guards so stale out-of-order responses never overwrite newer results.
 */
export function createOriginalsState(request: AdminFetch) {
  const list = signal<readonly BlogOriginal[]>([])
  const selected = signal<BlogOriginal | null>(null)
  const query = signal(``)
  const pending = signal(false)
  const error = signal<string | null>(null)
  let listSeq = 0
  let selectedSeq = 0

  return {
    list,
    selected,
    query,
    pending,
    error,

    /** Loads the initial page of original posts without a text query. */
    async loadInitial(
      opts?: { excludeId?: string | null; excludeLanguage?: Language | null },
    ): Promise<void> {
      const seq = ++listSeq
      pending.value = true
      error.value = null
      const params = new URLSearchParams()
      if (opts?.excludeId) params.set(`excludeId`, opts.excludeId)
      if (opts?.excludeLanguage) params.set(`excludeLanguage`, opts.excludeLanguage)
      const search = params.toString()
      const result = await request<AdminBlogOriginalsResponse>(
        `${ORIGINALS_API}${search ? `?${search}` : ``}`,
      )
      if (seq !== listSeq) return
      pending.value = false
      if (result.ok) {
        error.value = null
        list.value = result.data.originals
      } else {
        error.value = result.error.message
        list.value = []
      }
    },

    /** Searches original posts by title or slug, dropping stale out-of-order responses. */
    async search(
      nextQuery: string,
      opts: { excludeId?: string | null; excludeLanguage?: Language | null },
    ): Promise<void> {
      query.value = nextQuery
      const seq = ++listSeq
      pending.value = true
      error.value = null
      const params = new URLSearchParams()
      if (nextQuery.trim() !== ``) params.set(`q`, nextQuery.trim())
      if (opts.excludeId) params.set(`excludeId`, opts.excludeId)
      if (opts.excludeLanguage) params.set(`excludeLanguage`, opts.excludeLanguage)
      const search = params.toString()
      const result = await request<AdminBlogOriginalsResponse>(
        `${ORIGINALS_API}${search ? `?${search}` : ``}`,
      )
      if (seq !== listSeq) return
      pending.value = false
      if (!result.ok) {
        error.value = result.error.message
        list.value = []
        return
      }
      error.value = null
      list.value = result.data.originals
    },

    /** Resolves `selected` for `translationOf`, fetching by id when absent from `list`. */
    async resolve(
      translationOf: string | null,
      isCurrent: () => boolean,
    ): Promise<void> {
      const seq = ++selectedSeq
      if (!translationOf) {
        selected.value = null
        return
      }
      if (selected.value?.id === translationOf) return
      const known = list.value.find((entry) => entry.id === translationOf) ?? null
      if (known) {
        selected.value = known
        return
      }
      selected.value = null
      const result = await request<AdminBlogOriginalsResponse>(
        `${ORIGINALS_API}?id=${encodeURIComponent(translationOf)}`,
      )
      if (!isCurrent() || seq !== selectedSeq) return
      if (result.ok) selected.value = result.data.originals[0] ?? null
    },

    /** Resets selection and search state for a new post. */
    reset(): void {
      listSeq++
      selectedSeq++
      pending.value = false
      selected.value = null
      query.value = ``
      error.value = null
    },

    /** Clears the selected original (e.g. when the open post is not found). */
    clearSelected(): void {
      selectedSeq++
      selected.value = null
    },
  }
}
