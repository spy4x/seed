import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { UserMFAStatus } from "@domain/identity"
import { attachmentKinds } from "@server/attachments/registry.ts"
import { NOTES_ON } from "@server/notes/setup.ts"
import { attachmentOperationsOnBuses } from "./attachments/attachments.ts"
import { feedbackOperationsOnBuses } from "./feedback/operations.ts"
import { groupOperationsOnBuses } from "./groups/operations.ts"
import { createNotesOperations } from "./notes/switch.ts"
import { onboardingOperationsOnBuses } from "./onboarding/operations.ts"
import { preferencesOperationsOnBuses } from "./preferences/operations.ts"
import { profileOperationsOnBuses } from "./profile/operations.ts"
import { pictureOperationsOnBuses } from "./profile/picture.ts"
import { pushOperationsOnBuses } from "./push/operations.ts"
import { tagOperationsOnBuses } from "./tags/operations.ts"
import { weeklyDigestOperationsOnBuses } from "./weekly-digest/operations.ts"

/** A bus that records the class of every message. A detached `execute` would throw. */
class RecordingBus {
  received: string[] = []

  execute(message: object): Promise<never> {
    this.received.push(message.constructor.name)
    return Promise.resolve({} as never)
  }
}

const actor = {
  userId: 7,
  userMfa: UserMFAStatus.NOT_CONFIGURED,
  sessionSecondFactor: SecondFactorStatus.NotRequired,
}
const groupId = `0190f3a0-0000-7000-8000-000000000001`
const otherGroupId = `0190f3a0-0000-7000-8000-000000000002`
const id = `0190f3a0-0000-7000-8000-000000000003`
const group = { groupId }
const record = { groupId, id }
const versioned = { ...record, version: 1 }
const tag = { ...record, name: `Urgent`, color: `#7c3aed` }
const note = { ...record, title: `Title`, body: `` }
const widget = { groupId, from: `2026-01-01`, to: `2026-01-31`, timeZone: `UTC` }
const attached = { groupId, noteId: id }
const subscription = {
  endpoint: `https://push.example/endpoint`,
  expirationTime: null,
  keys: { auth: `auth-key`, p256dh: `p256dh-key` },
}

/** Every operation: its name, a payload it accepts, and the bus and message it must dispatch. */
const OPERATIONS: ReadonlyArray<[string, unknown, `command` | `query`, string]> = [
  [`group.create`, { id: groupId, name: `Team` }, `command`, `GroupCreateCommand`],
  [`group.list`, undefined, `query`, `GroupListQuery`],
  [`group.get`, group, `query`, `GroupGetQuery`],
  [`group.select`, group, `command`, `GroupSelectCommand`],
  [`group.selected`, undefined, `query`, `GroupSelectedQuery`],
  [`group.rename`, { groupId, name: `Team` }, `command`, `GroupRenameCommand`],
  [
    `group.updateDetails`,
    { groupId, description: ``, color: null, emoji: null },
    `command`,
    `GroupUpdateDetailsCommand`,
  ],
  [`group.delete`, group, `command`, `GroupDeleteCommand`],
  [`group.restore`, group, `command`, `GroupRestoreCommand`],
  [`group.deleted`, undefined, `query`, `GroupDeletedListQuery`],
  [`group.members`, group, `query`, `GroupMembersQuery`],
  [`group.changes`, { groupId, after: 0 }, `query`, `GroupChangesQuery`],
  [`group.setRole`, { groupId, userId: 2, role: 1 }, `command`, `GroupMemberRoleCommand`],
  [`group.removeMember`, { groupId, userId: 2 }, `command`, `GroupMemberRemoveCommand`],
  [`group.leave`, group, `command`, `GroupLeaveCommand`],
  [`group.moveAll`, { groupId, toGroupId: otherGroupId }, `command`, `GroupMoveAllCommand`],
  [`profile.get`, undefined, `query`, `UserProfileGetQuery`],
  [`profile.update`, { firstName: `Ada`, lastName: `King` }, `command`, `UserProfileUpdateCommand`],
  [`onboarding.get`, undefined, `query`, `OnboardingGetQuery`],
  [`onboarding.dismiss`, undefined, `command`, `OnboardingMarkCommand`],
  [`onboarding.tour-seen`, undefined, `command`, `OnboardingMarkCommand`],
  [`preferences.get`, undefined, `query`, `PreferencesGetQuery`],
  [`preferences.save`, { version: 0, value: {} }, `command`, `PreferencesSaveCommand`],
  [
    `preferences.device`,
    { timeZone: `UTC`, locale: `en-US` },
    `command`,
    `PreferencesDeviceCommand`,
  ],
  [`weekly-digest.get`, undefined, `query`, `WeeklyDigestGetQuery`],
  [`weekly-digest.save`, { on: false }, `command`, `WeeklyDigestSaveCommand`],
  [`feedback.send`, { message: `Hi`, page: `/notes` }, `command`, `FeedbackSendCommand`],
  [`push.register`, { deviceId: `device-1`, subscription }, `command`, `PushRegisterCommand`],
  [`push.remove`, { deviceId: `device-1` }, `command`, `PushRemoveCommand`],
  [`push.list`, undefined, `query`, `PushListQuery`],
  [`tag.create`, tag, `command`, `TagCreateCommand`],
  [`tag.update`, { ...tag, version: 1 }, `command`, `TagUpdateCommand`],
  [`tag.delete`, versioned, `command`, `TagDeleteCommand`],
  [`tag.get`, record, `query`, `TagGetQuery`],
  [`tag.list`, group, `query`, `TagListQuery`],
  [`note.create`, note, `command`, `NoteCreateCommand`],
  [`note.update`, { ...note, version: 1 }, `command`, `NoteUpdateCommand`],
  [`note.delete`, versioned, `command`, `NoteDeleteCommand`],
  [`note.restore`, record, `command`, `NoteRestoreCommand`],
  [`note.move`, { groupId, toGroupId: otherGroupId, noteIds: [id] }, `command`, `NoteMoveCommand`],
  [`note.list`, group, `query`, `NoteListQuery`],
  [`note.get`, record, `query`, `NoteGetQuery`],
  [`note.locate`, { id }, `query`, `NoteLocateQuery`],
  [`note.search`, { q: `title` }, `query`, `NoteSearchQuery`],
  [`note.widget.total`, widget, `query`, `NoteTotalWidgetQuery`],
  [`note.widget.added`, widget, `query`, `NoteAddedWidgetQuery`],
  [`note.widget.series`, widget, `query`, `NoteSeriesWidgetQuery`],
  [
    `attachment.sign`,
    { ...attached, name: `a.png`, contentType: `image/png`, size: 1 },
    `command`,
    `AttachmentSignCommand`,
  ],
  [`attachment.confirm`, record, `command`, `AttachmentConfirmCommand`],
  [`attachment.cancel`, record, `command`, `AttachmentCancelCommand`],
  [`attachment.remove`, record, `command`, `AttachmentRemoveCommand`],
  [`attachment.list`, attached, `query`, `AttachmentListQuery`],
  [`attachment.download`, record, `query`, `AttachmentDownloadQuery`],
  [`picture.sign`, { contentType: `image/png`, size: 1 }, `command`, `PictureSignCommand`],
  [`picture.confirm`, { id }, `command`, `PictureConfirmCommand`],
  [`picture.cancel`, { id }, `command`, `PictureCancelCommand`],
  [`picture.remove`, undefined, `command`, `PictureRemoveCommand`],
]

/** Every feature's operations over one pair of recording buses. */
function build() {
  const buses = { commandBus: new RecordingBus(), queryBus: new RecordingBus() }
  // No list here is given a cursor or answered with a next page.
  const cursor = {
    encode: () => Promise.reject(new Error(`not used`)),
    decode: () => Promise.reject(new Error(`not used`)),
  }
  const operations = {
    ...groupOperationsOnBuses({ ...buses, cursor }),
    ...profileOperationsOnBuses(buses),
    ...onboardingOperationsOnBuses(buses),
    ...preferencesOperationsOnBuses(buses),
    ...weeklyDigestOperationsOnBuses(buses),
    ...feedbackOperationsOnBuses(buses),
    ...pushOperationsOnBuses(buses),
    ...tagOperationsOnBuses(buses),
    ...createNotesOperations(NOTES_ON, {
      ...buses,
      cursor,
      noteCreated: () => Promise.resolve(),
    }),
    ...attachmentOperationsOnBuses(attachmentKinds(NOTES_ON), buses),
    ...pictureOperationsOnBuses(buses),
  }
  return { operations, buses }
}

describe(`the features' operations over the buses`, () => {
  it(`lists every built operation in the table below`, () => {
    expect(OPERATIONS.map(([name]) => name).sort()).toEqual(Object.keys(build().operations).sort())
  })

  it(`dispatches each operation's message on its own bus`, async () => {
    for (const [name, payload, bus, message] of OPERATIONS) {
      const { operations, buses } = build()
      await operations[name].handle({
        actor,
        requestId: `req`,
        signal: new AbortController().signal,
        idempotencyKey: `key`,
        payload,
      })
      expect({
        name,
        command: buses.commandBus.received,
        query: buses.queryBus.received,
      }).toEqual({ name, command: [], query: [], [bus]: [message] })
    }
  })
})
