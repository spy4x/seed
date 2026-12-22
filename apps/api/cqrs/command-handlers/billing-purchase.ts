import { BillingPurchaseCommand } from "@domain/billing"
import type { CommandHandler } from "@spy4x/platform/cqrs"
import { createBillingPurchaseHandler } from "../../features/billing/handlers.ts"
import { billingDependencies } from "../billing-dependencies.ts"

export const billingPurchaseHandler: CommandHandler<BillingPurchaseCommand> =
  createBillingPurchaseHandler(billingDependencies)
