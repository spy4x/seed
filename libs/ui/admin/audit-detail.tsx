import type { JSX } from "preact"
import { isolate } from "@spy4x/preact-ui/bdi"
import { useFormat } from "@spy4x/preact-ui/format"
import { Link } from "@spy4x/preact-ui/link"
import { formatMoney } from "@spy4x/platform/universal/money-core"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { Formatters } from "@spy4x/time/format"
import { readBillingAuditIdentifier } from "@domain/billing"
import { type AdminAuditEntry, parseAuditEvent } from "@domain/identity"
import type { Navigate } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"
import { BILLING_AUDIT_LABELS, billingDate } from "./billing-list.tsx"
import { ADMIN_GROUP_PATHS } from "./groups-list.tsx"
import { auditDetail, identifiedAuditTitle } from "./user-screen.tsx"

/** The event still identifies a billing row when the group or identifier is gone. */
export function isBilling(entry: AdminAuditEntry): boolean {
  const event = parseAuditEvent(entry.event)
  return event?.source === "account" && Object.hasOwn(BILLING_AUDIT_LABELS, event.eventType)
}

/** Keep readable facts even if another field falls outside the formatter's range. */
function billingDetail(
  t: Translator<string>,
  format: Formatters,
  identifier: string | null,
): string | null {
  const facts = identifier && readBillingAuditIdentifier(identifier)
  if (!facts) return null
  const { amount, until, note } = facts
  const parts = []
  if (amount && Number.isSafeInteger(amount.amount) && amount.decimals <= 20) {
    parts.push(isolate(formatMoney(amount.amount, amount.currency, format.locale, {
      decimals: amount.decimals,
    })))
  }
  if (until && Number.isFinite(Date.parse(until)) && new Date(until).toISOString() === until) {
    parts.push(t.t(`AdminBilling.ends`, { date: isolate(billingDate(until, format)) }))
  }
  if (note) parts.push(isolate(note))
  return parts.join(" · ") || null
}

/** What an entry names besides its people: the group, the method or token, the job. */
export function detailOf(
  t: Translator<string>,
  format: Formatters,
  entry: AdminAuditEntry,
): string | null {
  if (isBilling(entry)) return billingDetail(t, format, entry.identifier)
  const event = parseAuditEvent(entry.event)
  const eventType = event?.source === "account" ? event.eventType : null
  const parts = [
    entry.group && t.t(`AdminAudit.detailGroup`, { name: isolate(entry.group.name) }),
    // A link or picture row's title already says what the identifier would.
    entry.identifier && !identifiedAuditTitle(eventType, entry.identifier) &&
    auditDetail(t, eventType, entry.identifier),
    entry.jobKind && t.t(`AdminAudit.detailJob`, { kind: entry.jobKind }),
    entry.fileName && t.t(`AdminAudit.detailFile`, { name: isolate(entry.fileName) }),
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(" · ") : null
}

/** Only the resolved group can supply a destination. The inner name wraps inside the focus ring. */
export function AuditGroup(
  { group, navigate }: { group: AdminAuditEntry["group"]; navigate?: Navigate },
): JSX.Element {
  const t = useAdminText()
  if (!group) return <span class="text-muted">{t.t(`AdminApiTokens.deletedGroup`)}</span>
  return (
    <Link
      href={ADMIN_GROUP_PATHS.group(group.id)}
      navigate={navigate}
      class="pc-link inline-flex min-h-11 max-w-full items-center align-middle text-sm font-medium sm:min-h-9"
      translate={false}
    >
      <bdi class="min-w-0 wrap-anywhere">{group.name}</bdi>
    </Link>
  )
}

/**
 * Billing facts wrap in full. Other details and the browser take two lines each, with the full
 * text in the tooltip. A token's detail names three ids, which would otherwise
 * make the row tall and push the IP address column off the page.
 */
export function DetailCell({ entry }: { entry: AdminAuditEntry }): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  const billing = isBilling(entry)
  const detail = detailOf(t, format, entry)
  return (
    <div class="flex flex-col gap-1 text-sm sm:w-28" data-e2e="admin-audit-detail">
      <span
        class={billing ? "wrap-anywhere" : "line-clamp-2 wrap-anywhere"}
        title={detail ?? undefined}
      >
        {detail ?? "—"}
      </span>
      {entry.userAgent && (
        <span class="line-clamp-2 text-xs text-muted wrap-anywhere" title={entry.userAgent}>
          {entry.userAgent}
        </span>
      )}
    </div>
  )
}
