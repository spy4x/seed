import { effect } from "@preact/signals"
import { useEffect } from "preact/hooks"
import { useHotkeys } from "@spy4x/preact-ui/hotkeys"
import { labelsFrom } from "@spy4x/preact-ui/i18n"
import { KBD_LABELS, keyFaces } from "@spy4x/preact-ui/kbd"
import { isApplePlatform } from "@spy4x/platform/browser/hotkeys"
import type { notesStore } from "../state/notes.ts"
import { toasts } from "../state/toasts.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAppText } from "@ui/shell/i18n.ts"
import { isolate } from "@spy4x/preact-ui/bdi"

/** The key that takes a deleted note back while its toast shows. */
export const UNDO_KEYS = "mod+z"

/**
 * The toast's hint for {@link UNDO_KEYS}, as the platform and the language write the key ("Ctrl+Z",
 * "Strg+Z", "⌘Z"), or nothing on a device without a fine pointer, where a keyboard is unlikely. Read
 * when the toast is pushed, in the browser, never during render.
 */
function undoKeyHint(t: Translator<string>): string {
  if (globalThis.matchMedia?.("(pointer: fine)").matches === false) return ""
  const apple = isApplePlatform()
  const words = labelsFrom(t, "Kbd", KBD_LABELS)
  const key = keyFaces(UNDO_KEYS, apple, words).map((face) => face.text).join(apple ? "" : "+")
  return ` ${t.t(`UndoToast.keyHint`, { key })}`
}

/**
 * Shows the toast that follows a delete in the app's one toast list: the note's title and an Undo
 * button. It lasts as long as the offer does, and goes when the offer ends or the list leaves the
 * screen. An offer that ended while another page was open is not shown late.
 *
 * While the offer lasts, Ctrl Z (⌘Z on a Mac) takes the note back too, so a keyboard user need not
 * Tab past every row to reach the toast. A press in a text field keeps the field's own undo.
 *
 * With `canRestore` false (the group's plan lets no note be made, so none can come back) the toast
 * only says the note was deleted.
 */
export function useUndoToast(store: typeof notesStore, canRestore = true): void {
  const offer = store.undo.value
  const t = useAppText()
  useHotkeys([{ keys: UNDO_KEYS, handler: () => void store.undoDelete() }], {
    enabled: canRestore && offer !== null,
  })
  useEffect(() => {
    if (!offer) return
    const left = offer.until - Date.now()
    if (left <= 0) return store.dismissUndo()
    toasts.info({
      id: offer.id,
      title: t.t(`UndoToast.title`),
      body: (offer.title
        ? t.t(`UndoToast.deleted`, { title: isolate(offer.title) })
        : t.t(`UndoToast.deletedUntitled`)) + (canRestore ? undoKeyHint(t) : ""),
      duration: left,
      dataE2E: "note-undo-toast",
      action: canRestore
        ? {
          label: t.t(`UndoToast.undo`),
          dataE2E: "note-undo",
          onAction: () =>
            void store.undoDelete(),
        }
        : undefined,
    })
    // Dismiss and the toast's own timer take it off the list: that ends the offer too, so it does
    // not come back when the person returns to the list.
    const stop = effect(() => {
      if (!toasts.list.value.some((toast) => toast.id === offer.id)) store.dismissUndo()
    })
    return () => {
      stop()
      toasts.remove(offer.id)
    }
  }, [offer, store, canRestore])
}
