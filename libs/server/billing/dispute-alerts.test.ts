import { expect } from "@std/expect"
import { disputeAlert } from "./dispute-alerts.ts"

const opened = {
  disputeId: `du_1`,
  phase: `created` as const,
  status: `needs_response`,
  evidenceDueBy: new Date(`2027-01-16T11:06:40Z`),
}
const closed = { ...opened, phase: `closed` as const, evidenceDueBy: null }

Deno.test(`an opening alert gives the deadline in UTC and the dispute's id`, () => {
  expect(disputeAlert(opened)).toEqual({
    title: `Chargeback opened`,
    body: `Submit evidence in Stripe by 2027-01-16 11:06 UTC. Dispute: du_1`,
  })
})

Deno.test(`an opening alert says when Stripe gave no deadline`, () => {
  expect(disputeAlert({ ...opened, evidenceDueBy: null })).toEqual({
    title: `Chargeback opened`,
    body: `Submit evidence in Stripe soon: Stripe gave no deadline. Dispute: du_1`,
  })
})

for (
  const [status, body] of [
    [`won`, `The bank decided for you. Nothing is left to do.`],
    [`lost`, `The bank decided for the customer. Nobody's access was changed.`],
    [`warning_closed`, `The inquiry ended without a chargeback. Nothing is left to do.`],
    [`new_status`, `Check the outcome in Stripe.`],
  ]
) {
  Deno.test(`a closing alert gives the outcome ${status}`, () => {
    expect(disputeAlert({ ...closed, status })).toEqual({
      title: `Chargeback closed: ${status}`,
      body: `${body} Dispute: du_1`,
    })
  })
}
