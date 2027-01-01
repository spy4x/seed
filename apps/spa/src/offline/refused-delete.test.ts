import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { RealtimeRequestError } from "@spy4x/realtime"
import { NOTE_MESSAGES } from "../state/notes.ts"
import { TAG_MESSAGES } from "../state/tags.ts"
import {
  device,
  editedOffline,
  groupId,
  note,
  notesPage,
  tag,
  tagEditedOffline,
  tagsPage,
} from "./offline-device-fixture.ts"

/**
 * One kind as a person uses it. `held` is a device with a saved row on screen, `queued` one whose
 * row also has an offline edit waiting.
 */
const kinds = [
  {
    kind: "note",
    failed: NOTE_MESSAGES.save,
    gone: NOTE_MESSAGES.gone,
    stale: NOTE_MESSAGES.conflict,
    async held() {
      const dev = device({ notes: [note] })
      return notePerson(dev, await notesPage(dev))
    },
    async queued() {
      const { dev, ...page } = await editedOffline()
      return notePerson(dev, page)
    },
  },
  {
    kind: "tag",
    failed: TAG_MESSAGES.save,
    gone: TAG_MESSAGES.gone,
    stale: TAG_MESSAGES.conflict,
    async held() {
      const dev = device({ tags: [tag] })
      return tagPerson(dev, await tagsPage(dev))
    },
    async queued() {
      const { dev, ...page } = await tagEditedOffline()
      return tagPerson(dev, page)
    },
  },
]

function notePerson(
  dev: ReturnType<typeof device>,
  { store, type }: Awaited<ReturnType<typeof notesPage>>,
) {
  return {
    dev,
    outbox: dev.layer.notes.outbox,
    remove: () => store.remove(store.notes.value[0]),
    refresh: () => store.refresh(),
    /** Opens the row from the list again, so the editor holds the version on screen. */
    async reopen() {
      await store.open(groupId, null)
      await store.open(groupId, note.id)
    },
    /** Types into the editor as it is and saves. */
    async save(text: string) {
      if (!store.editing.value) await store.open(groupId, note.id)
      type(text)
      return await store.save()
    },
    typed: () => store.editing.value?.body,
    error: () => store.editErrors.value.form,
    shown: () => store.notes.value.map((n) => n.body),
    held: () => dev.server.notes.map((n) => n.body),
    lose: () => dev.server.notes = [],
  }
}

function tagPerson(
  dev: ReturnType<typeof device>,
  { store, type }: Awaited<ReturnType<typeof tagsPage>>,
) {
  return {
    dev,
    outbox: dev.layer.tags.outbox,
    remove: () => store.remove(tag.id),
    refresh: () => store.refresh(),
    reopen() {
      store.closeForm()
      store.startEdit(tag.id)
      return Promise.resolve()
    },
    async save(text: string) {
      if (!store.form.value) store.startEdit(tag.id)
      type(text)
      return (await store.save()) !== null
    },
    typed: () => store.form.value?.name,
    error: () => store.formErrors.value.form,
    shown: () => store.tags.value.map((t) => t.name),
    held: () => dev.server.tags.map((t) => t.name),
    lose: () => dev.server.tags = [],
  }
}

/** A delete the server refuses as soon as it is pressed: an edit of the row was waiting. */
async function refusedAtOnce(of: typeof kinds[number]) {
  const person = await of.queued()
  person.dev.others()
  person.dev.net.up = true
  expect(await person.remove()).toBe(false)
  expect(person.outbox.entries()).toMatchObject([{ kind: "delete", status: "conflict" }])
  return person
}

/** A delete made offline, which the server refuses on reconnect. */
async function refusedOnReconnect(of: typeof kinds[number]) {
  const person = await of.held()
  person.dev.net.up = false
  expect(await person.remove()).toBe(true)
  person.dev.others()
  await person.dev.reconnect()
  await person.refresh()
  expect(person.outbox.entries()).toMatchObject([{ kind: "delete", status: "conflict" }])
  return person
}

const refusals = [["at once", refusedAtOnce], ["on reconnect", refusedOnReconnect]] as const

describe("writing a row again after its delete was refused (spy4x/seed#3821)", () => {
  for (const of of kinds) {
    for (const [when, refused] of refusals) {
      it(`saves an edit of a ${of.kind} whose delete was refused ${when}`, async () => {
        const person = await refused(of)
        await person.reopen()

        expect(await person.save("Typed after")).toBe(true)
        expect(person.held()).toEqual(["Typed after"])
        expect(person.shown()).toEqual(["Typed after"])
        expect(person.outbox.entries()).toEqual([])
      })

      it(`deletes a ${of.kind} on the server when its delete was refused ${when}`, async () => {
        const person = await refused(of)

        expect(await person.remove()).toBe(true)
        expect(person.held()).toEqual([])
        expect(person.shown()).toEqual([])
        expect(person.outbox.entries()).toEqual([])
      })
    }

    it(`refuses a stale edit of a ${of.kind} after a refused delete`, async () => {
      const person = await refusedAtOnce(of)

      expect(await person.save("Typed after")).toBe(false)
      expect(person.error()).toBe(of.stale)
      expect(person.held()).not.toContain("Typed after")
      // A refused tag save shows the latest tag instead, as any tag conflict does.
      if (of.kind === "note") expect(person.typed()).toBe("Typed after")
    })

    it(`keeps a stale offline edit of a ${of.kind} as a conflict after a refused delete`, async () => {
      const person = await refusedAtOnce(of)
      person.dev.net.up = false
      await person.save("Typed after")
      await person.dev.reconnect()

      expect(person.outbox.entries()).toMatchObject([
        { kind: "update", status: "conflict", payload: {} },
      ])
      expect(JSON.stringify(person.outbox.entries()[0].payload)).toContain("Typed after")
      expect(person.held()).not.toContain("Typed after")
    })

    it(`queues an offline edit of a ${of.kind} after a refused delete`, async () => {
      const person = await refusedOnReconnect(of)
      person.dev.net.up = false
      await person.reopen()

      expect(await person.save("Typed after")).toBe(true)
      expect(person.outbox.entries()).toMatchObject([{ kind: "update", status: "pending" }])
      await person.dev.reconnect()

      expect(person.held()).toEqual(["Typed after"])
      expect(person.outbox.entries()).toEqual([])
    })

    // https://github.com/spy4x/seed/issues/3823
    for (const other of [true, false]) {
      const when = other ? "another tab's delete was refused" : "saving flushes a refused delete"
      it(`reports an unsaved ${of.kind} edit when ${when}`, async () => {
        const person = await of.held()
        await person.reopen()
        const { dev } = person
        const tab = other ? dev.tab() : dev.layer
        dev.net.up = false
        if (of.kind === "note") {
          await tab.notes.outbox.submit({
            kind: "delete",
            entityId: note.id,
            version: note.version,
            payload: note,
          })
        } else {
          await tab.tags.outbox.submit({
            kind: "delete",
            entityId: tag.id,
            version: tag.version,
            payload: tag,
          })
        }
        dev.others()
        dev.net.up = true
        if (other) {
          await (of.kind === "note" ? tab.notes : tab.tags).outbox.flush()
          expect(person.outbox.entries()).toEqual([])
        }

        expect(await person.save("Typed after")).toBe(false)
        expect(person.error()).toBe(of.failed)
        expect(person.typed()).toBe("Typed after")
        expect(person.outbox.entries()).toMatchObject([{ kind: "delete", status: "conflict" }])
      })
    }

    for (const offline of [true, false]) {
      const result = offline ? "queues an offline" : "reports a failed"
      it(`${result} edit of a ${of.kind} whose delete found it gone`, async () => {
        const person = await of.queued()
        person.dev.others()
        person.dev.net.up = true
        const { query } = person.dev.calls
        person.dev.calls.query = () => Promise.resolve({})
        expect(await person.remove()).toBe(false)
        expect(person.outbox.entries()).toMatchObject([{ conflict: { reason: "gone" } }])
        person.dev.calls.query = query
        person.lose()

        if (offline) {
          person.dev.net.up = false
          expect(await person.save("Typed after")).toBe(true)
          expect(person.error()).toBeNull()
          expect(person.typed()).toBe("Typed after")
          expect(person.outbox.entries()).toMatchObject([{ kind: "update", status: "pending" }])
          await person.dev.reconnect()
          expect(person.outbox.entries()).toMatchObject([
            { kind: "update", status: "conflict", conflict: { reason: "gone" } },
          ])
          expect(JSON.stringify(person.outbox.entries()[0].payload)).toContain("Typed after")
          return
        }
        expect(await person.save("Typed after")).toBe(false)
        expect(person.error()).toBe(of.gone)
      })
    }

    it(`reports a failed edit of a ${of.kind} whose delete was rejected`, async () => {
      const person = await of.queued()
      person.dev.net.up = true
      person.dev.calls.command = () =>
        Promise.reject(new RealtimeRequestError("forbidden", "Denied"))
      expect(await person.remove()).toBe(false)
      expect(person.outbox.entries()).toMatchObject([{ conflict: { reason: "rejected" } }])

      expect(await person.save("Typed after")).toBe(false)
      expect(person.error()).not.toBeNull()
    })
  }
})
