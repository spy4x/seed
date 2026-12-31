import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { clearBrowserStorage } from "../modules.ts"
import {
  canReceivePush,
  currentPushDevice,
  hasPushSubscription,
  PUSH_DEVICE_KEY,
  pushDeviceId,
} from "./push-device.ts"

/** A service worker container whose registration hands back `subscription`. */
function container(subscription: unknown, registered = true) {
  return {
    getRegistration: () =>
      Promise.resolve(
        registered
          ? { pushManager: { getSubscription: () => Promise.resolve(subscription) } }
          : undefined,
      ),
  } as unknown as ServiceWorkerContainer
}

describe("whether this page can receive push", () => {
  const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0"
  const worker = container(null)
  const withPush = { PushManager: class {} }

  it("can with a service worker and a push manager", () => {
    expect(canReceivePush(BROWSER, worker, withPush)).toBe(true)
  })

  it("cannot inside the iOS or the Android app, even with a push manager", () => {
    expect(canReceivePush(`${BROWSER} SeedApp-iOS`, worker, withPush)).toBe(false)
    expect(canReceivePush(`${BROWSER} SeedApp-Android`, worker, withPush)).toBe(false)
  })

  it("cannot without a push manager", () => {
    expect(canReceivePush(BROWSER, worker, {})).toBe(false)
  })

  it("cannot without a service worker", () => {
    expect(canReceivePush(BROWSER, null, withPush)).toBe(false)
  })
})

describe("this browser's push device id", () => {
  it("is none until this browser registers a device", () => {
    expect(currentPushDevice(memoryStorage())).toBeNull()
  })

  it("is made once, as a version 7 UUID, and reused for every later registration", () => {
    const storage = memoryStorage()
    const first = pushDeviceId(storage)

    expect(isUuid(first, 7)).toBe(true)
    expect(pushDeviceId(storage)).toBe(first)
    expect(currentPushDevice(storage)).toBe(first)
  })

  it("is forgotten by a sign-out, which clears the browser's storage", () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
    const stored = new Map<string, string>([[PUSH_DEVICE_KEY, "device-1"], ["theme", "dark"]])
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        get length() {
          return stored.size
        },
        key: (index: number) => [...stored.keys()][index] ?? null,
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => void stored.set(key, value),
        removeItem: (key: string) => void stored.delete(key),
      },
    })
    try {
      clearBrowserStorage()
      expect([...stored.keys()]).toEqual(["theme"])
    } finally {
      if (real) Object.defineProperty(globalThis, "localStorage", real)
      else delete (globalThis as { localStorage?: unknown }).localStorage
    }
  })
})

describe("whether this browser holds a push subscription", () => {
  it("is true when its service worker's push manager has one", async () => {
    expect(await hasPushSubscription(container({ endpoint: "https://push.example/1" }))).toBe(true)
  })

  it("is false without a subscription, a service worker, or when the browser refuses", async () => {
    expect(await hasPushSubscription(container(null))).toBe(false)
    expect(await hasPushSubscription(container(null, false))).toBe(false)
    expect(await hasPushSubscription(undefined)).toBe(false)
    const refusing = {
      getRegistration: () => Promise.reject(new DOMException("denied", "SecurityError")),
    } as unknown as ServiceWorkerContainer
    expect(await hasPushSubscription(refusing)).toBe(false)
  })
})
