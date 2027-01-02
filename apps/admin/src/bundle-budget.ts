/**
 * Size budget for the admin app's entry JavaScript chunk, enforced by `apps/admin/vite.config.ts`
 * on every `deno task admin:build` (`docs/admin-modules.md`).
 *
 * @module
 */

/** One emitted JavaScript chunk from the Vite production bundle. */
export interface AdminBundleChunk {
  fileName: string
  isEntry: boolean
  bytes: number
}

/** Maximum raw size of an admin entry JavaScript chunk (measured post-split, plus ~17% headroom). */
export const ADMIN_ENTRY_BUDGET_BYTES = 1_050 * 1024

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} kB`
}

/**
 * Throws if no entry chunk was emitted or if any entry chunk exceeds `budgetBytes`.
 */
export function checkAdminEntryBudget(
  chunks: readonly AdminBundleChunk[],
  budgetBytes: number = ADMIN_ENTRY_BUDGET_BYTES,
): void {
  const entries = chunks.filter((chunk) => chunk.isEntry)
  if (entries.length === 0) {
    throw new Error(
      `Admin entry bundle budget: no entry JS chunk found in build output. ` +
        `Check apps/admin/vite.config.ts and the build output before shipping.`,
    )
  }
  for (const chunk of entries) {
    if (chunk.bytes > budgetBytes) {
      throw new Error(
        `Admin entry bundle budget exceeded: ${chunk.fileName} is ${formatKb(chunk.bytes)} ` +
          `(${chunk.bytes} bytes), above the ${
            formatKb(budgetBytes)
          } (${budgetBytes} bytes) limit. ` +
          `Lazy-load the new code into a module chunk, or update ADMIN_ENTRY_BUDGET_BYTES in ` +
          `apps/admin/src/bundle-budget.ts and docs/admin-modules.md if the increase is justified.`,
      )
    }
  }
}
