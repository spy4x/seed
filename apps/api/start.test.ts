import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ShutdownSignalError } from "@spy4x/platform/server/shutdown-signal"
import { apiListenAddress, runApi } from "./start.ts"

const env = (values: Record<string, string>) => ({ get: (name: string) => values[name] })

describe("apiListenAddress", () => {
  it(`listens on 127.0.0.1, ports 8000 and 8001, when nothing is set`, () => {
    expect(apiListenAddress(env({}))).toEqual({
      hostname: `127.0.0.1`,
      port: 8000,
      socketPort: 8001,
    })
  })

  it(`listens on API_HOST when it is set`, () => {
    expect(apiListenAddress(env({ API_HOST: `0.0.0.0` })).hostname).toBe(`0.0.0.0`)
  })

  for (const [setting, key] of [[`API_PORT`, `port`], [`API_WS_PORT`, `socketPort`]] as const) {
    for (const [value, port] of [[`8080`, 8080], [`0`, 0], [`65535`, 65_535]] as const) {
      it(`accepts ${setting} "${value}"`, () => {
        expect(apiListenAddress(env({ [setting]: value }))[key]).toBe(port)
      })
    }

    for (const value of [`abc`, `-1`, `65536`, `80.5`]) {
      it(`throws for ${setting} "${value}"`, () => {
        expect(() => apiListenAddress(env({ [setting]: value }))).toThrow(
          `${setting} must be a port number, got "${value}"`,
        )
      })
    }
  }
})

describe("runApi", () => {
  it(`closes both servers before the database pools and logs the signal`, async () => {
    const events: string[] = []
    const controller = new AbortController()
    const finish: (() => void)[] = []
    const logs: string[] = []

    const stopped = runApi({
      fetch: () => new Response(),
      serve: () =>
        Promise.resolve({
          finished: new Promise<void>((resolve) => finish.push(resolve)),
          shutdown: () => Promise.resolve(),
        }),
      signal: controller.signal,
      closePools: () => {
        events.push(`pools closed`)
        return Promise.resolve()
      },
      log: (line) => logs.push(line),
      hostname: `0.0.0.0`,
      port: 0,
      socketPort: 0,
    })
    await new Promise((resolve) => setTimeout(resolve))
    controller.abort(new ShutdownSignalError(`SIGTERM`))

    expect(finish.length).toBe(2)
    finish[0]()
    await new Promise((resolve) => setTimeout(resolve))
    expect(events).toEqual([])
    finish[1]()
    await stopped

    expect(events).toEqual([`pools closed`])
    expect(logs).toEqual([`API stopped on SIGTERM`])
  })
})
