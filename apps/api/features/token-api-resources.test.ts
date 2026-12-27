import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ApiTokenAccess, ApiTokenError } from "@domain/api-tokens"
import {
  BillingCheckoutCommand,
  BillingPortalCommand,
  PersonalBillingCheckoutCommand,
  PersonalBillingPortalCommand,
} from "@domain/billing"
import {
  GroupCreateCommand,
  GroupDeleteCommand,
  GroupDeletedListQuery,
  GroupImportCheckQuery,
  GroupImportCommand,
  GroupInvitationAcceptCommand,
  GroupInvitationCreateCommand,
  GroupInvitationDeclineCommand,
  GroupInvitationRevokeCommand,
  GroupInvitationsQuery,
  GroupLeaveCommand,
  GroupListQuery,
  GroupMemberRemoveCommand,
  GroupMemberRoleCommand,
  GroupMoveAllCommand,
  GroupRenameCommand,
  GroupRestoreCommand,
  GroupSelectCommand,
  GroupSelectedQuery,
  GroupTransferCommand,
  GroupUpdateDetailsCommand,
  InvitationPreviewQuery,
  MyInvitationsQuery,
} from "@domain/groups"
import { UserMFAStatus } from "@domain/identity"
import { NoteMoveCommand } from "@domain/notes"
import {
  NotificationListQuery,
  NotificationMarkAllReadCommand,
  NotificationMarkReadCommand,
  NotificationUnreadCountQuery,
} from "@domain/notifications"
import { NOTES_ON } from "@server/notes/setup.ts"
import { createSessionGate } from "../cqrs/session-gate.ts"
import { type MessageConstructor, tokenMessagesOf } from "../cqrs/token-scope.ts"
import { actorFromApiToken } from "../routes/token-api.ts"
import { createTokenApiResources } from "./token-api-resources.ts"

const GROUP = `7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002`
const notUsed = () => Promise.reject(new Error(`Not used`))

/**
 * The messages spy4x/seed#708 keeps away from tokens: group governance, invitations, billing,
 * moving a note to another group and notifications. A message no resource names is refused before
 * any handler runs, so each is sent through the real gate, built from the real resource list with
 * every switch on.
 */
const KEEP_REFUSED: readonly MessageConstructor[] = [
  GroupCreateCommand,
  GroupDeleteCommand,
  GroupRestoreCommand,
  GroupDeletedListQuery,
  GroupRenameCommand,
  GroupUpdateDetailsCommand,
  GroupTransferCommand,
  GroupLeaveCommand,
  GroupMemberRoleCommand,
  GroupMemberRemoveCommand,
  GroupSelectCommand,
  GroupSelectedQuery,
  GroupListQuery,
  GroupMoveAllCommand,
  GroupImportCommand,
  GroupImportCheckQuery,
  GroupInvitationCreateCommand,
  GroupInvitationRevokeCommand,
  GroupInvitationAcceptCommand,
  GroupInvitationDeclineCommand,
  GroupInvitationsQuery,
  InvitationPreviewQuery,
  MyInvitationsQuery,
  BillingCheckoutCommand,
  BillingPortalCommand,
  PersonalBillingCheckoutCommand,
  PersonalBillingPortalCommand,
  NoteMoveCommand,
  NotificationListQuery,
  NotificationMarkAllReadCommand,
  NotificationMarkReadCommand,
  NotificationUnreadCountQuery,
]

describe(`token API resources`, () => {
  const gate = createSessionGate(
    [],
    tokenMessagesOf(createTokenApiResources({
      notes: NOTES_ON,
      filesOn: true,
      noteListCursor: { encode: notUsed, decode: notUsed },
      activityCursor: { encode: notUsed, decode: notUsed },
      exportByUser: (_c, next) => next(),
    })),
  )
  const actor = actorFromApiToken({
    id: `token-writer`,
    userId: 1,
    userMfa: UserMFAStatus.NOT_CONFIGURED,
    groupId: GROUP,
    access: ApiTokenAccess.WRITE,
  })

  for (const Message of KEEP_REFUSED) {
    it(`refuses ${Message.name} to a read-write token of its own group with TOKEN_SCOPE`, async () => {
      let handled = false
      const send = async () =>
        await gate(new Message({ actor, groupId: GROUP }), () => {
          handled = true
          return Promise.resolve()
        })

      const error = await send().then(() => null, (error: unknown) => error)
      expect(error).toBeInstanceOf(ApiTokenError)
      expect((error as ApiTokenError).code).toBe(`TOKEN_SCOPE`)
      expect((error as ApiTokenError).message).toBe(`An API token cannot do this`)
      expect(handled).toBe(false)
    })
  }
})
