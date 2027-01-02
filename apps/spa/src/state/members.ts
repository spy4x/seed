import { signal } from "@preact/signals"
import { RealtimeRequestError } from "@spy4x/realtime"
import { type PlanRefusal, readPlanRefusal } from "@domain/billing"
import type { GroupRole } from "@domain/groups"
import {
  EMPTY_TRANSFER_DRAFT,
  type TransferDraft,
  type TransferError,
  transferErrorField,
} from "@ui/groups/group-transfer.tsx"
import { apiAsUser, fetchAsUser } from "./realtime-call.ts"
import { readApiError } from "@domain/errors"
import { callCommand, type LocalReads, localReads, noLocalReads } from "../modules.ts"
import { READ_KEYS } from "./read-keys.ts"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import type { Message } from "@ui/shell/message.ts"
import { describeMessage } from "../i18n.ts"

/** A member as the API sends them: `joinedAt` is an ISO string. */
export interface MemberItem {
  userId: number
  name: string
  /** Sent only to the owner and admins. */
  email?: string | null
  /** Sent only to the owner and admins. */
  lastSeenAt?: string | null
  guest?: boolean
  /** Waiting to be deleted: not in `memberCount`, which counts live members. */
  waitingForDeletion?: boolean
  role: GroupRole
  joinedAt: string
  isYou: boolean
}

/** What the members store needs from the outside. Injected so tests need no network. */
export interface MembersDependencies {
  list(input: { groupId: string }): Promise<{ members: MemberItem[]; memberCount: number }>
  setRole(input: { groupId: string; userId: number; role: GroupRole }): Promise<{
    member: MemberItem
  }>
  removeMember(input: { groupId: string; userId: number }): Promise<{ removed: true }>
  leave(input: { groupId: string }): Promise<{ left: true }>
  /** Hands the group to `userId`; throws a {@link TransferRefused} with the API's answer. */
  transfer(
    input: { groupId: string; userId: number; name: string; password: string },
  ): Promise<void>
}

/** A refused transfer: the API's message and error code. */
export class TransferRefused extends Error {
  readonly reasonMessage: Message
  constructor(message: Message, readonly code: string | undefined) {
    super(
      typeof message === `string`
        ? message
        : `text` in message
        ? message.text
        : `error` in message
        ? message.error.message
        : message.key,
    )
    this.reasonMessage = typeof message === `string` ? { text: message } : message
    this.name = "TransferRefused"
  }
}

/**
 * The members of the group whose settings are open, and the changes to them in flight.
 *
 * It holds one group at a time. A read answered after the page moved to another group, or after
 * a newer read started, is dropped, so the list always belongs to the group shown.
 *
 * `refresh` rejects when the open group's members were not read from the server, so the pull
 * reads them again.
 */
export function createMembersStore(
  dependencies: MembersDependencies,
  device: LocalReads = noLocalReads,
) {
  const groupId = signal<string | null>(null)
  /** The members, or `null` until the first read of this group answers. */
  const members = signal<readonly MemberItem[] | null>(null)
  /** How many members the group has; the list stops at the API's limit, this does not. */
  const memberCount = signal<number | null>(null)
  const loadError = signal<Message | null>(null)
  /** The member whose role change or removal is in flight. */
  const pendingUserId = signal<number | null>(null)
  /** Why the last role change or removal was refused, and for which member. */
  const memberError = signal<
    { userId: number; message: Message; plan: PlanRefusal | null } | null
  >(null)
  const leaving = signal(false)
  const leaveError = signal<Message | null>(null)
  const transferDraft = signal<TransferDraft>(EMPTY_TRANSFER_DRAFT)
  const transferring = signal(false)
  const transferError = signal<TransferError | null>(null)
  let reads = 0
  /** The newest read, which settles an older read of the same group. */
  let newest = Promise.resolve()

  /**
   * Reads the members of the open group again. Does nothing while no group is open. Rejects when
   * the server did not answer the read, even if the device's copy did.
   */
  function refresh(): Promise<void> {
    const id = groupId.value
    if (id === null) return Promise.resolve()
    return newest = read(id, ++reads)
  }

  async function read(id: string, mine: number): Promise<void> {
    /** A dropped read succeeds only as the newer one of its group does. */
    const dropped = () => groupId.value === id ? newest : Promise.resolve()
    let fresh: boolean
    try {
      type Answer = Awaited<ReturnType<MembersDependencies["list"]>>
      const show = (result: Answer) => {
        members.value = result.members
        memberCount.value = result.memberCount
      }
      // The device's copy answers when the server is unreachable, and shows while it is asked.
      const answer = await device.through(
        READ_KEYS.members(id),
        () => dependencies.list({ groupId: id }),
        (copy) => {
          if (mine !== reads || groupId.value !== id) return false
          if (copy && members.value !== null) return false
          if (copy) return show(copy.value)
          members.value = null
          memberCount.value = null
        },
      )
      if (mine !== reads || groupId.value !== id) return dropped()
      show(answer.value)
      loadError.value = null
      fresh = answer.fresh
    } catch (cause) {
      if (mine !== reads || groupId.value !== id) return dropped()
      loadError.value = describeMessage(cause, { key: `GroupMembers.loadFailed` })
      throw cause
    }
    if (!fresh) throw new Error(`The members of group ${id} were not read from the server.`)
  }

  /** Shows the members of `id`, read from the server. Opening the same group again reads again. */
  function open(id: string): Promise<void> {
    if (groupId.value !== id) {
      groupId.value = id
      members.value = null
      memberCount.value = null
      loadError.value = null
      memberError.value = null
      leaveError.value = null
      transferDraft.value = EMPTY_TRANSFER_DRAFT
      transferError.value = null
    }
    // The screen already shows what a failed read left: `loadError` or the saved copy.
    return refresh().catch(() => {})
  }

  /** Runs one change of a member; a second change while one runs is refused. */
  async function change(
    userId: number,
    run: (groupId: string) => Promise<void>,
    fallback: Message,
  ): Promise<boolean> {
    const id = groupId.value
    if (id === null || pendingUserId.value !== null) return false
    pendingUserId.value = userId
    memberError.value = null
    try {
      await run(id)
      return true
    } catch (cause) {
      const plan = cause instanceof RealtimeRequestError ? readPlanRefusal(cause.details) : null
      if (groupId.value === id) {
        memberError.value = { userId, message: describeMessage(cause, fallback), plan }
      }
      return false
    } finally {
      pendingUserId.value = null
    }
  }

  /** Gives a member a new role. Resolves to whether it worked. */
  function changeRole(userId: number, role: GroupRole): Promise<boolean> {
    return change(userId, async (id) => {
      const { member } = await dependencies.setRole({ groupId: id, userId, role })
      if (groupId.value !== id) return
      members.value = members.value?.map((m) => m.userId === userId ? member : m) ?? null
    }, { key: `GroupMembers.roleFailed` })
  }

  /** Removes a member from the group. Resolves to whether it worked. */
  function remove(userId: number): Promise<boolean> {
    return change(userId, async (id) => {
      await dependencies.removeMember({ groupId: id, userId })
      if (groupId.value !== id) return
      const waiting = members.value?.find((m) => m.userId === userId)?.waitingForDeletion
      members.value = members.value?.filter((m) => m.userId !== userId) ?? null
      if (memberCount.value !== null && !waiting) memberCount.value--
    }, { key: `GroupMembers.removeFailed` })
  }

  /** Leaves the open group. Resolves to whether it worked, so the page can move on. */
  async function leave(): Promise<boolean> {
    const id = groupId.value
    if (id === null || leaving.value) return false
    leaving.value = true
    leaveError.value = null
    try {
      await dependencies.leave({ groupId: id })
      return true
    } catch (cause) {
      if (groupId.value === id) {
        leaveError.value = describeMessage(cause, { key: `GroupMembers.leaveFailed` })
      }
      return false
    } finally {
      leaving.value = false
    }
  }

  /**
   * Hands the open group to the member in the draft. The password leaves the draft either way, so
   * it is held no longer than the request. Resolves to whether it worked; on success the members
   * are read again, since two roles changed.
   */
  async function transfer(): Promise<boolean> {
    const id = groupId.value
    const { userId, name, password } = transferDraft.value
    if (id === null || userId === null || transferring.value) return false
    transferring.value = true
    transferError.value = null
    transferDraft.value = { ...transferDraft.value, password: "" }
    try {
      await dependencies.transfer({ groupId: id, userId, name, password })
      if (groupId.value === id) {
        transferDraft.value = EMPTY_TRANSFER_DRAFT
        // The transfer worked, whether or not this read does.
        await refresh().catch(() => {})
      }
      return true
    } catch (cause) {
      if (groupId.value === id) {
        transferError.value = cause instanceof TransferRefused
          ? { field: transferErrorField(cause.code), message: cause.reasonMessage }
          : { field: null, message: { key: `GroupTransfer.failed` } }
      }
      return false
    } finally {
      transferring.value = false
    }
  }

  function reset(): void {
    reads++
    groupId.value = null
    members.value = null
    memberCount.value = null
    loadError.value = null
    pendingUserId.value = null
    memberError.value = null
    leaving.value = false
    leaveError.value = null
    transferDraft.value = EMPTY_TRANSFER_DRAFT
    transferring.value = false
    transferError.value = null
  }

  return {
    groupId,
    members,
    memberCount,
    loadError,
    pendingUserId,
    memberError,
    leaving,
    leaveError,
    transferDraft,
    transferring,
    transferError,
    open,
    refresh,
    changeRole,
    remove,
    leave,
    transfer,
    reset,
  }
}

/**
 * Reads over REST, like every pull, so the list loads before the socket opens; changes go over the
 * socket as commands with a retry key.
 */
export const membersHttp: MembersDependencies = {
  async list({ groupId }) {
    const result = await apiAsUser<{ members: MemberItem[]; memberCount: number }>(
      `/api/groups/${encodeURIComponent(groupId)}/members`,
    )
    if (!result.ok) throw new ReadRefused(result.error.message, result.status, result.error.reason)
    return result.data
  },
  setRole: (input) => callCommand("group.setRole", input),
  removeMember: (input) => callCommand("group.removeMember", input),
  leave: (input) => callCommand("group.leave", input),
  // Over REST, not the socket: the password goes in this one request.
  transfer: async ({ groupId, ...body }) => {
    let response: Response
    try {
      response = await fetchAsUser(`/api/groups/${encodeURIComponent(groupId)}/transfer`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      })
    } catch (_unreachable) {
      throw new TransferRefused({ key: `GroupTransfer.unreachable` }, undefined)
    }
    if (response.ok) return
    const error = readApiError(await response.json().catch(() => null))
    // A refusal without a reason comes from the shared guards or the catch-all, whose sentence
    // was not written for this dialog.
    throw new TransferRefused(
      error?.reason !== undefined
        ? { error }
        : response.status === 429
        ? { key: `GroupTransfer.tooManyAttempts` }
        : { key: `GroupTransfer.somethingWrong` },
      error?.reason,
    )
  },
}

/** The members of the open group, over {@link membersHttp} and the device. */
export const membersStore = createMembersStore(membersHttp, localReads)
