import { createListState, type ListState } from "@spy4x/preact-signals/guarded-read"
import {
  type AdminImportFilter,
  adminImportFilterQuery,
  type AdminImportListResponse,
} from "@domain/imports"
import type { AdminFetch } from "../../state.ts"

export type ImportsListState = ListState<AdminImportFilter, AdminImportListResponse>

/**
 * The Imports module's state: one page of every group's imports. An answer for a filter the page
 * has left is dropped, so a slow page never replaces the one the operator moved to.
 */
export function createImportsState(request: AdminFetch) {
  const listStore = createListState(async (filter: AdminImportFilter) => {
    const query = adminImportFilterQuery(filter)
    const result = await request<AdminImportListResponse>(
      `/api/admin/imports${query ? `?${query}` : ``}`,
    )
    if (!result.ok) throw new Error(result.error.message)
    return result.data
  })
  return {
    list: listStore.state,
    load(filter: AdminImportFilter): Promise<void> {
      return listStore.load(filter)
    },
  }
}

export type ImportsState = ReturnType<typeof createImportsState>
