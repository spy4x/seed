import type { ComponentChildren, JSX, Ref } from "preact"
import { useMemo } from "preact/hooks"
import { Card } from "@spy4x/preact-ui/card"
import { VirtualList, type VirtualListHandle } from "@spy4x/preact-ui/virtual-list"
import type { NoteRow } from "./notes-parts.tsx"

/** A row's height in pixels until it is drawn and measured. */
const ESTIMATES = { heading: 0, row: 73 }

/** What a row's element takes from its place in the whole list. */
export interface ListPlace {
  role: "listitem"
  "aria-setsize": number
  "aria-posinset": number
  "data-e2e": string
  /** The dividing line and the card's rounded corners, which `:first` and `:last` cannot tell. */
  class: string
}

function placeOf(id: string, index: number, total: number): ListPlace {
  return {
    role: "listitem",
    "aria-setsize": total,
    "aria-posinset": index + 1,
    "data-e2e": `note-${id}`,
    class: [
      index === 0 ? "rounded-t-[var(--radius-primary,0.5rem)]" : "border-t border-subtle",
      index === total - 1 ? "rounded-b-[var(--radius-primary,0.5rem)]" : "",
    ].join(" "),
  }
}

/**
 * A list of notes in one card that draws only the rows in view, so 10,000 notes cost what twenty
 * do. The page's own scroll moves it. `renderNote` puts `place` on the row's element.
 */
export function NotesList(
  { notes, dataE2E, listRef, renderNote }: {
    notes: readonly NoteRow[]
    dataE2E: string
    listRef: Ref<VirtualListHandle>
    renderNote: (note: NoteRow, place: ListPlace) => ComponentChildren
  },
): JSX.Element {
  const items = useMemo(
    () => notes.map((note, index) => ({ key: note.id, kind: "row" as const, note, index })),
    [notes],
  )
  return (
    <Card>
      <div role="list" data-e2e={dataE2E}>
        <VirtualList
          items={items}
          estimates={ESTIMATES}
          listRef={listRef}
          renderItem={({ note, index }) => renderNote(note, placeOf(note.id, index, items.length))}
        />
      </div>
    </Card>
  )
}
