/**
 * Google and GitHub sign-in from the Android app, through Capacitor's native bridge, faked here:
 * when the app's way is on, what a provider button opens in a Custom Tab, and which app links the
 * SPA follows when the app comes back.
 */
import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { encodeBase64Url } from "@std/encoding"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { appSignInAvailable, listenForAppLinks, startAppSignIn } from "./app-sign-in.ts"
import { clearBrowserStorage } from "./browser-storage.ts"

const ORIGIN = `https://app.example.com`
const VERIFIER_KEY = `app-sign-in:verifier`

/** One call the page made to a native plugin: `Plugin.method` and its options. */
interface NativeCall {
  call: string
  options?: Record<string, unknown>
}

/**
 * A fake of the bridge Capacitor injects into the page, with `plugins` available. It records every
 * call, answers `App.getLaunchUrl` with `launchUrl`, and keeps the `appUrlOpen` listener so a test
 * can open a link as Android does.
 */
function fakeBridge(plugins: string[], launchUrl?: string) {
  const calls: NativeCall[] = []
  let opened: ((event: { url: string }) => void) | null = null
  const bridge = {
    isPluginAvailable: (name: string) => plugins.includes(name),
    nativePromise: (plugin: string, method: string, options?: Record<string, unknown>) => {
      calls.push({ call: `${plugin}.${method}`, options })
      if (method === `getLaunchUrl`) return Promise.resolve(launchUrl ? { url: launchUrl } : {})
      // Android may refuse to close a tab it no longer shows: the page carries on.
      if (method === `close`) return Promise.reject(new Error(`not open`))
      return Promise.resolve({})
    },
    addListener: (plugin: string, event: string, callback: (event: { url: string }) => void) => {
      calls.push({ call: `${plugin}.addListener ${event}` })
      opened = callback
      return { remove: () => Promise.resolve() }
    },
  }
  return { bridge, calls, open: (url: string) => opened?.({ url }) }
}

const own = {
  location: Object.getOwnPropertyDescriptor(globalThis, `location`),
  localStorage: Object.getOwnPropertyDescriptor(globalThis, `localStorage`),
  sessionStorage: Object.getOwnPropertyDescriptor(globalThis, `sessionStorage`),
}
let kept: Pick<Storage, `getItem` | `setItem` | `removeItem`> = memoryStorage()
let tabKept = memoryStorage()

beforeEach(() => {
  kept = memoryStorage()
  tabKept = memoryStorage()
  Object.defineProperty(globalThis, `location`, {
    configurable: true,
    value: new URL(`${ORIGIN}/sign-in`),
  })
  Object.defineProperty(globalThis, `localStorage`, { configurable: true, get: () => kept })
  Object.defineProperty(globalThis, `sessionStorage`, { configurable: true, get: () => tabKept })
})

afterEach(() => {
  delete (globalThis as { Capacitor?: unknown }).Capacitor
  for (const [name, descriptor] of Object.entries(own)) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete (globalThis as Record<string, unknown>)[name]
  }
})

/** A storage that, unlike `memoryStorage`, has the `length` and `key()` the wipe walks. */
function walkableStorage(): Storage {
  const items = new Map<string, string>()
  return {
    get length() {
      return items.size
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
    clear: () => items.clear(),
  }
}

/** Lets the bridge's answers arrive. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function install(plugins: string[], launchUrl?: string) {
  const fake = fakeBridge(plugins, launchUrl)
  Object.assign(globalThis, { Capacitor: fake.bridge })
  return fake
}

describe("appSignInAvailable", () => {
  it("is off in an ordinary browser, which has no native bridge", () => {
    expect(appSignInAvailable()).toBe(false)
  })

  it("is off in the iOS app, whose bridge has no Browser plugin", () => {
    install([`App`])
    expect(appSignInAvailable()).toBe(false)
  })

  it("is on in the Android app, whose bridge has the Browser and App plugins", () => {
    install([`App`, `Browser`])
    expect(appSignInAvailable()).toBe(true)
  })
})

describe("startAppSignIn", () => {
  it("keeps a verifier on the device and opens the provider's start, with its challenge, in a Custom Tab", async () => {
    const { calls } = install([`App`, `Browser`])

    await startAppSignIn(`google`, `/notes/abc`)

    const verifier = kept.getItem(VERIFIER_KEY)
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(calls.map(({ call }) => call)).toEqual([`Browser.open`])
    const opened = new URL(String(calls[0].options?.url))
    expect(opened.origin + opened.pathname).toBe(`${ORIGIN}/api/auth/google/start`)
    expect(opened.searchParams.get(`next`)).toBe(`/notes/abc`)
    const digest = await crypto.subtle.digest(`SHA-256`, new TextEncoder().encode(verifier!))
    expect(opened.searchParams.get(`app`)).toBe(encodeBase64Url(new Uint8Array(digest)))
  })

  it("keeps the verifier through the wipe a signed-out start of the app makes", async () => {
    kept = walkableStorage()
    kept.setItem(`other`, `gone`)
    install([`App`, `Browser`])
    await startAppSignIn(`github`, null)
    const verifier = kept.getItem(VERIFIER_KEY)

    clearBrowserStorage()

    expect(kept.getItem(`other`)).toBeNull()
    expect(kept.getItem(VERIFIER_KEY)).toBe(verifier)
  })
})

describe("listenForAppLinks", () => {
  it("routes the app's sign-in link to its page and closes the Custom Tab", async () => {
    const { calls, open } = install([`App`, `Browser`])
    const routed: string[] = []
    listenForAppLinks((path) => void routed.push(path))
    await settle()

    open(`${ORIGIN}/app-sign-in?code=c`)
    await settle()

    expect(routed).toEqual([`/app-sign-in?code=c`])
    expect(calls.map(({ call }) => call)).toContain(`Browser.close`)
  })

  it("ignores a link to another origin or to another page", async () => {
    const { calls, open } = install([`App`, `Browser`])
    const routed: string[] = []
    listenForAppLinks((path) => void routed.push(path))
    await settle()

    open(`https://evil.example/app-sign-in?code=c`)
    open(`${ORIGIN}/notes?code=c`)
    await settle()

    expect(routed).toEqual([])
    expect(calls.map(({ call }) => call)).not.toContain(`Browser.close`)
  })

  it("routes the link that started the app after Android ended its process, once", async () => {
    const link = `${ORIGIN}/app-sign-in?code=c`
    const { open } = install([`App`, `Browser`], link)
    const routed: string[] = []
    listenForAppLinks((path) => void routed.push(path))
    await settle()
    // Android also hands the starting link to the listener.
    open(link)
    await settle()

    expect(routed).toEqual([`/app-sign-in?code=c`])

    // The page loads again once signed in, and the app still reports the link it started with.
    listenForAppLinks((path) => void routed.push(path))
    await settle()

    expect(routed).toEqual([`/app-sign-in?code=c`])
  })
})
