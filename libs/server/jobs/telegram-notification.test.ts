import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { NotificationKind } from "@domain/notifications"
import { telegramText } from "./telegram-notification.ts"

const roleChanged = {
  kind: NotificationKind.RoleChanged,
  payload: { groupName: `Team`, from: `editor`, to: `viewer` },
}

describe(`the Telegram notification's words`, () => {
  const german = { text: `Du bist jetzt Betrachter in „Team“.`, open: `Öffnen` }
  const russian = { text: `Теперь вы читатель в группе «Team».`, open: `Открыть` }
  const english = { text: `You're now a viewer in “Team”.`, open: `Open` }
  const cases = [
    [`follow the first device on Automatic (#2736)`, null, `de-DE`, german],
    [`prefer the saved language to the first device`, `ru`, `de-DE`, russian],
    [`ignore an invalid saved language`, `xx`, `de-DE`, german],
    [`use English without a first locale`, null, null, english],
    [`use English for an invalid first locale`, null, `de-invalid!`, english],
    [`use English for an unsupported language`, null, `it-IT`, english],
  ] as const
  for (const [name, language, firstLocale, expected] of cases) {
    it(name, () => {
      const words = telegramText({ ...roleChanged, language, firstLocale, locale: null })
      expect(words).toEqual(expected)
    })
  }

  it(`write the export's last day in the saved region format, else the language's`, () => {
    const ready = {
      kind: NotificationKind.DataExportReady,
      firstLocale: `de-DE`,
      payload: { expiresAt: `2026-10-30T10:00:00.000Z` },
    }
    expect(telegramText({ ...ready, language: `en`, locale: `en-GB` }).text)
      .toBe(`Your data is ready. Download it from your profile until 30 Oct 2026.`)
    expect(telegramText({ ...ready, language: `de`, locale: null }).text).toContain(`30.10.2026`)
  })

  it(`uses an unquoted sentence when a group notification lost its group name`, () => {
    const removed = { kind: NotificationKind.RemovedFromGroup, payload: {}, firstLocale: null }
    expect(telegramText({ ...removed, language: `en`, locale: null }).text)
      .toBe(`You were removed from a group.`)
    expect(telegramText({ ...removed, language: `de`, locale: null }).text)
      .toBe(`Du wurdest aus einer Gruppe entfernt.`)
    expect(telegramText({ ...removed, language: `ru`, locale: null }).text)
      .toBe(`Вас исключили из группы.`)
  })
})
