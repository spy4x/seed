/**
 * A group's one-time purchases, newest first, as its billing tab and the admin app both list them.
 *
 * @module
 */
import type { ComponentChildren, JSX } from "preact"
import { Card } from "@spy4x/preact-ui/card"
import { useFormat } from "@spy4x/preact-ui/format"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { formatMoney } from "@spy4x/platform/universal/money-core"
import {
  CREDITS_PRODUCT_ID,
  findPlan,
  type GroupPurchase,
  type Product,
  PRODUCTS,
  PURCHASE_LIST_LIMIT,
} from "@domain/billing"

/** Each product's name in both catalogs: a new product of `PRODUCTS` gets its key here. */
const PRODUCT_NAMES = new Map([[CREDITS_PRODUCT_ID, `PurchaseList.credits`]])

/** A product's name, or `unnamed` (its id) for one that has no name in the catalogs. */
export function productName(
  t: Translator<string>,
  productId: string,
  unnamed = productId,
): string {
  const key = PRODUCT_NAMES.get(productId)
  return key ? t.t(key) : unnamed
}

/**
 * The rows, and a line saying so when only the newest are shown. `t` is the app's or the admin's.
 * A product with no name of its own reads as the plan it sells, looked up in `products`
 * (`PRODUCTS` unless a test passes its own).
 */
export function PurchaseList(
  { purchases, t, products = PRODUCTS, rowBadge, rowNote }: {
    purchases: readonly GroupPurchase[]
    t: Translator<string>
    products?: readonly Product[]
    rowBadge?: (purchase: GroupPurchase) => ComponentChildren
    rowNote?: (purchase: GroupPurchase) => ComponentChildren
  },
): JSX.Element {
  const format = useFormat()
  const planOf = (id: string) =>
    findPlan(products.find((product) => product.id === id)?.grantsPlan ?? ``)?.name
  return (
    <>
      <Card>
        <ul class="divide-y divide-subtle">
          {purchases.map((purchase) => {
            const { id, productId, quantity, amount, currency, purchasedAt, refundedAt } = purchase
            return (
              <li
                key={id}
                class="flex items-start justify-between gap-4 px-4 py-3 text-sm sm:px-6"
                data-e2e="purchase"
              >
                <div class="flex min-w-0 flex-col gap-1">
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p class="font-medium wrap-anywhere">
                      <bdi>{productName(t, productId, planOf(productId) ?? productId)}</bdi>
                      {quantity > 1 && (
                        <>
                          {" "}
                          <span class="whitespace-nowrap" aria-hidden="true">
                            {t.t(`PurchaseList.times`, { count: quantity })}
                          </span>
                          <span class="sr-only">
                            {t.t(`PurchaseList.quantity`, { count: quantity })}
                          </span>
                        </>
                      )}
                    </p>
                    {rowBadge?.(purchase)}
                  </div>
                  <p class="text-muted">{format.date(purchasedAt)}</p>
                  {refundedAt && (
                    <p class="text-muted" data-e2e="purchase-refunded">
                      {t.t(`PurchaseList.refunded`, { date: format.date(refundedAt) })}
                    </p>
                  )}
                  {rowNote?.(purchase)}
                </div>
                <p class="shrink-0 whitespace-nowrap tabular-nums">
                  {formatMoney(amount, currency, format.locale)}
                </p>
              </li>
            )
          })}
        </ul>
      </Card>
      {purchases.length >= PURCHASE_LIST_LIMIT && (
        <p class="text-sm text-muted" data-e2e="purchase-limit">
          {t.t(`PurchaseList.limit`, { count: PURCHASE_LIST_LIMIT })}
        </p>
      )}
    </>
  )
}
