import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ShutdownSignalError } from "@spy4x/platform/server/shutdown-signal"
import { apiListenAddress, runApi } from "./start.ts"

const env = (values: Record<string, string>) => ({ get: (name: string) => values[name] })

describe("apiListenAddress", () => {
  it(`listens on 127.0.0.1:8000 when API_HOST and API_PORT are unset`, () => {
    expect(apiListenAddress(env({}))).toEqual({ hostname: `127.0.0.1`, port: 8000 })
  })

  it(`listens on API_HOST when it is set`, () => {
    expect(apiListenAddress(env({ API_HOST: `0.0.0.0` })).hostname).toBe(`0.0.0.0`)
  })

  for (const [value, port] of [[`8080`, 8080], [`0`, 0], [`65535`, 65_535]] as const) {
    it(`accepts API_PORT "${value}"`, () => {
      expect(apiListenAddress(env({ API_PORT: value })).port).toBe(port)
    })
  }

  for (const value of [`abc`, `-1`, `65536`, `80.5`]) {
    it(`throws for API_PORT "${value}"`, () => {
      expect(() => apiListenAddress(env({ API_PORT: value }))).toThrow(
        `API_PORT must be a port number, got "${value}"`,
      )
    })
  }
})

describe("runApi", () => {
  it(`closes the server before the database pools and logs the signal`, async () => {
    const events: string[] = []
    const controller = new AbortController()
    let finish = () => {}
    const finished = new Promise<void>((resolve) => {
      finish = () => {
        events.push(`server closed`)
        resolve()
      }
    })
    controller.signal.addEventListener(`abort`, () => finish())
    const logs: string[] = []

    const stopped = runApi({
      fetch: () => new Response(),
      serve: () => Promise.resolve({ finished }),
      signal: controller.signal,
      closePools: () => {
        events.push(`pools closed`)
        return Promise.resolve()
      },
      log: (line) => logs.push(line),
      hostname: `0.0.0.0`,
      port: 0,
    })
    await Promise.resolve()
    expect(events).toEqual([])

    controller.abort(new ShutdownSignalError(`SIGTERM`))
    await stopped

    expect(events).toEqual([`server closed`, `pools closed`])
    expect(logs).toEqual([`API stopped on SIGTERM`])
  })
})
