import type { ComponentChildren, JSX } from "preact"
import { Card } from "@spy4x/preact-ui/card"
import { EmptyState } from "@spy4x/preact-ui/empty-state"

/** One row of {@link PanelRows}. */
export const PANEL_ROW = `flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3`

/** A list in a detail page's bordered style, or a card with one quiet line when it is empty. */
export function PanelRows(
  { empty, dataE2E, children }: { empty: string; dataE2E: string; children: ComponentChildren[] },
): JSX.Element {
  if (children.length === 0) {
    return (
      // The list's card with one quiet line in its body's place: no dashed box inside the page.
      <Card data-e2e={dataE2E}>
        <EmptyState inset description={empty} />
      </Card>
    )
  }
  return (
    <ul
      class="divide-y divide-subtle overflow-x-clip rounded-lg border border-subtle bg-surface *:first:rounded-t-lg *:last:rounded-b-lg"
      data-e2e={dataE2E}
    >
      {children}
    </ul>
  )
}

/** A tab's name with how many rows it holds. */
export function TabLabel({ text, count }: { text: string; count: number }): JSX.Element {
  return (
    <span class="inline-flex items-center gap-2">
      {text}
      <span class="rounded-full bg-canvas px-2 text-xs text-muted">{count}</span>
    </span>
  )
}
