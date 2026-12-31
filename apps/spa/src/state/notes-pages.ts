import { type Signal, signal } from "@preact/signals"
import { isProxyAnswer, isRefusal, isUnreachable } from "@spy4x/realtime/read-cache"
import type { Message } from "@ui/shell/message.ts"
import { describeMessage } from "../i18n.ts"
import type { NoteItem, NotePage, NotesDependencies } from "./notes.ts"
import { isBusy } from "./while-busy.ts"

/** Windowed reads stop after one server page. Deleted and plain REST lists still read every page. */
export function notePages(
  dependencies: NotesDependencies,
  groupId: Signal<string | null>,
  notes: Signal<readonly NoteItem[]>,
  listError: Signal<Message | null>,
) {
  const windowState = signal<NotePage["windowState"]>()
  const nextCursor = signal<string | null>(null)
  let generation = 0
  let loadingMore = false

  function reset() {
    generation++
    nextCursor.value = null
    loadingMore = false
    windowState.value = undefined
  }

  function accept(page: NotePage, cursor: string | null) {
    windowState.value = page.windowState
    nextCursor.value = page.windowState && page.nextCursor !== cursor ? page.nextCursor : null
  }

  function refused(error: unknown) {
    if (isRefusal(error)) {
      reset()
      notes.value = []
      listError.value = describeMessage(error, "NoteMessages.load")
    }
  }

  async function read(
    id: string,
    deleted: boolean,
    allowCached = false,
    hint?: object,
  ): Promise<NotePage> {
    if (!deleted) {
      generation++
      loadingMore = false
      nextCursor.value = null
    }
    const mine = generation
    const all: NoteItem[] = []
    let cursor: string | null = null
    for (;;) {
      let page: NotePage
      try {
        page = await dependencies.fetchPage(id, cursor, deleted, allowCached, hint)
      } catch (error) {
        if (deleted || mine !== generation) throw error
        refused(error)
        // A sync must reject for the change hint to retry. Still stop showing transient rows.
        if (
          windowState.value === "online" &&
          (isUnreachable(error) || isProxyAnswer(error) || isBusy(error))
        ) {
          const local = await dependencies.readLocal!(id)
          if (mine === generation) {
            notes.value = local
            windowState.value = "saved"
          }
        }
        throw error
      }
      if (page.windowState) {
        if (mine === generation) accept(page, cursor)
        return page
      }
      all.push(...page.notes)
      if (page.nextCursor === null || page.nextCursor === cursor) {
        if (!deleted && mine === generation) accept(page, cursor)
        return { ...page, notes: all }
      }
      cursor = page.nextCursor
    }
  }

  /** A new pull or group invalidates the cursor and any answer still in flight. */
  async function loadMore() {
    const cursor = nextCursor.value
    const id = groupId.value
    if (loadingMore || !cursor || !id) return
    loadingMore = true
    const mine = generation
    try {
      const page = await dependencies.fetchPage(id, cursor)
      if (mine !== generation) return
      if (page.windowState === "saved") notes.value = page.notes
      else {
        const seen = new Set(notes.value.map((note) => note.id))
        notes.value = [...notes.value, ...page.notes.filter((note) => !seen.has(note.id))]
      }
      accept(page, cursor)
    } catch (error) {
      if (mine !== generation) return
      refused(error)
      nextCursor.value = null
      listError.value = describeMessage(error, "NoteMessages.load")
    } finally {
      if (mine === generation) loadingMore = false
    }
  }

  return { read, reset, windowState, nextCursor, loadMore }
}
