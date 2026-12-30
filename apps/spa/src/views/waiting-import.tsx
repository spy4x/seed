import { useEffect, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import type { ImportSummary } from "@domain/imports"
import { WaitingImportNotice } from "@ui/billing/waiting-import.tsx"
import { groupsStore } from "../state/groups.ts"
import { importsHttp } from "../state/imports.ts"

/**
 * The person's newest import in the group that the plan refused at its save and now has room for,
 * as a notice that leads back to it; nothing without one. It comes from the server, so it survives
 * the reload a checkout ends with, and it is read again when the group's change sequence moves, as
 * a new plan does. A failed read shows nothing. Tests pass their own `list`.
 */
export function WaitingImport(
  { groupId, list = importsHttp.list }: { groupId: string; list?: typeof importsHttp.list },
) {
  const [, navigate] = useLocation()
  const [item, setItem] = useState<ImportSummary | null>(null)
  const changeSequence = groupsStore.groups.value.find((group) => group.id === groupId)
    ?.changeSequence
  useEffect(() => {
    let live = true
    void list(groupId).then((result) => {
      if (!live || !result.ok) return
      setItem(result.data.imports.find((one) => one.refusal?.cleared) ?? null)
    })
    return () => {
      live = false
    }
  }, [groupId, changeSequence])
  return item && <WaitingImportNotice item={item} navigate={navigate} />
}
