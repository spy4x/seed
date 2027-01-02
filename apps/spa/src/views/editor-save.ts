import type { Translator } from "@spy4x/platform/universal/i18n"
import { currentLayer } from "../modules.ts"
import { toasts } from "../state/toasts.ts"

/** A successful store call can return the device copy while the write still waits in the queue. */
export function announceSave(
  t: Translator<string>,
  kind: `note` | `tag`,
  groupId: string | null,
  id: string,
  success: { title: string; body: string; dataE2E: string },
) {
  const layer = currentLayer()
  const queue = kind === `note` ? layer?.entries : layer?.tagEntries
  const entry = queue?.peek().find((item) =>
    item.entityId === id && item.payload.groupId === groupId
  )
  if (!entry) return toasts.success(success)
  if (entry.status === `conflict`) {
    return toasts.error({ title: t.t(`EditorSave.failed`), body: t.t(`EditorSave.review`) })
  }
  return toasts.info({
    title: t.t(`EditorSave.local`),
    body: kind === `note` ? t.t(`EditorSave.note`) : t.t(`EditorSave.tag`),
  })
}
