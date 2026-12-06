import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { installDevice } from "./install-device.ts"

/** Real user agents, each with the device whose steps the install page puts first. */
const AGENTS: readonly [name: string, agent: string, device: string][] = [
  [
    `iPhone Safari`,
    `Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1`,
    `ios`,
  ],
  [
    `iPhone Chrome`,
    `Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`,
    `ios`,
  ],
  // iPadOS asks for desktop pages and calls itself a Mac; only its touch points, which the server
  // never sees, tell it apart, so the computer section (with its iPad line) comes first.
  [
    `iPad Safari, which reports a Mac`,
    `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15`,
    `desktop`,
  ],
  [
    `Instagram on iPhone`,
    `Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 356.0.0.24.106 (iPhone15,2; iOS 18_1; en_US; en; scale=3.00; 1179x2556; 657428457)`,
    `ios-in-app`,
  ],
  [
    `Gmail on iPhone`,
    `Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`,
    `ios-in-app`,
  ],
  [
    `Facebook on iPhone`,
    `Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.40.108;FBBV/680000000;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]`,
    `ios-in-app`,
  ],
  [
    `Android Chrome`,
    `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36`,
    `android`,
  ],
  [
    `Samsung Internet`,
    `Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36`,
    `android`,
  ],
  [
    `Windows Chrome`,
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36`,
    `desktop`,
  ],
  [
    `Mac Safari`,
    `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15`,
    `desktop`,
  ],
  [
    `Linux Firefox`,
    `Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0`,
    `desktop`,
  ],
  [
    `ChromeOS`,
    `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36`,
    `desktop`,
  ],
  [
    `Googlebot smartphone`,
    `Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.69 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)`,
    `android`,
  ],
  [
    `Bingbot`,
    `Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36`,
    `unknown`,
  ],
  [`an empty user agent`, ``, `unknown`],
]

describe(`installDevice`, () => {
  for (const [name, agent, device] of AGENTS) {
    it(`puts ${device} first for ${name}`, () => {
      expect(installDevice(agent)).toBe(device)
    })
  }

  it(`reads no device from a missing user agent`, () => {
    expect(installDevice(null)).toBe(`unknown`)
  })

  it(`reads only the start of a very long user agent, so a padded one costs no more than a real one`, () => {
    expect(installDevice(`${`x`.repeat(100_000)} Android`)).toBe(`unknown`)
    expect(installDevice(`Mozilla/5.0 (Linux; Android 14) ${`x`.repeat(100_000)}`)).toBe(`android`)
  })
})
