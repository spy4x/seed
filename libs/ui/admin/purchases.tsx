/**
 * The one-time purchases on a group or billing page in the admin app, read only.
 *
 * @module
 */
import type { JSX } from "preact"
import type { GroupPurchase } from "@domain/billing"
import { useAdminText } from "../shell/i18n.ts"
import { PurchaseList } from "../billing/purchase-list.tsx"

/** The group's purchases, and where to refund one. */
export function AdminPurchasesSection(
  { purchases }: { purchases: readonly GroupPurchase[] },
): JSX.Element {
  const t = useAdminText()
  return (
    <section
      class="flex flex-col gap-3"
      aria-labelledby="admin-purchases"
      data-e2e="admin-purchases"
    >
      <h2 id="admin-purchases" class="text-base font-semibold">{t.t(`AdminPurchases.title`)}</h2>
      {purchases.length === 0
        ? (
          <p class="text-sm text-muted" data-e2e="admin-purchases-empty">
            {t.t(`AdminPurchases.empty`)}
          </p>
        )
        : (
          <>
            <PurchaseList purchases={purchases} t={t} />
            <p class="text-sm text-muted">{t.t(`AdminPurchases.refund`)}</p>
          </>
        )}
    </section>
  )
}
