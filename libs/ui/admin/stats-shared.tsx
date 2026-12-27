import type { JSX } from "preact"
import { IconExternalLink } from "@spy4x/preact-icons"
import { Button, buttonClasses } from "@spy4x/preact-ui/button"
import { Notice } from "@spy4x/preact-ui/notice"
import { useFormat } from "@spy4x/preact-ui/format"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAdminText } from "../shell/i18n.ts"

/** `a, b and c` (or `or`) in the operator's language. */
export function listOf(
  t: Translator<string>,
  words: readonly string[],
  type: `conjunction` | `disjunction`,
) {
  return new Intl.ListFormat(t.language, { type }).format(words)
}

/** A rate as `4.2%`, or "–" when there is none. */
export function percent(rate: number | null): string {
  return rate === null ? `–` : `${rate.toFixed(1)}%`
}

/** A button-styled link that opens another site in a new tab, and says so. */
export function ExternalButton(
  { href, children }: { href: string; children: string },
): JSX.Element {
  const t = useAdminText()
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      class={buttonClasses(`secondary`, `md`)}
      aria-label={t.t(`AdminStats.newTab`, { label: children })}
    >
      <IconExternalLink class="size-4" aria-hidden="true" />
      {children}
    </a>
  )
}

/** Says the numbers on screen are the last ones Umami gave, and offers to read them again. */
export function StaleNotice(
  { updatedAt, now, onRetry, ...rest }: {
    updatedAt: string
    now: number
    onRetry: () => void
    class?: string
    "data-e2e": string
  },
): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  return (
    <Notice
      {...rest}
      tone="warning"
      action={
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t.t(`AdminStats.tryAgain`)}
        </Button>
      }
    >
      {t.t(`AdminStats.stale`, {
        // Today's numbers name the time; older ones, in the operator's zone, the date too.
        time: format.date(updatedAt) === format.date(now)
          ? format.time(updatedAt)
          : format.dateTime(updatedAt),
      })}
    </Notice>
  )
}
