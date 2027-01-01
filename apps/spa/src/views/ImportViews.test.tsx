/**
 * ImportNewView navigation when an upload resolves: navigates to the created import while the
 * person is still on the picker for the same group, and skips navigation after unmount or a group
 * switch.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { GroupRole } from "@domain/groups"
import { groupsStore } from "../state/groups.ts"
import { importsStore } from "../state/imports.ts"
import { selectionStore } from "../state/selection.ts"
import { ImportNewView } from "./ImportViews.tsx"

const window = new Window({ url: "http://app.localhost/" })
const NAMES = [
  "document",
  "location",
  "getComputedStyle",
  "DataTransfer",
  "fetch",
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)

const GROUP_A = "019a0000-0000-7000-8000-000000000001"
const GROUP_B = "019a0000-0000-7000-8000-000000000002"
const IMPORT_ID = "019a0000-0000-7000-8000-000000000099"

const originalUpload = importsStore.upload
const originalLoadRecent = importsStore.loadRecent

beforeAll(() => {
  Object.assign(
    globalThis,
    Object.fromEntries(NAMES.map((name) => {
      if (name === "fetch") return [name, () => Promise.resolve(Response.json({ imports: [] }))]
      const value = (window as unknown as Record<string, unknown>)[name]
      return [
        name,
        typeof value === "function" && !/^[A-Z]/.test(name) ? value.bind(window) : value,
      ]
    })),
  )
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

beforeEach(() => {
  groupsStore.groups.value = [
    {
      id: GROUP_A,
      name: "Group A",
      role: GroupRole.OWNER,
      authorizationRevision: "1",
      changeSequence: "1",
      updatedAt: "2026-10-02T00:00:00.000Z",
    },
    {
      id: GROUP_B,
      name: "Group B",
      role: GroupRole.OWNER,
      authorizationRevision: "1",
      changeSequence: "1",
      updatedAt: "2026-10-02T00:00:00.000Z",
    },
  ]
  groupsStore.loading.value = false
  selectionStore.groupId.value = GROUP_A
  importsStore.loadRecent = () => Promise.resolve()
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  importsStore.upload = originalUpload
  importsStore.loadRecent = originalLoadRecent
  groupsStore.reset()
  selectionStore.reset()
  importsStore.startNew()
})

async function mountPicker() {
  const { hook, history } = memoryLocation({ path: "/imports/new?kind=notes", record: true })
  root = document.createElement("div")
  document.body.append(root)
  await act(() =>
    render(
      <Router hook={hook}>
        <ImportNewView />
      </Router>,
      root!,
    )
  )
  return history
}

async function pickFile(): Promise<void> {
  const input = root!.querySelector<HTMLInputElement>("input[type=file]")
  if (!input) throw new Error("missing file input")
  if (input.disabled) throw new Error("file input is disabled")
  const csv = new window.File(["title\nhello\n"], "notes.csv", {
    type: "text/csv",
  }) as unknown as File
  Object.defineProperty(input, "files", { value: [csv], configurable: true, writable: true })
  await act(async () => {
    input.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 10)))

describe("ImportNewView upload navigation", () => {
  it("navigates to /imports/:id when upload finishes while still on the page for the same group", async () => {
    const pending = Promise.withResolvers<string | null>()
    let uploaded = false
    importsStore.upload = () => {
      uploaded = true
      return pending.promise
    }
    const history = await mountPicker()

    await pickFile()
    expect(uploaded).toBe(true)
    pending.resolve(IMPORT_ID)
    await settle()

    expect(history.at(-1)).toBe(`/imports/${IMPORT_ID}`)
  })

  it("does not navigate when upload finishes after leaving the page", async () => {
    const pending = Promise.withResolvers<string | null>()
    let uploaded = false
    importsStore.upload = () => {
      uploaded = true
      return pending.promise
    }
    const history = await mountPicker()

    await pickFile()
    expect(uploaded).toBe(true)
    await act(() => render(null, root!))
    pending.resolve(IMPORT_ID)
    await settle()

    expect(history).toEqual(["/imports/new?kind=notes"])
  })

  it("does not navigate when upload finishes after switching groups", async () => {
    const pending = Promise.withResolvers<string | null>()
    let uploaded = false
    importsStore.upload = () => {
      uploaded = true
      return pending.promise
    }
    const history = await mountPicker()

    await pickFile()
    expect(uploaded).toBe(true)
    await act(() => {
      selectionStore.groupId.value = GROUP_B
    })
    await settle()
    pending.resolve(IMPORT_ID)
    await settle()

    expect(history).toEqual(["/imports/new?kind=notes"])
  })
})
