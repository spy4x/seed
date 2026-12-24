/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type { ConsoleMessage, Locator, Page, Request } from "@playwright/test"
import { gotoApp } from "./app.ts"

type Outcome =
  | "boots"
  | "stays blank"
  | "throws while starting"
  | "throws, then a network change"
  | "blank after network change"
  | "blank after network change, wait never settles"
  | "boots despite a dropped stylesheet"
  | "blank after a network change of another origin"
  | "waits on a request"
  | "the worker's fetch failed"
  | "boots after a late drop from the page before"
  | "boots while the page before still drops a script"

const APP = "http://app.localhost:8080"
type Handler = (arg: never) => void

/**
 * A request for `url` that fails with `errorText`, or never fails when that is left out. `worker`
 * makes it a fetch of the service worker's own.
 */
const fakeRequest = (url: string, errorText?: string, navigation = false, worker = false) =>
  ({
    url: () => url,
    isNavigationRequest: () => navigation,
    resourceType: () => (navigation ? "document" : url.endsWith(".css") ? "stylesheet" : "script"),
    failure: () => (errorText ? { errorText } : null),
    serviceWorker: () => (worker ? {} : null),
  }) as unknown as Request

/**
 * A page whose n-th load ends as `outcomes[n]`, and that records what the helper does to it. A load
 * starts with `page.goto` or with `click`, which stands for a click after which the app loads `url`
 * itself; `starts` lists which one began each load.
 */
function fakePage(outcomes: Outcome[]) {
  const handlers = new Map<string, Set<Handler>>()
  const emit = (event: string, arg: unknown) => {
    for (const handler of handlers.get(event) ?? []) (handler as (arg: unknown) => void)(arg)
  }
  const starts: string[] = []
  const fail = (request: Request) => {
    emit("request", request)
    emit("requestfailed", request)
  }
  const load = (start: string, url: string) => {
    starts.push(start)
    if (outcomes[starts.length - 1] === "boots after a late drop from the page before") {
      fail(fakeRequest(`${APP}/src/chunk.tsx`, "net::ERR_NETWORK_CHANGED"))
    }
    const navigation = fakeRequest(`${APP}${url}`, undefined, true)
    emit("request", navigation)
    emit("requestfinished", navigation)
    const outcome = outcomes[starts.length - 1]
    if (outcome?.startsWith("blank after network change")) {
      fail(fakeRequest(`${APP}/src/main.tsx`, "net::ERR_NETWORK_CHANGED"))
      emit("request", fakeRequest(`${APP}/src/app.css`))
      emit("console", {
        type: () => "error",
        text: () => "Failed to load resource: net::ERR_NETWORK_CHANGED",
      } as ConsoleMessage)
    } else if (outcome === "boots while the page before still drops a script") {
      // No "request" event: that script was asked for during the load before.
      emit("requestfailed", fakeRequest(`${APP}/src/chunk.tsx`, "net::ERR_NETWORK_CHANGED"))
    } else if (outcome === "boots despite a dropped stylesheet") {
      fail(fakeRequest(`${APP}/src/app.css`, "net::ERR_NETWORK_CHANGED"))
    } else if (outcome === "blank after a network change of another origin") {
      fail(fakeRequest("https://fonts.example/a.css", "net::ERR_NETWORK_CHANGED"))
    } else if (outcome === "stays blank") {
      fail(fakeRequest(`${APP}/src/app.tsx`, "net::ERR_CONNECTION_REFUSED"))
      emit("console", { type: () => "error", text: () => "boom in the module" } as ConsoleMessage)
    } else if (outcome === "throws while starting") {
      emit("pageerror", new Error("signal is not a function"))
    } else if (outcome === "throws, then a network change") {
      emit("pageerror", new Error("signal is not a function"))
      fail(fakeRequest(`${APP}/src/main.tsx`, "net::ERR_NETWORK_CHANGED"))
    } else if (outcome === "the worker's fetch failed") {
      const module = `${APP}/@id/__x00__deno::TSX::https://jsr.io/@spy4x/preact-ui/1.0.0/a.tsx`
      // The context hears the page's requests too; only the worker's own fetch is logged from it.
      emit("context:requestfailed", fakeRequest(module, "net::ERR_FAILED"))
      emit("context:requestfailed", fakeRequest(module, "net::ERR_CONNECTION_RESET", false, true))
      fail(fakeRequest(module, "net::ERR_FAILED"))
    } else if (outcome === "waits on a request") {
      emit("request", fakeRequest("https://fonts.example/a.css"))
    }
    return Promise.resolve()
  }
  const listen = (prefix: string) => ({
    on: (event: string, handler: Handler) => {
      handlers.set(prefix + event, (handlers.get(prefix + event) ?? new Set()).add(handler))
    },
    off: (event: string, handler: Handler) => handlers.get(prefix + event)?.delete(handler),
  })
  const context = listen("context:")
  const page = { ...listen(""), context: () => context, goto: (url: string) => load("goto", url) }
  const ready = {
    waitFor: () => {
      const outcome = outcomes[starts.length - 1]
      if (outcome === "blank after network change, wait never settles") return new Promise(() => {})
      return outcome?.startsWith("boots")
        ? Promise.resolve()
        : Promise.reject(new Error("Timeout 10000ms exceeded"))
    },
  }
  return {
    page: page as unknown as Page,
    ready: ready as unknown as Locator,
    click: (url: string) => load("click", url),
    /** A network change drops a module script of the page that is already open. */
    dropScript: () => fail(fakeRequest(`${APP}/src/chunk.tsx`, "net::ERR_NETWORK_CHANGED")),
    starts: () => starts,
    loads: () => starts.length,
    listeners: () => [...handlers.values()].reduce((sum, set) => sum + set.size, 0),
  }
}

/** Lets every promise that can settle do so: one turn of the event loop. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** How `run` stands after {@link settle}, so a wait that never ends fails an assertion. */
async function stateOf(run: Promise<void>): Promise<string> {
  let state = "still waiting"
  run.then(() => (state = "booted"), (error) => (state = `threw ${error}`))
  await settle()
  return state
}

Deno.test("gotoApp loads again at once when a network change drops a module script", async () => {
  const fake = fakePage(["blank after network change, wait never settles", "boots"])
  expect(await stateOf(gotoApp(fake.page, "/sign-in", fake.ready))).toBe("booted")
  expect(fake.loads()).toBe(2)
})

Deno.test("gotoApp loads the url without waiting for a click whose new page lost a script", async () => {
  const fake = fakePage(["blank after network change, wait never settles", "boots"])
  const run = gotoApp(fake.page, "/", fake.ready, async () => {
    await fake.click("/")
    await new Promise(() => {})
  })
  expect(await stateOf(run)).toBe("booted")
  expect(fake.starts()).toEqual(["click", "goto"])
})

Deno.test("gotoApp lets a click finish when a script is dropped before its navigation", async () => {
  const fake = fakePage(["boots", "boots"])
  const answered = Promise.withResolvers<void>()
  const run = gotoApp(fake.page, "/", fake.ready, async () => {
    fake.dropScript()
    await answered.promise
    await fake.click("/")
  })
  await settle()
  expect(fake.starts()).toEqual([])
  answered.resolve()
  expect(await stateOf(run)).toBe("booted")
  expect(fake.starts()).toEqual(["click"])
})

Deno.test("gotoApp keeps a reload when the dead page's script fails before it navigates", async () => {
  const fake = fakePage([
    "blank after network change",
    "boots after a late drop from the page before",
    "boots",
  ])
  await gotoApp(fake.page, "/sign-in", fake.ready)
  expect(fake.loads()).toBe(2)
})

Deno.test("gotoApp keeps a reload when the dead page's script fails after it navigates", async () => {
  const fake = fakePage([
    "blank after network change",
    "boots while the page before still drops a script",
    "boots",
  ])
  await gotoApp(fake.page, "/sign-in", fake.ready)
  expect(fake.loads()).toBe(2)
})

Deno.test("gotoApp keeps the first load when a dropped stylesheet leaves the page booting", async () => {
  const fake = fakePage(["boots despite a dropped stylesheet", "boots"])
  await gotoApp(fake.page, "/sign-in", fake.ready)
  expect(fake.loads()).toBe(1)
})

Deno.test("gotoApp loads the page again when a network change broke the first load", async () => {
  const fake = fakePage(["blank after network change", "boots"])
  await gotoApp(fake.page, "/sign-in", fake.ready)
  expect(fake.loads()).toBe(2)
})

Deno.test("gotoApp throws without a second load when the page stays blank for another reason", async () => {
  const fake = fakePage(["stays blank", "boots"])
  await expect(gotoApp(fake.page, "/sign-in", fake.ready)).rejects.toThrow("Timeout")
  expect(fake.loads()).toBe(1)
})

Deno.test("gotoApp opens the url itself after a network change broke the load a click started", async () => {
  const fake = fakePage(["blank after network change", "boots"])
  await gotoApp(fake.page, "/", fake.ready, () => fake.click("/"))
  expect(fake.starts()).toEqual(["click", "goto"])
})

Deno.test("gotoApp throws after the second load when only the first was broken by a network change", async () => {
  const fake = fakePage(["blank after network change", "stays blank", "boots"])
  await expect(gotoApp(fake.page, "/sign-in", fake.ready)).rejects.toThrow("Timeout")
  expect(fake.loads()).toBe(2)
})

Deno.test("gotoApp reports only the requests and the console of its last load", async () => {
  const fake = fakePage(["blank after network change", "stays blank"])
  const error = await gotoApp(fake.page, "/sign-in", fake.ready).catch((e: Error) => e)
  expect((error as Error).message).toContain("Attempt 2 of /sign-in.")
  expect((error as Error).message).toContain("Failed requests (1):")
  expect((error as Error).message).toContain("Pending requests (0):")
  expect((error as Error).message).toContain("Console (1):")
  expect((error as Error).message).not.toContain("net::ERR_NETWORK_CHANGED")
})

Deno.test("gotoApp does not load again for a network change of a request to another origin", async () => {
  const fake = fakePage(["blank after a network change of another origin", "boots"])
  await expect(gotoApp(fake.page, "/sign-in", fake.ready)).rejects.toThrow("Timeout")
  expect(fake.loads()).toBe(1)
})

Deno.test("gotoApp gives up after three loads that a network change broke", async () => {
  const fake = fakePage(Array(5).fill("blank after network change"))
  await expect(gotoApp(fake.page, "/sign-in", fake.ready)).rejects.toThrow("Timeout")
  expect(fake.loads()).toBe(3)
})

Deno.test("gotoApp names the failed requests and the console in the error it throws", async () => {
  const fake = fakePage(["stays blank"])
  const error = await gotoApp(fake.page, "/sign-in", fake.ready).catch((e: Error) => e)
  expect((error as Error).message).toContain(`${APP}/src/app.tsx net::ERR_CONNECTION_REFUSED`)
  expect((error as Error).message).toContain("error: boom in the module")
})

Deno.test("gotoApp names the service worker's failed fetch, with its own error, in the error it throws", async () => {
  const fake = fakePage(["the worker's fetch failed"])
  const error = await gotoApp(fake.page, "/sign-in", fake.ready).catch((e: Error) => e)
  const message = (error as Error).message
  expect(message).toContain("Failed requests (2):")
  expect(message).toContain(
    "a.tsx net::ERR_CONNECTION_RESET (fetched by the service worker)",
  )
})

Deno.test("gotoApp names the uncaught errors of the page in the error it throws", async () => {
  const fake = fakePage(["throws while starting"])
  const error = await gotoApp(fake.page, "/sign-in", fake.ready).catch((e: Error) => e)
  expect((error as Error).message).toContain(
    "Uncaught page errors (1):\nError: signal is not a function",
  )
})

Deno.test("gotoApp reports only the uncaught errors of its last load", async () => {
  const fake = fakePage(["throws, then a network change", "stays blank"])
  const error = await gotoApp(fake.page, "/sign-in", fake.ready).catch((e: Error) => e)
  expect((error as Error).message).toContain("Attempt 2 of /sign-in.")
  expect((error as Error).message).toContain("Uncaught page errors (0):")
})

Deno.test("gotoApp names the requests still pending in the error it throws", async () => {
  const fake = fakePage(["waits on a request"])
  const error = await gotoApp(fake.page, "/sign-in", fake.ready).catch((e: Error) => e)
  expect((error as Error).message).toContain(
    "Pending requests (1):\nhttps://fonts.example/a.css for ",
  )
})

Deno.test("gotoApp stops listening when it returns", async () => {
  const fake = fakePage(["boots"])
  await gotoApp(fake.page, "/sign-in", fake.ready)
  expect(fake.listeners()).toBe(0)
})
