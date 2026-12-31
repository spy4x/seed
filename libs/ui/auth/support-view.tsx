import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Notice } from "@spy4x/preact-ui/notice"
import { TOUCH_TARGET } from "@spy4x/preact-ui/page-header"
import { breakableAddress } from "../profile/email-screen.tsx"
import { useAppText } from "../shell/i18n.ts"

export interface SupportViewNoticeProps {
  /** Whose account is open. */
  person: { id: number; name: string; email: string | null }
  /** Who opened it. */
  operator: { id: number; name: string | null }
  /** Leaving is under way. */
  pending: boolean
  /** The last try to leave failed: says so and returns focus to the button. */
  failed: boolean
  onLeave: () => void
}

/**
 * The banner of a read-only support view, on every page while an operator looks at a person's
 * account. It has no close button: only leaving ends it.
 */
export function SupportViewNotice(
  { person, operator, pending, failed, onLeave }: SupportViewNoticeProps,
): JSX.Element {
  const t = useAppText()
  const leave = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (failed) leave.current?.focus()
  }, [failed])
  const name = person.name || person.email || t.t(`SupportView.user`, { id: person.id })
  return (
    <Notice
      tone="warning"
      live={false}
      data-e2e="support-view-banner"
      action={
        <Button
          ref={leave}
          type="button"
          variant="outline"
          size="sm"
          class={TOUCH_TARGET}
          busy={pending}
          busyLabel={t.t(`SupportView.leaving`)}
          onClick={onLeave}
          data-e2e="support-view-leave"
        >
          {t.t(`SupportView.leave`)}
        </Button>
      }
    >
      <p class="font-medium">
        <Rich
          parts={t.parts(`SupportView.viewing`, { person: name })}
          tags={{
            person: (text) => (
              <strong class="wrap-anywhere" translate={!person.name && !person.email}>
                <bdi>{!person.name && person.email ? breakableAddress(text) : text}</bdi>
              </strong>
            ),
          }}
        />
      </p>
      <p>
        {operator.name
          ? (
            <Rich
              parts={t.parts(`SupportView.by`, { operator: operator.name })}
              tags={{
                operator: (text) => (
                  <strong class="wrap-anywhere" translate={false}>
                    <bdi>{text}</bdi>
                  </strong>
                ),
              }}
            />
          )
          : t.t(`SupportView.byId`, { id: operator.id })}
      </p>
      <p role="alert" class="text-danger" data-e2e="support-view-error">
        {failed ? t.t(`SupportView.leaveFailed`) : ``}
      </p>
    </Notice>
  )
}
