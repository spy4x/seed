import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { watchAppSession } from "./app-session.ts"
import * as modules from "./modules.ts"
import { signIn } from "./state/auth.ts"
import { groupsStore } from "./state/groups.ts"
import { apiAsUser } from "./state/realtime-call.ts"
import { selectionStore } from "./state/selection.ts"
import { toasts } from "./state/toasts.ts"
import { weeklyDigestCalls, weeklyDigestStore } from "./state/weekly-digest.ts"
import { clearSession, sessionState, type SessionUser, signOutChosen } from "./state/session.ts"

const initial = sessionState.value
const user = { id: 1, firstName: `Ada`, lastName: `L` } as SessionUser
const ordinary = { ...initial, user, isReady: true }
const support = { ...ordinary, viewAs: { operatorId: 7, operatorName: null } }
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, `localStorage`)
const originalFetch = globalThis.fetch

describe(`app session changes (#3429)`, () => {
  const starts: modules.ChangeReads[] = []
  const events: string[] = []
  const requests: string[] = []
  let app: ReturnType<typeof watchAppSession>
  let flush: Promise<void>
  let copy: PromiseWithResolvers<void>
  beforeEach(() => {
    Object.defineProperty(globalThis, `localStorage`, {
      configurable: true,
      value: memoryStorage(),
    })
    globalThis.fetch = (url) => {
      const path = String(url).split(`?`)[0]
      requests.push(path)
      const data = path === `/api/groups`
        ? { groups: [{ id: `team`, changeSequence: `9` }], nextCursor: null }
        : path === `/api/groups/selected`
        ? { groupId: `team` }
        : { groups: [] }
      return Promise.resolve(Response.json(data))
    }
    flush = Promise.resolve()
    copy = Promise.withResolvers<void>()
    app = watchAppSession({
      ...modules,
      startModules: (id, reads) => {
        events.push(`start ${id}`)
        starts.push(reads)
      },
      rememberUser: (person) => events.push(`remember ${person.id}`),
      stopChanges: () => events.push(`stop`),
      forgetModules: () => events.push(`forget`),
      advanceGroupCursor: () => events.push(`advance`),
      flushOutbox: () => {
        events.push(`flush`)
        return flush
      },
      pullCopy: () => {
        events.push(`copy`)
        return copy.promise
      },
      wipeDevice: () => Promise.resolve(void events.push(`wipe`)),
      wipeDeviceKeepingQueue: () => Promise.resolve(void events.push(`keep queue`)),
    })
  })
  afterEach(() => {
    app.stop()
    copy.resolve()
    sessionState.value = initial
    signOutChosen.value = false
    groupsStore.reset()
    selectionStore.reset()
    toasts.clear()
    weeklyDigestStore.reset()
    if (originalStorage) Object.defineProperty(globalThis, `localStorage`, originalStorage)
    else Reflect.deleteProperty(globalThis, `localStorage`)
    globalThis.fetch = originalFetch
    starts.length = events.length = requests.length = 0
  })

  it(`opens a reloaded support view without remembering the person or sign-in`, async () => {
    const pending = JSON.stringify({ groupId: `mine`, pending: true })
    localStorage.setItem(`selected-group:1`, pending)
    sessionState.value = support
    expect(selectionStore.groupId.value).toBeNull()
    await starts[0].pull()
    expect(localStorage.getItem(`selected-group:1`)).toBe(pending)
    expect(groupsStore.groups.value.map((group) => group.id)).toEqual([`team`])
    expect(selectionStore.groupId.value).toBe(`team`)
    expect(events).toEqual([`start 1`])
    expect(requests).not.toContain(`/api/auth/methods`)
  })

  it(`restarts on entry, operator and person changes and return, but not profile updates`, async () => {
    sessionState.value = ordinary
    expect(events).toEqual([`remember 1`, `start 1`])
    const other = { ...support, viewAs: { ...support.viewAs, operatorId: 8 } }
    for (const next of [support, other, { ...other, user: { ...user, id: 2 } }, ordinary]) {
      await starts.at(-1)!.pull()
      expect(selectionStore.groupId.value).toBe(`team`)
      const count = starts.length
      sessionState.value = next
      expect(groupsStore.groups.value).toEqual([])
      expect(selectionStore.groupId.value).toBe(next === ordinary ? `team` : null)
      expect(starts.length).toBe(count + 1)
      sessionState.value = { ...next, user: { ...next.user } }
      expect(starts.length).toBe(count + 1)
    }
    expect(requests.filter((path) => path === `/api/auth/methods`)).toHaveLength(2)
    expect(events.filter((event) => event.startsWith(`start`))).toEqual([
      `start 1`,
      `start 1`,
      `start 1`,
      `start 2`,
      `start 1`,
    ])
  })

  it(`clears an expired support view without deleting device data`, async () => {
    sessionState.value = support
    await starts[0].pull()
    events.length = 0
    sessionState.value = { ...initial, isReady: true }
    expect(events).toEqual([`stop`])
    expect(selectionStore.groupId.value).toBeNull()
    expect(groupsStore.groups.value).toEqual([])
  })

  it(`abandons a read still waiting on the old queue when support starts`, async () => {
    sessionState.value = ordinary
    const waiting = Promise.withResolvers<void>()
    flush = waiting.promise
    const late = starts[0].pull()
    sessionState.value = support
    waiting.resolve()
    await late
    expect(requests).not.toContain(`/api/groups`)
  })

  it(`drops a delayed cursor even after returning to the same person`, async () => {
    sessionState.value = ordinary
    await starts[0].pull()
    expect(events).toContain(`copy`)
    sessionState.value = support
    sessionState.value = ordinary
    copy.resolve()
    await copy.promise
    expect(events).not.toContain(`advance`)
  })

  for (const chosen of [true, false]) {
    it(`cleans up an ordinary session on ${chosen ? `sign-out` : `expiry`}`, () => {
      sessionState.value = ordinary
      events.length = 0
      signOutChosen.value = chosen
      sessionState.value = { ...initial, isReady: true }
      expect(events).toContain(`forget`)
      expect(events).toContain(chosen ? `wipe` : `keep queue`)
    })
  }

  it(`stops an ordinary session while a second factor is pending`, () => {
    sessionState.value = ordinary
    events.length = 0
    sessionState.value = { ...ordinary, isMfaRequired: true }
    expect(events).toContain(`forget`)
    expect(starts.length).toBe(1)
  })

  it(`resets the weekly digest store on session change and wires it into pull hints`, async () => {
    const real = { ...weeklyDigestCalls }
    let reads = 0
    Object.assign(weeklyDigestCalls, {
      get: () => {
        reads++
        return Promise.resolve({ on: false })
      },
    })
    try {
      sessionState.value = ordinary
      await weeklyDigestStore.open()
      expect(weeklyDigestStore.state.value).toEqual({ on: false })
      expect(reads).toBe(1)

      await Promise.allSettled([starts[0].pull({ groupId: `user:1`, since: 0, received: 1 })])
      expect(reads).toBe(2)

      sessionState.value = { ...initial, isReady: true }
      expect(weeklyDigestStore.state.value).toBeNull()
    } finally {
      Object.assign(weeklyDigestCalls, real)
    }
  })

  it(`keeps the device data when a refusal from before the sign-in arrives late (#2928)`, async () => {
    const waiting = Promise.withResolvers<void>()
    const others = globalThis.fetch
    globalThis.fetch = async (url, init) => {
      if (url === `/api/auth/password/check`) return Response.json(user)
      if (url !== `/api/late`) return others(url, init)
      await waiting.promise
      return Response.json({ error: { code: `unauthorized`, message: `ended` } }, { status: 401 })
    }
    sessionState.value = ordinary
    const late = apiAsUser(`/api/late`)
    clearSession()
    await signIn(`ada`, `secret`)
    events.length = 0
    waiting.resolve()
    expect((await late).ok).toBe(false)
    expect(sessionState.value.user?.id).toBe(1)
    expect(events).not.toContain(`forget`)
    expect(events).not.toContain(`keep queue`)
  })

  it(`clears existing toasts on session clear and preserves toasts pushed afterward`, () => {
    sessionState.value = ordinary
    toasts.error({ title: ``, body: `Could not revoke “Gemini”. Not now.`, duration: 0 })
    expect(toasts.list.value).toHaveLength(1)

    clearSession()
    expect(toasts.list.value).toEqual([])

    toasts.success({ title: ``, body: `Account deleted.` })
    expect(toasts.list.value.map((toast) => toast.body)).toEqual([`Account deleted.`])
  })

  for (
    const { change, next, left } of [
      { change: `an account switch`, next: { ...ordinary, user: { ...user, id: 2 } }, left: 0 },
      { change: `the start of a support view`, next: support, left: 0 },
      { change: `the two-factor step`, next: { ...ordinary, isMfaRequired: true }, left: 0 },
      { change: `a refresh of the same user`, next: { ...ordinary, user: { ...user } }, left: 1 },
    ]
  ) {
    it(`${left ? `keeps` : `clears`} a lasting error toast on ${change}`, () => {
      sessionState.value = ordinary
      toasts.error({ body: `Could not revoke “Gemini”. Not now.`, duration: 0 })
      sessionState.value = next
      expect(toasts.list.value).toHaveLength(left)
    })
  }
})
