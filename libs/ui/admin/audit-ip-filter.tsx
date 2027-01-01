/**
 * The audit log's IP address filter, which the filter bar has no slot for. It applies as the bar's
 * search does: after typing pauses, and at once on Enter or when emptied.
 */
import type { JSX } from "preact"
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks"
import { Input } from "@spy4x/preact-ui/input"
import type { AdminAuditFilter } from "@domain/identity"
import { ADMIN_SEARCH_DELAY } from "./frame.tsx"
import { ScreenForm } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"

/** The characters of part of an IPv4 or IPv6 address. */
const IP_CHARACTERS = `[0-9a-fA-F:.]*`
const IP_TEXT = new RegExp(`^${IP_CHARACTERS}$`)

/**
 * The field's text, and how it reaches the address: trimmed, replacing the history entry, never
 * when it is not part of an address or equals what already filters. An `ip` that changes outside,
 * as with Back, replaces the text; the echo of what was sent does not, so it never overwrites newer
 * typing. `reset` drops text that is waiting to be sent, for Clear.
 */
export function useIpFilter(
  filter: AdminAuditFilter,
  onFilter: (filter: AdminAuditFilter, replace?: boolean) => void,
) {
  const [text, setText] = useState(filter.ip)
  const sent = useRef(filter.ip)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  // The timer reads the newest filter, so one changed during the pause is not undone.
  const latest = useRef({ filter, onFilter })
  latest.current = { filter, onFilter }

  const send = (value: string) => {
    clearTimeout(timer.current)
    const ip = value.trim()
    const { filter, onFilter } = latest.current
    if (!IP_TEXT.test(ip) || ip === filter.ip) return
    sent.current = ip
    onFilter({ ...filter, ip }, true)
  }

  useLayoutEffect(() => {
    if (filter.ip === sent.current) return
    sent.current = filter.ip
    clearTimeout(timer.current)
    setText(filter.ip)
  }, [filter.ip])
  useEffect(() => () => clearTimeout(timer.current), [])

  return {
    text,
    send,
    type(value: string) {
      setText(value)
      clearTimeout(timer.current)
      if (!value.trim()) return send(value)
      timer.current = setTimeout(() => send(value), ADMIN_SEARCH_DELAY)
    },
    reset() {
      clearTimeout(timer.current)
      setText(``)
    },
  }
}

/** The IP address field, its label beside it, as its own search landmark under the filter bar. */
export function AuditIpFilter({ ip }: { ip: ReturnType<typeof useIpFilter> }): JSX.Element {
  const t = useAdminText()
  return (
    // Never `pending`: a disabled field loses focus while it is typed in.
    <ScreenForm onSubmit={() => ip.send(ip.text)}>
      <div
        class="flex flex-wrap items-center gap-x-3 gap-y-1"
        role="search"
        aria-label={t.t(`AdminAudit.filter`)}
      >
        <label for="admin-audit-ip" class="text-sm text-muted">{t.t(`AdminAudit.ip`)}</label>
        <Input
          id="admin-audit-ip"
          name="ip"
          type="search"
          dir="ltr"
          inputMode="text"
          data-e2e="admin-audit-ip"
          class="h-11 min-w-40 flex-1 text-sm sm:h-8 sm:w-48 sm:flex-none"
          value={ip.text}
          maxLength={45}
          pattern={IP_CHARACTERS}
          autocomplete="off"
          aria-invalid={!IP_TEXT.test(ip.text.trim())}
          onInput={(event) => ip.type(event.currentTarget.value)}
          onKeyDown={(event) => {
            // Text that is not an address is left to the form, so the browser says what is wrong.
            if (event.key !== `Enter` || !IP_TEXT.test(ip.text.trim())) return
            event.preventDefault()
            ip.send(ip.text)
          }}
        />
      </div>
    </ScreenForm>
  )
}
