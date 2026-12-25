import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FactList } from "@spy4x/preact-ui/fact-list"
import { useFormat } from "@spy4x/preact-ui/format"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { zoneLabel } from "@spy4x/time/tz"
import type { WeeklyDigestState } from "@domain/notifications"
import { useAdminText } from "../shell/i18n.ts"
import { weekdayTitle } from "../profile/preferences.tsx"

/** What {@link AdminPersonWeeklyDigest} takes. */
export interface AdminPersonWeeklyDigestProps {
  /** What the API answered, or `null` while it loads or after it failed. */
  data: WeeklyDigestState | null
  /** Why the read failed. */
  error: string | null
  /** The turn-off request is in flight: the dialog's button is busy. */
  pending: boolean
  /** Why the API refused the turn-off, shown in the dialog. */
  actionError: string | null
  onTurnOff: () => void
}

/**
 * A person's weekly digest as the operator sees it on the Notifications tab: off, or on with the
 * weekday, hour, zone and next send. When on, Turn off asks first; the operator cannot turn it on
 * or change it, since that is the person's choice.
 */
export function AdminPersonWeeklyDigest(props: AdminPersonWeeklyDigestProps): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  const [asking, setAsking] = useState(false)
  const status = useRef<HTMLParagraphElement>(null)
  const wasOn = useRef(false)
  const on = props.data?.on === true
  // Once the digest is off the button is gone, so focus moves to the status line instead of the body.
  useEffect(() => {
    if (wasOn.current && !on) {
      setAsking(false)
      status.current?.focus()
    }
    wasOn.current = on
  }, [on])

  if (props.error) return <ErrorState message={props.error} />
  const data = props.data
  if (data === null) {
    return (
      <div role="status" aria-label={t.t(`AdminPersonDigest.loading`)}>
        <LoadingSkeleton rows={2} />
      </div>
    )
  }
  if (!data.on) {
    return (
      <p
        ref={status}
        tabIndex={-1}
        class="text-sm text-muted"
        data-e2e="admin-person-digest"
      >
        {t.t(`AdminPersonDigest.off`)}
      </p>
    )
  }
  return (
    <Stack>
      <div data-e2e="admin-person-digest">
        <FactList
          facts={[
            {
              label: t.t(`AdminPersonDigest.weekday`),
              value: weekdayTitle(t.language, data.weekday),
            },
            {
              label: t.t(`AdminPersonDigest.hour`),
              value: format.utc().time(Date.UTC(2000, 0, 1, data.hour)),
            },
            {
              label: t.t(`AdminPersonDigest.timeZone`),
              value: <bdi>{zoneLabel(data.timeZone, new Date())}</bdi>,
            },
            { label: t.t(`AdminPersonDigest.next`), value: format.dateTime(data.nextAt) },
          ]}
        />
      </div>
      <div>
        <Button
          variant="secondary"
          class="max-sm:min-h-11"
          data-e2e="admin-person-digest-off"
          onClick={() => setAsking(true)}
        >
          {t.t(`AdminPersonDigest.turnOff`)}
        </Button>
      </div>
      {asking && (
        <ConfirmDialog
          title={t.t(`AdminPersonDigest.turnOffTitle`)}
          tone="danger"
          confirmLabel={t.t(`AdminPersonDigest.turnOff`)}
          busy={props.pending}
          busyLabel={t.t(`AdminPersonDigest.turningOff`)}
          onConfirm={props.onTurnOff}
          onCancel={() => setAsking(false)}
          confirmDataE2E="admin-person-digest-confirm"
        >
          <Stack>
            <p class="text-sm text-muted">{t.t(`AdminPersonDigest.turnOffText`)}</p>
            <ErrorState message={props.actionError} />
          </Stack>
        </ConfirmDialog>
      )}
    </Stack>
  )
}
