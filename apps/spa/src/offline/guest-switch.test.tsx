/**
 * `/keep/taken` over a real queue of unsent edits, in a browser DOM (happy-dom): what the guest is
 * asked, what is sent and in which order, and what stops the switch. It lives in this folder
 * because only the composition root may import the offline layer from outside it. The switches with
 * nothing unsent, and where they lead, are in `views/approval-return.test.tsx`.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { installLocalStorage } from "@spy4x/platform/browser/testing"
import { configureModules, currentLayer, startModules, stopChanges } from "../modules.ts"
import { sessionState, type SessionUser } from "../state/session.ts"
import { GuestTakenView } from "../views/GuestViews.tsx"
import { stopOffline } from "./index.ts"
import { createMemoryStorage } from "./memory-storage.ts"
import { deviceWithQueue, pause, until } from "./modules-queue-fixture.ts"

type Device = ReturnType<typeof createMemoryStorage>

const window = new Window({ url: `http://app.localhost/` })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  HTMLElement: globalThis.HTMLElement,
  fetch: globalThis.fetch,
  setTimeout: globalThis.setTimeout,
}
const ownLocation = Object.getOwnPropertyDescriptor(globalThis, `location`)
const signedOut = sessionState.value
const SWITCH = `POST /api/auth/guest/switch`
const SEND = `POST /api/call/note.update`

/** Every write the page sent, in order, with who was signed in then. */
let writes: string[] = []
/** The body of the last switch request. */
let switched: unknown
/** Every page load the view asked for. */
let loads: string[] = []
let answers: Record<string, () => Response | Promise<Response>> = {}
let root: HTMLElement | null = null
let restoreLocalStorage = () => {}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    HTMLElement: window.HTMLElement,
  })
  const page = {
    hostname: `app.localhost`,
    protocol: `http:`,
    origin: `http://app.localhost`,
    href: `http://app.localhost/keep/taken`,
    replace: (to: string) => void loads.push(to),
  }
  Object.defineProperty(globalThis, `location`, { configurable: true, get: () => page })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  if (ownLocation) Object.defineProperty(globalThis, `location`, ownLocation)
  else delete (globalThis as { location?: unknown }).location
  await window.happyDOM.close()
})

beforeEach(() => {
  restoreLocalStorage = installLocalStorage().restore
  writes = []
  switched = undefined
  loads = []
  answers = {
    "GET /api/auth/guest/switch": () =>
      Response.json({
        switch: {
          method: `email`,
          maskedEmail: `a***@example.com`,
          needsPassword: true,
          needsCode: true,
          groups: [{ id: `g-1`, name: `Trip` }],
          notes: 3,
        },
      }),
    "GET /api/auth/me": () => Response.json({ id: 1, email: `ada@example.com`, guestSince: null }),
    [SWITCH]: () => Response.json({ secondFactorPending: false, movedGroups: 1 }),
    [SEND]: sent,
  }
  globalThis.fetch = ((input: string, init?: RequestInit) => {
    const { pathname } = new URL(input, `http://app.localhost`)
    const at = `${init?.method ?? `GET`} ${pathname}`
    if (at === SWITCH) switched = JSON.parse(String(init?.body))
    if (!at.startsWith(`GET`)) writes.push(`${at} as ${sessionState.value.user?.id}`)
    return Promise.resolve(answers[at]?.() ?? Response.json({}))
  }) as typeof fetch
  // The queue's own retry, about a second after the start-up send fails, would send the edit
  // mid-test on a slow machine, so timers of 500 ms or more never run.
  globalThis.setTimeout = ((work: () => void, ms = 0) =>
    own.setTimeout(ms < 500 ? work : () => {}, ms < 500 ? ms : 0)) as typeof setTimeout
})

afterEach(async () => {
  await leave()
  stopChanges()
  await stopOffline()
  configureModules({})
  sessionState.value = signedOut
  globalThis.fetch = own.fetch
  globalThis.setTimeout = own.setTimeout
  restoreLocalStorage()
})

/** The server took the queued edit. */
function sent(): Response {
  const note = { id: `n-1`, groupId: `g-1`, title: `Plan`, body: ``, tagIds: [], version: 2 }
  return Response.json({ result: { note } })
}

const guest = (id: number) =>
  ({ id, email: null, guestSince: `2026-12-01T00:00:00Z` }) as unknown as SessionUser

/** Opens the page as guest `id`, whose edits on this device are in `storage`. */
async function open(id: number, storage: Device): Promise<void> {
  configureModules({ realtime: false, offline: true })
  // Started before the cookie is usable, so the start-up sync leaves the edit queued.
  startModules(id, { pull: () => {}, check: () => Promise.resolve() }, {
    storage,
    databases: storage.databases,
  })
  await currentLayer()?.loaded
  await pause(0)
  sessionState.value = { ...signedOut, isReady: true, user: guest(id) }
  root = document.createElement(`div`)
  document.body.append(root)
  const { hook } = memoryLocation({ path: `/keep/taken` })
  await act(() =>
    render(
      <Router hook={hook}>
        <GuestTakenView />
      </Router>,
      root!,
    )
  )
  await act(() => pause(0))
}

async function leave(): Promise<void> {
  if (root) await act(() => render(null, root!))
  root?.remove()
  root = null
}

/** A device whose one edit the server already refused: another version is newer. */
async function deviceWithConflict(id: number): Promise<Device> {
  const storage = await deviceWithQueue(id)
  const { queue } = storage.of(id)
  const [entry] = await queue.readOutbox()
  await queue.putEntry({ ...entry, status: `conflict` })
  return storage
}

/** A device whose queue cannot be read. */
async function deviceUnreadable(id: number): Promise<Device> {
  const storage = await deviceWithQueue(id)
  storage.of(id).queue.readOutbox = () => Promise.reject(new Error(`unreadable`))
  return storage
}

const query = <T extends HTMLElement>(selector: string) => root!.querySelector<T>(selector)
const text = (selector: string) => query(selector)?.textContent ?? null
const MOVE_DIALOG = `[data-e2e=taken-send]`
const DELETE_DIALOG = `[data-e2e=taken-confirm]`

function press(selector: string, times = 1): void {
  const button = query(selector)
  if (!button) throw new Error(`no ${selector} in ${root!.textContent}`)
  for (let i = 0; i < times; i++) {
    button.dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  }
}

/** Lets the queue and the requests answer, and the page draw what follows. */
const settle = () => act(() => pause(20))

/** Chooses, types the other account's password and code, and submits `times` before a redraw. */
async function choose(choice: `move` | `delete`, times = 1): Promise<void> {
  await act(() => press(`input[value=${choice}]`))
  query<HTMLInputElement>(`[data-e2e=taken-password]`)!.value = `their password`
  query<HTMLInputElement>(`[data-e2e=taken-otp]`)!.value = `123456`
  await submitAgain(times)
}

async function submitAgain(times = 1): Promise<void> {
  const form = query(`form`)!
  await act(async () => {
    for (let i = 0; i < times; i++) {
      // The form itself refuses a second submit until its handler returns; let it return.
      if (i > 0) await pause(0)
      form.dispatchEvent(
        new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
      )
    }
  })
  await settle()
}

async function answer(name: `confirm` | `cancel`, times = 1): Promise<void> {
  await act(() => press(`[data-e2e=confirm-dialog-${name}]`, times))
  await settle()
}

/** Keeps the switch unanswered, so a second one would go out too, until the returned call. */
function holdSwitch(): () => void {
  const reply = answers[SWITCH]
  const held = Promise.withResolvers<void>()
  answers[SWITCH] = () => held.promise.then(reply)
  return held.resolve
}

function formKept(choice: string) {
  return {
    choice: query<HTMLInputElement>(`input[value=${choice}]`)!.checked,
    password: query<HTMLInputElement>(`[data-e2e=taken-password]`)?.value,
    otp: query<HTMLInputElement>(`[data-e2e=taken-otp]`)?.value,
    // A form left pending refuses the next try.
    enabled: !query<HTMLFieldSetElement>(`form fieldset`)!.disabled,
  }
}

const KEPT = { choice: true, password: `their password`, otp: `123456`, enabled: true }
const CONFLICT = `Some of your changes conflict with newer ones, so nothing was moved. ` +
  `Choose which version to keep in your notes or tags, then try again.`
const BLOCKED = `Couldn't confirm that your latest changes were sent, so nothing was moved. ` +
  `Check your connection and try again. If it keeps happening, reload the page.`
const MOVED = { choice: `move`, password: `their password`, otp: `123456` }
const UNSENT = `You'll also lose changes that haven't been sent yet.`
const UNCHECKED =
  `We couldn't check for changes that haven't been sent yet. You'll lose any there are.`

describe(`a guest with unsent edits who moves their groups`, () => {
  it(`is asked before anything is sent, and cancelling keeps the guest, the form and the edits`, async () => {
    const storage = await deviceWithQueue(101)
    const before = await storage.of(101).queue.readOutbox()
    await open(101, storage)
    await choose(`move`)
    expect(writes).toEqual([])
    expect(text(MOVE_DIALOG)).toContain(`Send your latest changes first?`)
    await answer(`cancel`)
    expect(text(MOVE_DIALOG)).toBeNull()
    expect(writes).toEqual([])
    expect(formKept(`move`)).toEqual(KEPT)
    expect(sessionState.value.user?.id).toBe(101)
    expect(await storage.of(101).queue.readOutbox()).toEqual(before)
  })

  it(`sends the edits as the guest, then switches with the typed password and code`, async () => {
    const storage = await deviceWithQueue(102)
    await open(102, storage)
    await choose(`move`)
    expect(writes).toEqual([])
    await answer(`confirm`)
    expect(writes).toEqual([`${SEND} as 102`, `${SWITCH} as 102`])
    expect(switched).toEqual(MOVED)
    expect(await storage.of(102).queue.readOutbox()).toEqual([])
    expect(loads).toEqual([`/profile?moved=1`])
  })

  it(`moves only once confirmed when the queue's own retry sends during the question`, async () => {
    await open(111, await deviceWithQueue(111))
    await choose(`move`)
    await act(() => currentLayer()!.runner.kick())
    expect(writes).toEqual([`${SEND} as 111`])
    expect(loads).toEqual([])
    await answer(`confirm`)
    expect(writes).toEqual([`${SEND} as 111`, `${SWITCH} as 111`])
    expect(loads).toEqual([`/profile?moved=1`])
  })

  it(`stays the guest when the send fails, and can try again`, async () => {
    const storage = await deviceWithQueue(103)
    await open(103, storage)
    answers[SEND] = () => Promise.reject(new TypeError(`Failed to fetch`))
    await choose(`move`)
    expect(writes).toEqual([])
    await answer(`confirm`)
    expect(text(`[data-e2e=taken-error]`)).toBe(BLOCKED)
    expect(writes).not.toContain(`${SWITCH} as 103`)
    expect(formKept(`move`)).toEqual(KEPT)
    expect(await storage.of(103).queue.readOutbox()).toHaveLength(1)
    answers[SEND] = sent
    await submitAgain()
    expect(text(`[data-e2e=taken-error]`)).toBeNull()
    await answer(`confirm`)
    expect(writes.slice(-2)).toEqual([`${SEND} as 103`, `${SWITCH} as 103`])
    expect(loads).toEqual([`/profile?moved=1`])
  })

  it(`stays the guest when an edit conflicts, with no question and nothing sent`, async () => {
    await open(104, await deviceWithConflict(104))
    await choose(`move`)
    expect(text(`[data-e2e=taken-error]`)).toBe(CONFLICT)
    expect(text(MOVE_DIALOG)).toBeNull()
    expect(writes).toEqual([])
    expect(formKept(`move`)).toEqual(KEPT)
  })

  it(`stays the guest when the server finds a conflict during the send`, async () => {
    await open(105, await deviceWithQueue(105))
    answers[SEND] = () =>
      Response.json({ error: { code: `VERSION_CONFLICT`, message: `changed` } }, { status: 409 })
    await choose(`move`)
    expect(writes).toEqual([])
    await answer(`confirm`)
    expect(text(`[data-e2e=taken-error]`)).toBe(CONFLICT)
    expect(writes).toEqual([`${SEND} as 105`])
  })

  it(`stays the guest when the queue cannot be read, until it can`, async () => {
    const storage = await deviceWithQueue(106)
    const { queue } = storage.of(106)
    const read = queue.readOutbox
    queue.readOutbox = () => Promise.reject(new Error(`unreadable`))
    await open(106, storage)
    await choose(`move`)
    expect(text(`[data-e2e=taken-error]`)).toBe(BLOCKED)
    expect(text(MOVE_DIALOG)).toBeNull()
    expect(writes).toEqual([])
    queue.readOutbox = read
    await submitAgain()
    expect(text(MOVE_DIALOG)).toContain(`Send your latest changes first?`)
  })

  it(`sends and switches once when the confirmation is pressed twice`, async () => {
    await open(107, await deviceWithQueue(107))
    await choose(`move`)
    expect(writes).toEqual([])
    const reply = holdSwitch()
    await answer(`confirm`, 2)
    reply()
    await settle()
    expect(writes).toEqual([`${SEND} as 107`, `${SWITCH} as 107`])
    expect(loads).toEqual([`/profile?moved=1`])
  })

  it(`keeps the guest when the switch is refused after the send`, async () => {
    await open(108, await deviceWithQueue(108))
    answers[SWITCH] = () =>
      Response.json({ error: { code: `conflict`, message: `Not moved` } }, { status: 409 })
    await choose(`move`)
    expect(writes).toEqual([])
    await answer(`confirm`)
    expect(text(`[data-e2e=taken-error]`)).toBe(`Not moved`)
    expect(formKept(`move`)).toEqual(KEPT)
    expect(sessionState.value.user?.id).toBe(108)
    expect(loads).toEqual([])
  })

  for (
    const [name, end] of [
      [`leaves the page`, leave],
      [`is replaced by another guest in this browser`, () => {
        sessionState.value = { ...sessionState.value, user: guest(999) }
      }],
    ] as const
  ) {
    it(`is not switched when the guest ${name} during the send`, async () => {
      const id = name.startsWith(`leaves`) ? 109 : 110
      await open(id, await deviceWithQueue(id))
      const reply = Promise.withResolvers<Response>()
      answers[SEND] = () => reply.promise
      await choose(`move`)
      expect(writes).toEqual([])
      await act(() => press(`[data-e2e=confirm-dialog-confirm]`))
      await act(() => until(() => writes.length > 0))
      await act(end)
      reply.resolve(sent())
      await settle()
      expect(writes).toEqual([`${SEND} as ${id}`])
      expect(loads).toEqual([])
      if (root) {
        expect(text(`[data-e2e=taken-error]`)).toBeNull()
        expect(formKept(`move`)).toEqual(KEPT)
      }
    })
  }
})

describe(`a guest with nothing unsent`, () => {
  it(`switches once when the form is submitted again before the page is drawn busy`, async () => {
    await open(121, createMemoryStorage())
    const reply = holdSwitch()
    await choose(`move`, 2)
    reply()
    await settle()
    expect(writes).toEqual([`${SWITCH} as 121`])
    expect(loads).toEqual([`/profile?moved=1`])
  })

  it(`is not switched after leaving the page while the queue is read`, async () => {
    const storage = createMemoryStorage()
    await open(122, storage)
    const { queue } = storage.of(122)
    const read = queue.readOutbox
    const held = Promise.withResolvers<void>()
    let reading = false
    queue.readOutbox = async () => {
      reading = true
      await held.promise
      return await read()
    }
    await act(() => press(`input[value=move]`))
    await act(() => {
      query(`form`)!.dispatchEvent(
        new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
      )
    })
    await act(() => pause(0))
    expect({ reading, writes }).toEqual({ reading: true, writes: [] })
    await leave()
    held.resolve()
    await settle()
    expect(writes).toEqual([])
    expect(loads).toEqual([])
  })

  it(`is asked the plain question before the guest account is deleted`, async () => {
    await open(123, createMemoryStorage())
    await choose(`delete`)
    expect(writes).toEqual([])
    expect(text(DELETE_DIALOG)).toContain(`This deletes its 3 notes and 1 group`)
    expect(text(DELETE_DIALOG)).not.toContain(`sent yet`)
    await answer(`confirm`)
    expect(switched).toEqual({ ...MOVED, choice: `delete` })
  })
})

describe(`a guest with unsent edits who deletes the guest account`, () => {
  for (
    const [name, id, device, line] of [
      [`unsent edits`, 131, deviceWithQueue, UNSENT],
      [`edits in conflict`, 132, deviceWithConflict, UNSENT],
      [`a queue that cannot be read`, 133, deviceUnreadable, UNCHECKED],
    ] as const
  ) {
    it(`is told of ${name}, and confirming sends none of them`, async () => {
      await open(id, await device(id))
      await choose(`delete`)
      expect(text(DELETE_DIALOG)).toContain(`This deletes its 3 notes and 1 group`)
      expect(text(DELETE_DIALOG)).toContain(line)
      await answer(`confirm`)
      expect(writes).toEqual([`${SWITCH} as ${id}`])
      expect(switched).toEqual({ ...MOVED, choice: `delete` })
    })
  }

  it(`can cancel, keeps the edits, and can move instead`, async () => {
    const storage = await deviceWithQueue(134)
    await open(134, storage)
    await choose(`delete`)
    expect(text(DELETE_DIALOG)).toContain(UNSENT)
    await answer(`cancel`)
    expect(writes).toEqual([])
    expect(formKept(`delete`)).toEqual(KEPT)
    expect(await storage.of(134).queue.readOutbox()).toHaveLength(1)
    await choose(`move`)
    expect(text(DELETE_DIALOG)).toBeNull()
    await answer(`confirm`)
    expect(writes).toEqual([`${SEND} as 134`, `${SWITCH} as 134`])
    expect(switched).toEqual(MOVED)
  })
})
