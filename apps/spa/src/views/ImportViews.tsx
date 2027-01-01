import { useEffect, useRef } from "preact/hooks"
import { useLocation, useSearch } from "wouter-preact"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import { canManageBilling } from "@domain/groups"
import { importKindView, withLinkedOptions } from "@ui/imports/import-kinds.ts"
import {
  ImportGoneScreen,
  ImportLoadingScreen,
  ImportNewScreen,
  ImportScreen,
} from "@ui/imports/import-screen.tsx"
import { NotFoundScreen } from "@ui/shell/not-found-screen.tsx"
import { IMPORT_PATHS } from "@ui/shell/progressive.tsx"
import { groupsStore } from "../state/groups.ts"
import { importsStore } from "../state/imports.ts"
import { selectionStore } from "../state/selection.ts"
import { notesOn } from "../modules.ts"
import { useImportKindApp } from "./import-kind-app.ts"
import { useImportRefusal } from "./plan-refusals.ts"

const network = createOnlineStatus()

/** The person's membership of the selected group, once the groups are read. */
function selectedMembership() {
  const groupId = selectionStore.groupId.value
  const membership = groupId
    ? groupsStore.groups.value.find((group) => group.id === groupId)
    : undefined
  return { groupId, membership }
}

/**
 * `/imports/new?kind=…`: the file picker of one kind for the selected group, with the person's
 * recent imports of that kind. The link's other keys fill the kind's options. A kind this app
 * does not take is not found. An uploaded file's import takes the picker's place in the history,
 * so Back leaves the import instead of reopening an empty picker.
 */
export function ImportNewView() {
  const [, navigate] = useLocation()
  const app = useImportKindApp()
  const search = new URLSearchParams(useSearch())
  const found = importKindView(search.get(`kind`), app)
  const kind = found && withLinkedOptions(found, search)
  const { groupId, membership } = selectedMembership()
  const store = importsStore
  const visit = useRef(0)
  useEffect(() => network.watch(), [])
  useEffect(() => {
    visit.current++
    store.startNew()
    if (groupId && kind) void store.loadRecent(groupId)
    return () => {
      visit.current++
    }
  }, [groupId, kind?.limits.id])
  const plan = useImportRefusal(groupId, kind?.limits.planLimits, store.uploadRefusal)
  if (!kind) return <NotFoundScreen audience="member" navigate={navigate} notes={notesOn()} />
  const forbidden = store.forbidden.value || (membership ? !kind.canCreate(membership.role) : false)
  return (
    <ImportNewScreen
      kind={kind}
      groupId={groupId ?? undefined}
      groupName={membership?.name ?? ``}
      forbidden={forbidden}
      plan={plan}
      offline={!network.online.value}
      navigate={navigate}
      uploading={store.uploading.value}
      error={store.uploadError.value}
      recent={store.recent.value}
      options={store.options.value}
      onOptions={store.setOptions}
      onFile={(file, options) => {
        if (!groupId) return
        const current = visit.current
        void store.upload(groupId, kind.limits.id, file, options).then((id) => {
          if (id && visit.current === current) navigate(IMPORT_PATHS.import(id), { replace: true })
        })
      }}
    />
  )
}

/**
 * `/imports/:importId`: one import of the selected group, read as it opens and again on its
 * group's change hints (`pull.ts`). An import the server lacks, or of another group, is gone.
 */
export function ImportView({ importId }: { importId: string }) {
  const [, navigate] = useLocation()
  const app = useImportKindApp()
  const { groupId, membership } = selectedMembership()
  const store = importsStore
  useEffect(() => network.watch(), [])
  useEffect(() => {
    if (!groupId) return
    void store.open(groupId, importId)
    return () => store.close()
  }, [groupId, importId])
  const summary = store.current.value
  if (store.gone.value) return <ImportGoneScreen />
  if (summary === null || summary.id !== importId) return <ImportLoadingScreen />
  const kind = importKindView(summary.kind, app)
  if (!kind) return <NotFoundScreen audience="member" navigate={navigate} notes={notesOn()} />
  const forbidden = store.forbidden.value || (membership ? !kind.canCreate(membership.role) : false)
  return (
    <ImportScreen
      kind={kind}
      groupName={membership?.name ?? ``}
      forbidden={forbidden}
      offline={!network.online.value}
      navigate={navigate}
      summary={summary}
      mayUpgrade={membership !== undefined && canManageBilling(membership.role)}
      mapping={store.mapping.value}
      onMap={store.map}
      check={store.check.value}
      checking={store.checking.value}
      committing={store.committing.value}
      answering={store.answering.value}
      undoing={store.undoing.value}
      cancelling={store.cancelling.value}
      error={store.error.value}
      choices={store.choices.value}
      keep={store.keep.value}
      onChoose={store.choose}
      onKeep={store.setKeep}
      onCommit={() => void store.commit()}
      onAnswer={(options) => void store.answer(options)}
      onUndo={() => void store.undo()}
      onCancel={() =>
        void store.cancel().then((done) => {
          if (done) navigate(IMPORT_PATHS.new(summary.kind), { replace: true })
        })}
      onShowRemoved={() => {
        void kind.removed.show?.()
        navigate(kind.removed.href)
      }}
    />
  )
}
