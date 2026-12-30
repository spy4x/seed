/**
 * What the import pages say when the group's plan has no room for the file (`docs/imports.md`,
 * "Plan limits"): in the picker's place before an upload, and before the preview after a save.
 *
 * @module
 */
import type { ComponentChildren, JSX, RefObject } from "preact"
import { useLayoutEffect, useMemo, useRef } from "preact/hooks"
import { useFormat } from "@spy4x/preact-ui/format"
import type { PlanRefusal } from "@domain/billing"
import type { ImportSummary } from "@domain/imports"
import { PlanRefusalNotice } from "../billing/plan-refusal.tsx"
import { useAppText } from "../shell/i18n.ts"
import type { Navigate } from "../shell/progressive.tsx"

/** The controls a person can move focus to: where a file chosen too early sends it, too. */
export const FOCUSABLE = [
  `input:not([type="hidden"]):not(:disabled)`,
  `select:not(:disabled)`,
  `textarea:not(:disabled)`,
  `button:not(:disabled)`,
  `[tabindex]:not([tabindex="-1"])`,
].join(`, `)

/** Whether focus is inside `box` as the page stands, before the render under way changes it. */
function holdsFocus(box: RefObject<HTMLElement>): boolean {
  return box.current?.contains(box.current.ownerDocument.activeElement) ?? false
}

/**
 * One object for as long as the refusal says the same: both are read again on every change in the
 * group, and the notice takes focus for each new object.
 */
function useSameRefusal(refusal: PlanRefusal | null): PlanRefusal | null {
  return useMemo(
    () => refusal,
    [refusal?.code, refusal?.entitlement, refusal?.limit, refusal?.canUpgrade],
  )
}

/**
 * The form and picker (`children`), or the plan's notice in their place while there is a `plan`
 * refusal. A notice known before an upload is announced from a region that was on the page before
 * it and leaves focus alone. One that answers an upload takes focus, and so does one that replaces
 * the form a person is in. When the refusal clears under a focused notice, focus moves to the
 * form's first control.
 */
export function ImportPlanSwitch(
  { groupId, groupName, picker, plan, navigate, children }: {
    picker: string
    groupId: string
    groupName: string
    plan: { refusal: PlanRefusal; refused: boolean } | null
    navigate?: Navigate
    children: ComponentChildren
  },
): JSX.Element {
  const form = useRef<HTMLDivElement>(null)
  const notice = useRef<HTMLDivElement>(null)
  const refusal = useSameRefusal(plan?.refusal ?? null)
  const takesFocus = useRef(false)
  const returnsFocus = plan === null && holdsFocus(notice)
  if (plan === null) takesFocus.current = false
  else if (plan.refused || holdsFocus(form)) takesFocus.current = true
  useLayoutEffect(() => {
    if (returnsFocus) form.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
  }, [returnsFocus])
  const shown = refusal && (
    <div ref={notice}>
      <PlanRefusalNotice
        groupId={groupId}
        groupName={groupName}
        refusal={refusal}
        advance={!takesFocus.current}
        file={{ picker }}
        navigate={navigate}
      />
    </div>
  )
  return (
    <>
      {/* Out of the flow while empty, so it adds no gap. */}
      <div role="status" class="empty:absolute" data-e2e="import-plan">
        {!takesFocus.current && shown}
      </div>
      {takesFocus.current && shown}
      {plan === null && <div ref={form} class="flex flex-col gap-4">{children}</div>}
    </>
  )
}

/**
 * Why the plan refused the last save and how long the file is kept, above the mapper. `null`
 * once the plan has room again; focus that was in the notice then moves to the main button.
 */
export function ImportSaveRefusal(
  { summary, groupName, mayUpgrade = false, refused = false, offline, navigate }: {
    summary: ImportSummary
    groupName: string
    mayUpgrade?: boolean
    /** The save was refused just now, on this page, so the notice takes focus. */
    refused?: boolean
    offline?: boolean
    navigate?: Navigate
  },
): JSX.Element | null {
  const t = useAppText()
  const format = useFormat()
  const box = useRef<HTMLDivElement>(null)
  const stored = summary.refusal?.cleared === false ? summary.refusal : null
  const refusal = useSameRefusal(
    stored && {
      code: stored.code,
      entitlement: stored.entitlement,
      limit: stored.limit,
      canUpgrade: mayUpgrade,
    },
  )
  const returnsFocus = useRef<HTMLFormElement | null>(null)
  if (refusal === null && holdsFocus(box)) {
    returnsFocus.current = box.current?.closest(`form`) ?? null
  }
  useLayoutEffect(() => {
    if (refusal === null) {
      returnsFocus.current?.querySelector<HTMLElement>(`button[type="submit"]`)?.focus()
      returnsFocus.current = null
    }
  }, [refusal])
  if (stored === null || refusal === null) return null
  return (
    <div ref={box} class="max-w-xl" data-e2e="import-plan">
      <PlanRefusalNotice
        groupId={summary.groupId}
        groupName={groupName}
        refusal={refusal}
        advance={!refused}
        file={{
          tooMany: stored.tooMany,
          kept: summary.keptUntil === null
            ? undefined
            : t.t(`Import.keptUntil`, { time: format.dateTime(summary.keptUntil) }),
        }}
        offline={offline}
        navigate={navigate}
      />
    </div>
  )
}
