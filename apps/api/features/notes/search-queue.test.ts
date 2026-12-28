import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { UserMFAStatus } from "@domain/identity"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { type NoteSearchHit, NoteSearchQuery } from "@domain/notes"
import { MemoryNoteRepository } from "../../_testing/memory-notes.ts"
import { createNoteSearchHandler } from "./handlers.ts"

/** The handler over searches that end only when the test says so, and what has started. */
function stack() {
  const started: string[] = []
  const running = new Map<string, PromiseWithResolvers<NoteSearchHit[]>>()
  const notes = new MemoryNoteRepository()
  notes.searchForMember = (_userId, text) => {
    started.push(text)
    const search = Promise.withResolvers<NoteSearchHit[]>()
    running.set(text, search)
    return search.promise
  }
  const handle = createNoteSearchHandler({ notes, searchAllowed: () => Promise.resolve(true) })
  return {
    started,
    end: (text: string) => running.get(text)!.resolve([]),
    fail: (text: string) => running.get(text)!.reject(new Error("The note search failed")),
    search: (userId: number, q: string) =>
      handle(
        new NoteSearchQuery({
          actor: {
            userId,
            userMfa: UserMFAStatus.NOT_CONFIGURED,
            sessionSecondFactor: SecondFactorStatus.NotRequired,
          },
          q,
        }),
      ),
  }
}

/** Lets every step that is ready run. */
const settle = () => new Promise((resolve) => setTimeout(resolve))

describe("one person's note searches", () => {
  it("run one after another, and each is answered", async () => {
    const { started, end, search } = stack()
    const answers = [search(1, "p"), search(1, "pl"), search(1, "pla")]
    await settle()
    expect(started).toEqual(["p"])

    end("p")
    await settle()
    expect(started).toEqual(["p", "pl"])

    end("pl")
    await settle()
    end("pla")
    expect(await Promise.all(answers)).toEqual([{ notes: [] }, { notes: [] }, { notes: [] }])
  })

  it("go on after one that failed", async () => {
    const { started, end, fail, search } = stack()
    const failed = search(1, "p")
    const next = search(1, "pl")
    await settle()

    fail("p")

    await expect(failed).rejects.toThrow("The note search failed")
    await settle()
    expect(started).toEqual(["p", "pl"])
    end("pl")
    expect(await next).toEqual({ notes: [] })
  })

  it("never wait for another person's", async () => {
    const { started, end, search } = stack()
    const answers = [search(1, "one"), search(2, "two")]
    await settle()

    expect(started).toEqual(["one", "two"])
    end("one")
    end("two")
    await Promise.all(answers)
  })
})
