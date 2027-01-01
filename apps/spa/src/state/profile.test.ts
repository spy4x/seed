import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import { RealtimeRequestError } from "@spy4x/realtime"
import { PictureState, type User, type UserPushTokenPublic } from "@domain/identity"
import { memoryReads } from "./memory-reads.ts"
import { createProfileStore } from "./profile.ts"
import { sessionState } from "./session.ts"

const user = (firstName: string) => ({ id: 7, firstName, lastName: "Lovelace" }) as User
const device = (deviceId: string) => ({ id: 1, userId: 7, deviceId }) as UserPushTokenPublic
const subscription = {
  endpoint: "https://push.example/endpoint",
  expirationTime: null,
  keys: { auth: "auth-key", p256dh: "p256dh-key" },
}

/** A fake socket: answers queries from `answers` and records every command. */
function harness(
  answers: { user?: User; devices?: UserPushTokenPublic[] } = {},
) {
  const queries: string[] = []
  const commands: { name: string; payload: unknown }[] = []
  let failWith: unknown = null
  const store = createProfileStore({
    query: (name) => {
      queries.push(name)
      return Promise.resolve(
        name === "profile.get"
          ? { user: answers.user ?? user("Ada") }
          : { devices: answers.devices ?? [] },
      ) as Promise<never>
    },
    command: (name, payload) => {
      commands.push({ name, payload })
      if (failWith) return Promise.reject(failWith)
      return Promise.resolve(name === "profile.update" ? { user: user("Grace") } : {}) as Promise<
        never
      >
    },
  })
  return { store, queries, commands, failNextWith: (error: unknown) => (failWith = error) }
}

describe("profile store", () => {
  afterEach(() => {
    sessionState.value = { ...sessionState.value, user: null, viewAs: undefined }
  })

  it("reads the profile and the push devices again, as a hint from another tab asks", async () => {
    const { store } = harness({ user: user("Edited elsewhere"), devices: [device("phone")] })

    await store.refresh()

    expect(sessionState.value.user?.firstName).toBe("Edited elsewhere")
    expect(store.pushDevices.value.map((d) => d.deviceId)).toEqual(["phone"])
  })

  for (const pictureState of [PictureState.Ready, PictureState.Refused]) {
    it(`refreshes a preparing picture to ${PictureState[pictureState]} without reloading`, async () => {
      const owner = { ...user("Ada"), pictureId: "p1" }
      sessionState.value = {
        ...sessionState.value,
        user: { ...owner, pictureState: PictureState.Preparing },
      }
      const { store } = harness({ user: { ...owner, pictureState } })
      await store.refresh()
      expect(sessionState.value.user?.pictureState).toBe(pictureState)
    })
  }

  it("saves the profile as a profile.update command and shows the saved name", async () => {
    const { store, commands } = harness()

    const viewAs = { operatorId: 7, operatorName: "Ada" }
    sessionState.value = { ...sessionState.value, user: user("Ada"), viewAs }
    const result = await store.saveProfile("Grace", "Lovelace")

    expect(result).toEqual({ ok: true })
    expect(commands).toEqual([
      { name: "profile.update", payload: { firstName: "Grace", lastName: "Lovelace" } },
    ])
    expect(sessionState.value.user?.firstName).toBe("Grace")
    expect(sessionState.value.viewAs).toEqual(viewAs)
  })

  it("passes on the server's message when saving is refused, and leaves the name alone", async () => {
    const { store, failNextWith } = harness()
    sessionState.value = { ...sessionState.value, user: user("Ada") }
    failNextWith(new RealtimeRequestError("bad_request", "First name is too long"))

    const result = await store.saveProfile("x", "y")

    expect(result).toEqual({ ok: false, error: "First name is too long" })
    expect(sessionState.value.user?.firstName).toBe("Ada")
  })

  it("answers an empty message when the call got no answer, so the page uses its own wording", async () => {
    const { store, failNextWith } = harness()
    failNextWith(new Error("socket dropped"))

    expect(await store.saveProfile("x", "y")).toEqual({ ok: false, error: "" })
  })

  it("registers a device with a push.register command, then reads the list", async () => {
    const { store, commands } = harness({ devices: [device("phone")] })

    const result = await store.registerPush("phone", subscription)

    expect(result).toEqual({ ok: true })
    expect(commands).toEqual([
      { name: "push.register", payload: { deviceId: "phone", subscription } },
    ])
    expect(store.pushDevices.value.map((d) => d.deviceId)).toEqual(["phone"])
  })

  it("removes a device with a push.remove command, then reads the list", async () => {
    const answers = { devices: [device("phone")] }
    const { store, commands } = harness(answers)
    await store.refresh()
    answers.devices = []

    const result = await store.removePush("phone")

    expect(result).toEqual({ ok: true })
    expect(commands).toEqual([{ name: "push.remove", payload: { deviceId: "phone" } }])
    expect(store.pushDevices.value).toEqual([])
  })

  it("keeps the device list when a removal fails", async () => {
    const { store, failNextWith } = harness({ devices: [device("phone")] })
    await store.refresh()
    failNextWith(new RealtimeRequestError("forbidden", "Not yours"))

    const result = await store.removePush("phone")

    expect(result).toEqual({ ok: false, error: "Not yours" })
    expect(store.pushDevices.value.map((d) => d.deviceId)).toEqual(["phone"])
  })

  it("reads again when the socket opens after a drop, and not at the first open", async () => {
    const answers = { user: user("Before"), devices: [] as UserPushTokenPublic[] }
    const { store } = harness(answers)
    store.onSocketStatus("connecting")
    store.onSocketStatus("open")
    await new Promise((r) => setTimeout(r, 0))
    expect(sessionState.value.user).toBe(null)

    store.onSocketStatus("closed")
    answers.user = user("Missed while down")
    answers.devices = [device("phone")]
    store.onSocketStatus("connecting")
    store.onSocketStatus("open")
    await new Promise((r) => setTimeout(r, 0))

    expect(sessionState.value.user?.firstName).toBe("Missed while down")
    expect(store.pushDevices.value.map((d) => d.deviceId)).toEqual(["phone"])
  })

  // https://github.com/spy4x/seed/issues/2932
  for (const next of [null, { ...user("Other"), id: 8 }, user("Signed in again")]) {
    it(`ignores a late refresh before reset after switching to ${next?.firstName ?? "signed out"}`, async () => {
      sessionState.value = { ...sessionState.value, user: user("Ada") }
      const { store } = harness({ devices: [device("phone")] })
      const pending = store.refresh()
      if (next?.id === 7) sessionState.value = { ...sessionState.value, user: null }
      sessionState.value = { ...sessionState.value, user: next }
      await pending

      expect([sessionState.value.user, store.pushDevices.value]).toEqual([next, []])
    })
  }

  it("clears guest devices immediately and skips late saves and push reads", async () => {
    const guest = { ...user("Guest"), guestSince: new Date(0) }
    const next = { ...user("Other"), id: 8 }
    sessionState.value = { ...sessionState.value, user: guest }
    const { store, queries } = harness({ user: guest, devices: [device("phone")] })
    await store.refresh()
    expect(store.pushDevices.value).toHaveLength(1)
    queries.length = 0
    const saved = store.saveProfile("Grace", "Lovelace")
    const registered = store.registerPush("phone", subscription)
    const removed = store.removePush("tablet")
    sessionState.value = { ...sessionState.value, user: next }
    const visible = store.pushDevices.value
    await Promise.all([saved, registered, removed])

    expect([visible, sessionState.value.user, queries]).toEqual([[], next, []])
  })

  it("ignores an early device copy delivered after an account switch", async () => {
    const cache = memoryReads()
    const answer = { user: user("Ada"), devices: [device("phone")] }
    const query = () => Promise.resolve(answer) as Promise<never>
    await createProfileStore({ query, command: query }, cache).refresh()
    const store = createProfileStore({ query, command: query }, cache)
    const seen: UserPushTokenPublic[][] = []
    const stop = store.pushDevices.subscribe((devices) => seen.push(devices))
    try {
      const pending = store.refresh()
      sessionState.value = { ...sessionState.value, user: { ...user("Other"), id: 8 } }
      await pending
      expect(seen.flat()).toEqual([])
    } finally {
      stop()
    }
  })

  it("keeps reads and saves across name and socket changes for the same user", async () => {
    sessionState.value = { ...sessionState.value, user: user("Ada") }
    const { store } = harness({ user: user("Fresh"), devices: [device("phone")] })
    const read = store.refresh()
    sessionState.value = { ...sessionState.value, user: user("Edited"), wsStatus: "open" }
    await read
    expect(sessionState.value.user?.firstName).toBe("Fresh")
    const saved = store.saveProfile("Grace", "Lovelace")
    sessionState.value = { ...sessionState.value, user: user("Edited"), wsStatus: "idle" }
    await saved
    expect(sessionState.value.user?.firstName).toBe("Grace")
    expect(store.pushDevices.value).toHaveLength(1)
  })

  // https://github.com/spy4x/seed/issues/2841
  for (const next of [null, user("Signed in again")]) {
    it(`ignores a late refresh after ${next ? "the same user signs back in" : "sign-out"}`, async () => {
      const { store } = harness({ devices: [device("phone")] })
      sessionState.value = { ...sessionState.value, user: user("Ada") }
      const pending = store.refresh()
      store.reset()
      sessionState.value = { ...sessionState.value, user: next }
      await pending

      expect([sessionState.value.user, store.pushDevices.value]).toEqual([next, []])
    })
  }

  it("ignores offline devices returned after reset", async () => {
    const cache = memoryReads()
    const answer = { user: user("Ada"), devices: [device("phone")] }
    const query = () => Promise.resolve(answer) as Promise<never>
    const offline = () => Promise.reject(new TypeError("Failed to fetch"))
    await createProfileStore({ query, command: offline }, cache).refresh()
    const store = createProfileStore({ query: offline, command: offline }, cache)
    const pending = store.refresh()
    store.reset()
    await pending

    expect(store.pushDevices.value).toEqual([])
  })

  it("ignores a saved name returned after reset", async () => {
    const { store } = harness()
    const pending = store.saveProfile("Grace", "Lovelace")
    store.reset()
    expect(await pending).toEqual({ ok: true })
    expect(sessionState.value.user).toBe(null)
  })

  for (const action of ["registerPush", "removePush"] as const) {
    it(`skips the read when ${action} finishes after reset`, async () => {
      const { store, queries } = harness()
      const pending = store[action]("phone", subscription)
      store.reset()
      expect(await pending).toEqual({ ok: true })
      expect(queries).toEqual([])
    })
  }

  it("keeps commands active when another read starts in the same session", async () => {
    sessionState.value = { ...sessionState.value, user: user("Ada") }
    const { store, queries } = harness()
    const saved = store.saveProfile("Grace", "Lovelace")
    const registered = store.registerPush("phone", subscription)
    const removed = store.removePush("tablet")
    const read = store.refresh()

    await saved
    expect(sessionState.value.user?.firstName).toBe("Grace")
    await Promise.all([registered, removed, read])
    expect(queries.filter((name) => name === "push.list")).toHaveLength(3)
  })

  it("forgets the devices on reset", async () => {
    const { store } = harness({ devices: [device("phone")] })
    await store.refresh()

    store.reset()

    expect(store.pushDevices.value).toEqual([])
  })
})
