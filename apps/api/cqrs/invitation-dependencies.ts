import { hasProvenAddress, provenAddressOwner } from "@server/auth/email-verification.ts"
import { processEnv } from "@spy4x/platform/server/process"
import { createMailSender, readMailSetup } from "@server/mail/mail.ts"
import { readMailReader } from "@server/mail/reader.ts"
import { PostgresInvitationRepository } from "@server/groups/postgres-invitation-repository.ts"
import { createRedisRateLimitStore } from "@spy4x/server/kv"
import type { InvitationHandlerDependencies } from "../features/groups/invitations.ts"
import { createInvitationRateLimits } from "../features/groups/invitation-rate-limits.ts"
import { createInvitationPlanOf, createSeatPriced } from "../features/billing/config.ts"
import { billingSetup } from "../services/billing.ts"
import { kv } from "../services/cache.ts"
import { config } from "../services/config.ts"
import { db, sql } from "../services/db.ts"
import { eventBus } from "../services/eventBus.ts"
import { log } from "../services/log.ts"
import { requestTraced } from "../services/request-trace.ts"

/** The invitation limits, over Valkey like the auth limits. The routes mount two of them. */
export const invitationRateLimits = createInvitationRateLimits({
  ...config.rateLimiter,
  store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
})

const sender = createMailSender(readMailSetup(processEnv), sql)

/**
 * What the invitation handlers run on. The plan of an invitation's group is read the way the
 * entitlement gate reads it (`createInvitationPlanOf`).
 */
export const invitationDependencies: InvitationHandlerDependencies = {
  invitations: new PostgresInvitationRepository(sql),
  ownerOf: (email) => provenAddressOwner(db.authStore, email),
  addressProven: (userId) => hasProvenAddress(db.authStore, userId),
  planOf: createInvitationPlanOf(db.billing, billingSetup),
  seatPriced: createSeatPriced(
    db.billing,
    async (groupId, userId) => (await db.group.getForMember(groupId, userId))?.role ?? null,
    billingSetup.provider !== null,
  ),
  mail: {
    sender: sender && requestTraced(sender),
    brand: { webAppUrl: config.webAppUrl },
    byAddress: invitationRateLimits.mailByAddress,
    readerOf: (userId) => readMailReader(sql, userId),
    log,
  },
  emit: (event) => eventBus.emit(event),
}
