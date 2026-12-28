import { MAX_USER_ID } from "./personal.ts"

/** What a group's checkout `reference` names. */
export interface GroupReference {
  groupId: string
  /** The owner who opened the checkout; `null` for a purchase, or a checkout from before #2639. */
  payerUserId: number | null
}

/**
 * The subscription checkout's `reference` for a group, which the provider sends back on every event
 * of the subscription. It names the owner who pays, so a checkout paid after a transfer of ownership
 * is told from the new owner's. A purchase's is the bare group id.
 */
export function groupReference(groupId: string, payerUserId: number): string {
  return `${groupId}:${payerUserId}`
}

/** What a {@link groupReference} or a bare group id names, or `null` for anything else. */
export function parseGroupReference(reference: string | null): GroupReference | null {
  const [, groupId, payer] = reference?.match(
    /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?::([1-9]\d{0,9}))?$/,
  ) ?? []
  if (groupId === undefined || Number(payer ?? 0) > MAX_USER_ID) return null
  return { groupId, payerUserId: payer === undefined ? null : Number(payer) }
}
