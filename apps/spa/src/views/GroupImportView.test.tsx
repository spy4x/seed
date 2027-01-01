import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { GroupRole } from "@domain/groups"
import { GROUP_PATHS } from "@ui/shell/progressive.tsx"
import { openImported } from "./GroupImportView.tsx"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import appEn from "@i18n/app/en.ts"
import appRu from "@i18n/app/ru.ts"
import errorsEn from "@i18n/errors/en.ts"
import errorsRu from "@i18n/errors/ru.ts"
import type { GroupFilePart } from "@domain/groups"

const EN = createTranslator({ language: `en`, catalogs: [{ source: appEn }] })

/** The toast's body after an import of `parts` into "Family copy". */
async function toastBody(parts: GroupFilePart[], t: typeof EN): Promise<string> {
  let body = ""
  await openImported(
    {
      group: {
        id: "7b6d8d6c-1af5-7f04-8ae4-b1ee5d111002",
        name: "Family copy",
        description: "",
        color: null,
        emoji: null,
        timeZone: "UTC",
        role: GroupRole.OWNER,
        authorizationRevision: "1",
        changeSequence: "1",
        updatedAt: new Date("2026-10-21T00:00:00.000Z"),
      },
      parts,
      skipped: [],
    },
    { refreshFromUser: () => Promise.resolve() },
    { select: () => Promise.resolve() },
    () => {},
    { success: (notice) => body = String(notice.body) },
    t,
  )
  return body
}

describe("openImported", () => {
  it("counts a product's kind in the person's language", async () => {
    // What a product puts in its `errors` catalogs; `known()` reads the English one.
    const source: Record<string, unknown> = errorsEn
    const key = "ImportKind.budgets"
    source[key] = { one: "{count} budget", other: "{count} budgets" }
    try {
      const russian = {
        one: "{count} бюджет",
        few: "{count} бюджета",
        many: "{count} бюджетов",
        other: "{count} бюджета",
      }
      const t = createTranslator({
        language: `ru`,
        catalogs: [{ source: appEn, translation: appRu }, {
          source: errorsEn,
          translation: { ...errorsRu, [key]: russian },
        }],
      })
      const budgets = { kind: "budgets", count: 5, one: "budget", other: "budgets" }
      expect(await toastBody([budgets], t)).toBe(
        `В группу «Family copy» импортировано: 5 бюджетов.`,
      )
    } finally {
      delete source[key]
    }
  })

  it("says the new group is current when the result has no parts", async () => {
    expect(await toastBody([], EN)).toBe(`"\u2068Family copy\u2069" is now your current group.`)
  })

  it("reads the groups first, then puts the new group's page in place of the import page, makes it current and says what came in", async () => {
    const steps: string[] = []
    const notices: unknown[] = []
    const group = {
      id: "7b6d8d6c-1af5-7f04-8ae4-b1ee5d111002",
      name: "Family copy",
      description: "",
      color: null,
      emoji: null,
      timeZone: "UTC",
      role: GroupRole.OWNER,
      authorizationRevision: "1",
      changeSequence: "1",
      updatedAt: new Date("2026-10-21T00:00:00.000Z"),
    }
    await openImported(
      {
        group,
        parts: [
          { kind: "notes", count: 3, one: "note", other: "notes" },
          { kind: "tags", count: 1, one: "tag", other: "tags" },
        ],
        skipped: [],
      },
      { refreshFromUser: () => Promise.resolve(void steps.push("refresh")) },
      { select: (id) => Promise.resolve(void steps.push(`select ${id}`)) },
      (to, options) => void steps.push(`navigate ${to} ${options.replace}`),
      { success: (notice) => String(notices.push(notice)) },
      EN,
    )
    expect(steps).toEqual([
      "refresh",
      `navigate ${GROUP_PATHS.settings(group.id)} true`,
      `select ${group.id}`,
    ])
    expect(notices).toEqual([{
      title: "Group imported",
      body: `Imported 3 notes and 1 tag into "Family copy".`,
      dataE2E: "group-imported",
    }])
  })
})
