/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { checkAddresses } from "./admin-video-addresses.ts"

const check = (text: string) => () => checkAddresses(`Audit log`, text)

Deno.test("checkAddresses accepts documentation addresses, as a session's hint and IPv4-mapped too", () => {
  check(`Firefox on Windows\t203.0.113.24\nSafari on iPhone 198.51.100.*`)()
  check(`from (192.0.2.7), and ::ffff:192.0.2.8.`)()
  check(`2001:db8:1fbb::91 and a hint 2001:db8:*`)()
})

Deno.test("checkAddresses refuses a private, loopback or other address among documentation ones", () => {
  for (
    const address of [
      `172.19.0.5`,
      `127.0.0.1`,
      `172.19.0.*`,
      `::ffff:172.19.0.5`,
      `::1`,
      `fd00:dead::5`,
      `fd00:dead:*`,
      `8.8.8.8`,
      `2001:db9::91`,
    ]
  ) {
    expect(check(`203.0.113.24\nSessions ended\t${address}`), address).toThrow(
      `Audit log shows ${address}`,
    )
  }
})

Deno.test("checkAddresses fails a screen on which it finds no address", () => {
  const userAgent = `Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36`
  expect(check(`Sessions ended 23 Dec 2026, 17:34:33 — ${userAgent}`)).toThrow(`no address`)
})
