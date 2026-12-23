import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { IDBFactory } from "fake-indexeddb"
import { benchmarkLocalData } from "../modules.ts"

describe("the benchmark's dropCopy", () => {
  const globals = globalThis as { indexedDB?: unknown }
  const realIndexedDB = globals.indexedDB
  const realLocks = Object.getOwnPropertyDescriptor(navigator, `locks`)
  let requested: string[]

  beforeEach(() => {
    globals.indexedDB = new IDBFactory()
    requested = []
    Object.defineProperty(navigator, `locks`, {
      configurable: true,
      value: {
        request: (name: string, work: () => Promise<unknown>) => {
          requested.push(name)
          return work()
        },
      },
    })
  })

  afterEach(() => {
    globals.indexedDB = realIndexedDB
    if (realLocks) Object.defineProperty(navigator, `locks`, realLocks)
    else Reflect.deleteProperty(navigator, `locks`)
  })

  it("drops the copy inside the lock the changes pulls take", async () => {
    await benchmarkLocalData!.dropCopy(7, `group-1`)
    expect(requested).toEqual([`offline-changes:7`])
  })
})
