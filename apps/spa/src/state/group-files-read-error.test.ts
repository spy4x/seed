import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createGroupImportStore, type GroupFilePorts } from "./group-files.ts"

const summary = {
  name: "Family",
  parts: [
    { kind: "notes", count: 2, one: "note", other: "notes" },
    { kind: "tags", count: 1, one: "tag", other: "tags" },
  ],
}
const FILE_TEXT = `{"format":"seed.group-export","version":1,"aggregates":{"notes":[{},{},{}]}}`

function checkPorts(): GroupFilePorts {
  return {
    fetch: (url) => {
      if (url === "/api/groups/import/check") return Promise.resolve(Response.json(summary))
      return Promise.resolve(Response.json({ error: { message: "No route" } }, { status: 404 }))
    },
    save: () => Promise.resolve(),
  }
}

function file(text = FILE_TEXT): File {
  return new File([text], "family.json", { type: "application/json" })
}

describe("group import store unreadable files", () => {
  it("clears a checked summary to unchecked when the next file cannot be read, and importNow returns null", async () => {
    const store = createGroupImportStore(checkPorts())
    await store.choose(file())
    expect(store.state.value).toEqual({ step: "checked", summary })

    const unreadable = file()
    unreadable.text = () => Promise.reject(new DOMException("Unreadable", "NotReadableError"))
    await store.choose(unreadable)

    expect(store.state.value).toEqual({ step: "unchecked" })
    expect(await store.importNow()).toBeNull()
  })

  it("ignores a late read rejection after choosing another file or resetting", async () => {
    const store = createGroupImportStore(checkPorts())
    const pending = Promise.withResolvers<string>()
    const slow = file()
    slow.text = () => pending.promise

    const first = store.choose(slow)
    store.reset()
    pending.reject(new DOMException("Unreadable", "NotReadableError"))
    await first

    expect(store.state.value).toEqual({ step: "choose" })
  })

  it("re-reads and checks an unreadable file on retry once it becomes readable", async () => {
    const store = createGroupImportStore(checkPorts())
    let readable = false
    const flaky = file()
    flaky.text = () =>
      readable
        ? Promise.resolve(FILE_TEXT)
        : Promise.reject(new DOMException("Unreadable", "NotReadableError"))

    await store.choose(flaky)
    expect(store.state.value).toEqual({ step: "unchecked" })

    readable = true
    await store.retry()

    expect(store.state.value).toEqual({ step: "checked", summary })
  })
})
