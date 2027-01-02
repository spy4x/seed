import type { Command, CommandConstructor, CqrsMiddleware } from "@spy4x/platform/cqrs"
import {
  BillingCheckoutCommand,
  BillingPurchaseCommand,
  PersonalBillingCheckoutCommand,
} from "@domain/billing"
import {
  GroupImportCommand,
  GroupImportUploadImportCommand,
  GroupImportUploadPartCommand,
  GroupImportUploadStartCommand,
  GroupInvitationCreateCommand,
} from "@domain/groups"
import {
  type GuestLimitedAction,
  GuestRefusalError,
  PictureConfirmCommand,
  PictureSignCommand,
} from "@domain/identity"
import {
  ImportCreateCommand,
  ImportUploadCompleteCommand,
  ImportUploadPartCommand,
  ImportUploadStartCommand,
} from "@domain/imports"
import { PushRegisterCommand } from "./commands.ts"
import { actorIdOf } from "./entitlement-gate.ts"

/** The commands a guest may not send, each with the action its refusal names. */
const GUEST_LIMITED_COMMANDS: ReadonlyMap<
  CommandConstructor<Command<unknown, unknown>>,
  GuestLimitedAction
> = new Map<CommandConstructor<Command<unknown, unknown>>, GuestLimitedAction>([
  [PushRegisterCommand, "push"],
  [GroupInvitationCreateCommand, "invite"],
  [GroupImportCommand, "upload"],
  [GroupImportUploadStartCommand, "upload"],
  [GroupImportUploadPartCommand, "upload"],
  [GroupImportUploadImportCommand, "upload"],
  [ImportCreateCommand, "upload"],
  [ImportUploadStartCommand, "upload"],
  [ImportUploadPartCommand, "upload"],
  [ImportUploadCompleteCommand, "upload"],
  [BillingCheckoutCommand, "billing"],
  [BillingPurchaseCommand, "billing"],
  [PersonalBillingCheckoutCommand, "billing"],
  [PictureSignCommand, "picture"],
  [PictureConfirmCommand, "picture"],
])

export interface GuestGateDependencies {
  /** Whether the user is a guest: an account with no sign-in method yet. */
  isGuest(userId: number): Promise<boolean>
  /** Runs after a refusal is decided, for the reminder it may send; its failure changes nothing. */
  onRefused?(action: GuestLimitedAction, userId: number): Promise<void>
}

/**
 * The one place a guest is refused inviting, push, profile pictures, uploads and checkout, on every
 * transport: each limited command from a guest throws a {@link GuestRefusalError} before its
 * handler runs. Every other command, and one no user sent, passes untouched without asking the
 * database.
 */
export function createGuestGate(dependencies: GuestGateDependencies): CqrsMiddleware {
  return async (message, next) => {
    const action = GUEST_LIMITED_COMMANDS.get(
      message.constructor as CommandConstructor<Command<unknown, unknown>>,
    )
    if (!action) return await next()
    const userId = actorIdOf(message as Command<unknown, unknown>)
    if (userId === null || !await dependencies.isGuest(userId)) return await next()
    await dependencies.onRefused?.(action, userId).catch(() => {})
    throw new GuestRefusalError(action)
  }
}
