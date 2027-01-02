/**
 * The group file screens driven in a browser DOM (happy-dom): the import page in each of its
 * steps, where focus goes as the steps change, and the menu items that lead to an export and to
 * the import page. The SPA draws these screens only, so every test runs them with their callbacks.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import type { PlanRefusal } from "@domain/billing"
import { GROUP_IMPORT_MAX_BYTES, type GroupExportFormat, GroupRole } from "@domain/groups"
import { type GroupDraft, GroupEditorScreen } from "./group-editor-screen.tsx"
import {
  fileContents,
  GroupImportScreen,
  type GroupImportScreenProps,
  type GroupImportState,
  problemText,
} from "./group-import-screen.tsx"
import { GroupsScreen } from "./groups-screen.tsx"
import { GROUP_PATHS } from "../shell/+lib.ts"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import appEn from "@i18n/app/en.ts"
import appRu from "@i18n/app/ru.ts"
import appAr from "@i18n/app/ar.ts"
import appDe from "@i18n/app/de.ts"
import appEs from "@i18n/app/es.ts"
import appFr from "@i18n/app/fr.ts"
import appJa from "@i18n/app/ja.ts"
import appPtBr from "@i18n/app/pt-BR.ts"
import appZhCn from "@i18n/app/zh-CN.ts"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import errorsEn from "@i18n/errors/en.ts"
import errorsRu from "@i18n/errors/ru.ts"

/** The screens' English, as an app without another language reads it. */
const EN = createTranslator({ language: `en`, catalogs: [{ source: appEn }] })

const window = new Window({ url: "http://app.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  HTMLElement: globalThis.HTMLElement,
  location: globalThis.location,
  DataTransfer: globalThis.DataTransfer,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    // HoverCard checks `showPopover` on `HTMLElement.prototype`.
    HTMLElement: window.HTMLElement,
    location: window.location,
    // The file picker writes the chosen file back onto its input through a DataTransfer.
    DataTransfer: window.DataTransfer,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
})

async function mount(node: VNode): Promise<HTMLElement> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
  return root
}

async function rerender(node: VNode): Promise<void> {
  await act(() => render(node, root!))
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = root?.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

function has(selector: string): boolean {
  return root?.querySelector(selector) != null
}

function texts(selector: string): string[] {
  return [...root!.querySelectorAll(selector)].map((element) => element.textContent!.trim())
}

async function click(selector: string): Promise<void> {
  const event = new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })
  await act(async () => {
    find(selector).dispatchEvent(event as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function submit(selector: string): Promise<boolean> {
  const form = find(selector).closest("form")
  if (!form) throw new Error(`no form around ${selector}`)
  const event = new window.SubmitEvent("submit", { bubbles: true, cancelable: true })
  await act(async () => {
    form.dispatchEvent(event as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return event.defaultPrevented
}

/** Picks `file` in the page's file input the way the browser does: its files change, then `change`. */
async function pick(file: File): Promise<void> {
  const input = find<HTMLInputElement>("input[type=file]")
  Object.defineProperty(input, "files", { configurable: true, writable: true, value: [file] })
  await act(() => {
    input.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event)
  })
}

function focused(): string | undefined {
  const element = document.activeElement
  return element?.getAttribute("data-e2e") ?? element?.tagName
}

function spy<A extends unknown[]>(): { calls: A[]; fn: (...args: A) => void } {
  const calls: A[] = []
  return { calls, fn: (...args: A) => void calls.push(args) }
}

const parts = [
  { kind: "notes", count: 124, one: "note", other: "notes" },
  { kind: "tags", count: 1, one: "tag", other: "tags" },
]
const checked: GroupImportState = {
  step: "checked",
  summary: { name: "Family", parts, skipped: [] },
}
const noTags = { kind: "tags", count: 0, one: "tag", other: "tags" }
const notesOff: GroupImportState = {
  step: "checked",
  summary: {
    name: "Family",
    parts: [noTags],
    skipped: [{ kind: "notes", count: 3, one: "note", other: "notes" }, noTags],
  },
}

function expectSkippedWarning(heading: string, warning: string) {
  const paragraph = find("[data-e2e=group-import-skipped]")
  expect(paragraph.textContent).toBe(warning)
  expect(find("[data-e2e=group-import-heading]").textContent).toBe(heading)
  expect(find("[data-e2e=group-import-submit]").getAttribute("aria-describedby")).toBe(paragraph.id)
  expect(paragraph.id).not.toBe("")
  expect(find("[data-e2e=group-import-status]").textContent).toBe(`${heading} ${warning}`)
}

describe("GroupImportScreen", () => {
  const defaults: GroupImportScreenProps = {
    state: { step: "choose" },
    name: "",
    maxBytes: GROUP_IMPORT_MAX_BYTES,
  }

  it("explains what stays unchanged and what cannot be restored before file selection", async () => {
    await mount(<GroupImportScreen {...defaults} />)
    const intro = find("p")
    expect(intro.textContent).toContain(
      "Attachments won’t be restored. Your existing groups stay as they are.",
    )
    expect(intro.compareDocumentPosition(find("input[type=file]"))).toBe(
      window.Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it("asks for a file with its size limit, and hands the chosen one to the app", async () => {
    const chosen = spy<[File | null]>()
    await mount(<GroupImportScreen {...defaults} onFile={chosen.fn} />)
    expect(find("[data-e2e=group-import-title]").textContent).toBe("Import a group")
    expect(root!.textContent).toContain("A .json file exported from a group, up to 5 MB.")
    expect(has("[data-e2e=group-import-heading]")).toBe(false)
    const file = new window.File(["{}"], "family.json", {
      type: "application/json",
    }) as unknown as File
    await pick(file)
    expect(chosen.calls.at(-1)?.[0]?.name).toBe("family.json")
  })

  it("makes no size claim until the server answers", async () => {
    await mount(<GroupImportScreen {...defaults} maxBytes={undefined} />)
    expect(root!.textContent).not.toContain("up to")
    expect(root!.textContent).not.toContain("of any size")
  })

  it("names no size when the server takes any, and shows how much of a big file is sent", async () => {
    await mount(<GroupImportScreen {...defaults} maxBytes={null} />)
    expect(root!.textContent).toContain("A .json file exported from a group, of any size.")
    await rerender(
      <GroupImportScreen
        {...defaults}
        maxBytes={null}
        state={{ step: "uploading", sent: 25, total: 100 }}
      />,
    )
    const heading = find("[data-e2e=group-import-heading]")
    expect(heading.textContent).toBe("Uploading the file…")
    expect(document.activeElement).toBe(heading)
    const bar = find("[role=progressbar]")
    expect(bar.getAttribute("aria-valuenow")).toBe("25")
    expect(bar.getAttribute("aria-label")).toBe("Uploading the file…")
    expect(find("[data-e2e=group-import-status]").textContent).toBe("Uploading the file…")
  })

  it("says a file is over the plan when nobody counted its notes", async () => {
    await mount(
      <GroupImportScreen
        {...defaults}
        state={{
          step: "plan",
          refusal: { entitlement: "maxNotes", limit: 50 } as PlanRefusal,
          notes: 0,
        }}
      />,
    )
    expect(find("[data-e2e=plan-refusal]").textContent).toContain("This file holds more.")
  })

  it("hands a file over the limit to the app and says the size only once", async () => {
    const chosen = spy<[File | null]>()
    await mount(<GroupImportScreen {...defaults} maxBytes={4} onFile={chosen.fn} />)
    await pick(
      new window.File(["12345"], "big.json", { type: "application/json" }) as unknown as File,
    )
    expect(chosen.calls.at(-1)?.[0]?.name).toBe("big.json")
    await rerender(
      <GroupImportScreen
        {...defaults}
        maxBytes={4}
        state={{ step: "refused", problems: [{ kind: "too_large", maxBytes: 4 }], total: 1 }}
      />,
    )
    expect(root!.textContent!.split("The file is larger than").length - 1).toBe(1)
  })

  it("says it is checking, then moves focus to what the file holds and prefills the name", async () => {
    await mount(<GroupImportScreen {...defaults} state={{ step: "checking" }} />)
    expect(find("[data-e2e=group-import-status]").textContent).toBe("Checking the file…")
    expect(focused()).toBe("group-import-heading")
    await rerender(<GroupImportScreen {...defaults} state={checked} name="Family" />)
    expect(find("[data-e2e=group-import-heading]").textContent).toBe(
      "Contains: 124 notes, 1 tag, settings.",
    )
    expect(focused()).toBe("group-import-heading")
    expect(find<HTMLInputElement>("[data-e2e=group-import-name]").value).toBe("Family")
    expect(has("[data-e2e=group-import-skipped]")).toBe(false)
  })

  it("announces skipped notes and describes Import group with the same warning", async () => {
    await mount(<GroupImportScreen {...defaults} state={notesOff} name="Family" />)
    const warning = "Not imported, because this app has them turned off: 3 notes."
    expectSkippedWarning("Contains: settings.", warning)
    const summary = { ...notesOff.summary, parts: [{ ...noTags, count: 1 }] }
    await rerender(
      <GroupImportScreen {...defaults} state={{ step: "checked", summary }} name="Family" />,
    )
    expectSkippedWarning("Contains: 1 tag, settings.", warning)
  })

  it("clears the warning when the next file skips zero items or none", async () => {
    await mount(<GroupImportScreen {...defaults} state={notesOff} name="Family" />)
    for (const skipped of [[noTags], []]) {
      const summary = { ...checked.summary, skipped }
      await rerender(
        <GroupImportScreen {...defaults} state={{ step: "checked", summary }} name="Family" />,
      )
      expect(has("[data-e2e=group-import-skipped]")).toBe(false)
      expect(find("[data-e2e=group-import-submit]").hasAttribute("aria-describedby")).toBe(false)
      expect(find("[data-e2e=group-import-status]").textContent).toBe(
        "Contains: 124 notes, 1 tag, settings.",
      )
    }
  })

  it("says the skipped notes in Arabic with their count whole, before the full stop", async () => {
    const AR = createTranslator({
      language: `ar`,
      catalogs: [{ source: appEn, translation: appAr }],
    })
    await mount(
      <I18nContext.Provider value={AR}>
        <GroupImportScreen {...defaults} state={notesOff} name="Family" />
      </I18nContext.Provider>,
    )
    const line = find("[data-e2e=group-import-skipped]").textContent!
    const contents = AR.t(`GroupImport.notes`, { count: 3 })
    expect(contents).toMatch(/[3٣]/)
    // The translator isolates the inserted list (U+2068 … U+2069), so the right-to-left sentence
    // keeps "3 notes" in its own order.
    expect(line.endsWith(`⁨${contents}⁩.`)).toBe(true)
    expect(line).not.toContain(`{contents}`)
    expectSkippedWarning(
      AR.t(`GroupImport.contains`, { contents: AR.t(`GroupImport.settings`) }),
      AR.t(`GroupImport.skipped`, { contents }),
    )
  })

  it("imports through the app's callback with the name the person typed", async () => {
    const named = spy<[string]>()
    const imported = spy<[]>()
    await mount(
      <GroupImportScreen
        {...defaults}
        state={checked}
        name="Family"
        onNameChange={named.fn}
        onImport={imported.fn}
      />,
    )
    const field = find<HTMLInputElement>("[data-e2e=group-import-name]")
    field.value = "Family copy"
    await act(() => {
      field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
    })
    expect(named.calls.at(-1)).toEqual(["Family copy"])
    expect(await submit("[data-e2e=group-import-submit]")).toBe(true)
    expect(imported.calls).toHaveLength(1)
  })

  it("refuses a second submit while importing, and says a failed import saved nothing", async () => {
    const imported = spy<[]>()
    await mount(
      <GroupImportScreen {...defaults} state={checked} name="F" importing onImport={imported.fn} />,
    )
    expect(find<HTMLButtonElement>("[data-e2e=group-import-submit]").textContent).toContain(
      "Importing…",
    )
    await submit("[data-e2e=group-import-submit]")
    expect(imported.calls).toHaveLength(0)
    await rerender(<GroupImportScreen {...defaults} state={checked} name="F" importFailed />)
    expect(find("[data-e2e=group-import-failed]").textContent).toContain(
      "The import stopped and nothing was saved. Try again.",
    )
  })

  it("keeps the warning and locked name offline and offers the same import online", async () => {
    const props = { ...defaults, state: checked, name: "Family", uncertain: true }
    await mount(<GroupImportScreen {...props} offline />)
    expect(has("[data-e2e=group-import-uncertain]")).toBe(true)
    expect(find("[data-e2e=group-import-uncertain] [role=alert]").textContent).toContain(
      "may already be in your groups",
    )
    expect(find("[data-e2e=group-import-uncertain] a").getAttribute("href")).toBe("/groups")
    expect(find<HTMLInputElement>("[data-e2e=group-import-name]").readOnly).toBe(true)
    expect(find<HTMLInputElement>("input[type=file]").disabled).toBe(true)
    expect(find<HTMLButtonElement>("[data-e2e=group-import-submit]").disabled).toBe(true)
    await rerender(<GroupImportScreen {...props} />)
    expect(find("[data-e2e=group-import-submit]").textContent).toContain("Try again")
    expect(find<HTMLButtonElement>("[data-e2e=group-import-submit]").disabled).toBe(false)
  })

  it("offers a named reminder with a groups link and dismissal before another file", async () => {
    const dismissed = spy<[]>()
    await mount(
      <GroupImportScreen
        {...defaults}
        state={{ step: "choose" }}
        name=""
        reminder="Family"
        onDismiss={dismissed.fn}
      />,
    )
    expect(has("[data-e2e=group-import-reminder]")).toBe(true)
    expect(find("[data-e2e=group-import-reminder]").textContent).toContain("Family")
    expect(find("[data-e2e=group-import-reminder] a").getAttribute("href")).toBe("/groups")
    await click("[data-e2e=group-import-reminder] button")
    expect(dismissed.calls).toHaveLength(1)
    expect(find<HTMLInputElement>("input[type=file]").disabled).toBe(false)
  })

  it("says which limit of the Free plan refused the import, not to try again", async () => {
    const translator = createTranslator({
      language: `en`,
      catalogs: [{ source: appEn }, { source: errorsEn }],
    })
    for (
      const [reason, sentence] of [
        ["FREE_IMPORT_LIMIT_REACHED", "Deleted groups count for 30 days."],
        ["FREE_GROUP_LIMIT_REACHED", "Free plan"],
      ]
    ) {
      await mount(
        <I18nContext.Provider value={translator}>
          <GroupImportScreen
            {...defaults}
            state={checked}
            name="F"
            importFailed={{ error: { message: "Refused.", reason } }}
          />
        </I18nContext.Provider>,
      )
      const text = find("[data-e2e=group-import-failed]").textContent
      expect(text).toContain(sentence)
      expect(text).not.toContain("The import stopped")
    }
  })

  it("lists why a file was refused, five at most and how many more, with Choose another file", async () => {
    const problems = Array.from({ length: 7 }, (_, index) => ({
      kind: "invalid" as const,
      where: `Note ${index + 1}`,
      problem: "title must be a string",
    }))
    const another = spy<[]>()
    await mount(
      <GroupImportScreen
        {...defaults}
        state={{ step: "refused", problems, total: 23 }}
        onChooseAnother={another.fn}
      />,
    )
    expect(focused()).toBe("group-import-heading")
    expect(find("[data-e2e=group-import-heading]").textContent).toBe(
      "This file can't be imported. Nothing was saved.",
    )
    expect(texts("[data-e2e=group-import-problem]")).toHaveLength(5)
    expect(texts("[data-e2e=group-import-problem]")[0]).toBe("Note 1: title must be a string.")
    expect(find("[data-e2e=group-import-more]").textContent).toBe("and 18 more")
    expect(has("[data-e2e=group-import-submit]")).toBe(false)
    await click("[data-e2e=group-import-choose-another]")
    expect(another.calls).toHaveLength(1)
  })

  it("says a single reason as a sentence, not a list of one", async () => {
    await mount(
      <GroupImportScreen
        {...defaults}
        state={{ step: "refused", problems: [{ kind: "newer_version" }], total: 1 }}
      />,
    )
    expect(find("[data-e2e=group-import-problem]").tagName).toBe("P")
    expect(has("[data-e2e=group-import-refused] ul")).toBe(false)
  })

  it("moves focus to the new, empty picker when the page starts over", async () => {
    await mount(
      <GroupImportScreen {...defaults} state={{ step: "refused", problems: [], total: 0 }} />,
    )
    await rerender(<GroupImportScreen {...defaults} attempt={1} />)
    // A boolean, not the two nodes: a failed check would print a diff of two DOM trees.
    expect(document.activeElement === find("input[type=file]")).toBe(true)
  })

  it("explains a file over a new group's plan with the cap and the file's count", async () => {
    await mount(
      <GroupImportScreen
        {...defaults}
        state={{
          step: "plan",
          refusal: {
            code: "PLAN_LIMIT_REACHED",
            entitlement: "maxNotes",
            limit: 10,
            canUpgrade: true,
          },
          notes: 124,
        }}
      />,
    )
    expect(find("[data-e2e=plan-refusal]").textContent).toContain(
      "A new group starts on the free plan, which holds up to 10 notes. This file has 124.",
    )
    expect(has("[data-e2e=group-import-choose-another]")).toBe(true)
  })

  it("names the limit that refused a file when it is not the note limit", async () => {
    const sentences = {
      maxMembers: [1, "up to 1 member. This file holds more."],
      maxAttachments: [2, "up to 2 files. This file holds more."],
      storageBytes: [5 * 1024 * 1024, "up to 5 MB of files. This file holds more."],
    } as const
    await mount(<GroupImportScreen {...defaults} />)
    for (const [entitlement, [limit, sentence]] of Object.entries(sentences)) {
      const refusal = {
        code: "PLAN_LIMIT_REACHED" as const,
        entitlement: entitlement as keyof typeof sentences,
        limit,
        canUpgrade: true,
      }
      await rerender(
        <GroupImportScreen {...defaults} state={{ step: "plan", refusal, notes: 0 }} />,
      )
      const text = find("[data-e2e=plan-refusal]").textContent
      expect(text).toContain(sentence)
      expect(text).not.toContain("note")
    }
  })

  it("offers to check again after a check that did not answer, except offline", async () => {
    const retried = spy<[]>()
    await mount(
      <GroupImportScreen {...defaults} state={{ step: "unchecked" }} onRetryCheck={retried.fn} />,
    )
    await click("[data-e2e=group-import-retry]")
    expect(retried.calls).toHaveLength(1)
    await rerender(
      <GroupImportScreen
        {...defaults}
        state={{ step: "unchecked" }}
        offline
        onRetryCheck={retried.fn}
      />,
    )
    expect(find<HTMLButtonElement>("[data-e2e=group-import-retry]").disabled).toBe(true)
    expect(has("[data-e2e=group-import-offline]")).toBe(true)
  })

  it("keeps Import group disabled offline, with the offline notice in place of a failed import's", async () => {
    await mount(<GroupImportScreen {...defaults} state={checked} name="F" importFailed offline />)
    expect(find<HTMLButtonElement>("[data-e2e=group-import-submit]").disabled).toBe(true)
    expect(has("[data-e2e=group-import-offline]")).toBe(true)
    expect(has("[data-e2e=group-import-failed]")).toBe(false)
  })
})

describe("group file wording", () => {
  it("says a file's parts as a list and as a sentence", () => {
    expect(fileContents(EN, parts, "unit")).toBe("124 notes, 1 tag")
    expect(fileContents(EN, parts, "unit", true)).toBe("124 notes, 1 tag, settings")
    expect(fileContents(EN, [...parts, { kind: "x", count: 2, one: "x", other: "xs" }], "list"))
      .toBe("124 notes, 1 tag, and 2 xs")
  })

  it("joins the file contents in the person's language", () => {
    const RU = createTranslator({
      language: `ru`,
      catalogs: [{ source: appEn, translation: appRu }],
    })
    expect(fileContents(RU, parts, "list", true)).toBe("124 заметки, 1 метка и настройки")
  })

  it("leaves out a kind the file has none of, unless it has nothing at all", () => {
    const empty = { kind: "x", count: 0, one: "x", other: "xs" }
    expect(fileContents(EN, [empty, ...parts], "unit", true)).toBe("124 notes, 1 tag, settings")
    expect(fileContents(EN, [empty], "unit", true)).toBe("settings")
    expect(fileContents(EN, [empty], "list")).toBe("0 xs")
    const none = parts.map((part) => ({ ...part, count: 0 }))
    expect(fileContents(EN, none, "list")).toBe("0 notes and 0 tags")
  })

  it("separates every two parts of the short list in every language", () => {
    const three = [{ ...parts[0], count: 2 }, { ...parts[1], count: 5 }]
    const languages = [
      ["en", appEn, "2 notes, 5 tags, settings"],
      ["ru", appRu, "2 заметки, 5 меток, настройки"],
      ["de", appDe, "2 Notizen, 5 Tags und Einstellungen"],
      ["es", appEs, "2 notas, 5 etiquetas y ajustes"],
      ["fr", appFr, "2 notes, 5 étiquettes, paramètres"],
      ["pt-BR", appPtBr, "2 notas, 5 etiquetas, configurações"],
      ["ar", appAr, "ملاحظتان و\u20685\u2069 وسوم والإعدادات"],
      ["ja", appJa, "メモ2件、タグ5件、設定"],
      ["zh-CN", appZhCn, "2 条笔记、5 个标签、设置"],
    ] as const
    for (const [language, translation, expected] of languages) {
      const t = createTranslator({ language, catalogs: [{ source: appEn, translation }] })
      expect(fileContents(t, three, "unit", true)).toBe(expected)
    }
  })

  it("says only the settings for a checked file with no parts", async () => {
    await mount(
      <GroupImportScreen
        state={{ step: "checked", summary: { name: "Family", parts: [], skipped: [] } }}
        name="Family"
        maxBytes={GROUP_IMPORT_MAX_BYTES}
      />,
    )
    expect(find("[data-e2e=group-import-heading]").textContent).toBe("Contains: settings.")
  })

  it("says each refusal in words", () => {
    expect(problemText(EN, { kind: "not_export" })).toBe("This isn't a group export file.")
    expect(problemText(EN, { kind: "too_large", maxBytes: GROUP_IMPORT_MAX_BYTES })).toBe(
      "The file is larger than 5 MB.",
    )
    expect(problemText(EN, { kind: "newer_version" })).toContain("newer version of the app")
  })

  it("says a wrong part of the file in the person's language, by its place and code", () => {
    const RU = createTranslator({
      language: `ru`,
      catalogs: [{ source: appEn, translation: appRu }, {
        source: errorsEn,
        translation: errorsRu,
      }],
    })
    const tooLong = {
      kind: "invalid" as const,
      where: "Note 3",
      problem: "the title is too long",
      place: { part: "notes", index: 3 },
      issue: { code: "maxLength", field: "title", values: { rule: 200 } },
    }
    expect(problemText(RU, tooLong)).toBe("Заметка 3, «title»: Не больше 200 символов.")
    expect(problemText(RU, { ...tooLong, place: { part: "tags" }, issue: { code: "notList" } }))
      .toBe("Метки: Здесь должен быть список.")
    // A server without codes, or a part this app does not know, keeps the server's words.
    expect(problemText(RU, { ...tooLong, place: undefined })).toBe("Note 3: the title is too long.")
    expect(problemText(RU, { ...tooLong, place: { part: "invoices", index: 1 } })).toBe(
      "Note 3: the title is too long.",
    )
  })
})

describe("a kind a product adds", () => {
  // What a product puts in its `errors` catalogs to name its `budgets`.
  const english = {
    "ImportKind.budgets": { one: "{count} budget", other: "{count} budgets" },
    "ImportPlace.budgets": "Budgets",
    "ImportPlace.budgetsEntry": "Budget {index}",
  }
  const russian = {
    "ImportKind.budgets": {
      one: "{count} бюджет",
      few: "{count} бюджета",
      many: "{count} бюджетов",
      other: "{count} бюджета",
    },
    "ImportPlace.budgets": "Бюджеты",
    "ImportPlace.budgetsEntry": "Бюджет {index}",
  }
  // The object `known()` reads.
  const source: Record<string, unknown> = errorsEn
  beforeAll(() => void Object.assign(source, english))
  afterAll(() => Object.keys(english).forEach((key) => delete source[key]))

  const russianText = () =>
    createTranslator({
      language: `ru`,
      catalogs: [{ source: appEn, translation: appRu }, {
        source: errorsEn,
        translation: { ...errorsRu, ...russian },
      }],
    })
  const budgets = { kind: "budgets", count: 5, one: "budget", other: "budgets" }

  it("counts it in the person's language in what a file holds and what is skipped", async () => {
    await mount(
      <I18nContext.Provider value={russianText()}>
        <GroupImportScreen
          maxBytes={GROUP_IMPORT_MAX_BYTES}
          state={{
            step: "checked",
            summary: { name: "Family", parts: [budgets], skipped: [{ ...budgets, count: 2 }] },
          }}
          name="Family"
        />
      </I18nContext.Provider>,
    )
    expect(find("[data-e2e=group-import-heading]").textContent).toBe(
      "Внутри: 5 бюджетов, настройки.",
    )
    expect(find("[data-e2e=group-import-skipped]").textContent).toContain("2 бюджета")
  })

  it("keeps the file's words for a kind the catalog lacks", () => {
    const invoices = { kind: "invoices", count: 2, one: "invoice", other: "invoices" }
    expect(fileContents(russianText(), [invoices], "list")).toBe("2 invoices")
  })

  it("names its place in a refusal in the person's language", () => {
    const wrong = (index?: number) => ({
      kind: "invalid" as const,
      where: "Budget 3",
      problem: "not a list",
      place: { part: "budgets", index },
      issue: { code: "notList" },
    })
    expect(problemText(russianText(), wrong())).toBe("Бюджеты: Здесь должен быть список.")
    expect(problemText(russianText(), wrong(3))).toBe("Бюджет 3: Здесь должен быть список.")
  })
})

describe("group file menu items", () => {
  const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001"
  const team = { id: groupId, name: "Team", role: GroupRole.OWNER }
  const draft: GroupDraft = {
    name: "Team",
    description: "",
    color: null,
    emoji: "",
    timeZone: "UTC",
  }
  const editor = (props: Partial<Parameters<typeof GroupEditorScreen>[0]> = {}) => (
    <GroupEditorScreen
      group={team}
      current
      loading={false}
      value={draft}
      onExport={() => {}}
      {...props}
    />
  )

  const json = "[data-e2e=group-export]"
  const sheets = "[data-e2e=group-export-spreadsheets]"
  const disabled = (selector: string) => find<HTMLButtonElement>(selector).disabled

  it("offers an online owner both exports, each with its own hint, and downloads the one picked", async () => {
    const exported = spy<[GroupExportFormat]>()
    await mount(editor({ onExport: exported.fn }))
    expect(disabled(json)).toBe(false)
    expect(disabled(sheets)).toBe(false)
    expect(find(json).textContent).toBe(
      "Export as JSONThe only file you can import back. Attachments are not included.",
    )
    expect(find(sheets).textContent).toBe(
      "Export as spreadsheetsA ZIP for a spreadsheet app or an accountant. Attachments are not included.",
    )
    expect(has("[data-e2e=group-export-why]")).toBe(false)
    expect(has("[data-e2e=group-export-spreadsheets-why]")).toBe(false)
    await click(json)
    await click(sheets)
    expect(exported.calls).toEqual([["json"], ["csv"]])
  })

  it("offers neither export to anyone but the owner", async () => {
    await mount(editor())
    for (const role of [GroupRole.ADMIN, GroupRole.EDITOR, GroupRole.VIEWER]) {
      await rerender(editor({ group: { ...team, role } }))
      expect(has(json)).toBe(false)
      expect(has(sheets)).toBe(false)
    }
  })

  it("disables both exports offline, each saying why", async () => {
    await mount(editor({ offline: true }))
    expect(disabled(json)).toBe(true)
    expect(disabled(sheets)).toBe(true)
    expect(find("[data-e2e=group-export-why]").textContent).toBe("You're offline")
    expect(find("[data-e2e=group-export-spreadsheets-why]").textContent).toBe("You're offline")
  })

  it("says Preparing… on the JSON export while it runs, with both disabled", async () => {
    await mount(editor({ exporting: "json" }))
    expect(find(json).textContent).toContain("Preparing…")
    expect(find(sheets).textContent).toContain("Export as spreadsheets")
    expect(disabled(json)).toBe(true)
    expect(disabled(sheets)).toBe(true)
  })

  it("says Preparing… on the spreadsheet export while it runs, with both disabled", async () => {
    await mount(editor({ exporting: "csv" }))
    expect(find(sheets).textContent).toContain("Preparing…")
    expect(find(json).textContent).toContain("Export as JSON")
    expect(disabled(json)).toBe(true)
    expect(disabled(sheets)).toBe(true)
  })

  for (const format of ["json", "csv"] as const) {
    it(`says a failed ${format} export changed nothing, and Try again repeats ${format}`, async () => {
      const exported = spy<[GroupExportFormat]>()
      await mount(editor({ exportFailed: format, onExport: exported.fn }))
      expect(find("[data-e2e=group-export-failed]").textContent).toContain(
        "We could not prepare the file. Nothing in your group changed.",
      )
      await click("[data-e2e=group-export-failed] button")
      expect(exported.calls).toEqual([[format]])
    })
  }

  it("puts Import a group… in the groups page's menu, leaving New group the one primary action", async () => {
    await mount(<GroupsScreen groups={[team]} selectedId={groupId} loading={false} error={null} />)
    const item = find("[data-e2e=group-import-open]")
    expect(item.getAttribute("href")).toBe(GROUP_PATHS.import)
    expect(item.textContent).toContain("Import a group…")
    expect(find("[data-e2e=groups-menu]")).toBeTruthy()
  })
})
