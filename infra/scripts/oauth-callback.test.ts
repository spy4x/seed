/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { callbackCode, waitForCode } from "./oauth-callback.ts"

const callback = (query: string) => new URL(`http://localhost:8789/callback?${query}`)

/** A port nothing listens on. */
function freePort(): number {
  const listener = Deno.listen({ hostname: `127.0.0.1`, port: 0 })
  listener.close()
  return listener.addr.port
}

/** Starts a wait for the state `s1`: where its server answers, what it printed and how it ended. */
function startWait() {
  const port = freePort()
  const printed: string[] = []
  const ended = waitForCode({
    service: `LinkedIn`,
    authorizeUrl: `https://sign-in.example/`,
    port,
    state: `s1`,
    print: (line) => printed.push(line),
  }).catch((error: Error) => error.message)
  return { origin: `http://127.0.0.1:${port}`, printed, ended }
}

describe(`callbackCode`, () => {
  it(`takes the code only from a callback with this sign-in's state`, () => {
    const answer = (query: string) => callbackCode(`LinkedIn`, callback(query), `s1`)
    expect(answer(`code=abc&state=s1`)).toEqual({ code: `abc` })
    expect(answer(`code=abc&state=other`)).toHaveProperty(`problem`)
    expect(answer(`code=abc`)).toHaveProperty(`problem`)
    expect(answer(`state=s1`)).toHaveProperty(`problem`)
  })

  it(`says the service's own reason when the owner declined`, () => {
    const declined = callback(`error=user_cancelled_login&error_description=The+member+declined`)
    expect(callbackCode(`LinkedIn`, declined, `s1`)).toEqual({
      problem: `LinkedIn refused: The member declined`,
    })
    expect(callbackCode(`YouTube`, callback(`error=access_denied&state=s1`), `s1`)).toEqual({
      problem: `YouTube refused: access_denied`,
    })
  })

  it(`strips terminal escapes from the reason, which any page can send`, () => {
    const hostile = callback(`error=x&error_description=no%1B%5B2J%0Aline`)
    expect(callbackCode(`YouTube`, hostile, `s1`)).toEqual({
      problem: `YouTube refused: no[2Jline`,
    })
  })
})

describe(`waitForCode`, () => {
  it(`answers the browser before it closes, and gives back the code`, async () => {
    const { origin, printed, ended } = startWait()
    expect(printed).toEqual([
      `Open this address and sign in to LinkedIn:\n\nhttps://sign-in.example/\n`,
    ])
    const page = await fetch(`${origin}/callback?code=abc&state=s1`)
    expect(page.status).toBe(200)
    expect(await page.text())
      .toBe(`Signed in. You can close this tab and go back to the terminal.`)
    expect(await ended).toBe(`abc`)
  })

  it(`answers 404 on another path and keeps waiting`, async () => {
    const { origin, ended } = startWait()
    const other = await fetch(`${origin}/favicon.ico`)
    expect([other.status, await other.text()]).toEqual([404, `Not found`])
    await (await fetch(`${origin}/callback?code=abc&state=s1`)).body?.cancel()
    expect(await ended).toBe(`abc`)
  })

  it(`stops at a callback with another state, and tells the browser why`, async () => {
    const { origin, ended } = startWait()
    const page = await fetch(`${origin}/callback?code=stolen&state=other`)
    const why = `the callback's state does not match this sign-in; start again`
    expect([page.status, await page.text()]).toEqual([400, why])
    expect(await ended).toBe(why)
  })

  it(`gives up after 10 minutes without a sign-in`, async () => {
    using time = new FakeTime()
    const { ended } = startWait()
    await time.tickAsync(10 * 60 * 1000)
    expect(await ended).toBe(`no sign-in within 10 minutes`)
  })
})
