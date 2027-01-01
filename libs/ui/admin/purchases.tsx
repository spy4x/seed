/**
 * The one-time purchases on a group or billing page in the admin app, read only.
 *
 * @module
 */
import type { JSX } from "preact"
import { IconAlertTriangle } from "@spy4x/preact-icons"
import { Badge } from "@spy4x/preact-ui/badge"
import {
  duplicatePlanPurchaseIds,
  type GroupPurchase,
  type Plan,
  PLANS,
  type Product,
  PRODUCTS,
} from "@domain/billing"
import { useAdminText } from "../shell/i18n.ts"
import { PurchaseList } from "../billing/purchase-list.tsx"

/**
 * The group's purchases, marking later unrefunded purchases of a plan already owned. Nothing when
 * the catalog has no product and the group has no purchase.
 */
export function AdminPurchasesSection(
  { purchases, products = PRODUCTS, plans = PLANS }: {
    purchases: readonly GroupPurchase[]
    products?: readonly Product[]
    plans?: readonly Plan[]
  },
): JSX.Element | null {
  const t = useAdminText()
  if (products.length === 0 && purchases.length === 0) return null
  const marked = duplicatePlanPurchaseIds(purchases, plans, products)
  for (const purchase of purchases) {
    if (purchase.refundedAt === null && purchase.boughtTwice === true) marked.add(purchase.id)
  }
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
            <PurchaseList
              purchases={purchases}
              products={products}
              t={t}
              rowBadge={(purchase) =>
                marked.has(purchase.id)
                  ? (
                    <Badge
                      text={t.t(`AdminPurchases.alreadyOwnedBadge`)}
                      tone="warning"
                      variant="outline"
                      data-e2e="admin-purchase-already-owned"
                    />
                  )
                  : null}
              rowNote={(purchase) =>
                marked.has(purchase.id)
                  ? (
                    <div class="flex items-start gap-2" data-e2e="admin-purchase-refund-note">
                      <span class="flex h-5 shrink-0 items-center">
                        <IconAlertTriangle class="size-4 text-warning" aria-hidden="true" />
                      </span>
                      <p class="min-w-0 flex-1 text-pretty text-foreground">
                        {t.t(`AdminPurchases.alreadyOwnedNote`)}
                      </p>
                    </div>
                  )
                  : null}
            />
            <p class="text-sm text-muted">{t.t(`AdminPurchases.refund`)}</p>
          </>
        )}
    </section>
  )
}
