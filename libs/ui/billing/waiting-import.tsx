import type { JSX } from "preact"
import { isolate } from "@spy4x/preact-ui/bdi"
import { Button } from "@spy4x/preact-ui/button"
import { Notice } from "@spy4x/preact-ui/notice"
import type { ImportSummary } from "@domain/imports"
import { useAppText } from "../shell/i18n.ts"
import { IMPORT_PATHS, type Navigate } from "../shell/progressive.tsx"

/**
 * "Your import is waiting", over the Billing tab's plans: the plan refused this import's save and
 * now has room for it. The button opens the import as the person left it; nothing is saved until
 * they press Import there.
 */
export function WaitingImportNotice(
  { item, navigate }: { item: ImportSummary; navigate?: Navigate },
): JSX.Element {
  const t = useAppText()
  return (
    <div data-e2e="waiting-import">
      <Notice
        title={t.t(`WaitingImport.title`)}
        action={
          <Button
            href={IMPORT_PATHS.import(item.id)}
            navigate={navigate}
            size="sm"
            class="max-sm:min-h-11"
            data-e2e="waiting-import-open"
          >
            {t.t(`WaitingImport.open`)}
          </Button>
        }
      >
        <span class="wrap-anywhere">
          {t.t(`WaitingImport.text`, { file: isolate(item.fileName) })}
        </span>
      </Notice>
    </div>
  )
}
