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
  let loadedPages = 0

  function reset() {
    loadedPages = 0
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
      loadedPages = 0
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
        if (mine === generation) {
          loadedPages = page.windowState === "online" ? 1 : 0
          accept(page, cursor)
        }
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
    const retry = windowState.value === "saved"
    let cursor = nextCursor.value
    const id = groupId.value
    if (loadingMore || (!cursor && !retry) || !id) return
    loadingMore = true
    const mine = generation
    try {
      // A fallback discarded every server-only row. Replay up to the failed page with fresh
      // cursors, publishing once so the scroll observer cannot start another read midway.
      const before = notes.value
      const rows = new Map<string, NoteItem>()
      for (let index = retry ? 0 : loadedPages; index <= loadedPages; index++) {
        const page = await dependencies.fetchPage(id, cursor)
        if (mine !== generation) return
        // An earlier replayed page may predate a queued write. Leave the retry available.
        if (retry && notes.value !== before) return
        if (page.windowState === "saved") {
          notes.value = page.notes
          accept(page, cursor)
          return
        }
        for (const note of page.notes) if (!rows.has(note.id)) rows.set(note.id, note)
        if (index === loadedPages || !page.nextCursor || page.nextCursor === cursor) {
          if (retry) notes.value = [...rows.values()]
          else {
            // Keep writes made during the request, including deletes on overlapping pages.
            for (const note of before) rows.delete(note.id)
            for (const note of notes.value) rows.delete(note.id)
            notes.value = [...notes.value, ...rows.values()]
          }
          loadedPages = index + 1
          accept(page, cursor)
          return
        }
        cursor = page.nextCursor
      }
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
