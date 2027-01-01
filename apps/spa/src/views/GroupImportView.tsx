import { useEffect, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import type { GroupImportResult } from "@domain/groups"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { isolate } from "@spy4x/preact-ui/bdi"
import { fileContents, GroupImportScreen } from "@ui/groups/group-import-screen.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { GROUP_PATHS } from "@ui/shell/progressive.tsx"
import { groupImportStore } from "../state/group-files.ts"
import { groupsStore } from "../state/groups.ts"
import { selectionStore } from "../state/selection.ts"
import { toasts } from "../state/toasts.ts"

const network = createOnlineStatus()

/**
 * Opens a group the import created: the groups are read again so the new one is in the list, the
 * address turns into its page in place of `/groups/import`, so Back does not reopen the emptied
 * page, the group becomes the current one, and a toast says what came in, or that the group is now
 * current when the result has no parts.
 */
export async function openImported(
  result: GroupImportResult,
  groups: Pick<typeof groupsStore, "refreshFromUser">,
  selection: Pick<typeof selectionStore, "select">,
  navigate: (to: string, options: { replace: boolean }) => void,
  notices: Pick<typeof toasts, "success">,
  t: Translator<string>,
): Promise<void> {
  await groups.refreshFromUser().catch(() => {})
  navigate(GROUP_PATHS.settings(result.group.id), { replace: true })
  void selection.select(result.group.id)
  notices.success({
    title: t.t(`GroupImport.imported`),
    // A result with no parts has nothing to list; the new group is current either way.
    body: result.parts.length === 0
      ? t.t(`GroupEditor.createdBody`, { name: isolate(result.group.name) })
      : t.t(`GroupImport.importedBody`, {
        contents: fileContents(t, result.parts, `list`),
        name: result.group.name,
      }),
    dataE2E: "group-imported",
  })
}

/** `/groups/import`: wires the import page to the import store. Leaving the page forgets the file. */
export function GroupImportView() {
  const [, navigate] = useLocation()
  const t = useAppText()
  const store = groupImportStore
  const [reminder, setReminder] = useState(store.reminder)
  useEffect(() => network.watch(), [])
  useEffect(() => void store.loadLimits(), [])
  useEffect(() => () => store.reset(), [])
  return (
    <GroupImportScreen
      state={store.state.value}
      name={store.name.value}
      onNameChange={(name) => (store.name.value = name)}
      nameError={store.nameError.value}
      importing={store.importing.value}
      importFailed={store.importFailed.value}
      uncertain={store.uncertain.value}
      reminder={reminder?.name}
      onDismiss={() => {
        if (reminder) store.dismiss(reminder.id)
        setReminder(null)
      }}
      offline={!network.online.value}
      maxBytes={store.maxBytes.value}
      attempt={store.attempt.value}
      onFile={(file) => void store.choose(file)}
      onRetryCheck={() => void store.retry()}
      onChooseAnother={() => store.reset()}
      onImport={() => {
        setReminder(null)
        void store.importNow().then((result) => {
          if (result) {
            return openImported(result, groupsStore, selectionStore, navigate, toasts, t)
          }
        })
      }}
      navigate={(href) => {
        if (store.uncertain.value || reminder) void groupsStore.refreshFromUser()
        navigate(href)
      }}
    />
  )
}
