/**
 * What the sync strip shows a person: a tag write the server refused, with both sides and a way to
 * choose, and the notice that a tag was taken off their notes. Drawn in a browser DOM (happy-dom)
 * over a layer that holds the queue in memory.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { type ComponentChildren, render } from "preact"
import { useEffect } from "preact/hooks"
import { act } from "preact/test-utils"
import type { CallPort } from "@spy4x/realtime/calls"
import { createTranslator, type Translator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import system from "@spy4x/preact-system/i18n/en"
import systemDe from "@spy4x/preact-system/i18n/de"
import app from "@i18n/app/en.ts"
import appAr from "@i18n/app/ar.ts"
import appDe from "@i18n/app/de.ts"
import appRu from "@i18n/app/ru.ts"
import { conflictsToReview, OfflineStatus } from "./OfflineStatus.tsx"
import { startOffline, stopOffline } from "./index.ts"
import { createMemoryStorage } from "./memory-storage.ts"

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }

beforeAll(() => {
  Object.assign(globalThis, { document: window.document })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

/** The person's groups, as the groups store holds them: g-1 is the group of the page. */
const GROUPS = [
  { id: "g-1", name: "Here" },
  { id: "g-2", name: "Beta" },
  { id: "g-3", name: "Alpha" },
]

/** The groups whose "Review changes" the person pressed, in order. */
let reviewed: string[] = []

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root = null
  reviewed = []
  conflictsToReview.value = null
  await stopOffline()
})

/** Lets the layer read its queues. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn++) await new Promise((resolve) => setTimeout(resolve, 0))
}

/** The `app` catalog in Russian, as the SPA reads it for a person who chose Russian. */
const RU = createTranslator({ language: `ru`, catalogs: [{ source: app, translation: appRu }] })

/**
 * A layer that may not send, on a device that holds `storage`, drawn as the strip, in English or
 * in `translator`'s language.
 */
async function mountStrip(
  storage: ReturnType<typeof createMemoryStorage>,
  translator?: Translator<string>,
  Frame: (props: { children: ComponentChildren }) => ComponentChildren = ({ children }) => children,
  groupId = "g-1",
) {
  const layer = startOffline(
    7,
    { calls: {} as unknown as CallPort, canSend: () => false },
    storage,
  )
  await settle()
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.append(root as never)
  const strip = (
    <Frame>
      <OfflineStatus
        groupId={groupId}
        groups={GROUPS}
        onResolved={() => {}}
        onReview={(groupId) => reviewed.push(groupId)}
      />
    </Frame>
  )
  await act(() =>
    render(
      translator ? <I18nContext.Provider value={translator}>{strip}</I18nContext.Provider> : strip,
      root!,
    )
  )
  return layer
}

const text = () => root!.textContent ?? ""

/**
 * A frame that, like the app's route announcer, moves focus to its page heading in an effect that
 * runs after the strip's own.
 */
function PageThatTakesFocus({ children }: { children: ComponentChildren }) {
  useEffect(() => {
    ;(window.document.getElementById("page-heading") as unknown as HTMLElement | null)?.focus()
  }, [])
  return (
    <main>
      <h1 id="page-heading" tabIndex={-1}>Notes</h1>
      {children}
    </main>
  )
}

/** The server's side of a tag the person changed offline. */
const SERVER_TAG = {
  id: "t-1",
  groupId: "g-1",
  name: "Theirs",
  color: "#1d4ed8",
  version: 2,
  changeSequence: "2",
  createdByUserId: 7,
  updatedByUserId: 8,
  createdAt: "2026-10-02T00:00:00.000Z",
  updatedAt: "2026-10-02T00:00:00.000Z",
}

/** A queued rename of the tag Mine that the server did not take. */
const TAG_CONFLICT = {
  key: "tag-key",
  entityId: "t-1",
  kind: "update" as const,
  baseVersion: 1,
  payload: { groupId: "g-1", name: "Mine", color: "#b91c1c" },
  attempted: true,
  status: "conflict" as const,
  queuedAt: "2026-10-01T08:00:00.000Z",
}

describe("OfflineStatus", () => {
  it("lets each conflict version set its own text direction", async () => {
    const storage = createMemoryStorage()
    await storage.of(7).tagsQueue.putEntry({
      ...TAG_CONFLICT,
      conflict: {
        reason: "version",
        message: `TagSync.version`,
        server: { ...SERVER_TAG, name: "أزرق" },
      },
    })

    await mountStrip(storage)

    expect([
      root!.querySelector("p[data-e2e=conflict-mine]")?.getAttribute("dir"),
      root!.querySelector("p[data-e2e=conflict-theirs]")?.getAttribute("dir"),
    ]).toEqual(["auto", "auto"])
  })

  it("shows a tag the server refused with both sides, so the person can choose", async () => {
    const storage = createMemoryStorage()
    await storage.of(7).tagsQueue.putEntry({
      key: "tag-key",
      entityId: "t-1",
      kind: "update",
      baseVersion: 1,
      payload: { groupId: "g-1", name: "Mine", color: "#b91c1c" },
      attempted: true,
      status: "conflict",
      queuedAt: "2026-10-01T08:00:00.000Z",
      conflict: {
        reason: "version",
        message: "Someone changed this tag.",
        server: {
          id: "t-1",
          groupId: "g-1",
          name: "Theirs",
          color: "#1d4ed8",
          version: 2,
          changeSequence: "2",
          createdByUserId: 7,
          updatedByUserId: 8,
          createdAt: "2026-10-02T00:00:00.000Z",
          updatedAt: "2026-10-02T00:00:00.000Z",
        },
      },
    })

    await mountStrip(storage)

    expect(root!.querySelector("[data-e2e=tag-sync-conflict]")).not.toBeNull()
    expect(root!.querySelector("[data-e2e=conflict-mine]")?.textContent).toBe("Mine (Red)")
    expect(root!.querySelector("[data-e2e=conflict-theirs]")?.textContent).toBe("Theirs (Blue)")
    expect(text()).toContain("Tag \u2068Mine\u2069")
  })

  it("puts focus on the conflict chooser's heading when Review changes sent the person here", async () => {
    const storage = createMemoryStorage()
    await storage.of(7).tagsQueue.putEntry(TAG_CONFLICT)
    conflictsToReview.value = "g-1"

    await mountStrip(storage, undefined, PageThatTakesFocus)
    await settle()

    const focused = window.document.activeElement
    expect(focused?.tagName).toBe("H2")
    expect(focused?.textContent).toBe(root!.querySelector("[aria-labelledby] h2")?.textContent)
    expect(root!.contains(focused as never)).toBe(true)
    // Asked once: a later chooser takes no focus on its own.
    expect(conflictsToReview.value).toBeNull()
  })

  it("leaves focus where it was when Review changes named another group", async () => {
    const storage = createMemoryStorage()
    await storage.of(7).tagsQueue.putEntry(TAG_CONFLICT)
    conflictsToReview.value = "g-2"
    const before = window.document.createElement("button")
    before.id = "outside"
    window.document.body.append(before)
    before.focus()

    try {
      await mountStrip(storage)
      await settle()

      // By id: a failing diff of two happy-dom elements never finishes printing.
      expect(window.document.activeElement?.id).toBe("outside")
      expect(conflictsToReview.value).toBe("g-2")
    } finally {
      before.remove()
    }
  })

  it("tells the person a tag was taken off their notes, until they dismiss it", async () => {
    const layer = await mountStrip(createMemoryStorage())
    await act(() => {
      layer.notices.value = [{
        id: "n-1",
        message: { key: `OfflineStatus.tagTakenOff`, values: { count: 2 } },
      }]
    })
    expect(root!.querySelector("[data-e2e=sync-notice]")?.textContent).toContain(
      "A tag you created offline could not be saved, so we removed it from 2 notes.",
    )

    await act(() => {
      ;(root!.querySelector("[data-e2e=sync-notice-dismiss]") as HTMLElement).click()
    })
    expect(root!.querySelector("[data-e2e=sync-notice]")).toBeNull()
  })

  it("keeps the other two notice elements when the middle of three notices is dismissed", async () => {
    const layer = await mountStrip(createMemoryStorage())
    await act(() => {
      layer.notices.value = [
        { id: "n-1", message: { key: `OfflineStatus.tagTakenOff`, values: { count: 1 } } },
        { id: "n-2", message: { key: `OfflineStatus.tagTakenOff`, values: { count: 2 } } },
        { id: "n-3", message: { key: `OfflineStatus.tagTakenOff`, values: { count: 3 } } },
      ]
    })
    const before = [...root!.querySelectorAll("[data-e2e=sync-notice]")]
    expect(before).toHaveLength(3)

    await act(() => {
      ;(before[1].querySelector("[data-e2e=sync-notice-dismiss]") as HTMLElement).click()
    })
    const after = [...root!.querySelectorAll("[data-e2e=sync-notice]")]
    expect(after).toHaveLength(2)
    expect(after[0] === before[0]).toBe(true)
    expect(after[1] === before[2]).toBe(true)
    expect(after[0].textContent).toContain("1 note")
    expect(after[1].textContent).toContain("3 notes")
  })
  it("shows a conflict and its stored message in the person's language", async () => {
    const storage = createMemoryStorage()
    await storage.of(7).tagsQueue.putEntry({
      ...TAG_CONFLICT,
      conflict: { reason: "version", message: `TagSync.version`, server: SERVER_TAG },
    })

    await mountStrip(storage, RU)

    expect(root!.querySelector("[data-e2e=conflict-message]")?.textContent).toBe(
      "Пока вы были не в сети, кто-то изменил эту метку.",
    )
    expect(text()).toContain("Ваша версия")
    expect(text()).toContain("Версия на сервере")
    expect(text()).toContain("Метка \u2068Mine\u2069")
    expect(text()).not.toContain("Your version")
  })

  it("shows the server's own words for a refused tag as they came", async () => {
    const storage = createMemoryStorage()
    await storage.of(7).tagsQueue.putEntry({
      ...TAG_CONFLICT,
      conflict: { reason: "rejected", message: "Your role no longer allows tags.", server: null },
    })

    await mountStrip(storage, RU)

    expect(root!.querySelector("[data-e2e=conflict-message]")?.textContent).toBe(
      "Your role no longer allows tags.",
    )
  })

  /** A queued edit of the note Plan that the server did not take, for `conflict`. */
  function noteConflict(conflict: { reason: "version" | "gone" | "rejected"; message: string }) {
    return {
      key: "note-key",
      entityId: "n-1",
      kind: "update" as const,
      baseVersion: 1,
      payload: { groupId: "g-1", title: "Plan", body: "" },
      attempted: true,
      status: "conflict" as const,
      queuedAt: "2026-10-01T08:00:00.000Z",
      conflict: { ...conflict, server: null },
    }
  }

  it(`explains how to resend a refused creation in the current language`, async () => {
    const storage = createMemoryStorage()
    await storage.of(7).queue.putEntry({
      ...noteConflict({ reason: `rejected`, message: `NoteSync.limit` }),
      kind: `create`,
      baseVersion: 0,
    })
    await mountStrip(
      storage,
      createTranslator({
        language: `de`,
        catalogs: [{ source: app, translation: appDe }],
      }),
    )
    const message = root!.querySelector(`[data-e2e=conflict-message]`)?.textContent
    expect(message).toContain(`Lösche eine andere Notiz in dieser Gruppe`)
    expect(message).toContain(`speichere sie erneut`)
    expect(root!.querySelector(`[data-e2e=conflict-copy]`)).not.toBeNull()
    expect(choices()).toHaveLength(1)
  })

  it(`keeps a rejected edit's message literal even if it matches the creation limit key`, async () => {
    const storage = createMemoryStorage()
    await storage.of(7).queue.putEntry(
      noteConflict({ reason: `rejected`, message: `NoteSync.limit` }),
    )
    await mountStrip(storage)
    expect(root!.querySelector(`[data-e2e=conflict-message]`)?.textContent).toBe(`NoteSync.limit`)
  })

  it("says in muted text that the server's version is unknown, not that the note is gone, for a refused edit", async () => {
    const storage = createMemoryStorage()
    await storage.of(7).queue.putEntry(
      noteConflict({ reason: "rejected", message: "Your role no longer allows edits." }),
    )

    await mountStrip(storage)

    const theirs = root!.querySelector("[data-e2e=conflict-theirs]")
    expect(theirs?.textContent).toBe("Not available right now.")
    expect(theirs?.classList.contains("text-muted")).toBe(true)
  })

  it("says the note is no longer in this group when the server deleted it", async () => {
    const storage = createMemoryStorage()
    await storage.of(7).queue.putEntry(
      noteConflict({ reason: "gone", message: "NoteSync.gone" }),
    )

    await mountStrip(storage)

    const theirs = root!.querySelector("[data-e2e=conflict-theirs]")
    expect(theirs?.textContent).toBe("The note is no longer in this group.")
    expect(theirs?.classList.contains("text-muted")).toBe(false)
  })

  /** The labels of the chooser's buttons for the one conflict shown, "mine" first. */
  const choices = () =>
    [...root!.querySelectorAll("[data-conflict-choice]")].map((button) => button.textContent)

  it("offers Discard mine and a muted not-available line for a version conflict without a server copy", async () => {
    const storage = createMemoryStorage()
    // As an entry saved by an older version can hold it: the reason, and no server copy.
    await storage.of(7).tagsQueue.putEntry({
      ...TAG_CONFLICT,
      conflict: { reason: "version", message: `TagSync.version`, server: null },
    })

    await mountStrip(storage)

    expect(choices()).toEqual(["Discard mine"])
    const theirs = root!.querySelector("[data-e2e=conflict-theirs]")
    expect(theirs?.textContent).toBe("Not available right now.")
    expect(theirs?.classList.contains("text-muted")).toBe(true)
  })

  it("offers Keep mine and Use the server's, and shows the server copy unmuted, when there is one", async () => {
    const storage = createMemoryStorage()
    await storage.of(7).tagsQueue.putEntry({
      ...TAG_CONFLICT,
      conflict: { reason: "version", message: `TagSync.version`, server: SERVER_TAG },
    })

    await mountStrip(storage)

    expect(choices()).toEqual(["Keep mine", "Use the server's"])
    const theirs = root!.querySelector("[data-e2e=conflict-theirs]")
    expect(theirs?.textContent).toBe("Theirs (Blue)")
    expect(theirs?.classList.contains("text-muted")).toBe(false)
  })

  it("shows both choices in the page's language", async () => {
    const DE = createTranslator({
      language: `de`,
      catalogs: [
        { source: system, translation: systemDe },
        { source: app, translation: appDe },
      ],
    })
    const storage = createMemoryStorage()
    await storage.of(7).tagsQueue.putEntry({
      ...TAG_CONFLICT,
      conflict: { reason: "version", message: `TagSync.version`, server: SERVER_TAG },
    })

    await mountStrip(storage, DE)

    expect(choices()).toEqual(["Meine behalten", "Server-Version nehmen"])
  })

  it("draws Copy my text with the look and size of the chooser's button, 44 px tall on a phone", async () => {
    const storage = createMemoryStorage()
    await storage.of(7).tagsQueue.putEntry({
      ...TAG_CONFLICT,
      conflict: { reason: "version", message: `TagSync.version`, server: SERVER_TAG },
    })

    await mountStrip(storage)

    const copy = root!.querySelector("[data-e2e=conflict-copy]")!
    const chooser = root!.querySelector("[data-conflict-choice=theirs]")!
    expect(copy.textContent).toBe("Copy my text")
    expect([...chooser.classList].filter((name) => !copy.classList.contains(name))).toEqual([])
    expect(copy.classList.contains("max-sm:min-h-11")).toBe(true)
  })

  /** Queues `count` refused tag renames in `groupId`, each its own tag. */
  async function tagConflicts(
    storage: ReturnType<typeof createMemoryStorage>,
    groupId: string,
    count = 1,
  ) {
    for (let index = 0; index < count; index++) {
      await storage.of(7).tagsQueue.putEntry({
        ...TAG_CONFLICT,
        key: `tag-${groupId}-${index}`,
        entityId: `t-${groupId}-${index}`,
        payload: { ...TAG_CONFLICT.payload, groupId },
        conflict: { reason: "version", message: `TagSync.version`, server: SERVER_TAG },
      })
    }
  }

  const otherLines = () =>
    [...root!.querySelectorAll("[data-e2e=sync-other-group]")].map((line) => line.textContent)

  it("renders nothing while online with nothing queued in any group", async () => {
    await mountStrip(createMemoryStorage())

    expect(root!.querySelector("[data-e2e=offline-status]")).toBeNull()
  })

  it("names a conflict that is only in another group, with Review changes and no chooser", async () => {
    const storage = createMemoryStorage()
    await tagConflicts(storage, "g-2")

    await mountStrip(storage)

    expect(otherLines()).toEqual(["1 change in ⁨Beta⁩ needs your choice.Review changes"])
    expect(root!.querySelector("[aria-labelledby]")).toBeNull()
    const button = root!.querySelector("[data-e2e=sync-other-group] button")!
    expect(button.getAttribute("aria-label")).toBe("Review changes in ⁨Beta⁩")
    expect(button.getAttribute("type")).toBe("button")
  })

  it("counts a note and a tag conflict of one other group on one line", async () => {
    const storage = createMemoryStorage()
    await tagConflicts(storage, "g-2")
    await storage.of(7).queue.putEntry({
      ...noteConflict({ reason: "version", message: "NoteSync.version" }),
      payload: { groupId: "g-2", title: "Plan", body: "" },
    })

    await mountStrip(storage)

    expect(otherLines()).toEqual([
      "2 changes in ⁨Beta⁩ need your choice.Review changes",
    ])
  })

  it("lists the other groups by name, each on its own line, in one status region", async () => {
    const storage = createMemoryStorage()
    await tagConflicts(storage, "g-2")
    await tagConflicts(storage, "g-3")

    await mountStrip(storage)

    expect(otherLines().map((line) => line?.split(" needs")[0])).toEqual([
      "1 change in ⁨Alpha⁩",
      "1 change in ⁨Beta⁩",
    ])
    const regions = root!.querySelectorAll("[data-e2e=sync-other-groups]")
    expect(regions).toHaveLength(1)
    expect(regions[0].getAttribute("role")).toBe("status")
    expect(root!.querySelectorAll("[data-e2e=sync-other-group][role]")).toHaveLength(0)
  })

  it("puts the other group's line before this group's chooser, and gives this group none", async () => {
    const storage = createMemoryStorage()
    await tagConflicts(storage, "g-1")
    await tagConflicts(storage, "g-2")

    await mountStrip(storage)

    expect(otherLines().map((line) => line?.split(" needs")[0])).toEqual([
      "1 change in ⁨Beta⁩",
    ])
    const order = [...root!.querySelectorAll("[data-e2e=sync-other-groups], [aria-labelledby]")]
      .map((element) => element.getAttribute("data-e2e") ?? "chooser")
    expect(order).toEqual(["sync-other-groups", "chooser"])
  })

  it("renders nothing for a conflict in a group the person's groups do not hold", async () => {
    const storage = createMemoryStorage()
    await tagConflicts(storage, "g-gone")

    await mountStrip(storage)

    expect(root!.querySelector("[data-e2e=offline-status]")).toBeNull()
  })

  it("names no other group for a write there that is only waiting to be sent", async () => {
    const storage = createMemoryStorage()
    // One unsent write here and one in Beta: the strip shows for this group's write only.
    for (const groupId of ["g-1", "g-2"]) {
      await storage.of(7).tagsQueue.putEntry({
        ...TAG_CONFLICT,
        key: `pending-${groupId}`,
        entityId: `t-${groupId}`,
        payload: { ...TAG_CONFLICT.payload, groupId },
        attempted: false,
        status: "pending",
      })
    }

    await mountStrip(storage)

    // The region stays while the strip shows, empty, so a conflict that arrives is announced.
    const region = root!.querySelector("[data-e2e=sync-other-groups]")
    expect(region?.getAttribute("role")).toBe("status")
    expect(region?.childElementCount).toBe(0)
  })

  it("asks to review the group of the line whose Review changes the person pressed", async () => {
    const storage = createMemoryStorage()
    await tagConflicts(storage, "g-2")
    await tagConflicts(storage, "g-3")

    await mountStrip(storage)
    await act(() => {
      ;(root!.querySelector(`[aria-label="Review changes in ⁨Beta⁩"]`) as HTMLElement)
        .click()
    })

    expect(reviewed).toEqual(["g-2"])
  })

  it("drops the line once the last conflict of the other group is resolved", async () => {
    const storage = createMemoryStorage()
    await tagConflicts(storage, "g-2")
    const layer = await mountStrip(storage)
    expect(otherLines()).toHaveLength(1)

    const entry = layer.tagEntries.value.find((candidate) => candidate.payload.groupId === "g-2")
    await act(() => layer.tags.outbox.useTheirs(entry!))
    await settle()

    expect(root!.querySelector("[data-e2e=offline-status]")).toBeNull()
  })

  it("reads in Arabic with the group name isolated and the plural form of each count", async () => {
    const AR = createTranslator({ language: `ar`, catalogs: [{ source: app, translation: appAr }] })
    const lines: string[] = []
    for (const count of [1, 2, 3, 11]) {
      const storage = createMemoryStorage()
      await tagConflicts(storage, "g-2", count)
      await mountStrip(storage, AR)
      lines.push(root!.querySelector("[data-e2e=sync-other-group] p")!.textContent!)
      await act(() => render(null, root!))
      await stopOffline()
    }

    expect(lines).toEqual([
      "تغيير واحد في ⁨Beta⁩ يحتاج إلى اختيارك.",
      "تغييران في ⁨Beta⁩ يحتاجان إلى اختيارك.",
      // The translator isolates a number in Arabic text too.
      "⁨3⁩ تغييرات في ⁨Beta⁩ تحتاج إلى اختيارك.",
      "⁨11⁩ تغييرًا في ⁨Beta⁩ يحتاج إلى اختيارك.",
    ])
  })

  it("says in the person's language that a tag was taken off notes, and dismisses it", async () => {
    const layer = await mountStrip(createMemoryStorage(), RU)

    await act(() => {
      layer.notices.value = [{
        id: "n-ru",
        message: { key: `OfflineStatus.tagTakenOff`, values: { count: 2 } },
      }]
    })
    expect(root!.querySelector("[data-e2e=sync-notice]")?.textContent).toContain(
      "сняли её с 2 заметок",
    )
    expect(root!.querySelector("[data-e2e=sync-notice-dismiss]")?.textContent).toBe("Скрыть")
  })
})

/** Queues a tag the server refused in `groupId`, and one note per id in `noteIds` that names it. */
async function holdNotes(
  storage: ReturnType<typeof createMemoryStorage>,
  groupId: string,
  noteIds: string[],
) {
  const tagId = `t-${groupId}`
  const device = storage.of(7)
  await device.tagsQueue.putEntry({
    ...TAG_CONFLICT,
    key: `tag-${groupId}`,
    entityId: tagId,
    kind: "create",
    payload: { groupId, name: "Mine", color: "#b91c1c" },
    attempted: true,
    conflict: { reason: "rejected", message: "Name taken." },
  } as never)
  for (const noteId of noteIds) {
    await device.queue.putEntry({
      key: `note-${noteId}`,
      entityId: noteId,
      kind: "create",
      baseVersion: 0,
      payload: { groupId, title: "Plan", body: "", tagIds: [tagId] },
      attempted: false,
      status: "pending",
      queuedAt: "2026-10-01T08:00:00.000Z",
    } as never)
  }
}

describe("OfflineStatus held notes", () => {
  it("shows nothing about a note held in another group", async () => {
    const storage = createMemoryStorage()
    await holdNotes(storage, "g-2", ["n-1"])

    await mountStrip(storage)

    expect(root!.querySelector("[data-e2e=sync-waiting]") === null).toBe(true)
  })

  it("counts a note held in the group the person is viewing", async () => {
    const storage = createMemoryStorage()
    await holdNotes(storage, "g-2", ["n-1"])

    await mountStrip(storage, undefined, undefined, "g-2")

    expect(root!.querySelector("[data-e2e=sync-waiting]")?.textContent).toContain(
      "A note is waiting",
    )
  })

  it("counts only this group's held notes when two groups hold some", async () => {
    const storage = createMemoryStorage()
    await holdNotes(storage, "g-1", ["n-1"])
    await holdNotes(storage, "g-2", ["n-2", "n-3"])

    await mountStrip(storage)

    expect(root!.querySelector("[data-e2e=sync-waiting]")?.textContent).toContain(
      "A note is waiting",
    )
  })
})
