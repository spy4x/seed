/**
 * An open overview when the selected group changes under it, in a browser DOM (happy-dom), with the
 * notes off: `/overview/:groupId` is then where every visit lands. A fake `fetch` refuses every
 * read, so the page never reaches a server.
 */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Route, Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { GroupRole } from "@domain/groups"
import { configureModules } from "../modules.ts"
import { groupsStore } from "../state/groups.ts"
import { selectionStore } from "../state/selection.ts"
import { OverviewView } from "./OverviewView.tsx"

const window = new Window({ url: "http://app.localhost/" })
const NAMES = [
  "document",
  "location",
  "history",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "HTMLElement",
  "Element",
  "fetch",
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)

const PERSONAL = "0190a000-0000-7000-8000-0000000000a1"
const SAMPLE = "0190a000-0000-7000-8000-0000000000a2"
const OTHER = "0190a000-0000-7000-8000-0000000000a3"

let root: HTMLElement | null = null

beforeAll(() => {
  Object.assign(
    globalThis,
    Object.fromEntries(NAMES.map((name) => {
      if (name === "fetch") {
        return [name, () => Promise.resolve(Response.json({}, { status: 503 }))]
      }
      const value = (window as unknown as Record<string, unknown>)[name]
      return [
        name,
        typeof value === "function" && !/^[A-Z]/.test(name) ? value.bind(window) : value,
      ]
    })),
  )
})

beforeEach(() => {
  configureModules({ notes: false })
  groupsStore.groups.value = [[PERSONAL, "Personal"], [SAMPLE, "Sample"], [OTHER, "Other"]].map((
    [id, name],
  ) => ({ id, name, role: GroupRole.OWNER, changeSequence: "1" } as (
    typeof groupsStore.groups.value[0]
  )))
  groupsStore.loading.value = false
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
  configureModules({})
  groupsStore.discard()
  groupsStore.groups.value = []
  groupsStore.loading.value = true
  selectionStore.reset()
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

/** Opens `path` with `selected` as the selected group; the addresses visited since. */
async function open(path: string, selected: string): Promise<string[]> {
  selectionStore.groupId.value = selected
  const { hook, history } = memoryLocation({ path, record: true })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() =>
    render(
      <Router hook={hook}>
        <Route path="/overview/:groupId">
          {(params) => <OverviewView key={params.groupId} groupId={params.groupId} />}
        </Route>
      </Router>,
      root!,
    )
  )
  return history
}

const select = (groupId: string | null) => act(() => void (selectionStore.groupId.value = groupId))

describe("an open overview when the selected group changes", () => {
  it("moves on to the newly selected group each time, keeping the range", async () => {
    const history = await open(`/overview/${PERSONAL}?preset=last-7-days`, PERSONAL)
    await select(SAMPLE)
    expect(history).toEqual([`/overview/${SAMPLE}?preset=last-7-days`])
    await select(OTHER)
    expect(history).toEqual([`/overview/${OTHER}?preset=last-7-days`])
  })

  it("stays on a group that was opened by its address and is not the selected one", async () => {
    const history = await open(`/overview/${OTHER}`, PERSONAL)
    await select(SAMPLE)
    expect(history).toEqual([`/overview/${OTHER}`])
  })

  it("moves on from a group that was selected only after its page was opened", async () => {
    const history = await open(`/overview/${OTHER}`, PERSONAL)
    await select(OTHER)
    await select(SAMPLE)
    expect(history).toEqual([`/overview/${SAMPLE}`])
  })

  it("waits for the list of groups to name a group it has not read yet", async () => {
    const groups = groupsStore.groups.value
    groupsStore.groups.value = groups.filter(({ id }) => id !== SAMPLE)
    const history = await open(`/overview/${PERSONAL}`, PERSONAL)
    await select(SAMPLE)
    expect(history).toEqual([`/overview/${PERSONAL}`])
    await act(() => void (groupsStore.groups.value = groups))
    expect(history).toEqual([`/overview/${SAMPLE}`])
  })

  it("stays when the selection is forgotten, as on sign-out", async () => {
    const history = await open(`/overview/${PERSONAL}`, PERSONAL)
    await select(null)
    expect(history).toEqual([`/overview/${PERSONAL}`])
  })
})
