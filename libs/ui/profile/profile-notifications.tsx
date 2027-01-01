import type { JSX } from "preact"
import { IconBell } from "@spy4x/preact-icons"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { useFormat } from "@spy4x/preact-ui/format"
import { TOUCH_TARGET } from "@spy4x/preact-ui/page-header"
import { SettingList, SettingRow } from "@spy4x/preact-ui/setting-row"
import type { UserPushTokenPublic } from "@domain/identity"
import { ScreenForm } from "../shell/progressive.tsx"
import { Rich } from "@spy4x/preact-ui/i18n"
import { useAppText } from "../shell/i18n.ts"

/** What {@link PushDevicesSection} takes. */
export interface PushDevicesSectionProps {
  devices: readonly UserPushTokenPublic[]
  /** The device id this browser registered under: its row shows "This device". */
  currentDevice?: string | null
  /**
   * This browser holds a push subscription. With it, and its device listed, there is nothing to
   * add, so "Add this device" is hidden.
   */
  subscribed?: boolean
  /** Why adding or removing a device failed, above the list. */
  error: string | null
  /** An add or a remove is in flight. */
  pending: boolean
  /**
   * Registering a device needs the browser's push manager. Without it there is no "Add this
   * device" button, and the section says this browser or app can't receive push.
   */
  onRegister?: () => void
  onRemove: (deviceId: string) => void
}

/**
 * The profile's Notifications section: the devices that get a push notification, each with
 * "Remove" (one click, since turning notifications on there adds it back), and "Add this device".
 */
export function PushDevicesSection(
  { devices, currentDevice, subscribed, error, pending, onRegister, onRemove }:
    PushDevicesSectionProps,
): JSX.Element {
  const format = useFormat()
  const t = useAppText()
  const added = subscribed && devices.some((device) => device.deviceId === currentDevice)
  const onAdd = added ? undefined : onRegister
  return (
    <div class="flex flex-col gap-4" data-e2e="push-devices">
      <ErrorState message={error} />
      {devices.length === 0
        ? (
          <Card>
            <EmptyState
              icon={<IconBell class="size-6" />}
              title={t.t(`ProfileNotifications.emptyTitle`)}
              headingLevel={3}
              inset
              description={t.t(
                onRegister ? `ProfileNotifications.emptyText` : `ProfileNotifications.unsupported`,
              )}
              action={onRegister && <AddDevice onClick={onRegister} busy={pending} />}
            />
          </Card>
        )
        : (
          <>
            <SettingList>
              {devices.map((device) => {
                const name = device.deviceName || t.t(`ProfileNotifications.unknownDevice`)
                const date = format.dateTime(device.createdAt)
                return (
                  <SettingRow
                    key={device.id}
                    dataE2E={`push-device-${device.deviceId}`}
                    label={name}
                    value={
                      <span class="flex flex-col items-start gap-1">
                        {device.deviceId === currentDevice && (
                          <span data-e2e="push-this-device">
                            <Badge
                              text={t.t(`ProfileNotifications.thisDevice`)}
                              tone="success"
                              variant="outline"
                            />
                          </span>
                        )}
                        <span>{t.t(`ProfileNotifications.added`, { date })}</span>
                      </span>
                    }
                    action={
                      <ScreenForm
                        pending={pending}
                        onSubmit={() => onRemove(device.deviceId)}
                      >
                        <Button
                          type="submit"
                          variant="ghost"
                          size="sm"
                          class={TOUCH_TARGET}
                          data-e2e={`push-remove-${device.deviceId}`}
                          disabled={pending}
                        >
                          <Rich
                            parts={t.parts(`ProfileNotifications.remove`, { device: name, date })}
                            tags={{ hidden: (text) => <span class="sr-only">{text}</span> }}
                          />
                        </Button>
                      </ScreenForm>
                    }
                  />
                )
              })}
            </SettingList>
            {onAdd && (
              <div>
                <AddDevice onClick={onAdd} busy={pending} />
              </div>
            )}
            {!onRegister && (
              <p class="text-sm text-muted">{t.t(`ProfileNotifications.unsupported`)}</p>
            )}
          </>
        )}
    </div>
  )
}

function AddDevice({ onClick, busy }: { onClick: () => void; busy: boolean }): JSX.Element {
  const t = useAppText()
  return (
    <Button
      type="button"
      variant="secondary"
      data-e2e="push-register"
      onClick={onClick}
      busy={busy}
      busyLabel={t.t(`ProfileNotifications.working`)}
    >
      {t.t(`ProfileNotifications.add`)}
    </Button>
  )
}
