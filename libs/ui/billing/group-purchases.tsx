/**
 * The billing tab's one-time purchases: what the owner can buy once, and what the group bought.
 *
 * @module
 */
import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { IconArrowUpRight } from "@spy4x/preact-icons"
import { isolate } from "@spy4x/preact-ui/bdi"
import { Button } from "@spy4x/preact-ui/button"
import { useFormat } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import { SettingGroup, SettingList, SettingRow } from "@spy4x/preact-ui/setting-row"
import { formatMoney } from "@spy4x/platform/universal/money-core"
import type { GroupBilling } from "@domain/billing"
import { useAppText } from "../shell/i18n.ts"
import { productName, PurchaseList } from "./purchase-list.tsx"

/** What {@link GroupPurchases} takes. */
export interface GroupPurchasesProps {
  billing: GroupBilling
  groupName: string
  /** On return, no purchase in the group's history follows the marker yet. */
  confirming: boolean
  /** The product whose Stripe page is opening. */
  buying: string | null
  onBuy: (productId: string) => void
}

/**
 * "One-time purchases": the products with a Buy button each, which the API sends to the owner only,
 * then the group's purchases, which every member reads. Nothing at all when there is neither.
 */
export function GroupPurchases(props: GroupPurchasesProps): JSX.Element | null {
  const { billing, groupName, confirming, buying, onBuy } = props
  const { enabled, canManage, purchases } = billing
  // A product that grants a plan is sold by the plan card above.
  const products = billing.products.filter((product) => !product.grantsPlan)
  const t = useAppText()
  const format = useFormat()
  if (!enabled || (products.length === 0 && purchases.length === 0 && !confirming)) return null
  return (
    <SettingGroup
      title={t.t(`GroupPurchases.title`)}
      description={purchases.length === 0 || products.length > 0
        ? t.t(`GroupPurchases.description`)
        : (
          <Rich
            parts={t.parts(canManage ? `GroupPurchases.bought` : `GroupPurchases.boughtMember`, {
              group: groupName,
            })}
            tags={{ group: (text) => <bdi translate={false}>{text}</bdi> }}
          />
        )}
      dataE2E="group-purchases"
    >
      <div class="flex flex-col gap-3" tabIndex={-1}>
        {confirming && <Confirming />}
        {products.length > 0 && (
          <>
            <SettingList>
              {products.map((product) => {
                const name = productName(t, product.id)
                return (
                  <SettingRow
                    key={product.id}
                    label={name}
                    value={formatMoney(product.amount, product.currency, format.locale)}
                    action={
                      <Button
                        variant="outline"
                        size="sm"
                        class="min-h-11 sm:min-h-9"
                        busy={buying === product.id}
                        busyLabel={t.t(`GroupBillingPanel.opening`)}
                        data-e2e="purchase-buy"
                        onClick={() => onBuy(product.id)}
                      >
                        <span aria-hidden="true">{t.t(`GroupPurchases.buy`)}</span>
                        <span class="sr-only">
                          {t.t(`GroupPurchases.buyLabel`, { product: isolate(name) })}
                        </span>
                        <IconArrowUpRight class="size-4" aria-hidden="true" />
                      </Button>
                    }
                    dataE2E="purchase-product"
                  />
                )
              })}
            </SettingList>
            <p class="text-sm text-muted">{t.t(`GroupPurchases.total`)}</p>
          </>
        )}
        {products.length > 0 && purchases.length > 0 && (
          <h3 class="text-sm font-medium">{t.t(`GroupPurchases.history`)}</h3>
        )}
        {purchases.length > 0 && <PurchaseList purchases={purchases} t={t} />}
      </div>
    </SettingGroup>
  )
}

/** Focuses the payment guidance on return for keyboard and screen reader users. */
function Confirming(): JSX.Element {
  const t = useAppText()
  const line = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const message = line.current!
    message.focus()
    return () => {
      // The purchases container survives even when there is no history heading.
      if (message === message.ownerDocument.activeElement) message.parentElement?.focus()
    }
  }, [])
  return (
    <p ref={line} role="status" tabIndex={-1} class="text-sm" data-e2e="purchase-confirming">
      {t.t(`GroupPurchases.confirming`)}
    </p>
  )
}
